import { calls } from "anttscript";

/** Turns the spinner on, and off again when the block that holds it ends. */
const spinner = (set: (on: boolean) => void): Disposable => { set(true); return { [Symbol.dispose]: () => set(false) }; };

export async function upload(file: string, send: (file: string) => Promise<boolean>, set: (on: boolean) => void): Promise<boolean> {
  calls({ end: { spinnerOff: log => log.findLast(c => c.name === "set")?.args[0] === false } });
  using busy = spinner(set);
  return await send(file);
}
