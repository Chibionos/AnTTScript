export function Zoom({ onZoom }: { onZoom: (by: number) => void }) {
  return <div onWheel={e => { e.preventDefault(); onZoom(e.deltaY); }}>Map</div>;
}
