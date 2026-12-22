import { ensures } from "anttscript";

const pair = (n: number) => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, "0");
export function hex(red: number, green: number, blue: number): string {
  ensures<string>({ isAColor: r => /^#[0-9a-f]{6}$/.test(r) });
  return `#${pair(red)}${pair(green)}${pair(blue)}`;
}
