import { ensures } from "anttscript";

export type Page = { readonly kind: "loading" } | { readonly kind: "error"; readonly message: string } | { readonly kind: "ready"; readonly rows: number };
/** A page is in one state at a time, and each state has only its own fields. */
export function heading(p: Page): string {
  ensures<string>({ saysSomething: r => r.length > 0 });
  switch (p.kind) {
    case "loading": return "Loading";
    case "error": return `Something went wrong. ${p.message}`;
    case "ready": return `${p.rows} results`;
  }
}
