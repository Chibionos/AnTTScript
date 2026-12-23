// Loads a project's own code as its bundler would: short names for folders,
// packages with their browser or their server part, styles, pictures, and the
// parts of Next.js that only exist inside a Next.js build.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { builtinModules, createRequire } from "node:module";
import { basename, dirname, extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import ts from "ts-ast";
import { browserFile, recorderPath, workFolder } from "./paths.ts";
import { above, readConfig } from "./project.ts";
import { parse } from "./source.ts";

const from = JSON.stringify(browserFile("next"));
const next: Record<string, string> = {
  link: `export { Link as default, useLinkStatus } from ${from}`,
  navigation: `export { useRouter, usePathname, useSearchParams, useParams, useSelectedLayoutSegment, useSelectedLayoutSegments, useServerInsertedHTML, ReadonlyURLSearchParams, RedirectType, redirect, permanentRedirect, notFound, forbidden, unauthorized, unstable_rethrow, unstable_isUnrecognizedActionError } from ${from}`,
  router: `export { oldRouter as default, useOldRouter as useRouter, withRouter } from ${from}`,
  image: `export { Image as default, getImageProps } from ${from}`, "legacy/image": `export { Image as default } from ${from}`,
  dynamic: `export { dynamic as default } from ${from}`, form: `export { Form as default } from ${from}`,
  script: `export { Nothing as default } from ${from}; export const initScriptLoader = () => {}, handleClientScriptLoad = () => {}`, head: `export { Nothing as default } from ${from}`,
};
// Whatever font is asked for, it is a function that gives a class name. The names are looked up through the prototype.
const fonts = `const font = () => ({ className: "font", variable: "font-variable", style: { fontFamily: "font" } });
module.exports = Object.create(new Proxy(font, { get: (_t, k) => (k === "__esModule" ? undefined : font) })); module.exports.default = font;`;
const classes = `export default new Proxy({}, { get: (_t, k) => (typeof k === "string" && k !== "__esModule" ? k : undefined) });`;
const asset = /\.(svg|png|jpe?g|gif|webp|avif|ico|bmp|mp4|webm|mov|mp3|wav|ogg|woff2?|ttf|otf|eot|pdf)$/i, picture = /\.(svg|png|jpe?g|gif|webp|avif|ico|bmp)$/i;

/** The names that a file exports, read without running it. */
function exportsOf(file: string, text: string): string[] {
  const out = new Set<string>(), names = (n: ts.BindingName): string[] => (ts.isIdentifier(n) ? [n.text] : n.elements.flatMap(e => (ts.isBindingElement(e) ? names(e.name) : [])));
  for (const s of parse(file, text).statements) {
    const mods = ts.canHaveModifiers(s) ? (ts.getModifiers(s) ?? []).map(m => m.kind) : [];
    if (ts.isExportAssignment(s) || mods.includes(ts.SyntaxKind.DefaultKeyword)) out.add("default");
    else if (ts.isExportDeclaration(s) && !s.isTypeOnly && s.exportClause && ts.isNamedExports(s.exportClause)) for (const e of s.exportClause.elements) { if (!e.isTypeOnly) out.add(e.name.text); }
    else if (mods.includes(ts.SyntaxKind.ExportKeyword) && ts.isFunctionDeclaration(s) && s.name) out.add(s.name.text);
    else if (mods.includes(ts.SyntaxKind.ExportKeyword) && ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) for (const n of names(d.name)) out.add(n);
  }
  return [...out];
}
const directive = (text: string): string | null => /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["'](use \w+)["']/.exec(text)?.[1] ?? null;
const identifier = /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u;

/** Everything that a bundler for the web knows and esbuild alone doesn't. With `files`, styles and pictures stay the files that they are. */
export function webParts(project: string, files = false): esbuild.Plugin {
  let isNext: boolean | null = null;
  const usesNext = () => (isNext ??= (() => { try { createRequire(join(project, "x.js")).resolve("next/package.json"); return true; } catch { return false; } })());
  return { name: "antt-web", setup(b) {
    b.onResolve({ filter: /^next\// }, a => { const name = a.path.slice(5).replace(/\.js$/, ""); return name in next || /^font\/(google|local)$/.test(name) ? { path: name, namespace: "antt-next" } : null; });
    b.onLoad({ filter: /.*/, namespace: "antt-next" }, a => ({ contents: a.path.startsWith("font/") ? fonts : next[a.path]!, loader: "js", resolveDir: project }));
    b.onResolve({ filter: /^(server-only|client-only)$/ }, a => ({ path: a.path, namespace: "antt-empty" }));
    b.onLoad({ filter: /.*/, namespace: "antt-empty" }, () => ({ contents: "export {}", loader: "js" }));
    if (files) return;
    b.onResolve({ filter: /\.(css|scss|sass|less|styl)(\?.*)?$/ }, a => (a.kind === "entry-point" ? null : { path: a.path, namespace: "antt-style" }));
    b.onLoad({ filter: /.*/, namespace: "antt-style" }, () => ({ contents: classes, loader: "js" }));
    b.onResolve({ filter: /\?(url|raw|inline|react)$/ }, a => ({ path: a.path, namespace: "antt-asked", pluginData: a.resolveDir }));
    b.onLoad({ filter: /.*/, namespace: "antt-asked" }, a => { const [p, how] = a.path.split("?") as [string, string], f = join(String(a.pluginData), p); return { contents: how === "react" ? "export default () => null" : `export default ${JSON.stringify(how === "raw" && existsSync(f) ? readFileSync(f, "utf8") : `/${basename(p)}`)}`, loader: "js" }; });
    b.onLoad({ filter: asset }, a => { const src = `/${basename(a.path)}`; return { contents: `export default ${JSON.stringify(usesNext() && picture.test(a.path) ? { src, width: 100, height: 100, blurDataURL: "" } : src)}`, loader: "js" }; });
  } };
}
/** A file of server actions is only an address to call from here, so what it needs on the server is never loaded. */
export const actions = (project: string): esbuild.Plugin => ({ name: "antt-actions", setup(b) {
  b.onLoad({ filter: /\.[cm]?[jt]sx?$/, namespace: "file" }, a => {
    if (/[\\/]node_modules[\\/]/.test(a.path) || extname(a.path) === "") return null;
    const text = readFileSync(a.path, "utf8");
    if (directive(text) !== "use server") return null;
    return { contents: `import { action } from ${from};\n${exportsOf(a.path, text).map(n => (n === "default" ? `export default action("default");` : `export const ${n} = action(${JSON.stringify(n)});`)).join("\n")}`, loader: "js", resolveDir: project };
  });
} });

/** The settings that a bundler writes into the page. Only ones whose names say that they are public are read from the project's files. */
export function publicSettings(file: string): Record<string, string> {
  const found: Record<string, string> = {}, top = above(dirname(file), "package.json") ?? dirname(file);
  for (const name of [".env", ".env.development", ".env.local", ".env.development.local"]) {
    const at = join(top, name);
    if (existsSync(at)) for (const m of readFileSync(at, "utf8").matchAll(/^\s*(?:export\s+)?((?:NEXT_PUBLIC|VITE)_\w+)\s*=\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^#\n]*))/gm)) found[m[1]!] = (m[2] ?? m[3] ?? m[4] ?? "").trim();
  }
  const env = { ...found, ...readConfig(dirname(file)).config.env }, vite = Object.fromEntries(Object.entries(env).filter(([k]) => k.startsWith("VITE_")));
  return { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "import.meta.env": JSON.stringify({ MODE: "development", DEV: true, PROD: false, SSR: false, BASE_URL: "/", ...vite }) };
}

/** What stays a file when only the list of files matters. */
export const plainFiles: Record<string, esbuild.Loader> = Object.fromEntries("css scss sass less styl svg png jpg jpeg gif webp avif ico bmp mp4 webm mov mp3 wav ogg woff woff2 ttf otf eot pdf".split(" ").map(e => [`.${e}`, "empty"]));

export type Where = "page" | "server";
export interface Loaded { /** Runs the packages, once. `load` does it too. */ packages(): Promise<void>; load(): Promise<any>; done(): void }

/** A package that isn't there only matters to the code that runs it. */
const absent: Parameters<esbuild.PluginBuild["onLoad"]> = [{ filter: /.*/, namespace: "antt-missing" }, a => ({ contents: `throw new Error(${JSON.stringify(`"${a.path}" can't be found. Is it installed?`)}); module.exports = {};`, loader: "js" })];
const shared = /^(react|react-dom|scheduler)(\/|$)/, builtin = new Set(builtinModules.flatMap(m => [m, `node:${m}`]));
/**
 * Bundles a file for a page or for a server. The project's own code is fresh on
 * every load. Packages are bundled apart and loaded once, and React stays the
 * project's own copy.
 */
export async function bundleFor(file: string, where: Where, more: esbuild.Plugin[] = []): Promise<Loaded> {
  const dir = workFolder(file), project = dirname(file), ids = new Map<string, { id: number; spec: string }>();
  const common: esbuild.BuildOptions = {
    bundle: true, write: false, logLevel: "silent", platform: where === "server" ? "node" : "browser", target: "node22", jsx: "automatic", jsxDev: false, conditions: ["development"], legalComments: "none",
    define: { "process.env.NODE_ENV": '"development"', ...publicSettings(file) }, loader: { ".node": "empty", ".wasm": "binary" },
  };
  const own: esbuild.Plugin = { name: "antt-packages", setup(b) {
    b.onResolve({ filter: /^anttscript$/ }, () => ({ path: recorderPath }));
    b.onResolve({ filter: /^[^./]/ }, async a => {
      if (a.pluginData === own || a.kind === "entry-point" || /^[A-Za-z]:[\\/]/.test(a.path)) return null;
      if (builtin.has(a.path) || shared.test(a.path)) return { path: a.path, external: true };
      const r = await b.resolve(a.path, { resolveDir: a.resolveDir, importer: a.importer, kind: a.kind, pluginData: own });
      if (r.errors.length) return { path: a.path, namespace: "antt-missing" };
      if (r.namespace !== "file" || !/[\\/]node_modules[\\/]/.test(r.path) || asset.test(r.path)) return { path: r.path, namespace: r.namespace, external: r.external, pluginData: r.pluginData };
      if (!ids.has(r.path)) ids.set(r.path, { id: ids.size, spec: a.path });
      return { path: `./package-${ids.get(r.path)!.id}.mjs`, external: true };
    });
    b.onLoad(...absent);
  } };
  const web = webParts(project), built = await esbuild.build({ ...common, entryPoints: [file], format: "esm", outfile: join(dir, "run.mjs"), plugins: [...more, web, actions(project), own] });

  const failed = new Map<number, string>();
  let open = () => {};
  if (ids.size) {
    const inside: esbuild.Plugin = { name: "antt-inside", setup(b) {
      b.onResolve({ filter: /^anttscript$/ }, () => ({ path: recorderPath }));
      b.onResolve({ filter: /^[^./]/ }, async a => {
        if (a.pluginData === inside || a.kind === "entry-point") return null;
        if (builtin.has(a.path) || shared.test(a.path)) return { path: a.path, external: true };
        const r = await b.resolve(a.path, { resolveDir: a.resolveDir, importer: a.importer, kind: a.kind, pluginData: inside });
        return r.errors.length ? { path: a.path, namespace: "antt-missing" } : null;
      });
      b.onLoad(...absent);
    } };
    const all = [...ids], entry = (list: typeof all) => ({ contents: `module.exports = {\n${list.map(([p, { id }]) => `${id}: () => require(${JSON.stringify(p)})`).join(",\n")} };`, resolveDir: project, loader: "js" as const });
    const pack = (list: typeof all) => esbuild.build({ ...common, stdin: entry(list), format: "cjs", outfile: join(dir, "packages.cjs"), banner: { js: "const __antt_url = require('node:url').pathToFileURL(__filename).href;" }, define: { ...common.define, "import.meta.url": "__antt_url" }, plugins: [web, inside] });
    // One package that can't be bundled mustn't take the others with it. Node gets to try that one.
    let good = all, made: esbuild.BuildResult | null = null;
    try { made = await pack(all); } catch { good = []; for (const x of all) try { await pack([x]); good.push(x); } catch { /* Node tries it below. */ } if (good.length) made = await pack(good); }
    const put = (id: number, text: string) => writeFileSync(join(dir, `package-${id}.mjs`), text);
    if (made) writeFileSync(join(dir, "packages.cjs"), made.outputFiles![0]!.text);
    for (const [path, { id }] of all) if (!good.some(([p]) => p === path)) { const u = JSON.stringify(pathToFileURL(path).href); put(id, `export * from ${u}; import * as all from ${u}; export default all.default;`); }
    open = () => {
      const packages = good.length ? createRequire(join(dir, "x.js"))("./packages.cjs") : {};
      for (const [, { id, spec }] of good) {
        let v: any;
        try { v = packages[id](); } catch (e) { put(id, "export {}"); failed.set(id, `"${spec}" can't be loaded here: ${String((e as Error)?.message ?? e).split("\n")[0]}`); continue; }
        const names = v !== null && (typeof v === "object" || typeof v === "function") ? [...new Set([...Object.keys(v), ...(typeof v === "function" ? Object.getOwnPropertyNames(v) : [])])].filter(k => identifier.test(k) && !["default", "__esModule", "prototype", "length", "name", "arguments", "caller"].includes(k)) : [];
        put(id, `import { createRequire } from "node:module";\nconst v = createRequire(import.meta.url)("./packages.cjs")[${id}]();\nexport default ${v?.__esModule && "default" in v ? "v.default" : "v"};\n${names.map((k, i) => `const n${i} = v[${JSON.stringify(k)}]; export { n${i} as ${k} };`).join("\n")}`);
      }
    };
  }
  let n = 0, opened = false;
  const text = built.outputFiles![0]!.text;
  // Each package runs once before anything else, so that what it does on its first load isn't put on the component.
  const ready = async () => { if (opened) return; opened = true; open(); for (const { id } of ids.values()) try { await import(pathToFileURL(join(dir, `package-${id}.mjs`)).href); } catch { /* The code that needs it says so. */ } };
  return {
    packages: ready,
    // A fresh copy each time, so that what one keeps between runs can't reach another.
    async load() { await ready(); const at = join(dir, `run-${n++}.mjs`); writeFileSync(at, text);
      try { return await import(pathToFileURL(at).href); } catch (e) {
        // A package that failed has no names to give, and Node then only says which name is missing.
        const m = /package-(\d+)\.mjs['"] does not provide an export named ['"](.+?)['"]/.exec(String((e as Error)?.message)), id = m && Number(m[1]);
        throw m ? new Error(failed.get(id!) ?? `"${[...ids.values()].find(x => x.id === id)?.spec}" has no export named ${m[2]}. Is it another version?`) : e;
      }
    },
    done() { rmSync(dir, { recursive: true, force: true }); },
  };
}
