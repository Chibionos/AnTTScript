import { useEffect, useRef } from "react";

export function Zoom({ onZoom }: { onZoom: (by: number) => void }) {
  const map = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = map.current!, zoom = (e: WheelEvent) => { e.preventDefault(); onZoom(e.deltaY); };
    el.addEventListener("wheel", zoom, { passive: false });
    return () => el.removeEventListener("wheel", zoom);
  }, [onZoom]);
  return <div ref={map}>Map</div>;
}
