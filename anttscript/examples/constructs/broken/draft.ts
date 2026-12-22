import { ensures, lend } from "anttscript";

export interface Settings { readonly name: string; readonly tags: readonly string[] }
type Draft = { name: string; tags: string[] };

let last: string[] = [];
export const undoTags = (): readonly string[] => last;
export function addTag(s: Settings, tag: string): Settings {
  ensures<Settings>({ added: r => r.tags.at(-1) === tag, sameName: r => r.name === s.name });
  const copy: Draft = { name: s.name, tags: [...s.tags] };
  lend(copy, draft => { last = draft.tags; draft.tags.push(tag); }); // The next edit changes "last" too.
  return copy;
}
