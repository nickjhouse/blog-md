// Intrinsic size of an SVG from its source text: the root <svg>'s width/height
// when both are plain numbers (or px), else the viewBox's width/height. Returns
// null when neither gives a positive size (e.g. width="100%" and no viewBox).
//
// Raster uploads get their size from createImageBitmap at upload time; SVGs
// don't, so without this they're stored with no dimensions, the post's <img>
// has no width/height, and the text jumps when the image loads. Pure — used by
// the client upload path and the server's save-time backfill.
export function svgDimensions(
  text: string,
): { width: number; height: number } | null {
  const tag = text.match(/<svg\b[^>]*>/i)?.[0];
  if (!tag) return null;
  const attr = (name: string) =>
    tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1];
  const len = (v: string | undefined) => {
    const m = v?.trim().match(/^(\d+(?:\.\d+)?)(px)?$/i);
    return m ? Number(m[1]) : NaN;
  };
  let w = len(attr("width"));
  let h = len(attr("height"));
  if (!(w > 0 && h > 0)) {
    const vb = attr("viewBox")?.trim().split(/[\s,]+/).map(Number);
    if (!vb || vb.length !== 4) return null;
    [w, h] = [vb[2], vb[3]];
  }
  if (!(w > 0 && h > 0) || !Number.isFinite(w) || !Number.isFinite(h)) return null;
  return { width: Math.round(w), height: Math.round(h) };
}
