import { ensures, requires } from "anttscript";

export interface Room { readonly menuTop: number; readonly menuHeight: number; readonly panelHeight: number; readonly windowHeight: number }

/** Where a menu inside a scrolling panel goes. "fits" means that nothing has to scroll. */
export function place(r: Room): "fits" | "scroll" {
  requires(0 <= r.menuTop && 0 <= r.menuHeight && 0 <= r.panelHeight && r.panelHeight <= r.windowHeight);
  ensures<"fits" | "scroll">({ allOfItShows: to => to !== "fits" || r.menuTop + r.menuHeight <= r.panelHeight });
  return r.windowHeight - r.menuTop >= r.menuHeight ? "fits" : "scroll";
}
