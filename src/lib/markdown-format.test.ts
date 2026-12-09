import { describe, it } from "node:test";
import assert from "node:assert/strict";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
const { formatEdit } = await import("@/lib/markdown-format");
const { markdownToSafeHtml } = await import("@/lib/markdown");

const apply = (value: string, start: number, end: number) => {
  const e = formatEdit("table", value, start, end);
  const out = value.slice(0, e.from) + e.text + value.slice(e.to);
  return { out, sel: out.slice(e.selStart, e.selEnd) };
};

describe("table button", () => {
  it("inserts a starter table with the first header selected", () => {
    const { out, sel } = apply("", 0, 0);
    assert.equal(
      out,
      "| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n| Cell | Cell | Cell |\n| Cell | Cell | Cell |\n",
    );
    assert.equal(sel, "Column 1");
  });

  it("puts blank lines around the table mid-text", () => {
    const v = "Before\nAfter";
    const { out } = apply(v, 6, 6);
    assert.match(out, /^Before\n\n\| Column 1 [^]*\| Cell \|\n\nAfter$/);
    assert.match(out, /\n\n\| Column 1/);
  });

  it("converts tab-separated rows from a spreadsheet", () => {
    const v = "Driver\tTeam\tPts\nGasly\tAlpine\t12\nRussell\tMercedes\t|8";
    const { out, sel } = apply(v, 0, v.length);
    assert.equal(
      out,
      "| Driver | Team | Pts |\n| --- | --- | --- |\n| Gasly | Alpine | 12 |\n| Russell | Mercedes | \\|8 |\n",
    );
    assert.equal(sel, "Driver");
  });

  it("converts comma-separated rows and pads short rows", () => {
    const { out } = apply("a,b\n1,2", 0, 7);
    assert.equal(out, "| a | b |\n| --- | --- |\n| 1 | 2 |\n");
    const tabs = apply("a\tb\tc\n1\t2", 0, 11).out;
    assert.match(tabs, /\| 1 \| 2 \|   \|/);
  });

  it("keeps a non-tabular selection and adds the table after it", () => {
    const { out } = apply("Hello world", 0, 11);
    assert.match(out, /^Hello world\n\n\| Column 1/);
  });

  it("renders as a table with alignment kept", async () => {
    const html = await markdownToSafeHtml("| a | b |\n| :-: | --: |\n| 1 | 2 |");
    assert.match(html, /<table>/);
    assert.match(html, /<th align="center">a<\/th>/);
    assert.match(html, /<td align="right">2<\/td>/);
  });
});
