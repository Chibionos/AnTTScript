// Compares two pictures pixel for pixel, with no tolerance. Text smoothing
// changes more pixels than a wrong price does, so any tolerance that hides one
// can hide the other.
import { PNG } from "pngjs";

export interface PictureDiff { same: boolean; changed: number; width: number; height: number; diff: Buffer | null;
  /** How far the changed pixels are from each side, or null when nothing changed. */
  box: { left: number; right: number; top: number; bottom: number } | null }

export function comparePictures(before: Buffer, after: Buffer): PictureDiff {
  const a = PNG.sync.read(before), b = PNG.sync.read(after), width = Math.max(a.width, b.width), height = Math.max(a.height, b.height);
  const out = new PNG({ width, height });
  let changed = 0, left = width, right = width, top = height, bottom = height;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const inA = x < a.width && y < a.height, inB = x < b.width && y < b.height, i = (y * a.width + x) * 4, j = (y * b.width + x) * 4, o = (y * width + x) * 4;
    const same = inA && inB && [0, 1, 2, 3].every(k => a.data[i + k] === b.data[j + k]);
    if (!same) { changed++; left = Math.min(left, x); right = Math.min(right, width - 1 - x); top = Math.min(top, y); bottom = Math.min(bottom, height - 1 - y); out.data.set([255, 45, 30, 255], o); }
    else { const g = 255 - (255 - (a.data[i]! * 0.3 + a.data[i + 1]! * 0.59 + a.data[i + 2]! * 0.11)) * 0.25; out.data.set([g, g, g, 255], o); }
  }
  return { same: changed === 0, changed, width, height, diff: changed ? PNG.sync.write(out) : null, box: changed ? { left, right, top, bottom } : null };
}
