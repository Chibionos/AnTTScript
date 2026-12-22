import { ensures, requires } from "anttscript";

const altDrag = 10;
/** Whether a press that moved this many pixels is a drag. If it is, letting go doesn't click. */
export function isDrag(moved: number, alt: boolean): boolean {
  requires(moved >= 0);
  ensures<boolean>({ stillIsAClick: r => moved > 0 || !r });
  if (alt && moved < altDrag) return false;
  return true;
}
