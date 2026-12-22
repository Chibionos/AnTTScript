import { effects } from "anttscript";

const isAppleDevice = (): boolean => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** An option's attributes. The server and the browser have to give the same ones at first. */
export function option(selected: boolean): { role: string; "aria-selected": boolean | undefined } {
  effects({});
  return { role: "option", "aria-selected": isAppleDevice() ? undefined : selected };
}
