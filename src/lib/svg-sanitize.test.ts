import { test } from "node:test";
import assert from "node:assert/strict";
import { validateSvgUpload } from "@/lib/svg-sanitize";

const INKSCAPE = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!-- Created with Inkscape (http://www.inkscape.org/) -->
<svg
   width="64"
   height="64"
   viewBox="0 0 64 64"
   version="1.1"
   id="svg5"
   inkscape:version="1.3 (0e150ed6c4, 2023-07-21)"
   sodipodi:docname="favicon-dark.svg"
   xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
   xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"
   xmlns="http://www.w3.org/2000/svg"
   xmlns:svg="http://www.w3.org/2000/svg"
   xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
   xmlns:cc="http://creativecommons.org/ns#"
   xmlns:dc="http://purl.org/dc/elements/1.1/">
  <sodipodi:namedview
     id="namedview7"
     pagecolor="#ffffff"
     inkscape:zoom="8">
    <inkscape:page x="0" y="0" width="64" height="64" id="page1" />
  </sodipodi:namedview>
  <metadata id="metadata1">
    <rdf:RDF>
      <cc:Work rdf:about="">
        <dc:format>image/svg+xml</dc:format>
        <dc:type rdf:resource="http://purl.org/dc/dcmitype/StillImage" />
      </cc:Work>
    </rdf:RDF>
  </metadata>
  <defs id="defs2" />
  <g inkscape:label="Layer 1" inkscape:groupmode="layer" id="layer1">
    <rect style="fill:#000000;stroke:none" width="64" height="64" x="0" y="0" id="rect1" />
    <path style="fill:#ffffff" d="M 4,30 H 60 V 34 H 4 Z" id="path1" sodipodi:nodetypes="ccccc" />
  </g>
</svg>`;

const ILLUSTRATOR = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Adobe Illustrator 28.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
<svg version="1.1" id="Layer_1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" x="0px" y="0px"
	 viewBox="0 0 64 64" style="enable-background:new 0 0 64 64;" xml:space="preserve">
<style type="text/css">
	.st0{fill:#FFFFFF;}
</style>
<title>mark</title>
<rect width="64" height="64"/>
<path class="st0" d="M4,30h56v4H4V30z"/>
</svg>`;

test("Inkscape file: editor extras are stripped and it saves", () => {
  const r = validateSvgUpload(INKSCAPE);
  assert.ok(r.ok, r.ok ? "" : r.reason);
  if (!r.ok) return;
  assert.doesNotMatch(r.svg.replace(/<!--[\s\S]*?-->/g, ""), /metadata|sodipodi|inkscape|rdf:|cc:|dc:/i);
  assert.match(r.svg, /viewBox="0 0 64 64"/);
  assert.match(r.svg, /<path style="fill:#ffffff" d="M 4,30 H 60 V 34 H 4 Z" id="path1" \/>/);
});

test("Illustrator file: DOCTYPE dropped, <style> and <title> kept", () => {
  const r = validateSvgUpload(ILLUSTRATOR);
  assert.ok(r.ok, r.ok ? "" : r.reason);
  if (!r.ok) return;
  assert.doesNotMatch(r.svg, /DOCTYPE/);
  assert.match(r.svg, /\.st0\{fill:#FFFFFF;\}/);
});

const wrap = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inner}</svg>`;

const BLOCKED: Array<[string, string]> = [
  ["script", wrap("<script>alert(1)</script>")],
  ["script hidden in metadata seam", wrap("<scr<metadata>x</metadata>ipt>alert(1)</script>")],
  ["foreignObject", wrap("<foreignObject><div/></foreignObject>")],
  ["event handler", wrap('<rect onload="alert(1)" width="1" height="1"/>')],
  ["external href", wrap('<use href="https://evil.example/x.svg#a"/>')],
  ["javascript href", wrap('<use xlink:href="javascript:alert(1)"/>')],
  ["image", wrap('<image href="#a"/>')],
  ["feImage", wrap('<filter id="f"><feImage href="#a"/></filter>')],
  ["external url() in style attr", wrap('<rect style="fill:url(https://evil.example/a)"/>')],
  ["@import in <style>", wrap('<style>@import "https://evil.example/a.css";</style>')],
  ["escaped url in <style>", wrap("<style>.a{fill:\\75rl(https://evil.example/a)}</style>")],
  ["data: URI", wrap('<rect style="fill:url(data:image/png;base64,AAAA)"/>')],
  ["DOCTYPE with entities", `<!DOCTYPE svg [<!ENTITY x "y">]>${wrap("")}`],
  ["missing viewBox", `<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>`],
];

for (const [name, svg] of BLOCKED) {
  test(`still blocks: ${name}`, () => {
    assert.equal(validateSvgUpload(svg).ok, false);
  });
}

test("local url(#id) references still work", () => {
  const r = validateSvgUpload(
    wrap('<defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs><rect fill="url(#g)" style="fill:url(#g)"/>'),
  );
  assert.ok(r.ok);
});
