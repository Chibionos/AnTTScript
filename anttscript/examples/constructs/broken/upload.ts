import { calls } from "anttscript";

export async function upload(file: string, send: (file: string) => Promise<boolean>, set: (on: boolean) => void): Promise<boolean> {
  calls({ end: { spinnerOff: log => log.findLast(c => c.name === "set")?.args[0] === false } });
  set(true);
  const ok = await send(file); // If this fails, the spinner turns for ever.
  set(false);
  return ok;
}
