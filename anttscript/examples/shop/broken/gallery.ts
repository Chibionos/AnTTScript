// The usual quick fix: clamp the index. It stays in range and picks the wrong photo.
import { ensures, keeps, requires } from "anttscript";

export interface Photo { readonly id: string }
export interface Gallery { readonly photos: readonly Photo[]; readonly selected: number | null }
keeps<Gallery>({
  inRange: g => g.selected === null || (0 <= g.selected && g.selected < g.photos.length),
});

export function removeStale(g: Gallery, i: number): Gallery {
  requires(0 <= i && i < g.photos.length);
  return { ...g, photos: g.photos.filter((_, j) => j !== i) };
}
export function removeClamped(g: Gallery, i: number): Gallery {
  requires(0 <= i && i < g.photos.length);
  ensures<Gallery>({
    samePhoto: r => g.selected === null || g.selected === i ||
      (r.selected !== null && r.photos[r.selected] === g.photos[g.selected]),
  });
  const photos = g.photos.filter((_, j) => j !== i);
  return { photos, selected: g.selected === null || photos.length === 0 ? null : Math.min(g.selected, photos.length - 1) };
}
