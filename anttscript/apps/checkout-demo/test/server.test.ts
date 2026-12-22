import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { goodScreen } from "anttscript-screen";

// A stand-in for the API, so no key and no network are needed.
let api: ReturnType<typeof createServer>, server: typeof import("../server.ts").server, at = 0, sent: any = null;
before(async () => {
  api = createServer(async (req, res) => {
    let t = ""; for await (const c of req) t += c; sent = JSON.parse(t);
    const text = JSON.stringify({ screen: goodScreen, note: "hi" });
    res.writeHead(200, { "content-type": "text/event-stream" });
    const ev = (type: string, o: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`);
    ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
    ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } });
    ev("content_block_stop", { index: 0 });
    ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } });
    ev("message_stop", {}); res.end();
  });
  await new Promise<void>(r => api.listen(0, "127.0.0.1", r));
  process.env.ANTHROPIC_API_KEY = "not-a-real-key"; process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(api.address() as any).port}`;
  ({ server } = await import("../server.ts"));
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  at = (server.address() as any).port;
});
after(() => { server.close(); api.close(); server.closeAllConnections(); api.closeAllConnections(); });

const post = (body: unknown, headers: Record<string, string> = {}) => new Promise<{ status: number; body: any }>((done, fail) => {
  const r = request({ host: "127.0.0.1", port: at, path: "/api/build", method: "POST", headers: { host: `localhost:${at}`, origin: `http://localhost:${at}`, "content-type": "application/json", ...headers } }, async res => { let t = ""; for await (const c of res) t += c; done({ status: res.statusCode!, body: JSON.parse(t) }); });
  r.on("error", fail); r.end(JSON.stringify(body));
});
const ask = { request: "hide the fee", current: goodScreen, refused: [] };

test("asks the AI and passes its words back", async () => {
  const r = await post(ask);
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.match(r.body.text, /"note":"hi"/);
  assert.match(sent.messages[0].content, /hide the fee/); assert.ok(!sent.tools, "the AI gets no tools");
});
test("other websites can't use it", async () => {
  assert.equal((await post(ask, { origin: "https://evil.example" })).status, 403);
  assert.equal((await post(ask, { host: "evil.example" })).status, 403);
  assert.equal((await post(ask, { "content-type": "text/plain" })).status, 403);
});
test("odd requests are turned away", async () => {
  for (const bad of [{}, { ...ask, request: "" }, { ...ask, request: "x".repeat(501) }, { ...ask, current: { version: 1 } }, { ...ask, refused: "x" }]) assert.equal((await post(bad)).status, 400);
});
