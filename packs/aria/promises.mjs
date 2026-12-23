// What a dialog, a menu or a tab should always do, whichever library draws it.
// The promises come from the ARIA Authoring Practices and from what the web's own
// controls do. A library needs only a file that says how each one is drawn:
// what opens it has data-antt="opener", and so on.
//
// must: someone is stopped, misled or left out when it breaks.
// choice: libraries differ here on purpose. A pack says what its library chose.
// The last word, if any, says why the case may never come up.
export const must = (says, when, holds, unmet) => ({ kind: "must", says, when, holds, unmet }), choice = (says, when, holds, unmet) => ({ kind: "choice", says, when, holds, unmet });
export const always = () => true, only = (...names) => (_page, acts) => acts.length === names.length && names.every((n, i) => acts[i] === n);
const none = () => {}, last = a => a[a.length - 1], started = (...names) => (_p, _a, s) => names.includes(s), both = (...fs) => (...x) => fs.every(f => f(...x)), not = f => (...x) => !f(...x);
const opener = "[data-antt=opener]", shut = `${opener}:not([aria-expanded=true])`, slow = 500, short = 60;
/** The text of what an attribute such as aria-labelledby points at. */
const pointed = (page, part, attr) => (page.attr(part, attr) ?? "").split(/\s+/).filter(Boolean).map(id => page.text(`[id="${id}"]`).trim()).join(" ");
const isNamed = part => page => !!page.attr(part, "aria-label") || pointed(page, part, "aria-labelledby") !== "";
/** Everything beside an open modal is out of reach, and in reach again once it's gone. */
const outOfReach = page => page.has("[aria-hidden=true] [data-antt=page],[data-antt=page][aria-hidden=true],[inert] [data-antt=page],[data-antt=page][inert],[role=dialog][aria-modal=true],[role=alertdialog][aria-modal=true]");
const free = page => !page.has("[aria-hidden=true] [data-antt=page],[data-antt=page][aria-hidden=true],[inert] [data-antt=page],[data-antt=page][inert]");
/** Presses what covers the page. A pointer gets there even where a screen reader can't. */
const pressBehind = p => {
  const e = document.querySelector("[data-antt=backdrop]");
  if (!e || e.style.pointerEvents === "none") return p.press("[data-antt=nothing]");
  for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) e.dispatchEvent(new (t[0] === "p" ? window.PointerEvent ?? window.MouseEvent : window.MouseEvent)(t, { bubbles: true, cancelable: true, composed: true, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, view: window }));
};
/** A key goes up a moment after it went down, and Radix moves the focus in between. */
const holdKey = key => { const e = document.activeElement ?? document.body, send = t => e.dispatchEvent(new window.KeyboardEvent(t, { key, code: key, bubbles: true, cancelable: true, composed: true })); send("keydown"); setTimeout(() => send("keyup"), 40); };
/** Space on a button: it's pressed when the key goes up, unless the component said that it would do that itself. */
const pressSpace = () => { const e = document.activeElement ?? document.body, send = t => e.dispatchEvent(new window.KeyboardEvent(t, { key: " ", code: "Space", bubbles: true, cancelable: true, composed: true })), down = send("keydown"), up = send("keyup"); if (down && up && e.tagName === "BUTTON") e.click(); };
/** Tab goes on from where the focus is, even from something that Tab itself skips, and never into what's inert. */
const pressTab = shift => {
  const e = document.activeElement ?? document.body, send = t => e.dispatchEvent(new window.KeyboardEvent(t, { key: "Tab", code: "Tab", shiftKey: shift, bubbles: true, cancelable: true, composed: true }));
  if (send("keydown")) {
    const all = [...document.querySelectorAll("button,a[href],input,textarea,select,summary,[tabindex],[contenteditable]")].filter(x => x === e || (x.tabIndex >= 0 && !x.disabled && !x.closest("[inert]") && ![...ancestors(x)].some(a => a.inert))), i = all.indexOf(e);
    (i < 0 ? all[shift ? all.length - 1 : 0] : all[(i + (shift ? -1 : 1) + all.length) % all.length])?.focus();
  }
  (document.activeElement ?? document.body).dispatchEvent(new window.KeyboardEvent("keyup", { key: "Tab", code: "Tab", bubbles: true }));
};
function* ancestors(e) { for (let a = e; a; a = a.parentElement) yield a; }
const leftovers = { leftovers: "React keeps its own listeners where a popup was drawn", hidden: "an open popup is seldom hidden and shown again" };
/** The same set without what a library doesn't have or doesn't claim. A drawing says why beside it. */
export const without = (def, { starts = [], promises = [], calls = [] }) => { const drop = (o = {}, l) => { for (const n of l) if (!(n in o)) throw Error(`there is no ${n} to leave out`); return Object.fromEntries(Object.entries(o).filter(([k]) => !l.includes(k))); }; return { ...def, starts: drop(def.starts, starts), promises: drop(def.promises, promises), calls: drop(def.calls, calls) }; };
/** Whether each report differs from the one before it. */
const turns = (log, name) => { const l = log.filter(c => c.name === name).map(c => c.args[0]); return l.every((v, i) => typeof v === "boolean" && (i === 0 || v !== l[i - 1])); };

