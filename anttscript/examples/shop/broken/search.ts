// A slow reply to an old search lands on top of the new one.
import { keeps } from "anttscript";

export type View =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "ready"; readonly from: string; readonly results: readonly string[] };
export type Msg =
  | { readonly kind: "typed"; readonly query: string }
  | { readonly kind: "arrived"; readonly from: string; readonly results: readonly string[] };
export interface Search { readonly query: string; readonly view: View }
keeps<Search>({
  fresh: s => s.view.kind !== "ready" || s.view.from === s.query,
});

export const initialSearch: Search = { query: "", view: { kind: "loading" } };
export function update(s: Search, m: Msg): Search {
  switch (m.kind) {
    case "typed": return m.query === s.query ? s : { query: m.query, view: { kind: "loading" } };
    case "arrived": return { ...s, view: { kind: "ready", from: m.from, results: m.results } };
  }
}
