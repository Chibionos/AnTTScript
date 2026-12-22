import { useState } from "react";

export function Stepper({ onCount }: { onCount: (n: number) => void }) {
  const [n, setN] = useState(0);
  return <button type="button" onClick={() => setN(n => { onCount(n + 1); return n + 1; })}>{n}</button>;
}
