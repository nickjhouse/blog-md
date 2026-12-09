// Estimated reading time in minutes from the markdown source (~200 wpm).
export function readingMinutes(markdown: string): number {
  const words = markdown.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

// Derive a plain-text excerpt from markdown when the author leaves it blank.
// Remove GFM tables: a header row, a delimiter row (`| --- | :-: |`) and the
// body rows after it up to a blank line. Cell text makes a poor excerpt
// ("| Column 1 | Column 2 | …"), so tables are skipped like images and code.
const TABLE_DELIM = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
function stripTables(markdown: string): string {
  const lines = markdown.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const next = lines[i + 1];
    if (
      lines[i].includes("|") &&
      next !== undefined &&
      next.includes("-") &&
      (next.includes("|") || lines[i].trim().startsWith("|")) &&
      TABLE_DELIM.test(next)
    ) {
      i += 2;
      while (i < lines.length && lines[i].trim() !== "" && lines[i].includes("|")) i++;
      i--; // the for loop's i++ lands on the line after the table
      out.push("");
      continue;
    }
    out.push(lines[i]);
  }
  return out.join("\n");
}

export function deriveExcerpt(markdown: string, maxLen = 160): string {
  // Fenced code first, so a table-looking block inside code isn't misread.
  const text = stripTables(markdown.replace(/```[\s\S]*?```/g, " "))
    .replace(/`[^`]*`/g, " ") // inline code
    .replace(/!\[[^\]]*\]\((?:[^)"]|"[^"]*")*\)/g, " ") // images (title may hold ")")
    .replace(/^[^\S\n]*:::.*$/gm, " ") // gallery fences
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // links -> text
    .replace(/^#{1,6}\s+/gm, "") // headings
    .replace(/^>\s?/gm, "") // blockquotes
    .replace(/^\s*[-*+]\s+/gm, "") // list bullets
    .replace(/[*_~]/g, "") // emphasis marks
    .replace(/\s+/g, " ")
    .trim();

  if (text.length <= maxLen) return text;
  const truncated = text.slice(0, maxLen);
  const lastSpace = truncated.lastIndexOf(" ");
  return (lastSpace > 0 ? truncated.slice(0, lastSpace) : truncated).trim() + "…";
}
