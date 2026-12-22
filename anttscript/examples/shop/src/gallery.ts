import { ensures, keeps, requires } from "anttscript";

export interface Photo { readonly id: string }
export interface Gallery { readonly photos: readonly Photo[]; readonly selected: number | null }
keeps<Gallery>({
  inRange: g => g.selected === null || (0 <= g.selected && g.selected < g.photos.length),
});

export function remove(g: Gallery, i: number): Gallery {
  requires(0 <= i && i < g.photos.length);
  ensures<Gallery>({
    cleared: r => g.selected !== i || r.selected === null,
    samePhoto: r => g.selected === null || g.selected === i ||
      (r.selected !== null && r.photos[r.selected] === g.photos[g.selected]),
  });
  const photos = g.photos.toSpliced(i, 1);
  if (g.selected === null || g.selected === i) return { photos, selected: null };
  return { photos, selected: g.selected > i ? g.selected - 1 : g.selected };
}
