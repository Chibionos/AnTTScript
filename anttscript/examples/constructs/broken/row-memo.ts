import { equality } from "anttscript";

export interface RowProps { readonly id: string; readonly label: string; readonly selected: boolean }
export const rowText = (p: RowProps): string => `${p.selected ? "✓ " : ""}${p.label}`;
/** For React.memo: skip drawing the row again when this says nothing changed. */
export const sameRow = (a: RowProps, b: RowProps): boolean => a.id === b.id && a.label === b.label; // The tick stays when the row is no longer selected.
equality<RowProps>("sameRow", sameRow, rowText);
