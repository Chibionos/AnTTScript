export function Choice({ name, off, pick }: { name: string; off: boolean; pick: () => void }) {
  return <div role="option" data-disabled={off} aria-disabled={off} onClick={() => { if (!off) pick(); }}>{name}</div>;
}
