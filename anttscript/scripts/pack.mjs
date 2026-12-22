// Builds each package the way npm would get it: compiled JavaScript, type files,
// and a package.json that points at them. It never publishes anything, and every
// package stays "private" so that npm would refuse to.
//   node scripts/pack.mjs [folder for the .tgz files]
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tsc = join(root, "node_modules/typescript/bin/tsc");
/** In this order, since the later ones use the types of the first. */
export const packages = [
  { dir: "anttscript", include: ["src"], copy: { "src/antt.css": "dist/src/antt.css" } },
  { dir: "checker", include: ["src", "browser"], bin: true, copy: { skill: "skill" } },
  { dir: "screen", include: ["src"] },
];
const read = p => JSON.parse(readFileSync(p, "utf8")), versions = Object.fromEntries(packages.map(p => { const m = read(join(root, "packages", p.dir, "package.json")); return [m.name, m.version]; }));
const js = p => p.replace(/^\.\/src\//, "./dist/src/").replace(/\.tsx?$/, ".js"), types = p => js(p).replace(/\.js$/, ".d.ts");
const entry = e => {
  if (typeof e === "string") return /\.tsx?$/.test(e) ? { types: types(e), default: js(e) } : js(e);
  return { types: types(e.default), ...Object.fromEntries(Object.entries(e).map(([k, v]) => [k, js(v)])) };
};

export function build(p) {
  const from = join(root, "packages", p.dir), to = join(from, "dist-package"), lib = join(root, "packages/anttscript/dist-package/dist/src");
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  const config = join(from, "tsconfig.pack.json");
  writeFileSync(config, JSON.stringify({
    extends: "../../tsconfig.json", include: p.include, exclude: [],
    compilerOptions: { noEmit: false, declaration: true, outDir: "dist-package/dist", rootDir: ".", target: "ES2023", rewriteRelativeImportExtensions: true, ...(p.dir === "anttscript" ? {} : { paths: { anttscript: [`${lib}/index.d.ts`], "anttscript/*": [`${lib}/*.d.ts`] } }) },
  }));
  try { execFileSync(process.execPath, [tsc, "-p", config], { stdio: "inherit" }); } finally { rmSync(config); }
  for (const [a, b] of Object.entries(p.copy ?? {})) cpSync(join(from, a), join(to, b), { recursive: true });
  const m = read(join(from, "package.json"));
  if (p.bin) {
    mkdirSync(join(to, "bin"));
    for (const file of Object.values(m.bin)) writeFileSync(join(to, file), readFileSync(join(from, file), "utf8").replace(/\.\.\/src\/(\w+)\.ts/, "../dist/src/$1.js"), { mode: 0o755 });
  }
  const own = deps => deps && Object.fromEntries(Object.entries(deps).map(([k, v]) => [k, versions[k] ?? v]));
  writeFileSync(join(to, "package.json"), JSON.stringify({
    name: m.name, version: m.version, private: true, description: m.description, license: "Apache-2.0", type: "module",
    ...(m.bin ? { bin: m.bin } : {}), exports: Object.fromEntries([...Object.entries(m.exports).map(([k, v]) => [k, entry(v)]), ["./package.json", "./package.json"]]),
    types: types(typeof m.exports["."] === "string" ? m.exports["."] : m.exports["."].default),
    files: ["dist", ...(p.bin ? ["bin", "skill"] : []), "LICENSE", "NOTICE"], sideEffects: m.sideEffects ?? false, engines: { node: ">=22.18" },
    ...(m.dependencies ? { dependencies: own(m.dependencies) } : {}), ...(m.peerDependencies ? { peerDependencies: m.peerDependencies, peerDependenciesMeta: m.peerDependenciesMeta } : {}),
  }, null, 2) + "\n");
  cpSync(join(from, "README.md"), join(to, "README.md"));
  for (const f of ["LICENSE", "NOTICE"]) if (existsSync(join(root, f))) cpSync(join(root, f), join(to, f));
  return to;
}
export function pack(out) {
  mkdirSync(out, { recursive: true });
  return Object.fromEntries(packages.map(p => {
    const dir = build(p), [made] = JSON.parse(execFileSync("npm", ["pack", "--json", "--pack-destination", out], { cwd: dir, encoding: "utf8" }));
    return [made.name, { file: join(out, made.filename), size: made.size, files: made.files.map(f => f.path) }];
  }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const [name, p] of Object.entries(pack(resolve(process.argv[2] ?? join(root, ".antt/packages"))))) console.log(`${name}  ${Math.round(p.size / 1024)} KB  ${p.files.length} files  ${p.file}`);
