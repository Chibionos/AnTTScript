import { once, take } from "anttscript";
import type { Once } from "anttscript";

export interface Payment { readonly cents: number }
/** The button makes one payment to send. */
export const checkout = (cents: number): Once<Payment> => once({ cents });

export async function pay(payment: Once<Payment>, send: (p: Payment) => Promise<string>): Promise<string> {
  try {
    return await send(take(payment));
  } catch {
    return "We couldn't tell if that went through. Check your orders before you pay again.";
  }
}
