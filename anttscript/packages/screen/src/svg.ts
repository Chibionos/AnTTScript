// Draws a placed screen from the layout. It explains a finding. It is not a
// browser screenshot and never counts as evidence of how a screen looks.
import type { Scene } from "./layout.ts";
import { lineHeight } from "./text.ts";
import { themes } from "./tokens.ts";
import type { Theme } from "./tokens.ts";

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function drawSvg(scene: Scene, theme: Theme, options: { height?: number; margin?: number; right?: number; circle?: number; note?: string } = {}): string {
  const t = themes[theme], h = options.height ?? scene.height, m = options.margin ?? 0, W = scene.width + m + (options.right ?? m), H = h + 2 * m + (options.note ? 44 : 0);
  const part = (b: Scene["boxes"][number]) => (b.background ? `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${Math.min(b.radius, b.h / 2)}" fill="${t[b.background]}"/>` : "") +
    b.lines.map(l => `<text x="${b.x + l.x}" y="${b.y + l.y + lineHeight(b.size!) / 2 + b.size! * 0.36}" font-family="Inter" font-size="${b.size}" font-weight="${b.strong ? 600 : 400}" fill="${t[b.color!]}">${esc(l.text)}</text>`).join("");
  const all = scene.boxes.map(part).join("");
  const c = scene.boxes.find(b => b.id === options.circle);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${-m} ${-m} ${W} ${H}">` +
    `<rect x="${-m}" y="${-m}" width="${W}" height="${H}" fill="#ff5a36"/>` +
    `<defs><clipPath id="screen"><rect width="${scene.width}" height="${h}"/></clipPath></defs>` +
    `<g opacity=".38">${all}</g><rect width="${scene.width}" height="${h}" fill="${t.surface}"/><g clip-path="url(#screen)">${all}</g>` +
    (c ? `<ellipse cx="${c.x + c.w / 2}" cy="${c.y + c.h / 2}" rx="${c.w / 2 + 16}" ry="${c.h / 2 + 14}" fill="none" stroke="#12162a" stroke-width="5"/>` : "") +
    (options.note ? `<text x="0" y="${h + m + 6}" font-family="Inter" font-size="17" font-weight="600" fill="#12162a">${esc(options.note)}</text>` : "") + `</svg>`;
}
