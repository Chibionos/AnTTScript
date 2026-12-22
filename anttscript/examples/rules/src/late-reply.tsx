import { useEffect, useState } from "react";

export function Results({ query, search }: { query: string; search: (q: string) => Promise<string[]> }) {
  const [found, setFound] = useState<string[]>([]);
  useEffect(() => {
    let ignore = false;
    void search(query).then(r => { if (!ignore) setFound(r); });
    return () => { ignore = true; };
  }, [query, search]);
  return <ul>{found.map(f => <li key={f}>{f}</li>)}</ul>;
}
