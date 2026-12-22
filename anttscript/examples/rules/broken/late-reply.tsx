import { useEffect, useState } from "react";

export function Results({ query, search }: { query: string; search: (q: string) => Promise<string[]> }) {
  const [found, setFound] = useState<string[]>([]);
  useEffect(() => {
    void search(query).then(r => setFound(r));
  }, [query, search]);
  return <ul>{found.map(f => <li key={f}>{f}</li>)}</ul>;
}
