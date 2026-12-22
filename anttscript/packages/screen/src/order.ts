// What the host knows. The screen can't change any of it.
export interface Order {
  readonly items: readonly { readonly name: string; readonly cents: number; readonly quantity: number }[];
  readonly feeCents: number;
}
export type Phase = "ready" | "paying";
export const phases: readonly Phase[] = ["ready", "paying"];

export const total = (o: Order): number => o.items.reduce((sum, i) => sum + i.cents * i.quantity, 0) + o.feeCents;
export function money(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error("money must be a whole number of cents");
  return `$${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

export interface Line { label: string; amount: string }
/** The host's words for each slot. */
export function slotLines(slot: "items" | "fee" | "total", o: Order): Line[] {
  if (slot === "fee") return [{ label: "Service fee", amount: money(o.feeCents) }];
  if (slot === "total") return [{ label: "Total", amount: money(total(o)) }];
  return o.items.map(i => ({ label: i.quantity > 1 ? `${i.name} × ${i.quantity}` : i.name, amount: money(i.cents * i.quantity) }));
}
export const buttonLabel = (slot: "pay" | "cancel", phase: Phase): string =>
  slot === "cancel" ? "Cancel" : phase === "paying" ? "Paying…" : "Pay";

export const sampleOrder: Order = {
  items: [{ name: "Desk lamp", cents: 4800, quantity: 1 }, { name: "Notebook", cents: 650, quantity: 2 }],
  feeCents: 495,
};
