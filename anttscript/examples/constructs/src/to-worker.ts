import { ensures } from "anttscript";
import type { Sendable } from "anttscript";

export interface Job { readonly rows: readonly string[]; readonly search: string }
/** What goes to a worker is copied, and a function can't be. */
export function post(job: Sendable<Job>, send: (message: Sendable<Job>) => void): number {
  ensures<number>({ all: n => n === job.rows.length });
  send(job);
  return job.rows.length;
}
