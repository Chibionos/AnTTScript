/* eslint-disable */
// @ts-nocheck
// Built from packs/shadcn/run.mjs in github.com/Chibionos/AnTTScript. Apache License 2.0.
// Change it there, not here.

// shadcn/run.mjs
import { existsSync as existsSync3, mkdirSync as mkdirSync3, mkdtempSync as mkdtempSync2, readFileSync as readFileSync4, rmSync as rmSync2, writeFileSync as writeFileSync3 } from "node:fs";
import { basename as basename3, dirname as dirname5, join as join6, relative, resolve as resolve3 } from "node:path";
import { fileURLToPath as fileURLToPath2, pathToFileURL as pathToFileURL2 } from "node:url";
import * as esbuild2 from "esbuild";

// lib/one.mjs
import { fork } from "node:child_process";
import { mkdirSync as mkdirSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { createRequire as createRequire3 } from "node:module";
import { availableParallelism } from "node:os";
import { join as join5 } from "node:path";

// anttscript/packages/checker/src/life.ts
import { runInNewContext } from "node:vm";
import { readFileSync as readFileSync3 } from "node:fs";
import { createRequire as createRequire2 } from "node:module";
import { basename as basename2, dirname as dirname4, join as join4 } from "node:path";
import ts4 from "ts-ast";

// anttscript/packages/checker/src/load.ts
import { existsSync as existsSync2, readFileSync as readFileSync2, rmSync, writeFileSync } from "node:fs";
import { builtinModules, createRequire } from "node:module";
import { basename, dirname as dirname3, extname, join as join3 } from "node:path";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import ts3 from "ts-ast";

// anttscript/packages/checker/src/paths.ts
import { mkdirSync, mkdtempSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
function workFolder(file) {
  const at = join(dirname(resolve(file)), "run");
  mkdirSync(at, { recursive: true });
  return mkdtempSync(join(at, "r-"));
}
var recorderPath = join(dirname(fileURLToPath(import.meta.url)), "stand-ins.mjs");
var browserFile = () => recorderPath;

// anttscript/packages/checker/src/project.ts
import { existsSync, readFileSync } from "node:fs";
import { dirname as dirname2, join as join2, resolve as resolve2 } from "node:path";
function above(dir, name) {
  for (let d = resolve2(dir); ; d = dirname2(d)) {
    if (existsSync(join2(d, name))) return d;
    if (dirname2(d) === d) return null;
  }
}
function readConfig(dir) {
  const at = above(dir, "antt.config.json");
  return { config: at ? JSON.parse(readFileSync(join2(at, "antt.config.json"), "utf8")) : {} };
}

// anttscript/packages/checker/src/source.ts
import ts2 from "ts-ast";

// anttscript/packages/checker/src/cover.ts
import ts from "ts-ast";
var constant = (n) => {
  if (!n) return true;
  if (ts.isParenthesizedExpression(n)) return constant(n.expression);
  if (ts.isBlock(n)) return n.statements.length === 0 || n.statements.length === 1 && constant(n.statements[0]);
  if (ts.isReturnStatement(n)) return constant(n.expression);
  return n.kind === ts.SyntaxKind.TrueKeyword || n.kind === ts.SyntaxKind.FalseKeyword || n.kind === ts.SyntaxKind.ContinueStatement || n.kind === ts.SyntaxKind.BreakStatement;
};
var leaves = (n) => ts.isBlock(n) ? n.statements.some(leaves) : ts.isReturnStatement(n) || ts.isContinueStatement(n) || ts.isBreakStatement(n);
function regionsOf(sf) {
  const names = imported(sf), out = [];
  let at;
  const mark = (n, how, always = false) => {
    if (!always && constant(n)) return;
    const from2 = n.getStart(sf), text = n.getText(sf).replace(/\s+/g, " ");
    out.push({ ...at, id: `${sf.fileName}#${out.length}`, line: lineOf(sf, n), text: text.length > 90 ? `${text.slice(0, 90)}…` : text, how, from: from2, to: n.getEnd() });
  };
  const inside = (n, top = false) => {
    if (ts.isBinaryExpression(n) && (n.operatorToken.kind === ts.SyntaxKind.BarBarToken || n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)) mark(n.right, "value");
    else if (ts.isConditionalExpression(n)) {
      mark(n.whenTrue, "value");
      mark(n.whenFalse, "value");
    } else if (ts.isFunctionLike(n) && !top && "body" in n && n.body) mark(n.body, ts.isBlock(n.body) ? "body" : "value");
    else if (ts.isIfStatement(n)) {
      mark(n.thenStatement, "body");
      if (n.elseStatement) mark(n.elseStatement, "body");
    } else if (ts.isIterationStatement(n, false)) mark(n.statement, "body");
    else if (ts.isBlock(n)) {
      for (const [i, s] of n.statements.entries()) if (i && ts.isIfStatement(n.statements[i - 1]) && leaves(n.statements[i - 1].thenStatement)) mark(s, "after");
    }
    ts.forEachChild(n, (c) => inside(c));
  };
  const rule = (kind, owner, name, how) => {
    if (!how) return;
    at = { kind, owner, rule: name };
    inside(how, true);
  };
  const rules = (kind, owner, o, word = "") => {
    if (!o || !ts.isObjectLiteralExpression(o)) return;
    for (const p of o.properties) if (ts.isPropertyAssignment(p)) rule(kind, owner, nameOf(p.name) + word, p.initializer);
    else if (ts.isMethodDeclaration(p)) rule(kind, owner, nameOf(p.name) + word, p);
  };
  const nameOf = (n) => ts.isStringLiteralLike(n) ? n.text : n.getText(sf);
  const prop = (o, name) => o && ts.isObjectLiteralExpression(o) ? o.properties.find((p) => ts.isPropertyAssignment(p) && nameOf(p.name) === name)?.initializer : void 0;
  const visit = (n) => {
    const p = ts.isExpressionStatement(n) ? promiseCall(n, names) : null, f = enclosing(n), home = f ? functionName(f) : "?";
    if (p) {
      const [a, b] = p.call.arguments;
      if (p.name === "ensures") rules("ensures", home, a);
      else if (p.name === "keeps") rules("keeps", p.call.typeArguments?.[0]?.getText(sf) ?? "?", a);
      else if (p.name === "canceled") rules("canceled", home, a, " once canceled");
      else if (p.name === "calls") {
        rules("calls", home, prop(a, "always"));
        rules("calls", home, prop(a, "end"));
      } else if (p.name === "law") rule("law", "law", a && ts.isStringLiteralLike(a) ? a.text : "law", b);
      else if (p.name === "claim" && b) {
        at = { kind: "claim", owner: home, rule: a && ts.isStringLiteralLike(a) ? a.text : "claim" };
        mark(b, "value", true);
        inside(b);
      }
    }
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && names.get(n.expression.text) === "contract") {
      const c = n.arguments[1], life = prop(c, "life");
      rules("contract", "life", prop(life, "keeps"));
      rules("contract", "life", prop(life, "calls"));
      rules("contract", "layout", prop(prop(c, "layout"), "promises"));
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
function marksFor(sf) {
  return regionsOf(sf).flatMap((r) => {
    const say2 = `globalThis.__antt_ran?.add(${JSON.stringify(r.id)})`;
    return r.how === "value" ? [{ at: r.from, text: `(${say2}, (` }, { at: r.to, text: "))" }] : r.how === "body" ? [{ at: r.from, text: `{ ${say2}; ` }, { at: r.to, text: " }" }] : [{ at: r.from, text: `${say2}; ` }];
  });
}
var neverRan = (all, ran) => all.filter((r) => !ran.has(r.id));
var sayUnmet = (r) => `${r.kind === "claim" ? "nothing that was tried gets as far as this claim" : `nothing that was tried reaches \`${r.text}\`, on line ${r.line}`}. Either the case never came up, or the rule doesn't need that part`;

// anttscript/packages/checker/src/source.ts
var promiseNames = ["requires", "ensures", "keeps", "law", "ghost", "policy", "contract", "total", "throwsOnlyIf", "decreases", "claim", "assume", "exact", "effects", "calls", "canceled", "order", "equality", "guard"];
var erased = new Set(promiseNames.filter((n) => !["requires", "ghost", "contract"].includes(n)));
var lineOf = (sf, node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
var parse = (file, text) => ts2.createSourceFile(file, text, ts2.ScriptTarget.Latest, true, file.endsWith("x") ? ts2.ScriptKind.TSX : ts2.ScriptKind.TS);
function imported(sf) {
  const out = /* @__PURE__ */ new Map();
  for (const s of sf.statements) if (ts2.isImportDeclaration(s) && ts2.isStringLiteral(s.moduleSpecifier) && s.moduleSpecifier.text === "anttscript") {
    const b = s.importClause?.namedBindings;
    if (b && ts2.isNamedImports(b)) for (const e of b.elements) out.set(e.name.text, (e.propertyName ?? e.name).text);
  }
  return out;
}
function promiseCall(node, names) {
  const e = ts2.isExpressionStatement(node) ? node.expression : node;
  if (!ts2.isCallExpression(e) || !ts2.isIdentifier(e.expression)) return null;
  const name = names.get(e.expression.text);
  return name ? { name, call: e } : null;
}
var functionName = (f) => {
  if ((ts2.isFunctionDeclaration(f) || ts2.isFunctionExpression(f) || ts2.isMethodDeclaration(f)) && f.name) return f.name.getText();
  if (f.parent && ts2.isVariableDeclaration(f.parent) && ts2.isIdentifier(f.parent.name)) return f.parent.name.text;
  return "(anonymous)";
};
var enclosing = (n) => {
  for (let p = n.parent; p; p = p.parent) if (ts2.isFunctionDeclaration(p) || ts2.isFunctionExpression(p) || ts2.isArrowFunction(p) || ts2.isMethodDeclaration(p)) return p;
  return null;
};
function apply(text, edits) {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.from - a.from || b.to - a.to)) out = out.slice(0, e.from) + e.text + out.slice(e.to);
  return out;
}
function withMarks(file, text) {
  return apply(text, marksFor(parse(file, text)).map((m) => ({ from: m.at, to: m.at, text: m.text })));
}

// anttscript/packages/checker/src/load.ts
var from = JSON.stringify(browserFile("next"));
var next = {
  link: `export { Link as default, useLinkStatus } from ${from}`,
  navigation: `export { useRouter, usePathname, useSearchParams, useParams, useSelectedLayoutSegment, useSelectedLayoutSegments, useServerInsertedHTML, ReadonlyURLSearchParams, RedirectType, redirect, permanentRedirect, notFound, forbidden, unauthorized, unstable_rethrow, unstable_isUnrecognizedActionError } from ${from}`,
  router: `export { oldRouter as default, useOldRouter as useRouter, withRouter } from ${from}`,
  image: `export { Image as default, getImageProps } from ${from}`,
  "legacy/image": `export { Image as default } from ${from}`,
  dynamic: `export { dynamic as default } from ${from}`,
  form: `export { Form as default } from ${from}`,
  script: `export { Nothing as default } from ${from}; export const initScriptLoader = () => {}, handleClientScriptLoad = () => {}`,
  head: `export { Nothing as default } from ${from}`
};
var fonts = `const font = () => ({ className: "font", variable: "font-variable", style: { fontFamily: "font" } });
module.exports = Object.create(new Proxy(font, { get: (_t, k) => (k === "__esModule" ? undefined : font) })); module.exports.default = font;`;
var classes = `export default new Proxy({}, { get: (_t, k) => (typeof k === "string" && k !== "__esModule" ? k : undefined) });`;
var asset = /\.(svg|png|jpe?g|gif|webp|avif|ico|bmp|mp4|webm|mov|mp3|wav|ogg|woff2?|ttf|otf|eot|pdf)$/i;
var picture = /\.(svg|png|jpe?g|gif|webp|avif|ico|bmp)$/i;
function exportsOf(file, text) {
  const out = /* @__PURE__ */ new Set(), names = (n) => ts3.isIdentifier(n) ? [n.text] : n.elements.flatMap((e) => ts3.isBindingElement(e) ? names(e.name) : []);
  for (const s of parse(file, text).statements) {
    const mods = ts3.canHaveModifiers(s) ? (ts3.getModifiers(s) ?? []).map((m) => m.kind) : [];
    if (ts3.isExportAssignment(s) || mods.includes(ts3.SyntaxKind.DefaultKeyword)) out.add("default");
    else if (ts3.isExportDeclaration(s) && !s.isTypeOnly && s.exportClause && ts3.isNamedExports(s.exportClause)) for (const e of s.exportClause.elements) {
      if (!e.isTypeOnly) out.add(e.name.text);
    }
    else if (mods.includes(ts3.SyntaxKind.ExportKeyword) && ts3.isFunctionDeclaration(s) && s.name) out.add(s.name.text);
    else if (mods.includes(ts3.SyntaxKind.ExportKeyword) && ts3.isVariableStatement(s)) for (const d of s.declarationList.declarations) for (const n of names(d.name)) out.add(n);
  }
  return [...out];
}
var directive = (text) => /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["'](use \w+)["']/.exec(text)?.[1] ?? null;
var identifier = /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u;
function webParts(project, files = false) {
  let isNext = null;
  const usesNext = () => isNext ??= (() => {
    try {
      createRequire(join3(project, "x.js")).resolve("next/package.json");
      return true;
    } catch {
      return false;
    }
  })();
  return { name: "antt-web", setup(b) {
    b.onResolve({ filter: /^next\// }, (a) => {
      const name = a.path.slice(5).replace(/\.js$/, "");
      return name in next || /^font\/(google|local)$/.test(name) ? { path: name, namespace: "antt-next" } : null;
    });
    b.onLoad({ filter: /.*/, namespace: "antt-next" }, (a) => ({ contents: a.path.startsWith("font/") ? fonts : next[a.path], loader: "js", resolveDir: project }));
    b.onResolve({ filter: /^(server-only|client-only)$/ }, (a) => ({ path: a.path, namespace: "antt-empty" }));
    b.onLoad({ filter: /.*/, namespace: "antt-empty" }, () => ({ contents: "export {}", loader: "js" }));
    if (files) return;
    b.onResolve({ filter: /\.(css|scss|sass|less|styl)(\?.*)?$/ }, (a) => a.kind === "entry-point" ? null : { path: a.path, namespace: "antt-style" });
    b.onLoad({ filter: /.*/, namespace: "antt-style" }, () => ({ contents: classes, loader: "js" }));
    b.onResolve({ filter: /\?(url|raw|inline|react)$/ }, (a) => ({ path: a.path, namespace: "antt-asked", pluginData: a.resolveDir }));
    b.onLoad({ filter: /.*/, namespace: "antt-asked" }, (a) => {
      const [p, how] = a.path.split("?"), f = join3(String(a.pluginData), p);
      return { contents: how === "react" ? "export default () => null" : `export default ${JSON.stringify(how === "raw" && existsSync2(f) ? readFileSync2(f, "utf8") : `/${basename(p)}`)}`, loader: "js" };
    });
    b.onLoad({ filter: asset }, (a) => {
      const src = `/${basename(a.path)}`;
      return { contents: `export default ${JSON.stringify(usesNext() && picture.test(a.path) ? { src, width: 100, height: 100, blurDataURL: "" } : src)}`, loader: "js" };
    });
  } };
}
var actions = (project) => ({ name: "antt-actions", setup(b) {
  b.onLoad({ filter: /\.[cm]?[jt]sx?$/, namespace: "file" }, (a) => {
    if (/[\\/]node_modules[\\/]/.test(a.path) || extname(a.path) === "") return null;
    const text = readFileSync2(a.path, "utf8");
    if (directive(text) !== "use server") return null;
    return { contents: `import { action } from ${from};
${exportsOf(a.path, text).map((n) => n === "default" ? `export default action("default");` : `export const ${n} = action(${JSON.stringify(n)});`).join("\n")}`, loader: "js", resolveDir: project };
  });
} });
function publicSettings(file) {
  const found = {}, top = above(dirname3(file), "package.json") ?? dirname3(file);
  for (const name of [".env", ".env.development", ".env.local", ".env.development.local"]) {
    const at = join3(top, name);
    if (existsSync2(at)) for (const m of readFileSync2(at, "utf8").matchAll(/^\s*(?:export\s+)?((?:NEXT_PUBLIC|VITE)_\w+)\s*=\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^#\n]*))/gm)) found[m[1]] = (m[2] ?? m[3] ?? m[4] ?? "").trim();
  }
  const env = { ...found, ...readConfig(dirname3(file)).config.env }, vite = Object.fromEntries(Object.entries(env).filter(([k]) => k.startsWith("VITE_")));
  return { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "import.meta.env": JSON.stringify({ MODE: "development", DEV: true, PROD: false, SSR: false, BASE_URL: "/", ...vite }) };
}
var plainFiles = Object.fromEntries("css scss sass less styl svg png jpg jpeg gif webp avif ico bmp mp4 webm mov mp3 wav ogg woff woff2 ttf otf eot pdf".split(" ").map((e) => [`.${e}`, "empty"]));
var absent = [{ filter: /.*/, namespace: "antt-missing" }, (a) => ({ contents: `throw new Error(${JSON.stringify(`"${a.path}" can't be found. Is it installed?`)}); module.exports = {};`, loader: "js" })];
var shared = /^(react|react-dom|scheduler)(\/|$)/;
var builtin = new Set(builtinModules.flatMap((m) => [m, `node:${m}`]));
async function bundleFor(file, where, more = []) {
  const dir = workFolder(file), project = dirname3(file), ids = /* @__PURE__ */ new Map();
  const common = {
    bundle: true,
    write: false,
    logLevel: "silent",
    platform: where === "server" ? "node" : "browser",
    target: "node22",
    jsx: "automatic",
    jsxDev: false,
    conditions: ["development"],
    legalComments: "none",
    define: { "process.env.NODE_ENV": '"development"', ...publicSettings(file) },
    loader: { ".node": "empty", ".wasm": "binary" }
  };
  const own = { name: "antt-packages", setup(b) {
    b.onResolve({ filter: /^anttscript$/ }, () => ({ path: recorderPath }));
    b.onResolve({ filter: /^[^./]/ }, async (a) => {
      if (a.pluginData === own || a.kind === "entry-point" || /^[A-Za-z]:[\\/]/.test(a.path)) return null;
      if (builtin.has(a.path) || shared.test(a.path)) return { path: a.path, external: true };
      const r = await b.resolve(a.path, { resolveDir: a.resolveDir, importer: a.importer, kind: a.kind, pluginData: own });
      if (r.errors.length) return { path: a.path, namespace: "antt-missing" };
      if (r.namespace !== "file" || !/[\\/]node_modules[\\/]/.test(r.path) || asset.test(r.path)) return { path: r.path, namespace: r.namespace, external: r.external, pluginData: r.pluginData };
      if (!ids.has(r.path)) ids.set(r.path, { id: ids.size, spec: a.path });
      return { path: `./package-${ids.get(r.path).id}.mjs`, external: true };
    });
    b.onLoad(...absent);
  } };
  const web = webParts(project), built = await esbuild.build({ ...common, entryPoints: [file], format: "esm", outfile: join3(dir, "run.mjs"), plugins: [...more, web, actions(project), own] });
  const failed = /* @__PURE__ */ new Map();
  let open = () => {
  };
  if (ids.size) {
    const inside = { name: "antt-inside", setup(b) {
      b.onResolve({ filter: /^anttscript$/ }, () => ({ path: recorderPath }));
      b.onResolve({ filter: /^[^./]/ }, async (a) => {
        if (a.pluginData === inside || a.kind === "entry-point") return null;
        if (builtin.has(a.path) || shared.test(a.path)) return { path: a.path, external: true };
        const r = await b.resolve(a.path, { resolveDir: a.resolveDir, importer: a.importer, kind: a.kind, pluginData: inside });
        return r.errors.length ? { path: a.path, namespace: "antt-missing" } : null;
      });
      b.onLoad(...absent);
    } };
    const all = [...ids], entry = (list) => ({ contents: `module.exports = {
${list.map(([p, { id }]) => `${id}: () => require(${JSON.stringify(p)})`).join(",\n")} };`, resolveDir: project, loader: "js" });
    const pack = (list) => esbuild.build({ ...common, stdin: entry(list), format: "cjs", outfile: join3(dir, "packages.cjs"), banner: { js: "const __antt_url = require('node:url').pathToFileURL(__filename).href;" }, define: { ...common.define, "import.meta.url": "__antt_url" }, plugins: [web, inside] });
    let good = all, made = null;
    try {
      made = await pack(all);
    } catch {
      good = [];
      for (const x of all) try {
        await pack([x]);
        good.push(x);
      } catch {
      }
      if (good.length) made = await pack(good);
    }
    const put = (id, text2) => writeFileSync(join3(dir, `package-${id}.mjs`), text2);
    if (made) writeFileSync(join3(dir, "packages.cjs"), made.outputFiles[0].text);
    for (const [path, { id }] of all) if (!good.some(([p]) => p === path)) {
      const u = JSON.stringify(pathToFileURL(path).href);
      put(id, `export * from ${u}; import * as all from ${u}; export default all.default;`);
    }
    open = () => {
      const packages = good.length ? createRequire(join3(dir, "x.js"))("./packages.cjs") : {};
      for (const [, { id, spec }] of good) {
        let v;
        try {
          v = packages[id]();
        } catch (e) {
          put(id, "export {}");
          failed.set(id, `"${spec}" can't be loaded here: ${String(e?.message ?? e).split("\n")[0]}`);
          continue;
        }
        const names = v !== null && (typeof v === "object" || typeof v === "function") ? [.../* @__PURE__ */ new Set([...Object.keys(v), ...typeof v === "function" ? Object.getOwnPropertyNames(v) : []])].filter((k) => identifier.test(k) && !["default", "__esModule", "prototype", "length", "name", "arguments", "caller"].includes(k)) : [];
        put(id, `import { createRequire } from "node:module";
const v = createRequire(import.meta.url)("./packages.cjs")[${id}]();
export default ${v?.__esModule && "default" in v ? "v.default" : "v"};
${names.map((k, i) => `const n${i} = v[${JSON.stringify(k)}]; export { n${i} as ${k} };`).join("\n")}`);
      }
    };
  }
  let n = 0, opened = false;
  const text = built.outputFiles[0].text;
  const ready = async () => {
    if (opened) return;
    opened = true;
    open();
    for (const { id } of ids.values()) try {
      await import(pathToFileURL(join3(dir, `package-${id}.mjs`)).href);
    } catch {
    }
  };
  return {
    packages: ready,
    // A fresh copy each time, so that what one keeps between runs can't reach another.
    async load() {
      await ready();
      const at = join3(dir, `run-${n++}.mjs`);
      writeFileSync(at, text);
      try {
        return await import(pathToFileURL(at).href);
      } catch (e) {
        const m = /package-(\d+)\.mjs['"] does not provide an export named ['"](.+?)['"]/.exec(String(e?.message)), id = m && Number(m[1]);
        throw m ? new Error(failed.get(id) ?? `"${[...ids.values()].find((x) => x.id === id)?.spec}" has no export named ${m[2]}. Is it another version?`) : e;
      }
    },
    done() {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

// anttscript/packages/checker/src/life.ts
var lifeRules = {
  ids: "no id is used twice",
  references: "every label, description and highlight that ARIA names is on the page",
  focus: "the focus is never lost to the page itself",
  errors: "nothing throws, and React reports no error",
  twice: "it calls the same things when React starts it twice",
  hidden: "hiding it and showing it again changes nothing",
  server: "a server and a browser draw the same first page",
  leftovers: "it leaves no listener or interval behind"
};
var DEPTH = 3;
var MAX_RUNS = 1e3;
function contractParts(file) {
  const sf = parse(file, readFileSync3(file, "utf8")), out = /* @__PURE__ */ new Map();
  const visit = (n) => {
    if (ts4.isCallExpression(n) && n.expression.getText(sf) === "contract" && n.arguments[1] && ts4.isObjectLiteralExpression(n.arguments[1])) {
      for (const p of n.arguments[1].properties) if (p.name) out.set(p.name.getText(sf), lineOf(sf, p));
    }
    ts4.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
var need = (from2, name) => createRequire2(join4(dirname4(from2), "x.js"))(name);
var shown = (v) => {
  try {
    return JSON.stringify(v, (_k, x) => typeof x === "function" ? "a function" : x && typeof x === "object" && ("nativeEvent" in x || "ownerDocument" in x) ? "a page object" : x) ?? "undefined";
  } catch {
    return "something";
  }
};
var pageNames = ["window", "document", "navigator", "getComputedStyle", "localStorage", "sessionStorage", "location", "history", "CSS", "getSelection"];
var language = new Set(runInNewContext("Object.getOwnPropertyNames(globalThis)"));
async function checkLife(file) {
  const parts = contractParts(file), line = parts.get("life");
  if (!line) return [];
  const none = (why) => [{ file, line, start: "", promise: "life", status: "not checked", runs: 0, why }];
  let React, ReactDOM, Server, JSDOM;
  try {
    React = need(file, "react");
    Server = need(file, "react-dom/server");
  } catch {
    return none("React and react-dom aren't installed here");
  }
  if (Number(String(React.version).split(".")[0]) < 18) return none(`it needs React 18 or newer, and this is ${React.version}`);
  try {
    JSDOM = need(file, "jsdom").JSDOM;
  } catch {
    try {
      JSDOM = createRequire2(import.meta.url)("jsdom").JSDOM;
    } catch {
      return none("jsdom isn't installed. Run: npm install --save-dev jsdom");
    }
  }
  let page;
  try {
    page = world(JSDOM);
  } catch (e) {
    return none(process.versions.bun ? "this jsdom doesn't start under Bun. Run it with Node: npx antt check" : `jsdom doesn't start: ${e.message}`);
  }
  try {
    ReactDOM = need(file, "react-dom/client");
  } finally {
    page.close();
  }
  const act = React.act ?? need(file, "react-dom/test-utils").act;
  const cant = (e) => none(`it can't be loaded: ${String(e?.message ?? e).split("\n").slice(0, 3).join(" ").slice(0, 300)}`);
  let made, onServer, server, noServer = null, mine, early = [];
  try {
    made = await bundleFor(file, "page", [{ name: "antt-marks", setup(b) {
      b.onLoad({ filter: /\.contract\.tsx?$/, namespace: "file" }, (a) => a.path === file ? { contents: withMarks(file, readFileSync3(file, "utf8")), loader: file.endsWith("x") ? "tsx" : "ts" } : null);
    } }]);
  } catch (e) {
    return cant(e);
  }
  let lost = [];
  const stray = (e) => {
    lost.push(`a promise failed and nothing handled it: ${e?.message ?? e}`);
  };
  process.on("unhandledRejection", stray);
  try {
    try {
      mine = (await inPage(JSDOM, async (w) => {
        await made.packages();
        early = w.listens();
        return made.load();
      })).default;
    } catch (e) {
      return cant(e);
    }
    try {
      onServer = await bundleFor(file, "server");
      server = (await onServer.load()).default;
    } catch (e) {
      noServer = `its server copy can't be loaded: ${String(e?.message ?? e).split("\n")[0].slice(0, 200)}`;
    }
    if (mine.view?.constructor?.name === "AsyncFunction") return none("it is a Server Component, which has no life in the browser. Give the contract to the client component inside it");
    const life = mine.contract.life, out = [];
    const askedFor = /* @__PURE__ */ new Map(), pages = /* @__PURE__ */ new Set(), did = /* @__PURE__ */ new Set(), never = /* @__PURE__ */ new Map(), ran = globalThis.__antt_ran = /* @__PURE__ */ new Set();
    const except = new Map(Object.entries(life.except ?? {}));
    const promises = [...Object.keys(lifeRules).filter((r) => !except.has(r) && (r !== "hidden" || React.Activity)).map((r) => lifeRules[r]), ...Object.keys(life.keeps ?? {}), ...Object.keys(life.calls ?? {})];
    for (const [start, props] of Object.entries(life.starts)) {
      const bad = /* @__PURE__ */ new Map();
      let runs = 0;
      const breaks = (promise, acts, why) => {
        const old = bad.get(promise);
        if (promises.includes(promise) && (!old || acts.length < old.acts.length)) bad.set(promise, { acts, why });
      };
      let html = "";
      if (server) try {
        html = drawn(() => Server.renderToString(React.createElement(server.view, silent(props))));
      } catch (e) {
        breaks(lifeRules.server, [], `drawing it on a server throws: ${e.message}`);
      }
      const once = async (path, how = {}) => {
        runs++;
        const w = world(JSDOM, early), log = [], errors = [], old = console.error;
        w.next.note = (name, args) => {
          log.push({ name, args });
        };
        lost = [];
        console.error = (...a) => {
          const said = format(a);
          if (!/not wrapped in act\(|not configured to support act/.test(said)) errors.push(said);
        };
        let root, done = true, last = "";
        try {
          const view = (await made.load()).default.view, host = w.document.getElementById("root"), wrap = (p, mode2) => {
            let el = React.createElement(view, p);
            if (React.Activity && mode2) el = React.createElement(React.Activity, { mode: mode2 }, el);
            return how.strict ? React.createElement(React.StrictMode, null, el) : el;
          };
          let now = watched(props, log);
          const mode = how.hide && React.Activity ? "visible" : void 0, problem = (e) => {
            const m = e?.message ?? String(e);
            if (!waitsForServer.test(m)) errors.push(m);
          };
          if (how.hydrate) {
            host.innerHTML = html;
            await act(() => {
              root = ReactDOM.hydrateRoot(host, wrap(now), { onRecoverableError: problem, onUncaughtError: problem });
            });
            if (errors.length) {
              breaks(lifeRules.server, [], first(errors));
              return null;
            }
          } else {
            root = ReactDOM.createRoot(host, { onUncaughtError: problem, onRecoverableError: problem });
            await act(() => root.render(wrap(now, mode)));
          }
          const answers = () => new Promise((r) => setImmediate(r));
          const wait = async (ms) => {
            const end = w.now() + ms;
            for (let n = 0; n < 1e3 && w.isDue(end); n++) await act(async () => {
              w.tick(end);
              await answers();
            });
            w.pass(0, end);
          };
          const settle = async () => {
            await act(async () => {
              await answers();
            });
            await wait(20);
          };
          const look = (so, hadFocus) => {
            errors.push(...lost.splice(0));
            if (pages.size < 600) pages.add(w.document.body.innerHTML);
            for (const [k, why] of inspect(w.document, hadFocus)) breaks(lifeRules[k], so, why);
            if (errors.length) {
              breaks(lifeRules.errors, so, first(errors));
              return false;
            }
            if (how.strict || how.hide) return true;
            for (const [k, rule] of Object.entries(life.keeps ?? {})) {
              const page2 = pageOf(w.document, (p, there) => {
                const seen = askedFor.get(k) ?? askedFor.set(k, /* @__PURE__ */ new Map()).get(k);
                seen.set(p, there || seen.get(p) === true);
              });
              let ok;
              try {
                ok = rule(page2, so, start);
              } catch (e) {
                ok = null;
                breaks(k, so, `the rule itself throws: ${e.message}`);
              }
              if (ok === false) breaks(k, so, `the page is then ${short(host.innerHTML)}`);
            }
            for (const [k, rule] of Object.entries(life.calls ?? {})) if (rule(log, start) !== true) breaks(k, so, `it had called ${log.map((c) => `${c.name}(${c.args.map(shown).join(", ").slice(0, 60)})`).join(", ") || "nothing"}`);
            return true;
          };
          await settle();
          if (!look([], null)) return null;
          for (const [i, name] of path.entries()) {
            const what = life.acts[name], had = () => w.lastFocus() ?? null, so = path.slice(0, i + 1);
            try {
              if (typeof what === "function") {
                const later = [];
                what(personOf(w, (f, ms) => {
                  const go = ms === void 0 ? () => {
                    let e, threw = false;
                    void act(() => {
                      try {
                        f();
                      } catch (x) {
                        threw = true;
                        e = x;
                      }
                    });
                    if (threw) throw e;
                  } : () => wait(ms);
                  if (later.length || ms !== void 0) later.push(go);
                  else void go();
                }));
                for (const go of later) await go();
                did.add(name);
              } else {
                now = { ...now, ...watched(what.props, log) };
                await act(() => root.render(wrap(now, mode)));
              }
            } catch (e) {
              if (e instanceof CantAct) {
                never.set(name, e.message);
                done = false;
                break;
              }
              errors.push(e.message);
            }
            if (how.hide && React.Activity) {
              await act(async () => {
                await answers();
              });
              const before = host.innerHTML;
              await act(() => root.render(wrap(now, "hidden")));
              await act(() => root.render(wrap(now, "visible")));
              if (plain(host.innerHTML) !== plain(before)) breaks(lifeRules.hidden, so, `it was ${short(before)}, and came back as ${short(host.innerHTML)}`);
            }
            await settle();
            if (!look(so, how.hide ? null : nameFocus(had()))) return null;
          }
          last = host.innerHTML;
        } catch (e) {
          breaks(lifeRules.errors, path, e.message);
          return null;
        } finally {
          try {
            if (root) {
              await act(() => root.unmount());
              await act(() => w.pass(1e3));
            }
            const left = w.left();
            if (left) breaks(lifeRules.leftovers, path, left);
          } catch {
          }
          console.error = old;
          w.close();
        }
        return { done, log, html: last };
      };
      if (html) await once([], { hydrate: true });
      const names = Object.keys(life.acts ?? {});
      let front = [[]], all2 = true, whole = 0, tried = 0, of = 0;
      for (let d = 0; d <= (names.length ? DEPTH : 0) && front.length; d++) {
        const next2 = [];
        tried = 0;
        of = front.length;
        for (const path of front) {
          if (runs >= MAX_RUNS && d > 2) {
            all2 = false;
            break;
          }
          tried++;
          const r = await once(path);
          if (!r?.done) continue;
          if (d < 2) {
            const twice = await once(path, { strict: true });
            const calls = (l) => l.filter((c) => /^on[A-Z]/.test(c.name)).map((c) => `${c.name}(${c.args.map(shown).join(", ")})`);
            if (twice && calls(twice.log).join("\n") !== calls(r.log).join("\n")) breaks(lifeRules.twice, path, `in StrictMode it calls ${calls(twice.log).join(", ").slice(0, 160) || "nothing"}. Without it, it calls ${calls(r.log).join(", ").slice(0, 160) || "nothing"}`);
            else if (twice && plain(twice.html) !== plain(r.html)) breaks(lifeRules.twice, path, `in StrictMode the page is ${short(twice.html)}. Without it, it is ${short(r.html)}`);
            await once(path.length ? path : [], { hide: true });
          }
          for (const n of names) next2.push([...path, n]);
        }
        if (all2) whole = d;
        front = next2;
      }
      for (const p of promises) {
        const b = bad.get(p);
        if (noServer && p === lifeRules.server) {
          out.push({ file, line, start, promise: p, status: "not checked", runs: 0, why: noServer });
          continue;
        }
        out.push({ file, line, start, promise: p, status: b ? "broken" : "checked", runs, ...b ? { acts: b.acts, why: b.why } : all2 ? {} : { why: `every order of ${whole} acts was tried, and ${tried.toLocaleString("en-US")} of the ${of.toLocaleString("en-US")} orders of ${whole + 1}. With fewer acts in one contract, all of them fit` } });
      }
    }
    const unmet = new Map(neverRan(regionsOf(parse(file, readFileSync3(file, "utf8"))).filter((r) => r.owner === "life"), ran).map((r) => [r.rule, sayUnmet(r)]).reverse());
    const ever = /* @__PURE__ */ new Set(), all = new Set([...askedFor.values()].flatMap((m) => [...m].filter(([, there]) => !there).map(([p]) => p)));
    if (all.size) {
      const d = new JSDOM("<!doctype html><body></body>").window.document;
      for (const html of pages) {
        d.body.innerHTML = html;
        for (const p of all) if (findParts(d, p).length) {
          ever.add(p);
          all.delete(p);
        }
        if (!all.size) break;
      }
    }
    for (const [rule, parts2] of askedFor) {
      const gone = [...parts2].filter(([p, there]) => !there && !ever.has(p)).map(([p]) => p);
      if (gone.length) unmet.set(rule, `it asks about ${gone.map((p) => `"${p}"`).join(" and ")}, and that was never on the page. If it should never be there, say page.absent(${JSON.stringify(gone[0])})`);
    }
    const open = (promise, why) => ({ file, line, start: "", promise, status: "not checked", runs: 0, why });
    for (const [rule, why] of unmet) if (out.some((r) => r.promise === rule) && !out.some((r) => r.promise === rule && r.status === "broken")) {
      for (const r of out.filter((r2) => r2.promise === rule)) out.splice(out.indexOf(r), 1);
      out.push(open(rule, why));
    }
    for (const [name, part] of never) if (!did.has(name)) out.push(open(`the act ${name}`, `it could never be done: "${part}" was never there, or was always disabled or covered`));
    return out;
  } finally {
    globalThis.__antt_ran = void 0;
    process.off("unhandledRejection", stray);
    made.done();
    onServer?.done();
  }
}
var CantAct = class extends Error {
};
var waitsForServer = /did not finish this Suspense boundary|does not support Suspense|switched to client rendering because the server rendering (errored|aborted)/i;
async function inPage(JSDOM, use) {
  const w = world(JSDOM);
  try {
    return await use(w);
  } finally {
    w.close();
  }
}
var first = (l) => l[0].split("\n")[0].slice(0, 220);
var format = (a) => {
  let i = 1;
  const s = String(a[0] instanceof Error ? a[0].message : a[0]).replace(/%[sdoO]/g, () => String(a[i++] ?? ""));
  return s;
};
var plain = (h) => h.replace(/<([\w-]+)((?: [^\s=>"]+="[^"]*")+)/g, (_, tag, all) => `<${tag}${(all.match(/ [^\s=>"]+="[^"]*"/g) ?? []).sort().join("")}`).replace(/ style="[^"]*"/g, "").replace(/[«_:]?r[\w]+[»_:]/g, "id");
var short = (h) => h.length > 200 ? `${h.slice(0, 200)}…` : h || "empty";
var silent = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "function" && /^on[A-Z]/.test(k) ? () => void 0 : v]));
var watched = (p, log) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "function" ? (...args) => {
  log.push({ name: k, args });
  return v(...args);
} : v]));
var TODAY = Date.UTC(2026, 0, 1, 12);
var clockAt = (RealDate, now) => class extends RealDate {
  constructor(...a) {
    super(...a.length ? a : [now()]);
  }
  static now() {
    return now();
  }
};
function drawn(draw) {
  const real = Date;
  globalThis.Date = clockAt(real, () => TODAY);
  try {
    return draw();
  } finally {
    globalThis.Date = real;
  }
}
function world(JSDOM, early = []) {
  const dom = new JSDOM(`<!doctype html><body><div id="root"></div></body>`, { url: "http://localhost/", pretendToBeVisual: true }), win = dom.window, g = globalThis, saved = /* @__PURE__ */ new Map();
  const set = (k, value) => {
    if (!saved.has(k)) saved.set(k, Object.getOwnPropertyDescriptor(g, k));
    Object.defineProperty(g, k, { value, configurable: true, writable: true });
  };
  const kinds = Object.getOwnPropertyNames(win).filter((k) => /^[A-Z]/.test(k) && !language.has(k) && typeof win[k] === "function" && win[k] !== g[k]);
  for (const k of /* @__PURE__ */ new Set([...pageNames, ...kinds])) if (win[k] !== void 0) set(k, typeof win[k] === "function" && /^[a-z]/.test(k) ? win[k].bind(win) : k === "window" ? win : win[k]);
  set("IS_REACT_ACT_ENVIRONMENT", true);
  class Watcher {
    observe() {
    }
    unobserve() {
    }
    disconnect() {
    }
    takeRecords() {
      return [];
    }
  }
  for (const k of ["ResizeObserver", "IntersectionObserver"]) {
    set(k, Watcher);
    win[k] = Watcher;
  }
  if (!win.matchMedia) win.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {
  }, removeEventListener() {
  }, addListener() {
  }, removeListener() {
  } });
  set("matchMedia", win.matchMedia);
  const next2 = { note: (_name, _args) => {
  }, url: "/", tell: /* @__PURE__ */ new Set() };
  set("__ANTT_NEXT__", next2);
  for (const k of ["scrollIntoView", "setPointerCapture", "releasePointerCapture", "scrollTo", "animate"]) win.Element.prototype[k] ??= () => void 0;
  win.Element.prototype.hasPointerCapture ??= () => false;
  let last = null;
  win.document.addEventListener("focusin", (e) => {
    last = e.target;
  }, true);
  win.document.addEventListener("focusout", (e) => {
    const from2 = e.target;
    if (from2.isConnected && !from2.matches(":disabled")) last = null;
  }, true);
  let now = TODAY + 1500, id = 1;
  const due = /* @__PURE__ */ new Map(), RealDate = Date;
  const later = (every) => (f, ms = 0, ...args) => {
    due.set(id, { at: now + Math.max(0, ms), every: every ? Math.max(1, ms) : null, f, args });
    return id++;
  };
  const clock = { setTimeout: later(false), setInterval: later(true), clearTimeout: (n) => due.delete(n), clearInterval: (n) => due.delete(n), requestAnimationFrame: (f) => later(false)(() => f(now), 16), cancelAnimationFrame: (n) => due.delete(n) };
  for (const [k, v] of Object.entries(clock)) {
    set(k, v);
    win[k] = v;
  }
  set("Date", clockAt(RealDate, () => now));
  const soonest = (end) => [...due].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
  const tick = (end) => {
    const [k, t] = soonest(end) ?? [];
    if (k === void 0 || !t) return false;
    now = Math.max(now, t.at);
    if (t.every === null) due.delete(k);
    else t.at += t.every;
    t.f(...t.args);
    return true;
  };
  const pass = (ms, end = now + ms) => {
    for (let n = 0; n < 1e3 && tick(end); n++) ;
    now = Math.max(now, end);
  };
  const byThePage = (stack = "") => /[\\/](jsdom|@asamuzakjp|nwsapi|react-dom)[\\/]/.test(stack.split("\n")[2] ?? "");
  const ofPackage = (stack = "") => {
    const at = stack.split("\n")[2] ?? "";
    return /[\\/](packages\.cjs|node_modules[\\/])/.test(at) ? at.trim() : null;
  };
  const leaks = (l) => {
    const from2 = [...l.values()];
    return from2.filter((f, i) => f === null || from2.indexOf(f) !== i).length;
  };
  const kept = /* @__PURE__ */ new Map(), told = /* @__PURE__ */ new Map();
  for (const [name, target] of [["window", win], ["document", win.document], ["the body", win.document.body]]) {
    const add = target.addEventListener.bind(target), remove = target.removeEventListener.bind(target), live = /* @__PURE__ */ new Map(), key = (t, o) => `${t}${(typeof o === "object" ? o?.capture : o) ? " (capture)" : ""}`, count = (k) => kept.set(`${k} on ${name}`, leaks(live.get(k) ?? /* @__PURE__ */ new Map()));
    for (const l of early) if (l.on === name) add(l.type, l.f, l.options);
    target.addEventListener = (t, f, o) => {
      add(t, f, o);
      if (f) told.set(`${name} ${key(t, o)} ${told.size}`, { on: name, type: t, f, options: o });
      if (!f || o?.once || t === "selectionchange" && name === "document" || byThePage(new Error().stack)) return;
      const k = key(t, o);
      const all = live.get(k) ?? /* @__PURE__ */ new Map();
      if (!all.has(f)) all.set(f, ofPackage(new Error().stack));
      live.set(k, all);
      count(k);
      o?.signal?.addEventListener("abort", () => {
        live.get(k)?.delete(f);
        count(k);
      });
    };
    target.removeEventListener = (t, f, o) => {
      remove(t, f, o);
      const k = key(t, o);
      for (const [i, l] of told) if (l.on === name && l.f === f && key(l.type, l.options) === k) told.delete(i);
      live.get(k)?.delete(f);
      count(k);
    };
  }
  return {
    window: win,
    document: win.document,
    next: next2,
    listens: () => [...told.values()],
    pass,
    tick,
    now: () => now,
    isDue: (end) => !!soonest(end),
    lastFocus: () => last,
    left: () => {
      const l = [...kept].find(([, n]) => n > 0), t = [...due.values()].find((t2) => t2.every !== null);
      return l ? `a listener for ${l[0]} is still there after it is gone` : t ? "an interval is still running after it is gone" : null;
    },
    close: () => {
      for (const [k, d] of saved) if (d) Object.defineProperty(g, k, d);
      else delete g[k];
      win.close();
    }
  };
}
var named = (e) => {
  const by = e.getAttribute("aria-labelledby"), d = e.ownerDocument;
  return (e.getAttribute("aria-label") ?? (by ? by.split(/\s+/).map((i) => d.getElementById(i)?.textContent ?? "").join(" ") : null) ?? e.labels?.[0]?.textContent ?? (/^(BUTTON|A|SUMMARY|OPTION|LABEL)$/.test(e.tagName) || /^(button|link|option|tab|menuitem|menuitemradio|menuitemcheckbox|switch|checkbox|radio|treeitem)$/.test(e.getAttribute("role") ?? "") ? e.textContent : null) ?? e.getAttribute("placeholder") ?? "").trim();
};
function findParts(d, part) {
  if (/^[#.[]/.test(part)) return [...d.querySelectorAll(part)];
  const q = JSON.stringify(part), own = [...d.querySelectorAll(`[data-part=${q}]`)];
  if (own.length) return own;
  const test = [...d.querySelectorAll(`[data-testid=${q}]`)];
  return test.length ? test : [...d.body.querySelectorAll("button,a,input,textarea,select,summary,[role],[aria-label],[tabindex]")].filter((e) => named(e) === part);
}
var nameFocus = (a) => a ? { e: a, name: a.getAttribute("data-part") ?? (named(a).slice(0, 40) || a.tagName.toLowerCase()) } : null;
var pageOf = (d, asked = () => {
}) => {
  const all = (p) => {
    const l = findParts(d, p);
    asked(p, l.length > 0);
    return l;
  }, one2 = (p) => all(p)[0];
  return { absent: (p) => !findParts(d, p).length, has: (p) => !!one2(p), count: (p) => all(p).length, text: (p) => one2(p)?.textContent ?? "", texts: (p) => all(p).map((e) => e.textContent ?? ""), checked: (p) => {
    const e = one2(p), said = e?.getAttribute("aria-checked");
    return e?.indeterminate || said === "mixed" ? "mixed" : e?.checked === true || said === "true";
  }, disabled: (p) => {
    const e = one2(p);
    return !!e && (e.matches(":disabled") || e.getAttribute("aria-disabled") === "true");
  }, value: (p) => String(one2(p)?.value ?? ""), attr: (p, n) => one2(p)?.getAttribute(n) ?? null, focused: (p) => {
    const e = one2(p), a = d.activeElement;
    return !!e && !!a && (e === a || e.contains(a));
  } };
};
function reachable(e) {
  if (e.closest("[inert]")) return false;
  for (let p = e; p; p = p.parentElement) {
    const v = p.style?.pointerEvents;
    if (v) {
      if (v === "none") return false;
      break;
    }
  }
  const hidden = e.closest("[aria-hidden=true]");
  return !hidden || ![...e.ownerDocument.querySelectorAll("[role=dialog],[role=alertdialog],[role=menu],[role=listbox]")].some((o) => !hidden.contains(o));
}
function personOf(w, step) {
  const does = person(w);
  return Object.fromEntries(Object.entries(does).map(([k, f]) => [k, (...a) => {
    if (k === "wait") return step(() => {
    }, Number(a[0]));
    step(() => {
      f(...a);
    });
  }]));
}
function person(w) {
  const d = w.document, win = w.window, at = (p) => {
    const e = findParts(d, p)[0];
    if (!e) throw new CantAct(p);
    return e;
  };
  const off = (e) => e.disabled === true || !!e.closest("fieldset[disabled]");
  const mouse = (e, type) => {
    const C = /^pointer/.test(type) ? win.PointerEvent ?? win.MouseEvent : win.MouseEvent;
    return e.dispatchEvent(new C(type, { bubbles: !/enter|leave/.test(type), cancelable: true, composed: true, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, view: win }));
  };
  const focusable = (e) => !e ? null : e.matches("button,a[href],input,textarea,select,summary,[tabindex],[contenteditable]") && !off(e) ? e : focusable(e.parentElement);
  const setText = (e, v, how = "insertText") => {
    Object.getOwnPropertyDescriptor(e.tagName === "TEXTAREA" ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype, "value").set.call(e, v);
    e.dispatchEvent(new win.InputEvent("input", { bubbles: true, inputType: how, data: how === "insertText" ? v.at(-1) ?? null : null }));
  };
  return {
    press(p) {
      const e = at(p);
      if (off(e) || !reachable(e)) throw new CantAct(p);
      mouse(e, "pointerdown");
      if (mouse(e, "mousedown")) {
        const f = focusable(e);
        if (f) f.focus();
        else d.activeElement?.blur?.();
      }
      mouse(e, "pointerup");
      mouse(e, "mouseup");
      if (e.isConnected) mouse(e, "click");
    },
    type(p, text) {
      const e = at(p);
      if (off(e) || e.readOnly) throw new CantAct(p);
      e.focus();
      if (e.value) setText(e, "", "deleteContentBackward");
      for (const c of text) setText(e, e.value + c);
    },
    paste(p, text) {
      const e = at(p);
      if (off(e) || e.readOnly) throw new CantAct(p);
      e.focus();
      const E = win.ClipboardEvent ?? win.Event, paste = new E("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(paste, "clipboardData", { value: { getData: () => text, types: ["text/plain"], files: [], items: [] } });
      if (e.dispatchEvent(paste)) setText(e, e.value + text, "insertFromPaste");
    },
    key(key, how = {}) {
      const e = d.activeElement ?? d.body, code = key === " " ? "Space" : /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key;
      const send = (type) => e.dispatchEvent(new win.KeyboardEvent(type, { key, code, bubbles: true, cancelable: true, composed: true, shiftKey: !!how.shift, ctrlKey: !!how.ctrl, altKey: !!how.alt, metaKey: !!how.meta, isComposing: !!how.composing, repeat: !!how.held, ...how.composing ? { keyCode: 229 } : {} }));
      const go = send("keydown");
      if (go && key === "Tab") {
        const all = [...d.querySelectorAll("button,a[href],input,textarea,select,summary,[tabindex],[contenteditable]")].filter((x) => x.tabIndex >= 0 && !off(x)), i = all.indexOf(e);
        (all[(i + (how.shift ? -1 : 1) + all.length) % all.length] ?? d.body).focus();
      }
      if (go && key === "Enter" && !how.composing) {
        if (/^(BUTTON|A|SUMMARY)$/.test(e.tagName)) e.click();
        else if (e.tagName === "INPUT") e.form?.requestSubmit();
      }
      send("keyup");
      if (go && key === " " && (e.tagName === "BUTTON" || e.tagName === "INPUT" && /^(checkbox|radio)$/.test(e.type))) e.click();
    },
    focus(p) {
      at(p).focus();
    },
    hover(p) {
      const e = at(p);
      for (const t of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"]) mouse(e, t);
    },
    wait() {
    }
  };
}
function* inspect(d, hadFocus) {
  const seen = /* @__PURE__ */ new Map();
  for (const e of d.querySelectorAll("[id]")) seen.set(e.id, (seen.get(e.id) ?? 0) + 1);
  const twice = [...seen].find(([, n]) => n > 1);
  if (twice) yield ["ids", `${twice[1]} elements have the id "${twice[0]}"`];
  for (const a of ["aria-labelledby", "aria-describedby", "aria-activedescendant", "aria-errormessage"]) for (const e of d.querySelectorAll(`[${a}]`)) for (const id of e.getAttribute(a).split(/\s+/).filter(Boolean)) if (!d.getElementById(id)) {
    yield ["references", `${a} names "${id}", and nothing on the page has that id`];
    return;
  }
  const now = d.activeElement && d.activeElement !== d.body ? d.activeElement : hadFocus?.e.isConnected ? hadFocus.e : null;
  if (now?.matches(":disabled")) yield ["focus", `"${nameFocus(now).name}" had the focus and is now disabled, so no key does anything. Someone using a keyboard is stuck`];
  if (hadFocus && !hadFocus.e.isConnected && (!d.activeElement || d.activeElement === d.body)) yield ["focus", `"${hadFocus.name}" had the focus, and now nothing does. Someone using a keyboard starts again at the top`];
}

// lib/one.mjs
var make = `
import * as React from "react"
const seen = globalThis.__antt ??= { met: {} }
const met = (start, k) => { const at = start + " " + k; seen.met[at] = (seen.met[at] ?? 0) + 1 }
/** jsdom draws nothing, so nothing is ever at a point, and it has no innerText. */
const drawn = Inner => function Drawn(p) { if (typeof document !== "undefined") { document.elementFromPoint ??= () => null; if (!("innerText" in HTMLElement.prototype)) Object.defineProperty(HTMLElement.prototype, "innerText", { configurable: true, get() { return this.textContent } }) } return React.createElement(Inner, p) }
export function make(def, ui, more) {
  const keeps = {}, calls = {}
  for (const [k, p] of Object.entries(def.promises)) keeps[k] = (page, acts, start) => { if (!p.when(page, acts, start)) return true; met(start, k); return p.holds(page, acts, start) }
  if (def.popup) keeps.__popup = (page, _acts, start) => { if (page.has(def.popup)) met(start, "__popup"); return true }
  for (const [k, p] of Object.entries(def.calls ?? {})) calls[k] = (log, start) => { if (!p.when(log, start)) return true; met(start, k); return p.holds(log, start) }
  return { view: drawn(def.draw(ui, more)), life: { starts: def.starts, acts: def.acts, keeps, calls, except: def.except } }
}
`;
async function one({ root, name, ui, more = [], work, source, noHiding }) {
  const dir = join5(work, name.replace(/\W+/g, "-"));
  mkdirSync2(dir, { recursive: true });
  writeFileSync2(join5(dir, "make.mjs"), make);
  const contract = join5(dir, `${name.replace(/\W+/g, "-")}.contract.jsx`), q = JSON.stringify;
  writeFileSync2(contract, `import { contract } from "anttscript"
${ui}
${more.map((m, i) => `import * as m${i} from ${q(m)}`).join("\n")}
import { pack } from ${q(source)}
import { make } from "./make.mjs"
const made = make(pack[${q(name)}], ui, { ${more.map((m, i) => `${q(m)}: m${i}`).join(", ")} })
export default contract(made.view, { life: made.life })
`);
  if (noHiding) createRequire3(join5(root, "x.js"))("react").Activity = void 0;
  const results = await checkLife(contract), met = globalThis.__antt?.met ?? {};
  return { results: results.map(({ file: _f, line: _l, ...r }) => r), met };
}
var run = (self2, job) => new Promise((ok) => {
  const c = fork(self2, [], { env: { ...process.env, ANTT_ONE: "1", NODE_ENV: "development", TZ: "UTC" }, stdio: ["ignore", "ignore", "pipe", "ipc"] });
  let err = "", got = null;
  const minutes = job.minutes ?? 2, clock = setTimeout(() => {
    got ??= { error: `it took longer than ${minutes} minutes` };
    c.kill();
  }, minutes * 6e4);
  c.stderr.on("data", (d) => {
    err += d;
  });
  c.on("message", (m) => {
    got = m;
  });
  c.on("exit", () => {
    clearTimeout(clock);
    ok(got ?? { error: `it stopped: ${err.trim().split("\n").find((l) => /Error/.test(l)) ?? "no reason given"}` });
  });
  c.send(job);
});
async function answer() {
  if (!process.env.ANTT_ONE || !process.send) return false;
  process.once("message", async (job) => {
    let r;
    try {
      r = await one(job);
    } catch (e) {
      r = { error: String(e?.errors?.[0]?.text ?? e?.message ?? e).split("\n")[0] };
    }
    process.send(r, () => process.exit(0));
  });
  return true;
}
async function each(jobs, self2, use) {
  let next2 = 0;
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), jobs.length || 1) }, async () => {
    while (next2 < jobs.length) {
      const j = jobs[next2++], t = Date.now();
      use(j, await run(self2, j.job), Date.now() - t);
    }
  }));
}
function judge(name, def, info, { results, met }, own = {}) {
  const out = [];
  const drawn2 = results.filter((r) => r.promise === lifeRules.errors);
  const failed = drawn2.find((r) => r.status === "broken" && r.acts?.length === 0);
  if (!results.length) return [{ status: "not checked", why: "nothing could be drawn" }];
  if (failed) return [{ status: "not checked", why: `your copy couldn't be drawn by itself: ${failed.why}` }];
  if (results[0].status === "not checked") return [{ status: "not checked", why: results[0].why }];
  const opened = !def.popup || Object.keys(met).some((k) => k.endsWith(" __popup"));
  const threw = drawn2.find((r) => r.status === "broken");
  if (!opened) return [{ status: "not checked", why: `it never opened here, so nothing about it was tried${threw ? `. After ${threw.acts.join(", ")}: ${threw.why}` : ""}` }];
  const byPromise = Map.groupBy(results.filter((r) => r.promise !== "__popup"), (r) => r.promise);
  for (const [promise, rs] of byPromise) {
    const p = def.promises[promise] ?? def.calls?.[promise], bad = rs.filter((r) => r.status === "broken").sort((a, b) => (a.acts?.length ?? 0) - (b.acts?.length ?? 0))[0];
    const tried = !p || rs.some((r) => met[`${r.start} ${promise}`]), says = p?.says ?? promise, kind = p?.kind ?? "rule", runs = rs.reduce((n, r) => n + r.runs, 0);
    if (bad) out.push({ status: "broken", id: `${name}/${p ? promise : Object.keys(lifeRules).find((k) => lifeRules[k] === promise)}`, kind, says, start: bad.start, acts: bad.acts ?? [], why: bad.why, ...own[says] ? { reported: own[says] } : {}, whose: own[says] ? "shadcn" : info.edited.length ? "changed" : "came" });
    else out.push({ status: tried ? "kept" : "not checked", id: `${name}/${promise}`, kind, says, runs, ...tried ? {} : { why: p?.unmet ?? "its case never came up" } });
  }
  return out;
}

// lib/shape.mjs
import { createHash } from "node:crypto";
import ts5 from "ts-ast";
var LOOKS = /^(className|class|style|data-(slot|variant|size|sidebar|spacing|testid|part)|classNames)$/;
var ICONS = /lucide|tabler|icon|phosphor|hugeicons|remixicon/i;
function shapes(code, file = "x.tsx") {
  let js;
  try {
    js = ts5.transpileModule(code, { fileName: file, compilerOptions: { target: ts5.ScriptTarget.ESNext, module: ts5.ModuleKind.ESNext, jsx: ts5.JsxEmit.Preserve, verbatimModuleSyntax: false } }).outputText;
  } catch {
    return null;
  }
  const sf = ts5.createSourceFile("x.jsx", js, ts5.ScriptTarget.Latest, true, ts5.ScriptKind.JSX), icons = /* @__PURE__ */ new Set(), from2 = [], out = {};
  for (const s of sf.statements) if (ts5.isImportDeclaration(s)) {
    const mod = s.moduleSpecifier.text;
    from2.push(mod);
    const names = [s.importClause?.name, ...s.importClause?.namedBindings?.elements?.map((e) => e.name) ?? []].filter(Boolean).map((n) => n.text);
    if (ICONS.test(mod)) names.forEach((n) => icons.add(n));
  }
  const say2 = (n) => {
    if (n.word) return n.word;
    if (ts5.isJsxElement(n) || ts5.isJsxSelfClosingElement(n)) {
      const open = ts5.isJsxElement(n) ? n.openingElement : n, tag = open.tagName.getText(sf);
      if (icons.has(tag) || tag === "IconPlaceholder") return "<icon/>";
      const parts = [];
      let run2 = [];
      for (const a of open.attributes.properties) {
        if (ts5.isJsxSpreadAttribute(a)) {
          parts.push(...run2.sort(), say2(a));
          run2 = [];
          continue;
        }
        const name = a.name.getText(sf);
        if (!LOOKS.test(name)) run2.push(`${name}=${a.initializer ? say2(a.initializer) : "true"}`);
      }
      parts.push(...run2.sort());
      const kids = ts5.isJsxElement(n) ? n.children.map(say2).filter(Boolean).join("") : "";
      return `<${tag.replace(/^React\./, "")} ${parts.join(" ")}>${kids}</>`;
    }
    if (ts5.isJsxText(n)) return n.text.trim().replace(/\s+/g, " ");
    if (ts5.isJsxExpression(n)) return n.expression ? `{${say2(n.expression)}}` : "";
    if (ts5.isPropertyAccessExpression(n) && n.expression.getText(sf) === "React") return n.name.text;
    if (ts5.isCallExpression(n) && /^(cn|cva|clsx|cx|twMerge|buttonVariants|toggleVariants)$/.test(n.expression.getText(sf))) return "looks()";
    if (ts5.isStringLiteralLike(n)) return JSON.stringify(n.text);
    if ((ts5.isBindingElement(n) || ts5.isPropertyAssignment(n) || ts5.isShorthandPropertyAssignment(n)) && LOOKS.test((n.propertyName ?? n.name).getText(sf).replace(/["']/g, ""))) return "";
    if (ts5.isExpressionStatement(n) && /\.displayName\s*=/.test(n.getText(sf))) return "";
    if (ts5.isParenthesizedExpression(n)) return say2(n.expression);
    if (!n.getChildCount(sf)) return n.kind === ts5.SyntaxKind.SemicolonToken || n.kind === ts5.SyntaxKind.CommaToken ? "" : n.getText(sf);
    return n.getChildren(sf).map(say2).filter(Boolean).join(" ");
  };
  const body = (f) => {
    const b = f.body;
    return ts5.isBlock(b) ? [...f.parameters, b] : [...f.parameters, { kind: -1, getChildCount: () => 1, getChildren: () => [{ word: "{ return" }, b, { word: "}" }] }];
  };
  const add = (name, n) => {
    const s = say2(n).replace(/\s+/g, " ");
    out[name] = createHash("sha256").update(s).digest("hex").slice(0, 12);
    if (add.text) add.text[name] = s;
  };
  if (shapes.debug) add.text = shapes.debug;
  for (const s of sf.statements) {
    if (ts5.isFunctionDeclaration(s) && s.name) add(s.name.text, { kind: -1, getChildCount: () => 1, getChildren: () => [...s.parameters, s.body].filter(Boolean) });
    else if (ts5.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) if (ts5.isIdentifier(d.name) && d.initializer) add(d.name.text, ts5.isArrowFunction(d.initializer) || ts5.isFunctionExpression(d.initializer) ? { kind: -1, getChildCount: () => 1, getChildren: () => body(d.initializer) } : d.initializer);
    }
  }
  return { parts: out, exports: exported(sf), base: from2.some((m) => m.startsWith("@base-ui")) ? "base" : from2.some((m) => /^(@radix-ui\/|radix-ui$)/.test(m)) ? "radix" : from2.some((m) => /react-aria/.test(m)) ? "aria" : "none", from: from2 };
}
function exported(sf) {
  const names = /* @__PURE__ */ new Set();
  for (const s of sf.statements) {
    if (ts5.isExportDeclaration(s) && s.exportClause?.elements) for (const e of s.exportClause.elements) names.add(e.name.text);
    else if (s.modifiers?.some((m) => m.kind === ts5.SyntaxKind.ExportKeyword)) {
      if (s.name) names.add(s.name.text);
      else for (const d of s.declarationList?.declarations ?? []) names.add(d.name.getText(sf));
    }
  }
  return [...names];
}

// shadcn/run.mjs
var here = dirname5(fileURLToPath2(import.meta.url));
var self = fileURLToPath2(import.meta.url);
var data = (f) => JSON.parse(readFileSync4(join6(here, f), "utf8"));
var plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
var stop = (why) => {
  console.error(why);
  process.exit(2);
};
function above2(dir, name) {
  for (let d = resolve3(dir); ; d = dirname5(d)) {
    if (existsSync3(join6(d, name))) return d;
    if (dirname5(d) === d) return null;
  }
}
var loose = (f) => {
  try {
    return new Function(`return (${readFileSync4(f, "utf8")})`)();
  } catch {
    return {};
  }
};
function uiFolder(root) {
  const alias = data5(join6(root, "components.json"))?.aliases, want = alias?.ui ?? (alias?.components ? `${alias.components}/ui` : null);
  if (!want) return null;
  for (const c of ["tsconfig.json", "tsconfig.app.json", "tsconfig.web.json", "jsconfig.json"]) {
    const t = existsSync3(join6(root, c)) ? loose(join6(root, c)).compilerOptions : null;
    for (const [k, to] of Object.entries(t?.paths ?? {})) if (k.endsWith("*") && want.startsWith(k.slice(0, -1))) for (const p of to) {
      const d = resolve3(root, t.baseUrl ?? ".", p.replace("*", want.slice(k.length - 1)));
      if (existsSync3(d)) return d;
    }
  }
  for (const s of ["src", "."]) {
    const d = join6(root, s, want.replace(/^[@~]\//, ""));
    if (existsSync3(d)) return d;
  }
  return null;
}
var data5 = (f) => {
  try {
    return JSON.parse(readFileSync4(f, "utf8"));
  } catch {
    return null;
  }
};
async function main(argv) {
  const opt = {}, names = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--accept" || a === "--ui" || a === "--learn" || a === "--also") opt[a.slice(2)] = argv[++i];
    else if (a.startsWith("--")) opt[a.slice(2)] = true;
    else names.push(a);
  }
  const root = above2(process.cwd(), "components.json") ?? above2(process.cwd(), "package.json");
  if (!root) stop("Run this inside a project that has a components.json.");
  const ui = opt.ui ? resolve3(opt.ui) : uiFolder(root);
  if (!ui || !existsSync3(ui)) stop(`I couldn't find your components from components.json. Say where they are: --ui src/components/ui`);
  const copies = data("copies.json").copies, known = existsSync3(join6(here, "known.json")) ? data("known.json").broken : {};
  const bundled = await esbuild2.build({ entryPoints: [join6(here, "promises.jsx")], bundle: true, write: false, format: "esm", platform: "node", packages: "external", jsx: "automatic", logLevel: "silent" });
  const at = join6(root, ".antt");
  mkdirSync3(at, { recursive: true });
  if (!existsSync3(join6(at, ".gitignore"))) writeFileSync3(join6(at, ".gitignore"), "*\n");
  const work = mkdtempSync2(join6(at, "shadcn-")), code = join6(work, "pack.mjs");
  writeFileSync3(code, bundled.outputFiles[0].text);
  const { pack } = await import(pathToFileURL2(code).href), more = opt.also ? resolve3(opt.also) : null;
  if (more) {
    const b = await esbuild2.build({ entryPoints: [more], bundle: true, write: false, format: "esm", platform: "node", packages: "external", jsx: "automatic", logLevel: "silent" });
    writeFileSync3(join6(work, "more.mjs"), b.outputFiles[0].text);
    for (const [k, d] of Object.entries((await import(pathToFileURL2(join6(work, "more.mjs")).href)).pack)) pack[k] = { ...d, source: more };
  }
  const jobs = [], skipped = [];
  for (const [name, def] of Object.entries(pack)) {
    const component = def.file ?? name, file = join6(ui, `${component}.tsx`);
    if (names.length && !names.includes(component)) continue;
    if (!existsSync3(file)) continue;
    const text = readFileSync4(file, "utf8"), s = shapes(text), missing = def.needs.filter((n) => !s?.exports.includes(n));
    const edited = Object.entries(s?.parts ?? {}).filter(([n, h]) => !copies[component]?.[n]?.[h]).map(([n]) => n);
    const info = { on: /@base-ui/.test(text) || s.base === "none" && usesBase(ui) ? "base" : "radix", edited, file: relative(process.cwd(), file) };
    if (missing.length) {
      skipped.push({ name, info, result: [{ status: "not checked", why: `your copy has no ${missing.join(", ")}` }] });
      continue;
    }
    const own = text.split(/\n(?=(?:export )?(?:function|const) )/).find((x) => /^(export )?(function|const) CommandDialog\b/.test(x)) ?? "";
    jobs.push({ name, def, info, job: { root, name, ui: `import * as own from ${JSON.stringify(file)}
const ui = { ...own, __on: ${JSON.stringify(info.on)}, __wrapped: ${/<Command/.test(own)} }`, more: def.with ?? [], work, source: def.source ?? join6(here, "promises.jsx"), noHiding: !!def.except?.hidden } });
  }
  const done = [...skipped], t0 = Date.now();
  await each(jobs, self, (j, r, ms) => done.push({ name: j.name, info: j.info, ms, result: r.error ? [{ status: "not checked", why: r.error }] : judge(j.name, j.def, j.info, r, known?.[j.info.on]?.[j.name]) }));
  rmSync2(work, { recursive: true, force: true });
  done.sort((a, b) => a.name.localeCompare(b.name));
  finish(done, { root, opt, seconds: (Date.now() - t0) / 1e3, copies });
}
var usesBase = (ui) => {
  try {
    return /@base-ui/.test(readFileSync4(join6(ui, "button.tsx"), "utf8") + readFileSync4(join6(ui, "dialog.tsx"), "utf8"));
  } catch {
    return false;
  }
};
function finish(done, { root, opt, seconds }) {
  const listFile = join6(here, "accepted.json"), accepted = existsSync3(listFile) ? JSON.parse(readFileSync4(listFile, "utf8")) : {};
  const all = done.flatMap((d) => d.result.map((r) => ({ ...r, component: d.name, info: d.info }))), broken = all.filter((r) => r.status === "broken"), fresh = broken.filter((r) => !(r.id in accepted));
  if (opt.learn) {
    console.log(JSON.stringify(Object.fromEntries(done.map((d) => [d.name, d.result.filter((r) => r.status === "broken").map((r) => r.says)]).filter(([, l]) => l.length))));
    return;
  }
  if (opt.json) console.log(JSON.stringify({ version: 1, seconds, components: done.map((d) => ({ name: d.name, file: d.info.file, on: d.info.on, changed: d.info.edited, results: d.result })) }));
  else say(done, fresh, broken.length - fresh.length, seconds, opt);
  if (typeof opt.accept === "string" && opt.accept.trim()) {
    for (const r of fresh) accepted[r.id] = opt.accept;
    writeFileSync3(listFile, JSON.stringify(accepted, null, 2) + "\n");
    console.log(`
Put ${plural(fresh.length, "finding")} aside in ${relative(root, listFile)}, with your reason.`);
    return;
  }
  process.exitCode = fresh.some((r) => r.kind !== "choice") ? 1 : all.some((r) => r.status === "kept") ? 0 : 2;
}
function say(done, fresh, aside, seconds, opt) {
  const l = [], show = (r) => l.push(`  ${r.component}: ${r.says}`, `      ${r.acts.length ? `after ${r.acts.join(", ")}` : "as soon as it's drawn"}, from "${r.start}"${/^(ids|references|focus|errors|twice|hidden|server|leftovers)$/.test(r.id.split("/")[1]) ? `. ${r.why.replace(/^after .*?: /, "")}` : ""}`, `      ${r.info.file}  (${r.id}${r.reported ? `, shadcn-ui/ui#${r.reported}` : ""})`);
  const group = (title, note, rs) => {
    if (rs.length) {
      l.push("", `${title} (${rs.length})`, `  ${note}`);
      rs.forEach(show);
    }
  };
  const real = fresh.filter((r) => r.kind !== "choice");
  group("Broken since your copy was changed", "shadcn's own copy keeps these, and your file isn't the one that came from it.", real.filter((r) => r.whose === "changed"));
  group("Broken in shadcn's own copy too", "Already reported to shadcn, under the number beside each. Yours to fix or to live with.", real.filter((r) => r.whose === "shadcn"));
  group("Broken as it came", "The file does what shadcn's did. Look at the versions of the packages under it.", real.filter((r) => r.whose === "came"));
  group("Different from shadcn, maybe on purpose", "These never fail.", fresh.filter((r) => r.kind === "choice"));
  const lost = done.filter((d) => d.result.length === 1 && d.result[0].status === "not checked");
  if (lost.length) l.push("", `Not checked (${lost.length})`, ...lost.map((d) => `  ${d.name}: ${d.result[0].why}`));
  const some = done.filter((d) => !lost.includes(d)).flatMap((d) => d.result.filter((r) => r.status === "not checked").map((r) => `  ${d.name}: ${r.says}. ${r.why}`));
  if (some.length) l.push("", `Not checked, in components that were (${some.length})`, ...some);
  if (opt.verbose) l.push("", "Kept", ...done.flatMap((d) => d.result.filter((r) => r.status === "kept").map((r) => `  ${d.name}: ${r.says}`)));
  const kept = done.reduce((n, d) => n + d.result.filter((r) => r.status === "kept").length, 0), files = new Map(done.map((d) => [d.info.file, d.info.edited.length]));
  console.log([
    `${plural(files.size, "component")} read. Still doing what shadcn's did: ${[...files.values()].filter((n) => !n).length}. Changed: ${[...files.values()].filter(Boolean).length}.`,
    `${kept} promises kept, ${plural(fresh.length, "finding")}${aside ? `, and ${aside} put aside earlier` : ""}. ${seconds.toFixed(0)} seconds, in a simulated page. No browser was used, so nothing here is about sizes, colors, scrolling or touch.`,
    ...l
  ].join("\n"));
}
if (!await answer()) await main(process.argv.slice(2));
