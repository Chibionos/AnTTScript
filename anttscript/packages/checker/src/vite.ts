// Makes a broken promise fail an ordinary build, the way a type error does.
//   import { antt } from "anttscript-checker/vite";
//   export default defineConfig({ plugins: [react(), antt()] });
// It works in Vite, and in Rollup and Rolldown on their own.
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { quickCheckAside } from "./quick.ts";
import type { Mark, QuickOptions, QuickResult } from "./quick.ts";
import { strip } from "./source.ts";

export interface AnttPluginOptions {
  /** The folder to check. Default: Vite's root, or where the build runs. */
  root?: string;
  /** Say what is broken, and build anyway. */
  warnOnly?: boolean;
  /** Only the promises, without the built-in rules. */
  rules?: boolean;
  /** Take the promises out of the built code before the bundler sees it. Default true. */
  strip?: boolean;
}
type Said = { message: string; id?: string; loc?: { file: string; line: number; column: number }; frame?: string };
/** The parts of a Rollup plugin's `this` that are used here, so that no bundler has to be installed for the types. */
interface Context { error(e: Said): never; warn(e: Said | string): void }
interface Server { config: { root: string; logger: { error(m: string): void; info(m: string): void } }; ws: { send(m: unknown): void }; watcher: { on(event: "change" | "add" | "unlink", f: (file: string) => void): unknown } }
export interface AnttPlugin {
  name: string; enforce: "pre";
  configResolved(c: { root: string; command: string }): void;
  buildStart(this: Context): void;
  transform(this: Context, code: string, id: string): { code: string; map: null } | null;
  buildEnd(this: Context, error?: Error): Promise<void>;
  configureServer(s: Server): void;
}

const frame = (m: Mark): string => { try { const all = readFileSync(m.file, "utf8").split("\n"); return all.slice(Math.max(0, m.line - 3), m.line + 2).map((l, i) => { const n = Math.max(1, m.line - 2) + i; return `${n === m.line ? ">" : " "} ${String(n).padStart(4)} | ${l}`; }).join("\n"); } catch { return ""; } };
const said = (m: Mark): Said => ({ message: `${m.message}${m.rule ? ` [${m.rule}]` : ""}`, id: m.file, loc: { file: m.file, line: m.line, column: 0 }, frame: frame(m) });
export const listed = (marks: readonly Mark[], root: string): string => marks.map(m => `${relative(root, m.file)}:${m.line}  ${m.message}${m.rule ? ` [${m.rule}]` : ""}`).join("\n");

export function antt(options: AnttPluginOptions = {}): AnttPlugin {
  let root = options.root ?? process.cwd(), serving = false, running: Promise<QuickResult | Error> | null = null;
  const how: QuickOptions = options.rules === undefined ? {} : { rules: options.rules };
  // An error is kept until someone looks, so it can't end the process first.
  const start = (only?: string[]) => quickCheckAside(root, only ? { ...how, only } : how).catch((e: Error) => e);
  return {
    name: "antt", enforce: "pre",
    configResolved(c) { root = options.root ?? c.root; serving = c.command === "serve"; },
    buildStart() { if (!serving) running = start(); },
    transform(code, id) {
      const file = id.split("?")[0]!;
      if (serving || options.strip === false || !/\.[cm]?tsx?$/.test(file) || !/["']anttscript["']/.test(code)) return null;
      return { code: strip(file, code), map: null };
    },
    async buildEnd(error) {
      const r = await running;
      running = null;
      if (!r || error) return;
      if (r instanceof Error) return void this.error({ message: `antt couldn't run: ${r.message}` });
      if (!r.files) this.warn(`antt read no files in ${root}, so nothing was checked. Git may ignore them, or antt.config.json may exclude them`);
      const broken = r.marks.filter(m => m.kind === "broken"), open = r.marks.filter(m => m.kind !== "broken");
      if (open.length) this.warn(`antt: ${open.length} not checked, so this isn't a pass\n${listed(open, root)}`);
      if (!broken.length) return;
      const text = `antt: ${broken.length} broken\n${listed(broken, root)}`;
      if (options.warnOnly) this.warn(text); else this.error({ ...said(broken[0]!), message: text });
    },
    configureServer(s) {
      let waiting: ReturnType<typeof setTimeout> | null = null, busy = false, marks: Mark[] = [];
      const changed = new Set<string>();
      const tell = (r: QuickResult | Error, only?: string[]) => {
        if (r instanceof Error) return s.config.logger.error(`antt couldn't run: ${r.message}`);
        const had = marks.length;
        marks = [...(only ? marks.filter(m => !only.includes(m.file)) : []), ...r.marks.filter(m => m.kind === "broken")];
        if (!marks.length) { if (had) { s.config.logger.info("antt: nothing is broken now"); s.ws.send({ type: "update", updates: [] }); } return; }
        s.config.logger.error(`antt: ${marks.length} broken\n${listed(marks, root)}`);
        // A finding that was there before this edit is said once in the terminal. Only new trouble covers the page.
        const first = r.marks.find(m => m.kind === "broken");
        if (first) s.ws.send({ type: "error", err: { ...said(first), stack: "", plugin: "antt" } });
      };
      const go = async () => {
        if (busy) return;
        busy = true;
        while (changed.size) { const only = [...changed]; changed.clear(); tell(await start(only), only); }
        busy = false;
      };
      void start().then(r => tell(r));
      const note = (file: string) => { if (!/\.([cm]?[jt]sx?|css|scss|less)$/.test(file) || /[\\/]\.antt/.test(file)) return; changed.add(file); if (waiting) clearTimeout(waiting); waiting = setTimeout(() => void go(), 100); };
      s.watcher.on("change", note); s.watcher.on("add", note);
      s.watcher.on("unlink", f => { marks = marks.filter(m => m.file !== f); });
    },
  };
}
export default antt;
