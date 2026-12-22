// Makes the folder that Chrome loads: packages/extension/dist.
import { copyFileSync, mkdirSync } from "node:fs";
import * as esbuild from "esbuild";
const here = f => new URL(f, import.meta.url).pathname;
mkdirSync(here("dist"), { recursive: true });
await esbuild.build({ entryPoints: [here("src/content.ts"), here("src/background.ts")], outdir: here("dist"), bundle: true, format: "iife", target: "chrome120" });
copyFileSync(here("src/manifest.json"), here("dist/manifest.json"));
console.log("In Chrome: chrome://extensions, Developer mode, Load unpacked, then pick packages/extension/dist");
