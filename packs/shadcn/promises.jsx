/* eslint-disable */
// What shadcn/ui's components should always do, whoever restyles them. Each entry
// draws your own copy the way the docs do, says what a person can do with it, and
// what has to be true after every order of those acts.
//
// kind "must"    someone is stopped, misled or left out when it breaks
// kind "choice"  shadcn decided it and you may well have decided otherwise. It is
//                told once and never fails
// `when` says which cases a promise is about. One that never met its case is
// reported as not checked.
import * as React from "react"

const none = () => {}, last = acts => acts[acts.length - 1], before = acts => acts[acts.length - 2]
const must = (says, when, holds) => ({ kind: "must", says, when, holds }), choice = (says, when, holds) => ({ kind: "choice", says, when, holds })
const always = () => true, after = (...names) => (_page, acts) => names.includes(last(acts)), only = (...names) => (_page, acts) => acts.length === names.length && names.every((n, i) => acts[i] === n)
/** Time passes after the page has been drawn again, a little at a time, as it does in a browser. */
const later = (p, ms) => { (globalThis.__antt.later ??= []).push([p, ms]) }
const slow = 500
/** A popup covers what opened it, so that can only be pressed while it's closed. */
const opener = "[data-antt=opener]:not([aria-expanded=true])"
/** The page after a popup opened and was closed again, straight away. */
const popup = (role, trigger, { by = "open", closers = ["escape"] } = {}) => ({
  opens: must(`${by === "openByKey" ? "The keyboard opens it" : "Pressing the button opens it"}`, only(by), page => page.has(role)),
  escapeCloses: must("Escape closes it", (_p, a) => last(a) === "escape" && a.includes(by), page => !page.has(role)),
  focusComesBack: must("After closing, the focus is back on what opened it", (_p, a) => a.length === 2 && a[0] === by && closers.includes(a[1]), page => page.focused(trigger)),
})
const named = role => page => { const by = page.attr(role, "aria-labelledby"); return !!page.attr(role, "aria-label") || (!!by && by.split(/\s+/).some(id => page.text(`[id="${id}"]`).trim() !== "")) }
/** Base UI leaves a closed list on the page, hidden. What opened it says that it's closed. */
const closed = page => page.attr("[data-antt=opener]", "aria-expanded") === "false" || !page.has("[role=listbox]")
const portal = { leftovers: "React keeps its own listeners on the page once something was drawn outside the component", hidden: "nobody leaves a page and comes back to an open popup often enough" }

