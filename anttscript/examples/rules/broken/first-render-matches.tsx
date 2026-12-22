/** Next.js and others draw this on a server first. */
export function Hint() {
  const key = typeof window !== "undefined" && navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl";
  return <kbd>{key} K</kbd>;
}
