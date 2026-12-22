// The design system the host owns. A screen names tokens and never raw values.
export const themes = {
  light: {
    surface: "#ffffff", panel: "#eef1f8", text: "#12162a", muted: "#565d75", faint: "#c3c8d6",
    primary: "#1f3fd6", onPrimary: "#ffffff", danger: "#b3261e", onDanger: "#ffffff",
    quiet: "#dfe4f2", onQuiet: "#12162a",
  },
  dark: {
    surface: "#12162a", panel: "#1e2440", text: "#eef1fb", muted: "#aab1cb", faint: "#3a4163",
    primary: "#9db0ff", onPrimary: "#0b1030", danger: "#ff9d94", onDanger: "#3b0703",
    quiet: "#2c345a", onQuiet: "#eef1fb",
  },
} as const;

export type Theme = keyof typeof themes;
export type Color = keyof typeof themes.light;
export const colors = Object.keys(themes.light) as Color[];
export const themeNames = Object.keys(themes) as Theme[];

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG contrast ratio, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
