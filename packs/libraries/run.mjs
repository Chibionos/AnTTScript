// Holds a library's own components, in the version that a project has installed,
// to what they should always do.
//   node libraries/run.mjs radix|base-ui|headless [dialog select ...] [--in <project>] [--json]
//       [--pack <file>] for your own promises on the library's components
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import { answer, each, judge } from "../lib/one.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const libraries = { radix: { package: "radix-ui", ui: `import * as ui from "radix-ui"` }, "base-ui": { package: "@base-ui/react", ui: `import * as ui from "@base-ui/react"` }, headless: { package: "@headlessui/react", ui: `import * as ui from "@headlessui/react"` } };

if (!await answer()) {
  const opt = {}, names = [], argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) if (argv[i] === "--in" || argv[i] === "--pack") opt[argv[i].slice(2)] = argv[++i]; else if (argv[i].startsWith("--")) opt[argv[i].slice(2)] = true; else names.push(argv[i]);
  const which = names.shift(), lib = libraries[which], root = resolve(opt.in ?? ".");
  if (!lib) { console.error(`Say which library: ${Object.keys(libraries).join(" or ")}`); process.exit(2); }
  const source = opt.pack ? resolve(opt.pack) : join(here, `${which}.jsx`), at = join(root, ".antt"); mkdirSync(at, { recursive: true }); writeFileSync(join(at, ".gitignore"), "*\n");
  const work = mkdtempSync(join(at, `${which}-`)), code = join(work, "pack.mjs");
  writeFileSync(code, (await esbuild.build({ entryPoints: [source], bundle: true, write: false, format: "esm", platform: "node", packages: "external", jsx: "automatic", logLevel: "silent" })).outputFiles[0].text);
  const known = JSON.parse(readFileSync(join(here, "known.json"), "utf8"))[which] ?? {};
  const { pack } = await import(pathToFileURL(code).href), version = (() => { for (let at = root; ; at = dirname(at)) { try { return JSON.parse(readFileSync(join(at, "node_modules", lib.package, "package.json"), "utf8")).version; } catch { if (at === dirname(at)) return "unknown"; } } })();
  const jobs = Object.entries(pack).filter(([n]) => !names.length || names.includes(n)).map(([name, def]) => ({ name, def, job: { root, name, ui: lib.ui, work, source, minutes: 5, noHiding: !!def.except?.hidden } })), done = [], t0 = Date.now();
  await each(jobs, fileURLToPath(import.meta.url), (j, r, ms) => done.push({ name: j.name, ms, results: r.error ? [{ status: "not checked", why: r.error }] : judge(j.name, j.def, { edited: [] }, r).map(({ whose: _w, ...x }) => x.status === "broken" && known[x.id] ? { ...x, reported: known[x.id] } : x) }));
  rmSync(work, { recursive: true, force: true });
  done.sort((a, b) => a.name.localeCompare(b.name));
  const all = done.flatMap(d => d.results.map(r => ({ ...r, component: d.name }))), of = s => all.filter(r => r.status === s);
  if (opt.json) console.log(JSON.stringify({ version: 1, library: lib.package, installed: version, seconds: (Date.now() - t0) / 1000, components: done }));
  else console.log([`${lib.package} ${version}, ${done.length} components. ${of("kept").length} promises kept, ${of("broken").length} broken, ${of("not checked").length} not checked. ${Math.round((Date.now() - t0) / 1000)} seconds, in a simulated page, with no browser.`,
    ...of("broken").flatMap(r => ["", `${r.component}: ${r.says}`, `    ${r.acts.length ? `after ${r.acts.join(", ")}` : "as soon as it's drawn"}, from "${r.start}"${r.kind === "rule" ? `. ${r.why}` : ""}  (${r.id})`, ...(r.reported ? [`    its maintainers know: ${r.reported}`] : [])]), ...(of("not checked").length ? ["", "Not checked", ...of("not checked").map(r => `  ${r.component}: ${r.says ? `${r.says}. ` : ""}${r.why}`)] : [])].join("\n"));
  process.exitCode = of("broken").some(r => r.kind !== "choice") ? 1 : of("kept").length ? 0 : 2;
}