export function dialog({ alert = false } = {}) {
  const box = alert ? "[role=alertdialog]" : "[role=dialog]", open = page => page.has(box), refuses = (_p, _a, s) => s === "parentRefuses";
  return {
    popup: box,
    starts: { docs: { onOpenChange: none }, parentHolds: { held: true, onOpenChange: none }, openAtFirst: { openAtFirst: true, onOpenChange: none }, parentRefuses: { stuck: true, onOpenChange: none }, ...(alert ? {} : { notModal: { modal: false, onOpenChange: none } }) },
    acts: { open: p => { p.focus(shut); p.press(shut); p.wait(slow); }, escape: p => { p.key("Escape"); p.wait(slow); }, close: p => { p.press("[data-antt=close]"); p.wait(slow); }, behind: p => { pressBehind(p); p.wait(slow); }, tab: () => pressTab(false), back: () => pressTab(true) },
    promises: {
      opens: must("Pressing the button opens it", both(only("open"), not(refuses)), open),
      startsOpen: must("It can be open from the start", (_p, a, s) => s === "openAtFirst" && !a.length, open),
      hasAName: must("A screen reader says what it is", open, isNamed(box)),
      isDescribed: must("A screen reader reads its description", open, page => pointed(page, box, "aria-describedby") !== ""),
      focusGoesIn: must("Opening it moves the focus inside", both(only("open"), not(refuses)), page => page.focused(box)),
      focusStaysIn: must("While it covers the page, Tab stays inside it", (page, a, s) => open(page) && !["notModal", "openAtFirst", "parentRefuses"].includes(s) && ["tab", "back"].includes(last(a)), page => page.focused(box)),
      restIsOutOfReach: must("While it covers the page, a screen reader can't reach the rest", (page, a, s) => open(page) && s !== "notModal" && a.length > 0, outOfReach),
      restIsBack: must("Once it's gone, the rest of the page can be reached again", (page, a) => !open(page) && a.length > 1, free, "the rest of the page was never put out of reach"),
      escapeCloses: must("Escape closes it", both((_p, a) => last(a) === "escape", not(refuses)), page => !open(page)),
      buttonCloses: must("Its own close button closes it", both((_p, a) => last(a) === "close", not(refuses)), page => !open(page)),
      behindIt: alert ? must("Pressing behind it doesn't close it, since it asks for an answer", (_p, a) => last(a) === "behind", open) : must("Pressing behind it closes it", both((_p, a) => last(a) === "behind", not(refuses)), page => !open(page)),
      focusComesBack: must("After closing, the focus is back on what opened it", (_p, a, s) => a.length === 2 && a[0] === "open" && ["escape", "close"].includes(a[1]) && s !== "parentRefuses", page => page.focused(opener)),
      parentDecides: must("When the parent keeps it open, it stays open", refuses, open),
    },
    calls: { saysEachChangeOnce: must("It reports opening and closing in turn, once each", (log, s) => log.length > 0 && s !== "parentRefuses", log => turns(log, "onOpenChange")) },
    except: leftovers,
  };
}
export function popover() {
  const box = "[data-antt=box]", open = page => page.has(box);
  return {
    popup: box,
    starts: { docs: { onOpenChange: none }, parentHolds: { held: true, onOpenChange: none }, parentRefuses: { stuck: true, onOpenChange: none }, modal: { modal: true, onOpenChange: none } },
    acts: { open: p => { p.focus(shut); p.press(shut); p.wait(slow); }, again: p => { p.press(`${opener}[aria-expanded=true]`); p.wait(slow); }, escape: p => { p.key("Escape"); p.wait(slow); }, close: p => { p.press("[data-antt=close]"); p.wait(slow); }, outside: p => { p.press("[data-antt=page]"); p.wait(slow); }, type: p => p.type("Width", "10") },
    promises: {
      opens: must("Pressing the button opens it", (_p, a, s) => a.length === 1 && a[0] === "open" && s !== "parentRefuses", open),
      saysSo: must("A screen reader hears whether it's open", always, page => page.attr(opener, "aria-expanded") === String(open(page))),
      focusGoesIn: must("Opening it moves the focus inside", (_p, a, s) => a.length === 1 && a[0] === "open" && s !== "parentRefuses", page => page.focused("[role=dialog]")),
      againCloses: must("Pressing the button again closes it", (_p, a, s) => last(a) === "again" && s !== "parentRefuses", page => !open(page)),
      escapeCloses: must("Escape closes it", (_p, a, s) => last(a) === "escape" && s !== "parentRefuses", page => !open(page)),
      outsideCloses: must("Pressing elsewhere closes it", (_p, a, s) => last(a) === "outside" && s !== "parentRefuses", page => !open(page)),
      focusComesBack: must("After Escape or its close button, the focus is back on the button", (_p, a, s) => a.length === 2 && a[0] === "open" && ["escape", "close"].includes(a[1]) && s !== "parentRefuses", page => page.focused(opener)),
      restIsBack: must("Once it's gone, the rest of the page can be reached again", (page, a) => !open(page) && a.length > 1, free, "the rest of the page was never put out of reach"),
      parentDecides: must("When the parent keeps it open, it stays open", started("parentRefuses"), open),
    },
    calls: { saysEachChangeOnce: must("It reports opening and closing in turn, once each", (log, s) => log.length > 0 && s !== "parentRefuses", log => turns(log, "onOpenChange")) },
    except: leftovers,
  };
}
/** Items: Copy, Paste (disabled), Print, and a tick box called Ruler. With `more`, also a menu inside called Share, which has Mail. */
export function menu({ skipsDisabled = true } = {}) {
  const box = "[role=menu]", open = page => page.has(box), at = name => page => page.focused(name) || page.attr("[role=menuitem][data-highlighted]", "data-antt") === name.toLowerCase();
  return {
    popup: box,
    starts: { docs: { onPick: none, onRuler: none, onOpenChange: none }, notModal: { modal: false, onPick: none, onRuler: none, onOpenChange: none }, inside: { more: true, onPick: none, onRuler: none, onOpenChange: none } },
    acts: { openByKey: p => { p.focus(shut); p.key("ArrowDown"); p.wait(slow); }, press: p => { p.press(shut); p.wait(slow); }, down: p => { p.key("ArrowDown"); p.wait(short); }, end: p => { p.key("End"); p.wait(short); }, letter: p => { p.key("r"); p.wait(short); }, enter: p => { p.key("Enter"); p.wait(slow); }, right: p => { p.key("ArrowRight"); p.wait(slow); }, escape: p => { p.key("Escape"); p.wait(slow); } },
    promises: {
      keyOpens: must("The down arrow opens it, on the first item", only("openByKey"), page => open(page) && at("Copy")(page)),
      pressOpens: must("Pressing the button opens it", only("press"), open),
      downMoves: skipsDisabled ? must("The down arrow goes to the next item that can be used", only("openByKey", "down"), at("Print")) : must("The down arrow goes to the next item, also a disabled one, so that it can be heard", only("openByKey", "down"), at("Paste")),
      letterFinds: must("A letter goes to the item that starts with it", only("openByKey", "letter"), at("Ruler")),
      enterPicks: must("Enter on an item closes the menu", only("openByKey", "enter"), page => !open(page)),
      escapeCloses: must("Escape closes it", (_p, a, s) => last(a) === "escape" && s !== "inside", page => !open(page)),
      focusComesBack: must("After closing, the focus is back on the button", (_p, a, s) => a.length === 2 && ["openByKey", "press"].includes(a[0]) && a[1] === "escape", page => page.focused(opener)),
      restIsBack: must("Once it's gone, the rest of the page can be reached again", (page, a) => !open(page) && a.length > 1, free, "the rest of the page was never put out of reach"),
      disabledSaysSo: must("A screen reader hears which item is disabled", open, page => page.attr("[data-antt=paste]", "aria-disabled") === "true"),
      tickIsHeard: must("A screen reader hears whether a tick is on", open, page => ["true", "false"].includes(page.attr("[data-antt=ruler]", "aria-checked"))),
      insideOpens: must("The right arrow opens the menu inside, on its first item", (page, a, s) => s === "inside" && a.length === 3 && a[0] === "openByKey" && a[1] === "end" && a[2] === "right", page => page.count(box) === 2 && page.focused("Mail")),
    },
    calls: { neverADisabledOne: must("A disabled item is never picked", log => log.some(c => c.name === "onPick"), log => log.every(c => c.args[0] !== "Paste")), oncePerPick: must("The tick turns on and off in turn", log => log.some(c => c.name === "onRuler"), log => turns(log, "onRuler")), saysEachChangeOnce: must("It reports opening and closing in turn, once each", log => log.some(c => c.name === "onOpenChange"), log => turns(log, "onOpenChange")) },
    except: leftovers,
  };
}
/** Choices: Apple, Pear, Plum (disabled). The list is in a form, under the name "fruit". */
export function select() {
  const box = "[role=listbox]", isOpen = page => page.attr(opener, "aria-expanded") === "true", off = (_p, _a, s) => s === "disabled", names = { apple: "Apple", pear: "Pear", "": "Pick a fruit" };
  const shown = page => page.text(opener).replace(/[^\w ]/g, "").trim();
  return {
    popup: box,
    starts: { docs: { onValueChange: none, onSend: none, onReset: none }, chosen: { value: "pear", onValueChange: none, onSend: none, onReset: none }, disabled: { off: true, onValueChange: none, onSend: none, onReset: none }, parentRefuses: { stuck: true, onValueChange: none, onSend: none, onReset: none } },
    acts: { openByKey: p => { p.focus(shut); p.key("ArrowDown"); p.wait(slow); }, press: p => { p.press(shut); p.wait(slow); }, down: p => { p.key("ArrowDown"); p.wait(short); }, letter: p => { p.key("p"); p.wait(short); }, enter: p => { p.key("Enter"); p.wait(slow); }, escape: p => { p.key("Escape"); p.wait(slow); }, send: p => { p.press("Send"); p.wait(short); }, reset: p => { p.press("Start again"); p.wait(short); } },
    promises: {
      opens: must("The down arrow, or pressing it, opens it", (page, a, s) => !off(page, a, s) && a.length === 1 && ["openByKey", "press"].includes(a[0]), isOpen),
      escapeCloses: must("Escape closes it", (_p, a) => last(a) === "escape", page => !isOpen(page)),
      focusComesBack: must("After closing, the focus is back on the box", (page, a, s) => !off(page, a, s) && a.length === 2 && a[0] === "openByKey" && ["escape", "enter"].includes(a[1]), page => page.focused(opener)),
      showsALabel: must("The box shows a choice's name or the hint, never its code", always, page => Object.values(names).includes(shown(page))),
      hasAName: must("A screen reader says what the box is for", always, isNamed(opener)),
      startsAtTheChosen: must("It opens on the choice that was made", (_p, a, s) => s === "chosen" && a.length === 1 && a[0] === "openByKey", page => page.focused("[role=option][aria-selected=true]") || page.has("[role=option][aria-selected=true][data-highlighted],[role=option][aria-selected=true][data-focus]")),
      oneChosen: must("One choice is marked at most", page => page.has("[role=option]"), page => page.count("[role=option][aria-selected=true]") <= 1),
      disabledStaysShut: must("A disabled one never opens", off, page => !isOpen(page)),
      parentDecides: must("When the parent keeps the old value, it's still shown", started("parentRefuses"), page => shown(page) === "Pick a fruit"),
      restIsBack: must("Once it's shut, the rest of the page can be reached again", (page, a) => !isOpen(page) && a.length > 1, free, "the rest of the page was never put out of reach"),
      resetGoesBack: must("Resetting the form brings back the first value", (_p, a, s) => last(a) === "reset" && s !== "parentRefuses", (page, _a, s) => shown(page) === names[s === "chosen" ? "pear" : ""]),
    },
    calls: {
      onlyRealOptions: must("It only reports a choice that can be made", log => log.some(c => c.name === "onValueChange"), log => log.filter(c => c.name === "onValueChange").every(c => ["apple", "pear", "", null, undefined].includes(c.args[0]))),
      sendsWhatItSays: must("A form sends the last choice", (log, s) => s !== "parentRefuses" && s !== "disabled" && log.some(c => c.name === "onSend"), (log, s) => { let now = s === "chosen" ? "pear" : ""; return log.every(c => { if (c.name === "onReset") { now = s === "chosen" ? "pear" : ""; return true; } if (c.name === "onValueChange") { now = c.args[0] ?? ""; return true; } return (c.args[0].fruit ?? "") === now; }); }),
    },
    except: leftovers,
  };
}
/** Tabs: Account, Billing (disabled), Password. Their panels say One, Three and Two. */
export function tabs({ arrowsChoose = true } = {}) {
  const chosen = name => page => page.attr(name, "aria-selected") === "true", ofChosen = { Account: "One", Password: "Two" }, now = page => (chosen("Password")(page) ? "Password" : "Account");
  return {
    starts: { docs: { onValueChange: none }, standing: { vertical: true, onValueChange: none }, parentRefuses: { stuck: true, onValueChange: none } },
    acts: { first: p => { p.press("Account"); p.wait(short); }, last: p => { p.press("Password"); p.wait(short); }, off: p => { p.press("Billing"); p.wait(short); }, next: p => { p.focus("Account"); p.key("ArrowRight"); p.wait(short); }, below: p => { p.focus("Account"); p.key("ArrowDown"); p.wait(short); }, end: p => { p.focus("Account"); p.key("End"); p.wait(short); }, home: p => { p.focus("Password"); p.key("Home"); p.wait(short); } },
    promises: {
      oneTab: must("One tab is chosen, and a screen reader hears which", always, page => page.count("[role=tab][aria-selected=true]") === 1),
      itsPanel: must("The panel shown belongs to the chosen tab", always, page => page.text("[role=tabpanel]:not([hidden],[aria-hidden=true])") === ofChosen[now(page)]),
      panelIsNamed: must("The panel is named after its tab", always, page => pointed(page, "[role=tabpanel]:not([hidden],[aria-hidden=true])", "aria-labelledby") === now(page)),
      pressingChooses: must("Pressing a tab opens it", (_p, a, s) => last(a) === "last" && s !== "parentRefuses", chosen("Password")),
      oneStop: must("The Tab key stops at one tab only", always, page => page.count("[role=tab][tabindex='0']") <= 1),
      arrowMoves: must("The arrow key goes to the next tab that can be used", (_p, a, s) => (s === "standing" ? last(a) === "below" : last(a) === "next"), page => page.focused("Password") || page.focused("Billing")),
      endMoves: must("End goes to the last tab, and Home to the first", (_p, a) => ["end", "home"].includes(last(a)), (page, a) => page.focused(last(a) === "end" ? "Password" : "Account")),
      ...(arrowsChoose ? { arrowChooses: choice("The arrow key opens the tab as well", (_p, a, s) => s === "docs" && a.length === 1 && a[0] === "next", chosen("Password")) } : {}),
      parentDecides: must("When the parent keeps the old tab, it's still the chosen one", started("parentRefuses"), chosen("Account")),
    },
    calls: { neverADisabledOne: must("A disabled tab is never chosen", log => log.length > 0, log => log.every(c => c.args[0] !== "billing")), saysEachChangeOnce: must("It never reports the same tab twice in a row", (log, s) => log.length > 0 && s !== "parentRefuses", log => log.every((c, i) => i === 0 || c.args[0] !== log[i - 1].args[0])) },
    except: { hidden: "covered by the promise about the panel's name" },
  };
}
/** Headers: Cost, Terms (disabled), Help. Each opens a region that says Free, Three or Mail us. */
export function accordion() {
  const isOpen = name => page => page.attr(name, "aria-expanded") === "true";
  return {
    starts: { one: { onValueChange: none }, several: { many: true, onValueChange: none } },
    acts: { cost: p => { p.press("Cost"); p.wait(slow); }, help: p => { p.press("Help"); p.wait(slow); }, off: p => { p.press("Terms"); p.wait(slow); }, key: p => { p.focus("Cost"); p.key("Enter"); p.wait(slow); }, down: p => { p.focus("Cost"); p.key("ArrowDown"); p.wait(short); } },
    promises: {
      says: must("A screen reader hears what is open, and that's what is shown", always, page => [["Cost", "[data-antt=free]"], ["Help", "[data-antt=mail]"]].every(([h, t]) => isOpen(h)(page) === page.has(t))),
      opens: must("Pressing a header opens it, and pressing it again closes it", (_p, a) => a.length > 0 && a.every(x => x === "cost" || x === "key"), (page, a) => isOpen("Cost")(page) === (a.length % 2 === 1)),
      oneAtATime: must("Opening one closes the other", (_p, a, s) => s === "one" && last(a) === "help" && a.length === 2 && a[0] === "cost", page => isOpen("Help")(page) && !isOpen("Cost")(page)),
      severalStay: must("With several allowed, the other stays open", (_p, a, s) => s === "several" && a.length === 2 && a[0] === "cost" && a[1] === "help", page => isOpen("Help")(page) && isOpen("Cost")(page)),
      disabledStays: must("A disabled one never opens", always, page => !isOpen("Terms")(page) && page.disabled("Terms")),
      regionIsNamed: must("What it opens is named after its header", isOpen("Cost"), page => pointed(page, `[id="${page.attr("Cost", "aria-controls")}"]`, "aria-labelledby") === "Cost"),
      pointsAtIt: must("The header points at what it opened", isOpen("Cost"), page => page.has(`[id="${page.attr("Cost", "aria-controls")}"]`)),
    },
    except: { hidden: "covered by the promise about what is open" },
  };
}
export function collapsible() {
  const said = page => page.attr(opener, "aria-expanded") === "true";
  return {
    starts: { docs: { onOpenChange: none }, openAtFirst: { openAtFirst: true, onOpenChange: none }, disabled: { off: true, onOpenChange: none }, parentRefuses: { stuck: true, onOpenChange: none } },
    acts: { press: p => { p.press(opener); p.wait(slow); }, key: p => { p.focus(opener); p.key("Enter"); p.wait(slow); }, space: p => { p.focus(opener); pressSpace(); p.wait(slow); } },
    promises: {
      says: must("A screen reader hears whether it's open, and that's what is shown", always, page => said(page) === page.has("[data-antt=inside]")),
      flips: must("Pressing it opens and closes it", (_p, a, s) => a.length > 0 && ["docs", "openAtFirst"].includes(s), (page, a, s) => said(page) === ((a.length % 2 === 1) !== (s === "openAtFirst"))),
      stays: must("Disabled, or kept shut by the parent, it stays shut", started("disabled", "parentRefuses"), page => !said(page)),
    },
    calls: { saysEachChangeOnce: must("It reports opening and closing in turn, once each", (log, s) => log.length > 0 && s !== "parentRefuses", log => turns(log, "onOpenChange")) },
  };
}
/** A tick box or a switch, in a form under the name "news", with a label beside it. */
export function tick(role, { mixed = false } = {}) {
  const box = `[role=${role}]`, first = s => (s === "on" ? "true" : s === "mixed" ? "mixed" : "false");
  return {
    starts: { off: { onChange: none, onSend: none, onReset: none }, on: { start: true, onChange: none, onSend: none, onReset: none }, disabled: { off: true, onChange: none, onSend: none, onReset: none }, parentRefuses: { stuck: true, onChange: none, onSend: none, onReset: none }, ...(mixed ? { mixed: { mixed: true, onChange: none, onSend: none, onReset: none } } : {}) },
    acts: { press: p => { p.press(box); p.wait(short); }, space: p => { p.focus(box); pressSpace(); p.wait(short); }, label: p => { p.press("[data-antt=label]"); p.wait(short); }, send: p => { p.press("Send"); p.wait(short); }, reset: p => { p.press("Start again"); p.wait(short); } },
    promises: {
      flips: must("Pressing it, or Space, or its label turns it on and off", (_p, a, s) => a.length > 0 && ["off", "on"].includes(s) && a.every(x => ["press", "space", "label", "send"].includes(x)), (page, a, s) => page.attr(box, "aria-checked") === String((a.filter(x => x !== "send").length % 2 === 1) !== (s === "on"))),
      hasAName: must("A screen reader says what it's for", always, page => pointed(page, box, "aria-labelledby") !== "" || !!page.attr(box, "aria-label") || (!!page.attr(box, "id") && page.has(`[for="${page.attr(box, "id")}"]`)) || page.has(`#root label ${box}`)),
      stays: must("Disabled, or kept by the parent, it stays as it is", started("disabled", "parentRefuses"), page => page.attr(box, "aria-checked") === "false"),
      resetGoesBack: must("Resetting the form brings back the first value", (_p, a, s) => last(a) === "reset" && s !== "parentRefuses", (page, _a, s) => page.attr(box, "aria-checked") === first(s)),
      ...(mixed ? { mixedIsHeard: must("A screen reader hears that it's partly ticked", (_p, a, s) => s === "mixed" && !a.length, page => page.attr(box, "aria-checked") === "mixed") } : {}),
    },
    calls: {
      saysEachChangeOnce: must("It reports one change for each press", (log, s) => log.some(c => c.name === "onChange") && ["off", "on"].includes(s), log => { let before; return log.every((c, i) => { if (c.name !== "onChange") return true; const ok = typeof c.args[0] === "boolean" && (before === undefined || c.args[0] !== before || log[i + 1]?.name === "onReset"); before = c.args[0]; return ok; }); }),
      sendsWhatItSays: must("A form sends it when it's on, and not when it's off", (log, s) => ["off", "on"].includes(s) && log.some(c => c.name === "onSend") && !log.some(c => c.name === "onReset"), (log, s) => { let now = s === "on"; return log.every(c => { if (c.name === "onChange") { now = c.args[0]; return true; } return c.name !== "onSend" || (c.args[0].news === "yes") === now; }); }),
    },
    except: { hidden: "it comes back the same, but for an attribute that nobody sees" },
  };
}
/** Choices: Small, Medium (disabled), Large, in a form under the name "size". */
export function radio() {
  const on = name => page => page.attr(name, "aria-checked") === "true";
  return {
    starts: { docs: { onValueChange: none, onSend: none, onReset: none }, chosen: { value: "l", onValueChange: none, onSend: none, onReset: none }, disabled: { value: "s", off: true, onValueChange: none, onSend: none, onReset: none }, parentRefuses: { value: "s", stuck: true, onValueChange: none, onSend: none, onReset: none } },
    acts: { small: p => { p.press("Small"); p.wait(short); }, medium: p => { p.press("Medium"); p.wait(short); }, large: p => { p.press("Large"); p.wait(short); }, down: p => { p.focus("Small"); holdKey("ArrowDown"); p.wait(short); }, send: p => { p.press("Send"); p.wait(short); }, reset: p => { p.press("Start again"); p.wait(short); } },
    promises: {
      oneAtMost: must("One choice is made at most", always, page => page.count("[role=radio][aria-checked=true]") <= 1),
      pressingChooses: must("Pressing a choice makes it", (_p, a, s) => ["docs", "chosen"].includes(s) && last(a) === "large", on("Large")),
      arrowChooses: must("The down arrow goes to the next one that can be chosen, and chooses it", (_p, a, s) => ["docs", "chosen"].includes(s) && a.length === 1 && a[0] === "down", page => on("Large")(page) && page.focused("Large")),
      oneStop: must("The Tab key stops at one choice only", (_p, _a, s) => s !== "disabled", page => page.count("[role=radio][tabindex='0']") <= 1),
      stays: must("Disabled, or kept by the parent, the choice stays", started("disabled", "parentRefuses"), on("Small")),
      resetGoesBack: must("Resetting the form brings back the first choice", (_p, a, s) => last(a) === "reset" && ["docs", "chosen"].includes(s), (page, _a, s) => on("Large")(page) === (s === "chosen") && !on("Small")(page)),
    },
    calls: {
      neverADisabledOne: must("A disabled choice is never made", log => log.some(c => c.name === "onValueChange"), log => log.every(c => c.name !== "onValueChange" || c.args[0] !== "m")),
      sendsWhatItSays: must("A form sends the choice that's marked", (log, s) => ["docs", "chosen"].includes(s) && log.some(c => c.name === "onSend") && !log.some(c => c.name === "onReset"), (log, s) => { let now = s === "chosen" ? "l" : undefined; return log.every(c => { if (c.name === "onValueChange") { now = c.args[0]; return true; } if (c.name === "onReset") { now = s === "chosen" ? "l" : undefined; return true; } return (c.args[0].size || undefined) === (now ?? undefined); }); }),
    },
    except: { hidden: "it comes back the same, but for an attribute that nobody sees" },
  };
}
export function toggle() {
  const on = page => page.attr("Bold", "aria-pressed") === "true";
  return {
    starts: { docs: { onChange: none }, on: { start: true, onChange: none }, disabled: { off: true, onChange: none }, parentRefuses: { stuck: true, onChange: none } },
    acts: { press: p => p.press("Bold"), space: p => { p.focus("Bold"); pressSpace(); }, enter: p => { p.focus("Bold"); p.key("Enter"); } },
    promises: { flips: must("Pressing it turns it on and off, and a screen reader hears which", (_p, a, s) => a.length > 0 && ["docs", "on"].includes(s), (page, a, s) => on(page) === ((a.length % 2 === 1) !== (s === "on"))), stays: must("Disabled, or kept by the parent, it stays off", started("disabled", "parentRefuses"), page => !on(page)) },
    calls: { saysEachChangeOnce: must("It reports one change for each press", (log, s) => log.length > 0 && s !== "parentRefuses", log => turns(log, "onChange")) },
  };
}
/** Buttons: Left, Center (disabled), Right. */
export function toggleGroup() {
  const on = (page, n) => page.attr(n, "aria-pressed") === "true" || page.attr(n, "aria-checked") === "true";
  return {
    starts: { one: { onValueChange: none }, several: { many: true, onValueChange: none } },
    acts: { left: p => { p.press("Left"); p.wait(short); }, center: p => { p.press("Center"); p.wait(short); }, right: p => { p.press("Right"); p.wait(short); }, arrow: p => { p.focus("Left"); p.key("ArrowRight"); p.wait(short); } },
    promises: {
      oneAtATime: must("With one allowed, turning one on turns the other off", started("one"), page => !(on(page, "Left") && on(page, "Right"))),
      flips: must("Each turns on and off by itself", (_p, _a, s) => s === "several", (page, a) => ["Left", "Right"].every(n => on(page, n) === (a.filter(x => x === n.toLowerCase()).length % 2 === 1))),
      disabledStays: must("A disabled one stays off", always, page => !on(page, "Center")),
      arrowMoves: must("The arrow key goes to the next button", (_p, a) => last(a) === "arrow", page => page.focused("Right") || page.focused("Center")),
      oneStop: must("The Tab key stops at one button only", always, page => page.count("[data-antt=item][tabindex='0']") <= 1),
    },
  };
}
/** One handle, from 0 to 10 in steps of 2, in a form under the name "volume". With `range`, two handles. */
export function slider({ handle: h = "[data-antt=thumb]" } = {}) {
  const value = page => page.texts("[data-antt=now]").map(Number);
  return {
    starts: { docs: { value: [4], onValueChange: none, onSend: none, onReset: none }, atTheEnd: { value: [10], onValueChange: none, onSend: none, onReset: none }, atZero: { value: [0], onValueChange: none, onSend: none, onReset: none }, disabled: { value: [4], off: true, onValueChange: none, onSend: none, onReset: none }, range: { value: [4, 6], onValueChange: none, onSend: none, onReset: none } },
    acts: { right: p => { p.focus(h); p.key("ArrowRight"); p.wait(short); }, left: p => { p.focus(h); p.key("ArrowLeft"); p.wait(short); }, home: p => { p.focus(h); p.key("Home"); p.wait(short); }, end: p => { p.focus(h); p.key("End"); p.wait(short); }, send: p => { p.press("Send"); p.wait(short); } },
    promises: {
      keysMove: must("The right arrow goes one step up, and the left arrow one step down", (_p, a, s) => a.length === 1 && s === "docs" && ["right", "left"].includes(a[0]), (page, a) => value(page)[0] === (a[0] === "right" ? 6 : 2)),
      homeAndEnd: must("Home goes to the lowest value and End to the highest", (_p, a, s) => ["docs", "atZero", "atTheEnd"].includes(s) && ["home", "end"].includes(last(a)), (page, a) => value(page)[0] === (last(a) === "home" ? 0 : 10)),
      isHeard: must("A screen reader hears the value", always, page => page.attr(h, "aria-valuenow") === String(value(page)[0])),
      staysInRange: must("It stays between its ends, on a step, and in order", always, page => value(page).every((v, i, l) => v >= 0 && v <= 10 && v % 2 === 0 && (i === 0 || l[i - 1] <= v))),
      oneHandleEach: must("It draws one handle for each value", always, page => page.count("[role=slider],[type=range]") === value(page).length),
      disabledStays: must("A disabled one stays where it is", started("disabled"), page => value(page)[0] === 4),
    },
    calls: { onlyRealChanges: must("It reports a value only when it changed", log => log.some(c => c.name === "onValueChange"), log => { let b = null; return log.every(c => { if (c.name !== "onValueChange") return true; const v = JSON.stringify(c.args[0]), ok = v !== b; b = v; return ok; }); }) },
  };
}
export function tooltip() {
  const tip = "[data-antt=tip]", shown = page => page.has(tip);
  return {
    popup: tip,
    starts: { docs: { onOpenChange: none }, disabled: { never: true, onOpenChange: none } },
    acts: { tab: p => { p.key("Tab"); p.wait(1500); }, escape: p => { p.key("Escape"); p.wait(slow); }, press: p => { p.press(opener); p.wait(slow); } },
    promises: {
      keyboardShowsIt: must("Someone using a keyboard sees it too", (_p, a, s) => s === "docs" && a.length === 1 && a[0] === "tab", shown),
      escapeHidesIt: must("Escape hides it, and the focus stays", (_p, a) => a.length === 2 && a[0] === "tab" && a[1] === "escape", page => !shown(page) && page.focused(opener)),
      leavingHidesIt: must("It goes when the focus does", (_p, a) => a.length === 2 && a[0] === "tab" && a[1] === "tab", page => !shown(page)),
    },
    calls: { saysEachChangeOnce: must("It reports showing and hiding in turn, once each", log => log.length > 0, log => turns(log, "onOpenChange")) },
    except: { ...leftovers, ids: "some draw the text twice, once for screen readers" },
  };
}
export function progress() {
  const bar = "[role=progressbar]";
  return {
    starts: { docs: { value: 33 }, zero: { value: 0 }, done: { value: 100 }, unknown: { value: null }, ofTwoHundred: { value: 50, max: 200 } }, acts: { half: { props: { value: 50 } }, unknown: { props: { value: null } } },
    promises: {
      isHeard: must("A screen reader hears how far it is", (_p, a, s) => (a.length ? last(a) !== "unknown" : s !== "unknown"), (page, a, s) => page.attr(bar, "aria-valuenow") === String(a.length ? 50 : { docs: 33, zero: 0, done: 100, ofTwoHundred: 50 }[s])),
      unknownIsSilent: must("With no value yet, it says none", (_p, a, s) => (a.length ? last(a) === "unknown" : s === "unknown"), page => page.attr(bar, "aria-valuenow") === null),
      itsEnd: must("A screen reader hears what it goes up to", always, (page, _a, s) => page.attr(bar, "aria-valuemax") === (s === "ofTwoHundred" ? "200" : "100")),
    },
  };
}
/** Fruits: Apple, Apricot, Pear, Plum (disabled). In a form under the name "fruit". */
export function combobox() {
  const box = "[role=combobox]", open = page => page.attr(box, "aria-expanded") === "true", list = page => page.texts("[role=option]").map(t => t.trim());
  return {
    popup: "[role=listbox]",
    starts: { docs: { onValueChange: none, onSend: none, onReset: none }, chosen: { value: "Pear", onValueChange: none, onSend: none, onReset: none }, disabled: { off: true, onValueChange: none, onSend: none, onReset: none } },
    acts: { ap: p => { p.type(box, "ap"); p.wait(slow); }, nothing: p => { p.type(box, "zz"); p.wait(slow); }, down: p => { p.focus(box); p.key("ArrowDown"); p.wait(slow); }, enter: p => { p.focus(box); p.key("Enter"); p.wait(slow); }, escape: p => { p.focus(box); p.key("Escape"); p.wait(slow); }, away: p => { p.press("[data-antt=page]"); p.wait(slow); }, send: p => { p.press("Send"); p.wait(short); } },
    promises: {
      typingFilters: must("Typing opens the list with what fits", (_p, a, s) => a.length === 1 && a[0] === "ap" && s !== "disabled", page => open(page) && list(page).join() === "Apple,Apricot"),
      saysNothingFits: must("It says so when nothing fits", (_p, a, s) => a.length === 1 && a[0] === "nothing" && s !== "disabled", page => page.has("[data-antt=empty]") && list(page).length === 0),
      downOpens: must("The down arrow opens the whole list", (_p, a, s) => a.length === 1 && a[0] === "down" && s === "docs", page => open(page) && list(page).length === 4),
      highlightIsReal: must("What is highlighted is on the list", page => !!page.attr(box, "aria-activedescendant"), page => page.has(`[id="${page.attr(box, "aria-activedescendant")}"]`)),
      escapeCloses: must("Escape closes the list", (_p, a) => a.length === 2 && ["ap", "down"].includes(a[0]) && a[1] === "escape", page => !open(page)),
      enterPicks: must("Enter picks the highlighted one", (_p, a, s) => s === "docs" && a.length === 3 && a[0] === "ap" && a[1] === "down" && a[2] === "enter", page => ["Apple", "Apricot"].includes(page.value(box)) && !open(page)),
      showsTheChoice: must("After leaving, the box shows the choice that counts", (_p, a, s) => s === "chosen" && last(a) === "away" && a.every(x => ["ap", "nothing", "away"].includes(x)) && a.length === 2, (page) => page.value(box) === "Pear"),
      disabledStays: must("A disabled one can't be used", started("disabled"), page => page.disabled(box) && !open(page)),
    },
    calls: { onlyRealOptions: must("It only reports a choice that can be made", log => log.some(c => c.name === "onValueChange"), log => log.every(c => c.name !== "onValueChange" || [null, "Apple", "Apricot", "Pear"].includes(c.args[0]))), sendsWhatItSays: must("A form sends the last choice", (log, s) => s !== "disabled" && log.some(c => c.name === "onSend"), (log, s) => { let now = s === "chosen" ? "Pear" : ""; return log.every(c => { if (c.name === "onValueChange") { now = c.args[0] ?? ""; return true; } return (c.args[0].fruit ?? "") === now; }); }) },
    except: leftovers,
  };
}
