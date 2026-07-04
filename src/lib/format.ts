// Deterministic date formatting (fixed UTC timezone) so server-rendered
// output is stable and never causes hydration mismatches. Locale defaults to
// en-US; reader-facing surfaces pass the site locale (identity.locale) down
// explicitly — same value on server and client, so hydration stays stable.
const OPTS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(locale: string): Intl.DateTimeFormat {
  let f = formatters.get(locale);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat(locale, OPTS);
    } catch {
      // Unknown/malformed locale — fall back rather than crash a page render.
      f = new Intl.DateTimeFormat("en-US", OPTS);
    }
    formatters.set(locale, f);
  }
  return f;
}

export function formatDate(iso: string | null, locale = "en-US"): string {
  if (!iso) return "";
  return formatterFor(locale).format(new Date(iso));
}
