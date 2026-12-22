import { useEffect, useRef } from "react";

/** Saves each change, but not the value it starts with. */
export function useSaved(value: string, save: (value: string) => void): void {
  const isFirst = useRef(true);
  useEffect(() => { if (!isFirst.current) save(value); }, [value, save]);
  useEffect(() => { isFirst.current = false; return () => { isFirst.current = true; }; }, []);
}
