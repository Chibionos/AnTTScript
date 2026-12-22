import { ensures, ghost, reveal } from "anttscript";

export interface Row { readonly id: string; checked: boolean }
/** Changes the rows in place, which is why its promise needs the count from before. */
export function toggleAll(rows: Row[]): void {
  const before = ghost(() => rows.filter(r => r.checked).length);
  ensures<void>({
    allOrNone: () => rows.every(r => r.checked) || rows.every(r => !r.checked),
    clearsOnlyWhenFull: () => rows.length === 0 || rows[0]!.checked !== (reveal(before) === rows.length),
  });
  const next = !rows.every(r => r.checked);
  for (const r of rows) r.checked = next;
}
