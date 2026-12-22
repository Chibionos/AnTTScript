import { ensures } from "anttscript";

export interface Item { readonly id: number; readonly deleted: boolean }

/** Moves one item above another. What it returns replaces the scene, deleted items included. */
export function moveAbove(scene: readonly Item[], arrow: number, target: number): readonly Item[] {
  ensures<readonly Item[]>({
    nothingLost: r => scene.every(i => r.includes(i)),
    nothingAdded: r => r.length === scene.length,
  });
  const items = scene.filter(i => !i.deleted);
  const from = items.findIndex(i => i.id === arrow), to = items.findIndex(i => i.id === target);
  if (from === -1 || to === -1 || from >= to) return scene;
  return items.toSpliced(from, 1).toSpliced(to, 0, items[from]!);
}
