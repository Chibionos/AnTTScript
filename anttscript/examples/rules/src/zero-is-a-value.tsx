export function Toast({ text, seconds }: { text: string; seconds?: number }) {
  return <p style={{ animationDuration: `${seconds ?? 5}s` }}>{text}</p>;
}
