import { take } from "anttscript";
import type { AtMostOnce } from "anttscript";

/** People may ignore "Undo". If they press it, it works once. */
export function onUndo(undo: AtMostOnce<() => void>, stillThere: boolean): string {
  if (!stillThere) return "Too late to undo.";
  for (const _ of [1, 2]) take(undo)(); // Undoes the change before it too.
  return "Undone.";
}
