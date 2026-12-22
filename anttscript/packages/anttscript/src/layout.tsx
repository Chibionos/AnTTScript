// Five small layout parts for React. Colors, corners and spacing are tokens,
// so a raw value is a type error. Each part can carry a name for contracts.
import type { CSSProperties, ReactNode } from "react";
import type { ColorToken, RadiusToken } from "./types.ts";
export { useWidth } from "./width.ts";

export type Space = 0 | 4 | 8 | 12 | 16 | 20 | 24 | 32;
interface Common { part?: string; children?: ReactNode }
interface Look { background?: ColorToken; color?: ColorToken; radius?: RadiusToken }
const css = (p: Look): CSSProperties => ({
  ...(p.background && { background: `var(--antt-${p.background})` }), ...(p.color && { color: `var(--antt-${p.color})` }),
  ...(p.radius && { borderRadius: `var(--antt-radius-${p.radius})` }), boxSizing: "border-box",
});

export function Row({ part, children, gap = 0, padding = 0, ...look }: Common & Look & { gap?: Space; padding?: Space }) {
  return <div data-part={part} style={{ ...css(look), display: "flex", alignItems: "center", gap, padding }}>{children}</div>;
}
export function Stack({ part, children, gap = 0, padding = 0, ...look }: Common & Look & { gap?: Space; padding?: Space }) {
  return <div data-part={part} style={{ ...css(look), display: "flex", flexDirection: "column", gap, padding, minWidth: 0 }}>{children}</div>;
}
/** `shrink` lets text give up width and wrap. Without it, text keeps one line. */
export function Text({ part, children, size = 16, strong, shrink, color = "text" }: Common & { size?: 14 | 16 | 20 | 28; strong?: boolean; shrink?: boolean; color?: ColorToken }) {
  return <span data-part={part} style={{ ...css({ color }), fontSize: size, lineHeight: 1.4, fontWeight: strong ? 600 : 400, ...(shrink ? { flex: "0 1 auto", minWidth: 0, overflowWrap: "anywhere" } : { flex: "none", whiteSpace: "nowrap" }) }}>{children}</span>;
}
export function Button({ part, children, onClick, disabled, background = "quiet", color = "onQuiet", radius = "md" }: Common & Look & { onClick?: () => void; disabled?: boolean }) {
  return <button type="button" data-part={part} disabled={disabled} onClick={onClick} style={{ ...css({ background, color, radius }), flex: "none", height: 48, padding: "0 20px", border: 0, font: "inherit", fontSize: 16, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>{children}</button>;
}
export function Sidebar({ part, children, width, ...look }: Common & Look & { width: 200 | 240 | 280 }) {
  return <aside data-part={part} style={{ ...css(look), flex: "none", width }}>{children}</aside>;
}
