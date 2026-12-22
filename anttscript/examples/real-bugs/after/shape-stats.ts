import { ensures } from "anttscript";

export interface Shape { readonly id: number; readonly group: "a" | "b" | null }

/** The rows of the size panel: one for each selected group, one for each shape by itself. */
export function rows(selected: readonly Shape[], groups: readonly ("a" | "b")[]): readonly (readonly Shape[])[] {
  ensures<readonly (readonly Shape[])[]>({
    everyShapeCounted: r => selected.every(s => r.some(row => row.includes(s))),
  });
  const inGroup = (s: Shape): boolean => s.group !== null && groups.includes(s.group);
  const grouped = groups.map(g => selected.filter(s => s.group === g)).filter(row => row.length > 0);
  return [...grouped, ...selected.filter(s => !inGroup(s)).map(s => [s])];
}