const dialogLike = (P, { cancel, focus = true }) => {
  const T = `[data-antt=opener]`, role = "[role=dialog],[role=alertdialog]"
  return {
    popup: role,
    draw: ui => function View({ onOpenChange }) {
      const Root = ui[P], Trigger = ui[`${P}Trigger`], Content = ui[`${P}Content`], Title = ui[`${P}Title`], Description = ui[`${P}Description`], Cancel = cancel && ui[cancel]
      return <Root onOpenChange={o => onOpenChange(o)}><Trigger data-antt="opener">Open</Trigger><Content>{Title && <Title>Delete the file?</Title>}{Description && <Description>It can't be undone.</Description>}<input aria-label="Name" />{Cancel && <Cancel data-antt="cancel">Not now</Cancel>}</Content></Root>
    },
    starts: { docs: { onOpenChange: none } },
    acts: { open: p => { p.focus(opener); p.press(opener); later(p, slow) }, escape: p => { p.key("Escape"); later(p, slow) }, type: p => p.type("Name", "Ann"), ...(cancel ? { cancel: p => { p.press("[data-antt=cancel]"); later(p, slow) } } : {}), tab: p => p.key("Tab") },
    promises: {
      ...popup(role, T, { closers: ["escape", "cancel"] }),
      hasAName: must("A screen reader says what it is", page => page.has(role), named(role)),
      ...(focus ? { focusGoesIn: must("Opening it moves the focus inside", only("open"), page => page.focused(role)) } : {}),
      ...(cancel ? { cancelCloses: must("Its own close button closes it", (_p, a) => last(a) === "cancel", page => !page.has(role)) } : {}),
    },
    except: portal,
  }
}
const menuLike = (P, attr = {}) => {
  const T = "[data-antt=opener]", role = "[role=menu]"
  return {
    popup: role,
    draw: ui => function View({ onPick }) {
      const Root = ui[P], Trigger = ui[`${P}Trigger`], Content = ui[`${P}Content`], Item = ui[`${P}Item`], on = v => ({ onClick: () => onPick(v) })
      return <Root><Trigger data-antt="opener">Open</Trigger><Content><Item {...on("Profile")}>Profile</Item><Item {...on("Billing")}>Billing</Item><Item disabled {...on("API")}>API</Item></Content></Root>
    },
    starts: { docs: { onPick: none } },
    acts: { openByKey: p => { p.focus(opener); p.key("ArrowDown"); later(p, slow) }, down: p => { p.key("ArrowDown"); later(p, 50) }, end: p => { p.key("End"); later(p, 50) }, enter: p => { p.key("Enter"); later(p, slow) }, escape: p => { p.key("Escape"); later(p, slow) } },
    promises: {
      ...popup(role, T, { by: "openByKey" }),
      enterCloses: must("Enter on an item closes the menu", only("openByKey", "enter"), page => !page.has(role)),
      disabledSaysSo: must("A screen reader is told which item is disabled", page => page.has(role), page => page.count("[role=menuitem][aria-disabled=true],[role=menuitem][data-disabled]") === 1),
    },
    calls: { neverADisabledOne: must("Enter never picks a disabled item", log => log.length > 0, log => log.every(c => c.args[0] !== "API")) },
    except: portal, ...attr,
  }
}
/** A box, a switch or a button that is on or off. */
const toggleLike = (P, { on = "aria-checked", prop = "defaultChecked", call = "onCheckedChange", role }) => ({
  draw: ui => function View({ onChange, off, start }) { const C = ui[P]; return <div data-off={!!off}><C aria-label="Bold" disabled={off} {...{ [prop]: start, [call]: v => onChange(v) }} /></div> },
  starts: { off: { onChange: none }, on: { start: true, onChange: none }, disabled: { off: true, onChange: none } },
  acts: { press: p => p.press(role), space: p => { p.focus(role); p.key(" ") } },
  promises: {
    flips: must("Pressing it, or Space, turns it on and off, and a screen reader hears which", (page, a) => a.length > 0 && page.attr("[data-off]", "data-off") !== "true", (page, a, start) => (page.attr(role, on) === "true") === ((a.length % 2 === 1) !== (start === "on"))),
    disabledStays: must("A disabled one can't be changed", page => page.attr("[data-off]", "data-off") === "true", page => page.attr(role, on) === "false" && page.disabled(role)),
  },
  calls: { saysTheNewValue: must("It reports true or false, in turn", log => log.length > 0, log => log.every((c, i) => typeof c.args[0] === "boolean" && (i === 0 || c.args[0] !== log[i - 1].args[0]))) },
})
/** Something with a header that shows and hides the rest. */
const openLike = (draw, promises = {}) => ({
  draw, starts: { docs: {} }, acts: { press: p => { p.press("[data-antt=opener]"); later(p, slow) }, key: p => { p.focus("[data-antt=opener]"); p.key("Enter"); later(p, slow) } },
  promises: {
    opensAndCloses: must("Pressing the header shows the text, and pressing it again hides it", (_p, a) => a.length > 0, (page, a) => page.has("[data-antt=inside]") === (a.length % 2 === 1)),
    saysSo: must("A screen reader hears whether it's open", always, (page, a) => page.attr("[data-antt=opener]", "aria-expanded") === String(a.length % 2 === 1)),
    ...promises,
  },
})

export const pack = {
  "dialog": { needs: ["Dialog", "DialogTrigger", "DialogContent", "DialogTitle"], ...dialogLike("Dialog", { cancel: "DialogClose" }) },
  "alert-dialog": { needs: ["AlertDialog", "AlertDialogTrigger", "AlertDialogContent", "AlertDialogTitle", "AlertDialogCancel"], ...dialogLike("AlertDialog", { cancel: "AlertDialogCancel" }) },
  "sheet": { needs: ["Sheet", "SheetTrigger", "SheetContent", "SheetTitle"], ...dialogLike("Sheet", { cancel: "SheetClose" }) },
  "drawer": { needs: ["Drawer", "DrawerTrigger", "DrawerContent", "DrawerTitle"], ...dialogLike("Drawer", { cancel: "DrawerClose", focus: false /* Vaul leaves the focus where it was, on purpose. */ }) },
  "dropdown-menu": { needs: ["DropdownMenu", "DropdownMenuTrigger", "DropdownMenuContent", "DropdownMenuItem"], ...menuLike("DropdownMenu") },
  "popover": {
    needs: ["Popover", "PopoverTrigger", "PopoverContent"], popup: "[role=dialog]",
    draw: ui => function View() { return <ui.Popover><ui.PopoverTrigger data-antt="opener">Open</ui.PopoverTrigger><ui.PopoverContent><input aria-label="Width" /></ui.PopoverContent></ui.Popover> },
    starts: { docs: {} }, acts: { open: p => { p.focus(opener); p.press(opener); later(p, slow) }, escape: p => { p.key("Escape"); later(p, slow) }, type: p => p.type("Width", "10") },
    promises: { ...popup("[role=dialog]", "[data-antt=opener]"), focusGoesIn: must("Opening it moves the focus inside", (_p, a) => a.length === 1 && a[0] === "open", page => page.focused("[role=dialog]")) },
    except: portal,
  },
  "tooltip": {
    needs: ["Tooltip", "TooltipTrigger", "TooltipContent", "TooltipProvider"], popup: "[data-antt=tip]",
    draw: ui => function View() { return <ui.TooltipProvider><ui.Tooltip><ui.TooltipTrigger data-antt="opener">Save</ui.TooltipTrigger><ui.TooltipContent><p data-antt="tip">Saves your work</p></ui.TooltipContent></ui.Tooltip></ui.TooltipProvider> },
    starts: { docs: {} }, acts: { tab: p => { p.key("Tab"); later(p, 1000) }, escape: p => { p.key("Escape"); later(p, slow) } },
    promises: { keyboardShowsIt: must("Someone using a keyboard sees it too", only("tab"), page => page.has("[data-antt=tip]")), escapeHidesIt: must("Escape hides it, without moving the focus", only("tab", "escape"), page => !page.has("[data-antt=tip]") && page.focused("[data-antt=opener]")) },
    except: { ...portal, ids: "a tooltip's text is drawn twice, once for screen readers" },
  },
  "select": {
    needs: ["Select", "SelectTrigger", "SelectValue", "SelectContent", "SelectItem"], popup: "[role=listbox]",
    draw: ui => function View({ onValueChange, off, value }) {
      const list = [["apple", "Apple"], ["pear", "Pear"], ["plum", "Plum"]]
      // Base UI shows a label only for what is in `items`. Radix ignores it.
      return <div data-off={!!off}><ui.Select items={list.map(([value, label]) => ({ value, label }))} disabled={off} defaultValue={value} onValueChange={v => onValueChange(v)}><ui.SelectTrigger data-antt="opener" aria-label="Fruit"><ui.SelectValue placeholder="Pick a fruit" /></ui.SelectTrigger><ui.SelectContent>{list.map(([v, l]) => <ui.SelectItem key={v} value={v} disabled={v === "plum"}>{l}</ui.SelectItem>)}</ui.SelectContent></ui.Select></div>
    },
    starts: { docs: { onValueChange: none }, chosen: { value: "pear", onValueChange: none }, disabled: { off: true, onValueChange: none } },
    acts: { openByKey: p => { p.focus(opener); p.key("ArrowDown"); later(p, slow) }, down: p => { p.key("ArrowDown"); later(p, 50) }, enter: p => { p.key("Enter"); later(p, slow) }, escape: p => { p.key("Escape"); later(p, slow) } },
    promises: {
      opens: must("The keyboard opens it", (page, a) => a.length === 1 && a[0] === "openByKey" && page.attr("[data-off]", "data-off") !== "true", page => page.has("[role=listbox]")),
      escapeCloses: must("Escape closes it", (_p, a) => last(a) === "escape" && a.includes("openByKey"), closed),
      focusComesBack: must("After closing, the focus is back on the box", (page, a) => a.length === 2 && a[0] === "openByKey" && ["escape", "enter"].includes(a[1]) && page.attr("[data-off]", "data-off") !== "true", page => page.focused("[data-antt=opener]")),
      showsALabel: must("The box shows a choice's name or the hint, never its code", always, page => /^(Pick a fruit|Apple|Pear)\W*$/.test(page.text("[data-antt=opener]").trim())),
      disabledStaysClosed: must("A disabled one never opens", page => page.attr("[data-off]", "data-off") === "true", closed),
    },
    calls: { onlyRealOptions: must("It only reports a choice that can be made", log => log.length > 0, log => log.every(c => ["apple", "pear"].includes(c.args[0]))) },
    except: portal,
  },
  "command": {
    needs: ["Command", "CommandInput", "CommandList", "CommandEmpty", "CommandGroup", "CommandItem"],
    draw: ui => function View({ onPick }) { const C = ui; return <C.Command><C.CommandInput placeholder="Search" aria-label="Search" /><C.CommandList><C.CommandEmpty><span data-antt="empty">No results</span></C.CommandEmpty><C.CommandGroup heading="All"><C.CommandItem onSelect={onPick}>Calendar</C.CommandItem><C.CommandItem onSelect={onPick}>Billing</C.CommandItem><C.CommandItem disabled onSelect={onPick}>Calculator</C.CommandItem></C.CommandGroup></C.CommandList></C.Command> },
    starts: { docs: { onPick: none } },
    acts: { bill: p => p.type("Search", "bill"), nothing: p => p.type("Search", "zzz"), clear: p => p.type("Search", ""), down: p => { p.focus("Search"); p.key("ArrowDown") }, enter: p => { p.focus("Search"); p.key("Enter") } },
    promises: {
      oneHighlight: must("One row is highlighted at most", always, page => page.count("[role=option][aria-selected=true]") <= 1),
      findsIt: must("Typing leaves only what fits", after("bill"), page => page.has("Billing") && !page.has("Calendar")),
      saysNothingFits: must("It says so when nothing fits", after("nothing"), page => page.has("[data-antt=empty]") && page.count("[role=option]") === 0),
    },
    calls: { neverADisabledOne: must("Enter never picks a disabled row", log => log.length > 0, log => log.every(c => !/calculator/i.test(c.args[0]))) },
  },
  "command (dialog)": {
    file: "command", needs: ["CommandDialog", "CommandInput", "CommandList", "CommandItem"], popup: "[role=dialog]",
    draw: ui => function View() { const [open, setOpen] = React.useState(false), C = ui; return <><button data-antt="opener" aria-expanded={open} onClick={() => setOpen(true)}>Search</button><C.CommandDialog open={open} onOpenChange={setOpen}>{C.Command && !C.__wrapped ? <C.Command><C.CommandInput placeholder="Search" /><C.CommandList><C.CommandItem>Calendar</C.CommandItem></C.CommandList></C.Command> : <><C.CommandInput placeholder="Search" /><C.CommandList><C.CommandItem>Calendar</C.CommandItem></C.CommandList></>}</C.CommandDialog></> },
    starts: { docs: {} }, acts: { open: p => { p.focus(opener); p.press(opener); later(p, slow) }, escape: p => { p.key("Escape"); later(p, slow) } },
    promises: {
      opens: must("Pressing the button opens it", only("open"), page => page.has("[role=dialog]")),
      escapeCloses: must("Escape closes it", (_p, a) => last(a) === "escape" && a.includes("open"), page => !page.has("[role=dialog]")),
      hasAName: must("A screen reader says what it is", page => page.has("[role=dialog]"), named("[role=dialog]")),
      closedMeansGone: must("While it's closed, a screen reader finds none of it on the page", page => !page.has("[role=dialog]"), page => !page.has("[data-slot=dialog-title]") && !page.has("#root .sr-only h2")),
    },
    except: { ...portal, focus: "not in this pack yet" },
  },
  "tabs": {
    needs: ["Tabs", "TabsList", "TabsTrigger", "TabsContent"],
    draw: ui => function View({ onValueChange }) { return <ui.Tabs defaultValue="a" onValueChange={v => onValueChange(v)}><ui.TabsList><ui.TabsTrigger value="a">Account</ui.TabsTrigger><ui.TabsTrigger value="b">Password</ui.TabsTrigger><ui.TabsTrigger value="c" disabled>Billing</ui.TabsTrigger></ui.TabsList><ui.TabsContent value="a">One</ui.TabsContent><ui.TabsContent value="b">Two</ui.TabsContent></ui.Tabs> },
    starts: { docs: { onValueChange: none } },
    acts: { first: p => { p.press("Account"); later(p, 50) }, second: p => { p.press("Password"); later(p, 50) }, right: p => { p.focus("Account"); p.key("ArrowRight"); later(p, 50) }, third: p => { p.press("[role=tab]:last-child"); later(p, 50) } },
    promises: {
      oneTab: must("One tab is chosen, and a screen reader hears which", always, page => page.count("[role=tab][aria-selected=true]") === 1),
      itsPanel: must("The panel below belongs to the chosen tab", always, page => page.text("[role=tabpanel]:not([hidden])") === (page.attr("Account", "aria-selected") === "true" ? "One" : "Two")),
      pressingChooses: must("Pressing a tab opens it", only("second"), page => page.attr("Password", "aria-selected") === "true"),
      arrowsMove: must("The arrow keys go from tab to tab", only("right"), page => page.focused("Password")),
    },
    calls: { neverADisabledOne: must("A disabled tab is never chosen", log => log.length > 0, log => log.every(c => c.args[0] !== "c")) },
    except: { hidden: "in Base UI a panel loses its label when it was hidden and shown, and its text stays" },
  },
  "accordion": {
    needs: ["Accordion", "AccordionItem", "AccordionTrigger", "AccordionContent"],
    // Radix asks for `type`. Base UI ignores it, and closes the last one by itself.
    ...openLike(ui => function View() { const { type, collapsible } = { type: "single", collapsible: true }; return <ui.Accordion {...(ui.__on === "base" ? {} : { type, collapsible })}><ui.AccordionItem value="a"><ui.AccordionTrigger data-antt="opener">Is it free?</ui.AccordionTrigger><ui.AccordionContent><span data-antt="inside">Yes</span></ui.AccordionContent></ui.AccordionItem></ui.Accordion> }),
  },
  "collapsible": { needs: ["Collapsible", "CollapsibleTrigger", "CollapsibleContent"], ...openLike(ui => function View() { return <ui.Collapsible><ui.CollapsibleTrigger data-antt="opener">More</ui.CollapsibleTrigger><ui.CollapsibleContent><span data-antt="inside">Yes</span></ui.CollapsibleContent></ui.Collapsible> }) },
  "checkbox": { needs: ["Checkbox"], ...toggleLike("Checkbox", { role: "[role=checkbox]" }) },
  "switch": { needs: ["Switch"], ...toggleLike("Switch", { role: "[role=switch]" }) },
  "toggle": { needs: ["Toggle"], ...toggleLike("Toggle", { on: "aria-pressed", prop: "defaultPressed", call: "onPressedChange", role: "[aria-pressed]" }) },
  "radio-group": {
    needs: ["RadioGroup", "RadioGroupItem"],
    draw: ui => function View({ onValueChange, off }) { return <ui.RadioGroup aria-label="Size" defaultValue="s" disabled={off} onValueChange={v => onValueChange(v)}><ui.RadioGroupItem value="s" aria-label="Small" /><ui.RadioGroupItem value="m" aria-label="Medium" /><ui.RadioGroupItem value="l" aria-label="Large" disabled /></ui.RadioGroup> },
    starts: { docs: { onValueChange: none }, disabled: { off: true, onValueChange: none } },
    acts: { medium: p => { p.press("Medium"); later(p, 50) }, large: p => { p.press("Large"); later(p, 50) }, down: p => { p.focus("Small"); p.key("ArrowDown"); later(p, 50) } },
    promises: { oneChosen: must("One choice is made, and a screen reader hears which", always, page => page.count("[role=radio][aria-checked=true]") === 1), pressingChooses: must("Pressing a choice makes it", (_p, a, start) => start === "docs" && a.length === 1 && a[0] === "medium", page => page.checked("Medium") === true) },
    calls: { neverADisabledOne: must("A disabled choice is never made", log => log.length > 0, log => log.every(c => c.args[0] === "s" || c.args[0] === "m")) },
  },
  "toggle-group": {
    needs: ["ToggleGroup", "ToggleGroupItem"],
    draw: ui => function View() { return <ui.ToggleGroup aria-label="Style" {...(ui.__on === "base" ? { multiple: true } : { type: "multiple" })}><ui.ToggleGroupItem value="b" aria-label="Bold">B</ui.ToggleGroupItem><ui.ToggleGroupItem value="i" aria-label="Italic">I</ui.ToggleGroupItem></ui.ToggleGroup> },
    starts: { docs: {} }, acts: { bold: p => p.press("Bold"), italic: p => p.press("Italic"), right: p => { p.focus("Bold"); p.key("ArrowRight"); later(p, 50) } },
    promises: { flips: must("Each button turns on and off by itself", always, (page, a) => ["Bold", "Italic"].every(n => (page.attr(n, "aria-pressed") === "true") === (a.filter(x => x === n.toLowerCase()).length % 2 === 1))), arrowsMove: must("The arrow keys go from button to button", only("right"), page => page.focused("Italic")) },
  },
  "slider": {
    needs: ["Slider"],
    draw: ui => function View({ thumbs, onValueChange, ...p }) { return <div data-thumbs={thumbs}><ui.Slider {...p} onValueChange={v => onValueChange([v].flat())} /></div> },
    starts: { docs: { defaultValue: [33], max: 100, step: 1, thumbs: 1, onValueChange: none }, range: { defaultValue: [25, 50], thumbs: 2, onValueChange: none }, nothing: { thumbs: 1, onValueChange: none }, atTheEnd: { defaultValue: [100], max: 100, thumbs: 1, onValueChange: none } },
    acts: { right: p => { p.focus("[role=slider],input[type=range]".split(",")[0]); p.key("ArrowRight") }, rightInput: p => { p.focus("[type=range]"); p.key("ArrowRight") } },
    promises: { oneHandleEach: must("It draws one handle for each value", always, page => String(Math.max(page.count("[role=slider]"), page.count("[type=range]"))) === page.attr("[data-thumbs]", "data-thumbs")) },
    calls: { staysInRange: must("It never reports a value outside its range", log => log.length > 0, log => log.every(c => c.args[0].every(n => n >= 0 && n <= 100))) },
  },
  "progress": {
    needs: ["Progress"], draw: ui => ui.Progress,
    starts: { docs: { value: 33 }, zero: { value: 0 }, done: { value: 100 } }, acts: { half: { props: { value: 50 } } },
    promises: { saysItsValue: must("A screen reader hears how far it is", always, (page, a, start) => page.attr("[role=progressbar]", "aria-valuenow") === String(last(a) === "half" ? 50 : { docs: 33, zero: 0, done: 100 }[start])) },
  },
  "pagination": {
    needs: ["Pagination", "PaginationContent", "PaginationItem", "PaginationLink"],
    draw: ui => function View() { const U = ui; return <U.Pagination><U.PaginationContent>{U.PaginationPrevious && <U.PaginationItem><U.PaginationPrevious href="/1" /></U.PaginationItem>}<U.PaginationItem><U.PaginationLink data-antt="one" href="/1">1</U.PaginationLink></U.PaginationItem><U.PaginationItem><U.PaginationLink data-antt="two" href="/2" isActive>2</U.PaginationLink></U.PaginationItem>{U.PaginationEllipsis && <U.PaginationItem><U.PaginationEllipsis /></U.PaginationItem>}</U.PaginationContent></U.Pagination> },
    starts: { docs: {} }, acts: {},
    promises: {
      linksAreLinks: must("A page number is announced as a link", always, page => page.attr("[data-antt=one]", "role") === null && page.attr("[data-antt=one]", "href") === "/1"),
      currentIsMarked: must("A screen reader hears which page you're on", always, page => page.attr("[data-antt=two]", "aria-current") === "page" && page.attr("[data-antt=one]", "aria-current") === null),
      morePagesCanBeHeard: must("Text written for screen readers isn't hidden from them", page => page.has(".sr-only"), page => page.count("[aria-hidden=true] .sr-only,[aria-hidden=''] .sr-only") === 0),
    },
  },
  "input-group": {
    needs: ["InputGroup", "InputGroupAddon", "InputGroupInput", "InputGroupTextarea"],
    draw: ui => function View({ area }) { const Box = area ? ui.InputGroupTextarea : ui.InputGroupInput; return <ui.InputGroup><Box aria-label="Message" /><ui.InputGroupAddon align={area ? "block-end" : "inline-end"}><span data-antt="beside">0/280</span></ui.InputGroupAddon></ui.InputGroup> },
    starts: { input: { area: false }, textarea: { area: true } }, acts: { press: p => p.press("[data-antt=beside]"), type: p => p.type("Message", "hi") },
    promises: { focusesTheBox: must("Pressing the text beside the box puts the cursor in it", after("press"), page => page.focused("Message")) },
  },
  "field": {
    needs: ["Field", "FieldLabel", "FieldError"],
    draw: ui => function View({ errors }) { return <ui.Field><ui.FieldLabel htmlFor="antt-name">Name</ui.FieldLabel><input id="antt-name" /><ui.FieldError errors={errors} /></ui.Field> },
    starts: { none: {}, one: { errors: [{ message: "Too short" }] }, same: { errors: [{ message: "Too short" }, { message: "Too short" }] }, gap: { errors: [undefined, { message: "Too short" }] } },
    acts: { fixed: { props: { errors: [] } }, broken: { props: { errors: [{ message: "Required" }] } } },
    promises: { isAnnounced: must("An error is read out when it appears", after("broken"), page => page.text("[role=alert]") === "Required"), goesAway: must("A fixed error goes away", after("fixed"), page => !page.has("[role=alert]")), eachOnce: must("The same error is shown once", (page, a, start) => start === "same" && a.length === 0, page => page.text("[role=alert]") === "Too short") },
  },
  "form": {
    needs: ["Form", "FormField", "FormItem", "FormLabel", "FormControl", "FormMessage"], with: ["react-hook-form"],
    draw: (ui, { "react-hook-form": hook }) => function View({ onSubmit }) {
      const form = hook.useForm({ defaultValues: { name: "" } }), U = ui
      return <U.Form {...form}><form onSubmit={form.handleSubmit(v => onSubmit(v.name))}><U.FormField control={form.control} name="name" rules={{ required: "Enter a name" }} render={({ field }) => <U.FormItem><U.FormLabel>Name</U.FormLabel><U.FormControl><input {...field} /></U.FormControl>{U.FormDescription && <U.FormDescription>Others see it.</U.FormDescription>}<U.FormMessage /></U.FormItem>} /><button type="submit">Save</button></form></U.Form>
    },
    starts: { docs: { onSubmit: none } }, acts: { save: p => p.press("Save"), type: p => p.type("Name", "Ann"), clear: p => p.type("Name", "") },
    promises: {
      errorIsRead: must("A screen reader hears the error with the box", page => page.attr("Name", "aria-invalid") === "true", page => (page.attr("Name", "aria-describedby") ?? "").split(/\s+/).some(id => id && page.text(`[id="${id}"]`).includes("Enter a name"))),
      markedWrong: must("Saving an empty box marks it as wrong", only("save"), page => page.attr("Name", "aria-invalid") === "true"),
    },
    calls: { neverEmpty: must("It never saves an empty name", log => log.length > 0, log => log.every(c => c.args[0] !== "")) },
  },
  "form (no description)": {
    file: "form", needs: ["Form", "FormField", "FormItem", "FormLabel", "FormControl"], with: ["react-hook-form"],
    draw: (ui, { "react-hook-form": hook }) => function View() { const form = hook.useForm({ defaultValues: { name: "" } }), U = ui; return <U.Form {...form}><U.FormField control={form.control} name="name" render={({ field }) => <U.FormItem><U.FormLabel>Name</U.FormLabel><U.FormControl><input {...field} /></U.FormControl></U.FormItem>} /></U.Form> },
    starts: { docs: {} }, acts: {}, promises: {},
  },
  "calendar": {
    needs: ["Calendar"],
    draw: ui => function View({ held, onSelect }) {
      const [date, setDate] = React.useState(new Date(2026, 0, 12)), [month, setMonth] = React.useState(new Date(2026, 0, 1))
      return <ui.Calendar mode="single" selected={date} onSelect={d => { setDate(d); onSelect(d ? d.getDate() : null) }} {...(held ? { month, onMonthChange: setMonth } : { defaultMonth: month })} />
    },
    starts: { docs: { onSelect: none }, monthHeld: { held: true, onSelect: none } },
    // The chosen day is the one that the keyboard reaches.
    acts: { chosen: p => p.focus("[role=gridcell][aria-selected=true] button"), right: p => p.key("ArrowRight"), enter: p => p.key("Enter"), next: p => p.press("[aria-label*='ext']") },
    promises: {
      arrowMoves: must("The arrow keys go from day to day", (page, a) => a.length === 2 && a[0] === "chosen" && a[1] === "right", page => page.focused("[role=grid]") && !page.focused("[role=gridcell][aria-selected=true]")),
      oneChosen: must("One day is chosen at most", always, page => page.count("[role=gridcell][aria-selected=true]") <= 1),
    },
    except: { hidden: "React DayPicker goes back to its first month when it was hidden, and nothing is lost by that" },
  },
  "input-otp": {
    needs: ["InputOTP", "InputOTPGroup", "InputOTPSlot"],
    draw: ui => function View({ onComplete }) { return <ui.InputOTP maxLength={4} aria-label="Code" onComplete={v => onComplete(v)}><ui.InputOTPGroup>{[0, 1, 2, 3].map(i => <ui.InputOTPSlot key={i} index={i} />)}</ui.InputOTPGroup></ui.InputOTP> },
    starts: { docs: { onComplete: none } }, acts: { two: p => p.type("Code", "12"), four: p => p.type("Code", "1234"), paste: p => { p.type("Code", ""); p.paste("Code", "123456") } },
    promises: { neverTooLong: must("It holds no more than its length", always, page => page.value("Code").length <= 4) },
    calls: { onlyWhenFull: must("It says it's done only when every box is filled", log => log.length > 0, log => log.every(c => c.args[0].length === 4)) },
  },
  "combobox": {
    needs: ["Combobox", "ComboboxInput", "ComboboxContent", "ComboboxEmpty", "ComboboxList", "ComboboxItem"], popup: "[role=listbox]",
    draw: ui => function View({ onValueChange }) { const U = ui, items = ["Next.js", "SvelteKit", "Nuxt.js"]; return <U.Combobox items={items} onValueChange={v => onValueChange(v)}><U.ComboboxInput placeholder="Pick" /><U.ComboboxContent><U.ComboboxEmpty><span data-antt="empty">No items</span></U.ComboboxEmpty><U.ComboboxList>{i => <U.ComboboxItem key={i} value={i}>{i}</U.ComboboxItem>}</U.ComboboxList></U.ComboboxContent></U.Combobox> },
    starts: { docs: { onValueChange: none } },
    acts: { nu: p => { p.type("[placeholder=Pick]", "nu"); later(p, slow) }, nothing: p => { p.type("[placeholder=Pick]", "zzz"); later(p, slow) }, down: p => { p.focus("[placeholder=Pick]"); p.key("ArrowDown"); later(p, slow) }, enter: p => { p.focus("[placeholder=Pick]"); p.key("Enter"); later(p, slow) }, escape: p => { p.focus("[placeholder=Pick]"); p.key("Escape"); later(p, slow) } },
    promises: {
      typingOpens: must("Typing opens the list with what fits", only("nu"), page => page.texts("[role=option]").join() === "Nuxt.js"),
      saysNothingFits: must("It says so when nothing fits", only("nothing"), page => page.has("[data-antt=empty]")),
      escapeCloses: must("Escape closes it", (_p, a) => a.length === 2 && ["nu", "down"].includes(a[0]) && a[1] === "escape", page => !page.has("[role=listbox]")),
    },
    calls: { onlyRealOptions: must("It only reports a real choice", log => log.length > 0, log => log.every(c => c.args[0] === null || ["Next.js", "SvelteKit", "Nuxt.js"].includes(c.args[0]))) },
    except: portal,
  },
  "sidebar": {
    needs: ["SidebarProvider", "Sidebar", "SidebarContent", "SidebarTrigger"],
    draw: ui => function View() { const U = ui; return <U.SidebarProvider><U.Sidebar collapsible="icon" data-antt="bar"><U.SidebarContent>Home</U.SidebarContent></U.Sidebar><main><U.SidebarTrigger data-antt="trigger" /><input aria-label="Notes" /></main></U.SidebarProvider> },
    starts: { docs: {} }, acts: { trigger: p => p.press("[data-antt=trigger]"), shortcut: p => p.key("b", { ctrl: true }) },
    promises: {
      buttonToggles: must("Its button opens and closes it each time", (_p, a) => a.length > 0 && !a.includes("shortcut"), (page, a) => page.attr("[data-state]", "data-state") === (a.length % 2 ? "collapsed" : "expanded")),
      shortcutToggles: choice("Ctrl+B opens and closes it", (_p, a) => a.length > 0 && !a.includes("trigger"), (page, a) => page.attr("[data-state]", "data-state") === (a.length % 2 ? "collapsed" : "expanded")),
      buttonHasAName: must("A screen reader says what its button does", always, page => page.text("[data-antt=trigger]").trim() !== "" || !!page.attr("[data-antt=trigger]", "aria-label")),
    },
  },
  "sidebar (loading)": { file: "sidebar", needs: ["SidebarMenuSkeleton"], draw: ui => ui.SidebarMenuSkeleton, starts: { docs: {}, icon: { showIcon: true } }, acts: {}, promises: {} },
}
