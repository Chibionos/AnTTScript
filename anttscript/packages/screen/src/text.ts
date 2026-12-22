// Text width is the sum of letter widths from the page's own font files. The
// page turns kerning and ligatures off so the browser adds up the same numbers.
import { advances, unitsPerEm } from "./font-metrics.ts";

export const canMeasure = (char: string): boolean => Object.hasOwn(advances[400], char) && Object.hasOwn(advances[600], char);
export const lineHeight = (size: number): number => Math.round(size * 1.4);

const cache = new Map<string, number>();
/** Width of one line in pixels, not rounded. */
export function textWidth(text: string, size: number, strong = false): number {
  const key = `${size}${strong ? "b" : "r"}${text}`;
  let w = cache.get(key);
  if (w === undefined) {
    const table = advances[strong ? 600 : 400];
    let units = 0;
    for (const c of text) {
      const a = table[c];
      if (a === undefined) throw new Error(`can't measure ${JSON.stringify(c)}`);
      units += a;
    }
    w = (units * size) / unitsPerEm;
    if (cache.size > 50_000) cache.clear();
    cache.set(key, w);
  }
  return w;
}

/** Breaks text into lines no wider than `width`. A word that can't fit is split. */
export function wrap(text: string, width: number, size: number, strong = false): string[] {
  const lines: string[] = [];
  let line = "";
  const fits = (s: string) => textWidth(s, size, strong) <= width;
  for (let word of text.split(" ").filter(Boolean)) {
    if (line && fits(`${line} ${word}`)) { line = `${line} ${word}`; continue; }
    if (line) lines.push(line);
    while (!fits(word) && [...word].length > 1) {
      const chars = [...word];
      let n = 1;
      while (n < chars.length && fits(chars.slice(0, n + 1).join(""))) n++;
      lines.push(chars.slice(0, n).join(""));
      word = chars.slice(n).join("");
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}
