import { contract } from "anttscript";
import { Checkout } from "./Checkout.tsx";

const cart = [{ name: "Desk lamp", cents: 4800 }];
const long = "Your cart, with everything you picked out for the new place";

export default contract(Checkout, {
  looks: {
    empty: { props: { title: "Your cart", items: [], feeCents: 0 }, width: 320 },
    ready: { props: { title: "Your cart", items: cart, feeCents: 495 }, width: 320, themes: ["light", "dark"] },
    readyHover: { props: { title: "Your cart", items: cart, feeCents: 495 }, width: 320, hover: "pay" },
    longTitle: { props: { title: long, items: cart, feeCents: 495 }, width: 320 },
    paying: { props: { title: "Your cart", items: cart, feeCents: 495, busy: true }, width: 320 },
  },
  styles: {
    pay: { background: "primary", color: "onPrimary", radius: "md" },
    cancel: { background: "quiet", color: "onQuiet", radius: "md" },
  },
  layout: {
    width: [320, 1920],
    trusted: { pay: [60, 160] },
    promises: {
      payVisible: s => s.inside("pay") && !s.covered("pay"),
      cancelVisible: s => s.inside("cancel") && !s.covered("cancel"),
      feeVisible: s => s.inside("fee"),
    },
  },
});
