import { ensures, requires } from "anttscript";

const altDrag = 10, drag = 2;
/** Whether a press that moved this many pixels is a drag. If it is, letting go doesn't click. */
export function isDrag(moved: number, alt: boolean): boolean {
  requires(moved >= 0);
  ensures<boolean>({ stillIsAClick: r => moved > 0 || !r });
  return moved >= (alt ? altDrag : drag);
}
