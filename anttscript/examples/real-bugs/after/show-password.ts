import { ensures } from "anttscript";

export interface Tag { readonly tag: "input" | "button"; readonly id: string | undefined; readonly controls?: string }

/** A password box and the button that shows what is in it. */
export function passwordField(id: "password" | "pin"): readonly Tag[] {
  ensures<readonly Tag[]>({
    eachIdOnce: r => { const ids = r.map(t => t.id).filter(i => i !== undefined); return new Set(ids).size === ids.length; },
  });
  return [{ tag: "input", id }, { tag: "button", id: undefined, controls: id }];
}
