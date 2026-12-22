// Serves the demo on this computer only, and asks Claude when a key is set.
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import type { Ask } from "./src/loop.ts";
import { system, userMessage } from "./src/prompt.ts";
import { parseScreen } from "anttscript-screen";

const port = Number(process.env.PORT ?? 4321), model = process.env.ANTT_MODEL ?? "claude-opus-5-6";
const hasKey = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE || existsSync(join(homedir(), ".config/anthropic")));
const client = hasKey ? new Anthropic() : null;
const page = new URL("./dist/index.html", import.meta.url);

export function readAsk(v: any): Ask | null {
  const current = parseScreen(v?.current);
  if (typeof v?.request !== "string" || !v.request.trim() || v.request.length > 500 || !current.ok || !Array.isArray(v.refused) || v.refused.length > 6) return null;
  return { request: v.request, current: current.screen, refused: v.refused.map((r: any) => ({ screen: r?.screen ?? null, broken: [], reasons: Array.isArray(r?.reasons) ? r.reasons.slice(0, 12).map((x: unknown) => String(x).slice(0, 400)) : [] })) };
}

async function build(ask: Ask, signal: AbortSignal): Promise<string> {
  const reply = await client!.beta.messages.stream({
    model, max_tokens: 16_000, system, thinking: { type: "adaptive" }, output_config: { effort: "low" }, // quick, because people are watching
    betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    messages: [{ role: "user", content: userMessage(ask) }],
  }, { signal }).finalMessage();
  if (reply.stop_reason !== "end_turn") throw new Error(reply.stop_reason === "refusal" ? "it declined this request" : `it stopped early (${reply.stop_reason})`);
  return reply.content.map(b => (b.type === "text" ? b.text : "")).join("");
}

let busy = 0;
export const server = createServer(async (req, res) => {
  const send = (code: number, body: unknown) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(body)); };
  const host = req.headers.host ?? "", at = (server.address() as { port: number }).port;
  // Another website must not be able to spend this computer's key.
  if (host !== `localhost:${at}` && host !== `127.0.0.1:${at}`) return send(403, { error: "This demo answers only on this computer." });
  if (req.method === "GET" && req.url === "/") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(readFileSync(page)); }
  if (req.method === "GET" && req.url === "/api/status") return send(200, { ai: hasKey });
  if (req.method !== "POST" || req.url !== "/api/build") return send(404, { error: "Not found." });
  if (req.headers.origin !== `http://${host}` || !req.headers["content-type"]?.startsWith("application/json")) return send(403, { error: "Only the demo page can ask." });
  if (!client) return send(503, { error: "No key is set." });
  if (busy >= 2) return send(429, { error: "It's still working on the last one." });
  let text = "";
  for await (const c of req) { text += c; if (text.length > 200_000) return send(413, { error: "That's too long." }); }
  let ask: Ask | null = null;
  try { ask = readAsk(JSON.parse(text)); } catch { /* not JSON */ }
  if (!ask) return send(400, { error: "That isn't a request this demo understands." });
  const stop = new AbortController();
  res.on("close", () => { if (!res.writableEnded) stop.abort(); });
  busy++;
  try { send(200, { text: await build(ask, stop.signal) }); } catch (e) {
    if (stop.signal.aborted) return;
    console.error(e instanceof Error ? e.message : e);
    send(502, { error: e instanceof Anthropic.AuthenticationError ? "the key was refused" : e instanceof Anthropic.RateLimitError ? "it's over its rate limit" : e instanceof Anthropic.APIConnectionError ? "there's no connection" : e instanceof Anthropic.APIError ? `the API answered ${e.status}` : (e as Error).message });
  } finally { busy--; }
});
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").at(-1)!)) server.listen(port, "127.0.0.1", () => console.log(`Open http://localhost:${port}\n${hasKey ? `Claude builds the screens (${model}).` : "No AI key is set, so the built-in builder answers. To use Claude: ant auth login, or set ANTHROPIC_API_KEY."}`));
