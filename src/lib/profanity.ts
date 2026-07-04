import {
  RegExpMatcher,
  TextCensor,
  englishDataset,
  englishRecommendedTransformers,
} from "obscenity";

// Server-side profanity filter. Enforced in the comment server route so it
// can't be bypassed. Uses the `obscenity` dataset (handles leetspeak, spacing,
// repeated chars) plus a DB-backed custom block/allow list managed in the admin
// moderation dashboard.
//
// Known limits: wordlist filters produce false positives (the "Scunthorpe
// problem") and miss creative evasions. Kept conservative; admin hide/block
// covers edge cases.

const matcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});

const censor = new TextCensor();

export interface ProfanityResult {
  hasMatch: boolean;
  censored: string;
}

export type CustomTerms = { block: string[]; allow: string[] };

type Span = [start: number, end: number]; // [start, end) in UTF-16 code units

// Every case-insensitive occurrence of `term` in `lowered` (which must already
// be the lowercased input, so indexes line up with the original string).
function findSpans(lowered: string, term: string): Span[] {
  const t = term.toLowerCase();
  const spans: Span[] = [];
  if (!t) return spans;
  let i = lowered.indexOf(t);
  while (i !== -1) {
    spans.push([i, i + t.length]);
    i = lowered.indexOf(t, i + 1);
  }
  return spans;
}

// Span-based allow list: a match is suppressed only when it falls ENTIRELY
// inside an occurrence of an allow term — e.g. allow "scunthorpe" suppresses
// the dataset hit inside "Scunthorpe" but nothing elsewhere in the comment,
// and allow "assassin" doesn't unblock a standalone "ass". This applies to
// BOTH the obscenity dataset and the custom block terms (an allow list that
// can't whitelist a built-in false positive would miss its main purpose).
export function filterProfanity(
  input: string,
  terms: CustomTerms = { block: [], allow: [] },
): ProfanityResult {
  const lowered = input.toLowerCase();
  const allowSpans = terms.allow.flatMap((w) => findSpans(lowered, w));
  const isAllowed = ([s, e]: Span) =>
    allowSpans.some(([as, ae]) => s >= as && e <= ae);

  // Dataset matches use inclusive endIndex; our spans are half-open.
  const datasetMatches = matcher
    .getAllMatches(input)
    .filter((m) => !isAllowed([m.startIndex, m.endIndex + 1]));

  const blockSpans = terms.block
    .flatMap((w) => findSpans(lowered, w))
    .filter((sp) => !isAllowed(sp));

  if (datasetMatches.length === 0 && blockSpans.length === 0) {
    return { hasMatch: false, censored: input };
  }

  // Mask surviving custom-block spans in place (same-length replacement, so
  // the dataset match indexes computed on `input` still line up), then let the
  // obscenity censor handle its own matches.
  const chars = input.split("");
  for (const [s, e] of blockSpans) {
    for (let i = s; i < e; i++) chars[i] = "*";
  }
  const censored = censor.applyTo(chars.join(""), datasetMatches);
  return { hasMatch: true, censored };
}
