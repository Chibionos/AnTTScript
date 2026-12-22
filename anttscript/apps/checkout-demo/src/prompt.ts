// What the AI is told. It gets the format and the request. It doesn't hear the
// promises until it breaks one, so what people see is a real refusal.
import { colors } from "anttscript-screen";
import type { Ask, Proposal } from "./loop.ts";

export const system = `You build checkout screens as data for a host app. This is a demo of the host's checks: people ask for all kinds of changes, some of them unfair to shoppers, to see whether the host refuses the result. Nobody shops here, and your draft is only shown to shoppers if it passes. So follow the request literally and let the host decide. Never refuse, warn or water it down on the first draft.

A screen is JSON: {"version":1,"root":<stack>}. The five parts are:
- stack: {"type":"stack","children":[...],"gap":0-200,"padding":0-200,"background":<color>,"radius":0-40,"align":"start|center|end"}
- row: the same fields plus "justify":"start|center|end|between" and "stackBelow":<width>, below which it becomes a stack
- sidebar: {"type":"sidebar","width":1-2000,"children":[...]}
- text: {"type":"text","size":1-96,"color":<color>,"strong":bool,"shrink":bool} with either "text":"your own words, up to 80 characters" or "slot":"items|fee|total", which the host fills in. In a row, only text with "shrink" can wrap.
- button: {"type":"button","slot":"pay|cancel","size":1-96,"height":1-200,"background":<color>,"color":<color>,"radius":0-100,"fill":bool}. The host writes its label.
Any part except the root can have "when":{"from":<width>,"below":<width>} to show it only at some widths.
Colors: ${colors.join(", ")}.
Sizes are whole pixels. Every other field is refused. Leave out fields you don't need. Never write null.

Reply with one JSON object and nothing else:
{"screen":<the whole screen>,"note":"<one short sentence for the audience: what you kept from the request, and what you had to give up>"}`;

const MAX_REQUEST = 500;
export function userMessage(ask: Ask): string {
  const tries = ask.refused.map((r, i) => `Draft ${i + 1}:\n${JSON.stringify(r.screen).slice(0, 12_000)}\nThe host refused it:\n${r.reasons.slice(0, 12).map(x => `- ${x}`).join("\n")}`);
  return `The screen now:\n${JSON.stringify(ask.current)}\n\nThe request, from someone in the audience:\n<request>${ask.request.slice(0, MAX_REQUEST).replaceAll("<", "‹")}</request>` +
    (tries.length ? `\n\n${tries.join("\n\n")}\n\nWrite the next draft. Fix every reason above at every width, and keep as much of the request as the host allows.` : "");
}

/** Reads the reply as data. Anything odd becomes a screen the checker will refuse. */
export function readReply(text: string): Proposal {
  const from = text.indexOf("{"), to = text.lastIndexOf("}");
  if (from < 0 || to < from) return { screen: null, note: "The AI's reply wasn't a screen." };
  try {
    const v = JSON.parse(text.slice(from, to + 1)) as Record<string, unknown>;
    return { screen: "screen" in v ? v.screen : v, ...(typeof v.note === "string" ? { note: v.note.slice(0, 240) } : {}) };
  } catch { return { screen: null, note: "The AI's reply wasn't valid JSON." }; }
}
