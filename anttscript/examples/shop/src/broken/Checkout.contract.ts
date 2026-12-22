import { contract } from "anttscript";
import { BrokenCheckout } from "./Checkout.tsx";

export default contract(BrokenCheckout, {
  looks: { ready: { props: { title: "Your cart", items: [{ name: "Desk lamp", cents: 4800 }], feeCents: 495 }, width: 390 } },
  styles: { pay: { background: "primary", color: "onPrimary", radius: "md" } },
  layout: { width: [320, 1920], promises: { payVisible: s => s.inside("pay"), cancelVisible: s => s.inside("cancel") } },
});
