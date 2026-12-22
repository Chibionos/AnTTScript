import { keeps } from "anttscript";

export interface Menu { readonly options: readonly string[]; readonly value: string | null; readonly open: boolean; readonly focused: string | null }
keeps<Menu>({
  opensOnTheValue: m => !m.open || m.value === null || !m.options.includes(m.value) || m.focused === m.value,
});

export const start = (options: readonly string[], value: string | null, open: boolean): Menu =>
  ({ options, value, open, focused: open ? options[0] ?? null : null });
export const openMenu = (m: Menu): Menu =>
  ({ ...m, open: true, focused: m.value !== null && m.options.includes(m.value) ? m.value : m.options[0] ?? null });
