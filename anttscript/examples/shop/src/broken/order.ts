// The button is live, and the click does nothing.
import { law } from "anttscript";

export interface Order { readonly items: number; readonly stock: number; readonly busy: boolean }
export const canPay = (o: Order): boolean => o.items > 0 && !o.busy;
export const pay = (o: Order): Order | "rejected" => (o.items > 0 && !o.busy && o.items <= o.stock ? { ...o, busy: true } : "rejected");
law("payButton", (o: Order) => canPay(o) === (pay(o) !== "rejected"));
