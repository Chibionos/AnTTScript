import { law } from "anttscript";

export interface Order { readonly items: number; readonly stock: number; readonly busy: boolean }
export const canPay = (o: Order): boolean => o.items > 0 && !o.busy && o.items <= o.stock;
export const pay = (o: Order): Order | "rejected" => (canPay(o) ? { ...o, busy: true } : "rejected");
law("payButton", (o: Order) => canPay(o) === (pay(o) !== "rejected"));
