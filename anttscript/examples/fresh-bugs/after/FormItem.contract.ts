import { contract } from "anttscript";
import { FormItem } from "./FormItem.tsx";

export default contract(FormItem, {
  life: {
    starts: { full: { label: "Email", error: null, bare: false }, bare: { label: "Email", error: null, bare: true } },
    acts: { goesWrong: { props: { error: "This isn't an address" } }, isFixed: { props: { error: null } } },
  },
});
