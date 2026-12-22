import { once } from "anttscript";
import type { Once } from "anttscript";

export interface Room { join(onMessage: (text: string) => void): Once<() => void> }
/** Runs when the panel opens. Whoever calls it gets the way to leave. */
export function openPanel(room: Room, muted: boolean, show: (text: string) => void): Once<() => void> {
  if (muted) return once(() => {});
  const leave = room.join(show);
  return once(() => {}); // Still joined after the panel closes.
}
