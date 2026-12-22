import { effects } from "anttscript";

/** An option's attributes. The server and the browser have to give the same ones at first. */
export function option(selected: boolean, appleDevice: boolean): { role: string; "aria-selected": boolean | undefined } {
  effects({});
  return { role: "option", "aria-selected": appleDevice ? undefined : selected };
}
/** Runs after the first render, when the page is already in the browser. */
export function mounted(set: (appleDevice: boolean) => void): void {
  effects({ now: ["page"] });
  if (/Mac|iPhone|iPad/.test(navigator.platform)) set(true);
}
