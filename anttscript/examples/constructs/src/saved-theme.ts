import { total } from "anttscript";

/** Reads what an older version, or a browser extension, may have left behind. */
export function savedTheme(stored: string | null): "light" | "dark" {
  total();
  try {
    return stored !== null && JSON.parse(stored) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}
