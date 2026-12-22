import { keeps } from "anttscript";

export interface Menu { readonly options: readonly string[]; readonly value: string | null; readonly open: boolean; readonly focused: string | null }
keeps<Menu>({
  opensOnTheValue: m => !m.open || m.value === null || !m.options.includes(m.value) || m.focused === m.value,
});

const closed = (options: readonly string[], value: string | null): Menu => ({ options, value, open: false, focused: null });
export const start = (options: readonly string[], value: string | null, open: boolean): Menu =>
  open ? openMenu(closed(options, value)) : closed(options, value);
export const openMenu = (m: Menu): Menu =>
  ({ ...m, open: true, focused: m.value !== null && m.options.includes(m.value) ? m.value : m.options[0] ?? null });
