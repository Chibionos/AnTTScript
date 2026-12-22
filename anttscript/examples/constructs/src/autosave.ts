import { calls, canceled } from "anttscript";

/** Saves a note, then says so. Closing the note cancels it. */
export async function autosave(text: string, signal: AbortSignal, send: (text: string) => Promise<boolean>, show: (message: string) => void): Promise<void> {
  calls({ always: { sendsOnce: log => log.filter(c => c.name === "send").length <= 1 } });
  canceled({ quiet: later => later.length === 0 });
  let ok = false;
  try { ok = await send(text); } catch { ok = false; }
  if (signal.aborted) return;
  show(ok ? "Saved" : "Not saved");
}
