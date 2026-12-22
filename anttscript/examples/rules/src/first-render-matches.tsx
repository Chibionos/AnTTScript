import { useEffect, useState } from "react";

/** Next.js and others draw this on a server first. */
export function Hint() {
  const [key, setKey] = useState("Ctrl");
  useEffect(() => { if (navigator.platform.startsWith("Mac")) setKey("⌘"); }, []);
  return <kbd>{key} K</kbd>;
}
