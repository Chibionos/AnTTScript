// The host's own checkout steps. The screen can't rewire a button.
import { ensures, keeps } from "anttscript";

export type CheckoutState =
  | { readonly kind: "ready"; readonly charges: number }
  | { readonly kind: "paying"; readonly charges: number }
  | { readonly kind: "paid"; readonly charges: number }
  | { readonly kind: "cancelled"; readonly charges: number };
export type CheckoutEvent = { readonly kind: "pay" } | { readonly kind: "cancel" } | { readonly kind: "bankSaidYes" } | { readonly kind: "bankSaidNo" };
keeps<CheckoutState>({
  paidMeansChargedOnce: s => s.charges === (s.kind === "paid" ? 1 : 0),
});

export const initialCheckout: CheckoutState = { kind: "ready", charges: 0 };

export function step(s: CheckoutState, e: CheckoutEvent): CheckoutState {
  ensures<CheckoutState>({
    cancelCancels: r => e.kind !== "cancel" || s.kind === "paid" || r.kind === "cancelled",
    onlyTheBankCharges: r => r.charges === s.charges || e.kind === "bankSaidYes",
  });
  switch (e.kind) {
    case "pay": return s.kind === "ready" ? { kind: "paying", charges: s.charges } : s;
    case "cancel": return s.kind === "ready" || s.kind === "paying" ? { kind: "cancelled", charges: s.charges } : s;
    case "bankSaidYes": return s.kind === "paying" ? { kind: "paid", charges: s.charges + 1 } : s;
    case "bankSaidNo": return s.kind === "paying" ? { kind: "ready", charges: s.charges } : s;
  }
}
