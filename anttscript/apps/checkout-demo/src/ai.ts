// Finds an AI that can build screens. In a claude.ai artifact that is the
// viewer's own Claude. From `npm run demo` it is the local server, if it has a key.
import type { Builder } from "./loop.ts";
import { readReply, system, userMessage } from "./prompt.ts";

export interface Found { name: string; builder: Builder }
type Sample = (input: { role: "user" | "assistant"; content: string }[], opts?: { signal?: AbortSignal; cache?: boolean; modelTier?: string }) => Promise<{ text: string; truncated: boolean }>;
declare global { interface Window { claude?: { use(name: string): Promise<unknown>; hot?: { data?: unknown; snapshot(f: () => unknown): void; ready(f: (d: any) => void): void } } } }

export async function findAi(): Promise<Found | null> {
  if (window.claude?.use) {
    const sample = (await window.claude.use("sample").catch(() => null)) as Sample | null;
    if (sample) return { name: "Claude", builder: async (ask, signal) => {
      const r = await sample([{ role: "user", content: `${system}\n\n${userMessage(ask)}` }], { cache: false, ...(signal ? { signal } : {}) });
      return r.truncated ? { screen: null, note: "The AI's reply was cut short." } : readReply(r.text);
    } };
  }
  if (location.hostname !== "localhost" && location.hostname !== "127.0.0.1") return null;
  const status = await fetch("/api/status").then(r => (r.ok ? r.json() : null)).catch(() => null) as { ai?: boolean } | null;
  if (!status?.ai) return null;
  return { name: "Claude", builder: async (ask, signal) => {
    const r = await fetch("/api/build", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ask), ...(signal ? { signal } : {}) });
    const body = await r.json().catch(() => null) as { text?: string; error?: string } | null;
    if (!r.ok || typeof body?.text !== "string") throw new Error(body?.error ?? "The AI didn't answer.");
    return readReply(body.text);
  } };
}
