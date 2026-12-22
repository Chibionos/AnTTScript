// Draws a refused screen to a PNG, from the checker's own layout. It explains
// a finding and isn't a browser screenshot. Run: npm run picture -- out.png
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as fontkit from "fontkit";
import { Resvg } from "@resvg/resvg-js";
import { check, drawSvg, layout, sampleOrder, sayRanges } from "../src/index.ts";
import { draft } from "../../../apps/checkout-demo/src/builder.ts";
import { goodScreen } from "../src/samples.ts";
const require = createRequire(import.meta.url);
const font = w => fontkit.create(readFileSync(require.resolve(`@fontsource/inter/files/inter-latin-${w}-normal.woff2`)));
const fonts = { 400: font(400), 600: font(600) };
const request = process.argv[3] ?? "Put everything in one row";
const report = check(draft(request, goodScreen).screen, sampleOrder);
if (report.ok || report.kind !== "checked") throw new Error("that screen isn't refused");
const b = [...report.broken].sort((a, z) => (z.promise === "inside") - (a.promise === "inside") || z.edge - a.edge)[0];
const scene = layout(report.screen, b.worst, sampleOrder, b.phase), box = scene.boxes.find(x => x.part === b.fault.part);
const svg = drawSvg(scene, "light", { height: 330, margin: 60, right: Math.max(260, b.fault.how + 60), circle: box?.id })
  .replace("</svg>", `<text x="0" y="-26" font-size="26" font-weight="600" fill="#12162a">Refused: Cancel leaves the screen</text><text x="0" y="364" font-size="17" font-weight="600" fill="#12162a">${b.fault.why}, on a ${b.worst} px screen.</text><text x="0" y="388" font-size="17" font-weight="400" fill="#12162a">It breaks ${sayRanges(b.ranges)}. Checked at all 1,601 widths.</text></svg>`)
  // Letters become shapes, so no installed font can change the picture.
  .replace(/<text x="([-\d.]+)" y="([-\d.]+)"[^>]*?font-size="(\d+)" font-weight="(\d+)" fill="([^"]+)"[^>]*>([^<]*)<\/text>/g, (_, x, y, size, weight, fill, text) => {
    const f = fonts[weight], k = size / f.unitsPerEm; let at = 0;
    const plain = text.replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(n));
    return `<g fill="${fill}" transform="translate(${x} ${y}) scale(${k} ${-k})">${[...plain].map(c => { const g = f.glyphForCodePoint(c.codePointAt(0)), p = `<path transform="translate(${at} 0)" d="${g.path.toSVG()}"/>`; at += g.advanceWidth; return p; }).join("")}</g>`;
  });
const png = new Resvg(svg, { fitTo: { mode: "zoom", value: 2 } }).render().asPng();
writeFileSync(process.argv[2] ?? "refused.png", png);
console.log(b.fault.why, sayRanges(b.ranges));
