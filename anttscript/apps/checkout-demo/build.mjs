// Makes one self-contained page: dist/index.html.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as esbuild from "esbuild";
const require = createRequire(import.meta.url), here = f => new URL(f, import.meta.url);
const face = (family, pkg, name, weight) => `@font-face{font-family:"${family}";font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${readFileSync(require.resolve(`@fontsource/${pkg}/files/${name}-latin-${weight}-normal.woff2`)).toString("base64")}) format("woff2")}`;
const fonts = [face("AnTT Inter", "inter", "inter", 400), face("AnTT Inter", "inter", "inter", 600), face("Schibsted Grotesk", "schibsted-grotesk", "schibsted-grotesk", 400), face("Schibsted Grotesk", "schibsted-grotesk", "schibsted-grotesk", 700)].join("\n");
const js = (await esbuild.build({ entryPoints: [here("src/main.ts").pathname], bundle: true, format: "esm", target: "es2022", write: false, charset: "utf8", legalComments: "none", minifySyntax: true })).outputFiles[0].text;
let page = readFileSync(here("src/page.html"), "utf8");
for (const [slot, text] of [["/*FONTS*/", fonts], ["/*STYLE*/", readFileSync(here("src/style.css"), "utf8")], ["/*SCRIPT*/", js.replaceAll("</script", "<\\/script")]]) page = page.replace(slot, () => text);
mkdirSync(here("dist/"), { recursive: true });
writeFileSync(here("dist/index.html"), page);
console.log(`dist/index.html, ${(page.length / 1024).toFixed(0)} KB`);
