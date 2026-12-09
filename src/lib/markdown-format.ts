// Pure markdown formatting transforms for the editor toolbar. Each returns an
// "edit": the range [from,to] of the original value to replace, the replacement
// text, and where the resulting selection should land — so the component can
// apply it (undo-preserving execCommand or a state fallback) and restore focus.

export type FormatAction =
  | "bold"
  | "italic"
  | "strike"
  | "code"
  | "codeblock"
  | "link"
  | "h2"
  | "h3"
  | "quote"
  | "ul"
  | "ol"
  | "table";

export type Edit = {
  from: number;
  to: number;
  text: string;
  selStart: number;
  selEnd: number;
};

const INLINE: Partial<Record<FormatAction, { marker: string; placeholder: string }>> =
  {
    bold: { marker: "**", placeholder: "bold text" },
    italic: { marker: "*", placeholder: "italic text" },
    strike: { marker: "~~", placeholder: "strikethrough" },
    code: { marker: "`", placeholder: "code" },
  };

function inlineEdit(
  value: string,
  start: number,
  end: number,
  marker: string,
  placeholder: string,
): Edit {
  const sel = value.slice(start, end);
  if (!sel) {
    const text = marker + placeholder + marker;
    const selStart = start + marker.length;
    return { from: start, to: end, text, selStart, selEnd: selStart + placeholder.length };
  }
  // Toggle off if the selection is already wrapped in the marker.
  if (
    sel.length >= marker.length * 2 &&
    sel.startsWith(marker) &&
    sel.endsWith(marker)
  ) {
    const inner = sel.slice(marker.length, sel.length - marker.length);
    return { from: start, to: end, text: inner, selStart: start, selEnd: start + inner.length };
  }
  const text = marker + sel + marker;
  return {
    from: start,
    to: end,
    text,
    selStart: start + marker.length,
    selEnd: start + marker.length + sel.length,
  };
}

function linkEdit(value: string, start: number, end: number): Edit {
  const sel = value.slice(start, end);
  const label = sel || "text";
  const text = `[${label}](url)`;
  if (sel) {
    const selStart = start + 1 + label.length + 2; // after "[label]("
    return { from: start, to: end, text, selStart, selEnd: selStart + 3 };
  }
  return { from: start, to: end, text, selStart: start + 1, selEnd: start + 1 + label.length };
}

function codeBlockEdit(value: string, start: number, end: number): Edit {
  const sel = value.slice(start, end) || "code";
  const before = start > 0 && value[start - 1] !== "\n" ? "\n" : "";
  const after = end < value.length && value[end] !== "\n" ? "\n" : "";
  const text = `${before}\`\`\`\n${sel}\n\`\`\`${after}`;
  const selStart = start + before.length + 4; // after "```\n"
  return { from: start, to: end, text, selStart, selEnd: selStart + sel.length };
}

function prefixFor(action: FormatAction): string {
  switch (action) {
    case "h2":
      return "## ";
    case "h3":
      return "### ";
    case "quote":
      return "> ";
    case "ul":
      return "- ";
    default:
      return "1. "; // ol
  }
}

function linePrefixEdit(
  value: string,
  start: number,
  end: number,
  action: FormatAction,
): Edit {
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  let lineEnd = value.indexOf("\n", end);
  if (lineEnd === -1) lineEnd = value.length;

  const lines = value.slice(lineStart, lineEnd).split("\n");
  const prefix = prefixFor(action);
  const olRe = /^\d+\.\s/;
  const has = (line: string) =>
    action === "ol" ? olRe.test(line) : line.startsWith(prefix);
  const nonEmpty = lines.filter((l) => l.trim() !== "");
  const allHave = nonEmpty.length > 0 && nonEmpty.every(has);

  const transform = (line: string): string => {
    if (line.trim() === "") return line;
    if (allHave) {
      if (action === "ol") return line.replace(olRe, "");
      return line.startsWith(prefix) ? line.slice(prefix.length) : line;
    }
    if (action === "h2" || action === "h3") {
      return prefix + line.replace(/^#{1,6}\s/, "");
    }
    if (action === "ol" && olRe.test(line)) return line;
    return prefix + line;
  };

  const out = lines.map(transform).join("\n");
  return { from: lineStart, to: lineEnd, text: out, selStart: lineStart, selEnd: lineStart + out.length };
}

// Split selected text into rows of cells if it looks tabular: tab-separated
// (pasted from a spreadsheet), or comma-separated with the same number of
// commas on every line. Returns null otherwise.
function parseTabular(sel: string): string[][] | null {
  const lines = sel.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length === 0) return null;
  if (lines.every((l) => l.includes("\t"))) return lines.map((l) => l.split("\t"));
  const commas = (l: string) => (l.match(/,/g) ?? []).length;
  const n = commas(lines[0]);
  if (lines.length >= 2 && n > 0 && lines.every((l) => commas(l) === n)) {
    return lines.map((l) => l.split(","));
  }
  return null;
}

// GFM table. With a tab/comma-separated selection, converts it (first row as
// the header). Otherwise inserts a 3×2 starter table with "Column 1" selected,
// ready to type over. Always on its own lines with blank lines around, since a
// table must be its own block.
function tableEdit(value: string, start: number, end: number): Edit {
  const sel = value.slice(start, end);
  const parsed = sel ? parseTabular(sel) : null;
  const rows = parsed ?? [
    ["Column 1", "Column 2", "Column 3"],
    ["Cell", "Cell", "Cell"],
    ["Cell", "Cell", "Cell"],
  ];
  const width = Math.max(...rows.map((r) => r.length));
  const cell = (c: string | undefined) =>
    (c ?? "").trim().replace(/\|/g, "\\|") || " ";
  const line = (r: string[]) =>
    `| ${Array.from({ length: width }, (_, i) => cell(r[i])).join(" | ")} |`;
  const table = [
    line(rows[0]),
    `| ${Array.from({ length: width }, () => "---").join(" | ")} |`,
    ...rows.slice(1).map(line),
  ].join("\n");

  // Keep any non-tabular selection: put the table after it.
  const keep = parsed ? "" : sel;
  const head = value.slice(0, start) + keep;
  const tail = value.slice(end);
  const pre = !head ? "" : head.endsWith("\n\n") ? "" : head.endsWith("\n") ? "\n" : "\n\n";
  const post = !tail ? "\n" : tail.startsWith("\n\n") ? "" : tail.startsWith("\n") ? "\n" : "\n\n";
  const text = keep + pre + table + post;
  const tableStart = start + keep.length + pre.length;
  const selStart = tableStart + 2; // after "| "
  return {
    from: start,
    to: end,
    text,
    selStart,
    selEnd: selStart + cell(rows[0][0]).length,
  };
}

export function formatEdit(
  action: FormatAction,
  value: string,
  start: number,
  end: number,
): Edit {
  const inline = INLINE[action];
  if (inline) return inlineEdit(value, start, end, inline.marker, inline.placeholder);
  if (action === "link") return linkEdit(value, start, end);
  if (action === "codeblock") return codeBlockEdit(value, start, end);
  if (action === "table") return tableEdit(value, start, end);
  return linePrefixEdit(value, start, end, action);
}
