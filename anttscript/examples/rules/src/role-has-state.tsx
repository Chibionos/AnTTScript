export function Toggle({ on, flip }: { on: boolean; flip: () => void }) {
  return <button type="button" role="switch" aria-checked={on} onClick={flip}>Dark mode</button>;
}
