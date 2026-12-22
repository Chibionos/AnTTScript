export function Scores({ scores }: { scores: number[] }) {
  return <ol>{scores.toSorted((a, b) => b - a).map((s, i) => <li key={i}>{s}</li>)}</ol>;
}
