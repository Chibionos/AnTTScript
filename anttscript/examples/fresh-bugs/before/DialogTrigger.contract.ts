import { contract } from "anttscript";
import { DialogTrigger } from "./DialogTrigger.tsx";

export default contract(DialogTrigger, {
  life: {
    starts: { closed: { startsOpen: false }, open: { startsOpen: true } },
    acts: { open: p => { p.focus("Open"); p.press("Open"); }, close: p => p.press("Close") },
  },
});
