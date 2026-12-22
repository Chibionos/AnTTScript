// Fetches one report file with the reader's own GitHub access. It only ever
// asks for files on a report branch, and only for a page on github.com.
declare const chrome: any;
export const allowed = (url: string): boolean => /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/raw\/refs\/heads\/antt\/pr-\d+\/(report\.json|[\w-]+\.png)$/.test(url);

if (typeof chrome !== "undefined") chrome.runtime.onMessage.addListener((m: { url?: unknown }, from: { url?: string }, answer: (r: unknown) => void) => {
  if (typeof m?.url !== "string" || !allowed(m.url) || !from.url?.startsWith("https://github.com/")) { answer({ error: "not allowed" }); return false; }
  (async () => {
    const r = await fetch(m.url as string, { credentials: "include", cache: "no-store" });
    if (!r.ok) return { status: r.status };
    if ((m.url as string).endsWith(".json")) return { status: 200, text: await r.text() };
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return { error: "not a picture" };
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { status: 200, data: `data:image/png;base64,${btoa(s)}` };
  })().then(answer, () => answer({ error: "no connection" }));
  return true;
});
