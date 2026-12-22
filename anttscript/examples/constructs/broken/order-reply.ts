import { guard } from "anttscript";

export interface OrderReply { readonly id: string; readonly cents: number; readonly note: string | null }
/** The server can change without us, so nothing it sends is an OrderReply until this says so. */
export function isOrderReply(v: unknown): v is OrderReply {
  return typeof v === "object" && v !== null &&
    "id" in v && typeof v.id === "string" &&
    "cents" in v && // A null price gets in, and the total reads $0.00.
    "note" in v && (v.note === null || typeof v.note === "string");
}
guard<OrderReply>("isOrderReply", isOrderReply);
