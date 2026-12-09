// Vulnerability scanners hammer every site with guesses like /.env,
// /api/staging/.env, /.git/config, /wp-login.php. None of these exist here,
// but letting them through means the Worker renders the full 404 page for
// each one (CPU on the free plan), and when a scanner fires several at once
// Next shares one cached-404 lookup between those requests. On Workers a
// promise can't settle in a different request than the one that made it, so
// the later requests fail with "This promise was created by a request that
// has since ended" and you get a server-error email. Answer them with a
// plain 404 before Next does any work. /.well-known/ stays open (used for
// domain verification and security.txt).
const SCANNER_PATH =
  /(?:^|\/)\.(?!well-known(?:\/|$))[^/]+|\.(?:php\d?|aspx?|jsp|cgi|env|ini|bak|sql|ya?ml)$|^\/(?:wp-|wordpress|phpmyadmin|cgi-bin)/i;

export function isScannerPath(pathname: string): boolean {
  return SCANNER_PATH.test(pathname);
}
