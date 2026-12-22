import { law } from "anttscript";

/** What a table remembers a column's sorting and filters by. */
export function columnKey(column: { readonly key?: string; readonly dataIndex?: string | number }, position: string): string | number {
  if (column.key !== undefined) return column.key;
  if (column.dataIndex !== undefined && column.dataIndex !== "") return column.dataIndex;
  return position;
}
law("aColumnIsKnownByItsData", (dataIndex: number) => columnKey({ dataIndex }, "position 1") === dataIndex);
