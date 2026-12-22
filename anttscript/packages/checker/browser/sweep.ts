// Runs in the outer page. It narrows an inner frame one pixel at a time.
type Range = [number, number];
export interface Swept { promise: string; ranges: Range[]; error?: string; sizes: Record<string, number> }

export function sweep(file: string, from: number, to: number, sizes: Record<string, number>): { swept: Swept[]; widths: number } {
  const frame = document.querySelector("iframe")!, inner = frame.contentWindow as any, found = new Map<string, Swept>();
  let widths = 0;
  for (let w = from; w <= to; w++) {
    frame.style.width = `${w}px`;
    if (inner.innerWidth !== w) throw new Error(`the frame is ${inner.innerWidth} px wide, not ${w}`);
    widths++;
    for (const [promise, ok] of Object.entries(inner.antt.layoutAt(file, sizes) as Record<string, boolean | string>)) {
      let s = found.get(promise);
      if (!s) found.set(promise, (s = { promise, ranges: [], sizes }));
      if (ok === true) continue;
      if (typeof ok === "string") s.error = ok;
      const last = s.ranges.at(-1);
      if (last && last[1] === w - 1) last[1] = w; else s.ranges.push([w, w]);
    }
  }
  return { swept: [...found.values()], widths };
}
Object.assign(window, { anttSweep: sweep });
