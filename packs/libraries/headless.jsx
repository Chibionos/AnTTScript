import * as React from "react"
import * as aria from "../aria/promises.mjs"
import { InForm, Page, useHeld } from "./parts.jsx"
const O = { "data-antt": "opener" }
// Headless UI marks the highlighted choice with data-focus, and leaves the focus on the list.
const lit = focus => (focus ? { "data-highlighted": "" } : {})
const dialog = alert => ({ Dialog, DialogBackdrop, DialogPanel, DialogTitle, Description }) => function View(p) {
  const [now, set] = React.useState(!!p.openAtFirst), open = p.stuck ? true : now, tell = v => { p.onOpenChange(v); set(v) }
  return <Page><button {...O} aria-expanded={open} onClick={() => tell(true)}>Open</button><Dialog open={open} onClose={tell} role={alert ? "alertdialog" : "dialog"}><DialogBackdrop data-antt="backdrop" /><DialogPanel><DialogTitle>Delete the file?</DialogTitle><Description>It can't be undone.</Description><input aria-label="Name" /><button data-antt="close" onClick={() => tell(false)}>Not now</button></DialogPanel></Dialog></Page>
}
const words = { apple: "Apple", pear: "Pear", plum: "Plum" }
export const pack = {
  // Every dialog covers the page. One that's open from the start has nothing to give the focus back to, since a dialog doesn't know its button.
  "dialog": { ...aria.without(aria.dialog(), { starts: ["notModal", "openAtFirst"], promises: ["startsOpen"] }), draw: dialog(false) },
  // It never says when it opens, no parent can hold it, and the focus stays on the button unless you ask for more.
  "popover": { ...aria.without(aria.popover(), { starts: ["parentHolds", "parentRefuses", "modal"], promises: ["focusGoesIn", "parentDecides", "restIsBack"], calls: ["saysEachChangeOnce"] }), draw: ({ Popover, PopoverButton, PopoverPanel, CloseButton }) => () => <Page><Popover><PopoverButton {...O}>Size</PopoverButton><PopoverPanel data-antt="box"><input aria-label="Width" /><CloseButton data-antt="close">Done</CloseButton></PopoverPanel></Popover></Page> },
  // It has no ticks, no menu inside a menu, and doesn't say when it opens.
  "menu": { ...aria.without(aria.menu(), { starts: ["inside"], promises: ["tickIsHeard", "insideOpens"], calls: ["oncePerPick", "saysEachChangeOnce"] }), draw: ({ Menu, MenuButton, MenuItems, MenuItem }) => p => <Page><Menu><MenuButton {...O}>Edit</MenuButton><MenuItems modal={p.modal ?? true}>{["Copy", "Paste", "Print", "Ruler"].map(n => <MenuItem key={n} disabled={n === "Paste"}>{({ focus }) => <button data-antt={n.toLowerCase()} {...lit(focus)} onClick={() => p.onPick(n)}>{n}</button>}</MenuItem>)}</MenuItems></Menu></Page> },
  "listbox": { ...aria.select(), draw: ({ Listbox, ListboxButton, ListboxOptions, ListboxOption }) => function View(p) {
    const s = useHeld({ stuck: p.stuck, stuckAt: null, first: p.value, value: "value", initial: "defaultValue", onValue: "onChange", call: p.onValueChange })
    return <Page><InForm {...p}><Listbox name="fruit" disabled={p.off} {...s}><ListboxButton {...O} aria-label="Fruit">{({ value }) => <>{words[value] ?? "Pick a fruit"}</>}</ListboxButton><ListboxOptions>{Object.entries(words).map(([v, l]) => <ListboxOption key={v} value={v} disabled={v === "plum"}>{({ focus }) => <span {...lit(focus)}>{l}</span>}</ListboxOption>)}</ListboxOptions></Listbox></InForm></Page>
  } },
  "combobox": { ...aria.combobox(), draw: ({ Combobox, ComboboxInput, ComboboxOptions, ComboboxOption }) => function View(p) {
    const [q, setQ] = React.useState(""), found = ["Apple", "Apricot", "Pear", "Plum"].filter(i => i.toLowerCase().includes(q.toLowerCase()))
    return <Page><InForm {...p}><Combobox name="fruit" disabled={p.off} {...(p.value ? { defaultValue: p.value } : {})} onChange={v => p.onValueChange(v)} onClose={() => setQ("")}><ComboboxInput aria-label="Fruit" displayValue={v => v ?? ""} onChange={e => setQ(e.target.value)} /><ComboboxOptions>{found.length === 0 && <span data-antt="empty">Nothing fits</span>}{found.map(i => <ComboboxOption key={i} value={i} disabled={i === "Plum"}>{i}</ComboboxOption>)}</ComboboxOptions></Combobox></InForm></Page>
  } },
  "tabs": { ...aria.tabs(), draw: ({ TabGroup, TabList, Tab, TabPanels, TabPanel }) => p => <TabGroup vertical={!!p.vertical} {...(p.stuck ? { selectedIndex: 0 } : {})} onChange={i => p.onValueChange(["account", "billing", "password"][i])}><TabList aria-label="Settings"><Tab>Account</Tab><Tab disabled>Billing</Tab><Tab>Password</Tab></TabList><TabPanels><TabPanel>One</TabPanel><TabPanel>Three</TabPanel><TabPanel>Two</TabPanel></TabPanels></TabGroup> },
  // It never says when it opens, and no parent can hold it.
  "disclosure": { ...aria.without(aria.collapsible(), { starts: ["parentRefuses"], calls: ["saysEachChangeOnce"] }), draw: ({ Disclosure, DisclosureButton, DisclosurePanel }) => p => <Disclosure defaultOpen={!!p.openAtFirst}><DisclosureButton {...O} disabled={!!p.off}>More</DisclosureButton><DisclosurePanel><span data-antt="inside">Yes</span></DisclosurePanel></Disclosure> },
  "checkbox": { ...aria.tick("checkbox", { mixed: true }), draw: ({ Checkbox, Field, Label }) => function View(p) { const s = useHeld({ stuck: p.stuck, stuckAt: false, first: p.start, value: "checked", initial: "defaultChecked", onValue: "onChange", call: p.onChange }); return <InForm {...p}><Field><Checkbox name="news" value="yes" indeterminate={!!p.mixed} disabled={!!p.off} {...s} /><Label data-antt="label">News</Label></Field></InForm> } },
  "switch": { ...aria.tick("switch"), draw: ({ Switch, Field, Label }) => function View(p) { const s = useHeld({ stuck: p.stuck, stuckAt: false, first: p.start, value: "checked", initial: "defaultChecked", onValue: "onChange", call: p.onChange }); return <InForm {...p}><Field><Switch name="news" value="yes" disabled={!!p.off} {...s} /><Label data-antt="label">News</Label></Field></InForm> } },
  "radio-group": { ...aria.radio(), except: { ...aria.radio().except, server: "not compared for this one yet" }, draw: ({ RadioGroup, Radio }) => function View(p) { const s = useHeld({ stuck: p.stuck, first: p.value, value: "value", initial: "defaultValue", onValue: "onChange", call: p.onValueChange }); return <InForm {...p}><RadioGroup name="size" aria-label="Size" disabled={!!p.off} {...s}>{[["s", "Small"], ["m", "Medium"], ["l", "Large"]].map(([v, l]) => <Radio key={v} value={v} aria-label={l} disabled={v === "m"} />)}</RadioGroup></InForm> } },
}
