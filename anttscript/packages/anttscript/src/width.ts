import { useSyncExternalStore } from "react";

const subscribe = (changed: () => void) => { window.addEventListener("resize", changed); return () => window.removeEventListener("resize", changed); };
/** The width of the window. The server has no window, so it assumes a phone. */
export const useWidth = (): number => useSyncExternalStore(subscribe, () => window.innerWidth, () => 320);
