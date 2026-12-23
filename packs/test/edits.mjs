// Changes a team might make to its copies. We wrote both these and the promises,
// so they show that the pack works, not how many of a real team's mistakes it finds.
// [file, what was changed, find, put in its place, the promise that breaks or null]
export const breaks = [
  ["select", "The box shows the code of the choice", `<SelectPrimitive.Value data-slot="select-value" {...props} />`, `<SelectPrimitive.Value data-slot="select-value" {...props}>fruit_01</SelectPrimitive.Value>`, "select/showsALabel"],
  ["checkbox", "`disabled` is only for the looks", `      {...props}\n    >`, `      {...props}\n      disabled={false}\n    >`, "checkbox/disabledStays"],
  ["switch", "The switch is handed a fixed value", `      {...props}\n    >`, `      {...props}\n      checked={false}\n    >`, "switch/flips"],
  ["tabs", "`disabled` got lost", `function TabsTrigger({\n  className,`, `function TabsTrigger({\n  className,\n  disabled: _disabled,`, "tabs/neverADisabledOne"],
  ["popover", "The focus isn't given back", `<PopoverPrimitive.Content\n`, `<PopoverPrimitive.Content\n        onCloseAutoFocus={(e) => e.preventDefault()}\n`, "popover/focusComesBack"],
  ["dropdown-menu", "Escape is taken away", `<DropdownMenuPrimitive.Content\n`, `<DropdownMenuPrimitive.Content\n        onEscapeKeyDown={(e) => e.preventDefault()}\n`, "dropdown-menu/escapeCloses"],
  ["dialog", "Its name points at nothing", `<DialogPrimitive.Content\n`, `<DialogPrimitive.Content\n        aria-labelledby="dialog-heading"\n`, "dialog/hasAName"],
  ["sheet", "The focus stays behind", `<SheetPrimitive.Content\n`, `<SheetPrimitive.Content\n        onOpenAutoFocus={(e) => e.preventDefault()}\n`, "sheet/focusGoesIn"],
  ["pagination", "The current page isn't marked", `aria-current={isActive ? "page" : undefined}`, ``, "pagination/currentIsMarked"],
  ["command", "Typing no longer filters", `<CommandPrimitive\n`, `<CommandPrimitive\n      shouldFilter={false}\n`, "command/findsIt"],
  ["accordion", "A fixed aria-expanded", `<AccordionPrimitive.Trigger\n`, `<AccordionPrimitive.Trigger\n        aria-expanded={false}\n`, "accordion/saysSo"],
  ["sidebar", "The button forgets to open it", `onClick?.(event)\n        toggleSidebar()`, `onClick?.(event)`, "sidebar/buttonToggles"],
];
export const onPurpose = [
  ["dialog", "No cross in the corner", `showCloseButton = true`, `showCloseButton = false`],
  ["dialog", "A box around the content", `        {children}\n        {showCloseButton`, `        <div className="grid gap-6">{children}</div>\n        {showCloseButton`],
  ["tooltip", "It waits longer", `delayDuration = 0`, `delayDuration = 700`],
  ["sheet", "It comes from the left", `side = "right"`, `side = "left"`],
  ["sidebar", "Another shortcut", `const SIDEBAR_KEYBOARD_SHORTCUT = "b"`, `const SIDEBAR_KEYBOARD_SHORTCUT = "/"`],
  ["sidebar", "A narrower bar", `const SIDEBAR_WIDTH = "16rem"`, `const SIDEBAR_WIDTH = "14rem"`],
  ["popover", "It opens to the side", `align = "center"`, `align = "start"`],
  ["select", "No scroll buttons", `        <SelectScrollUpButton />\n`, ``],
  ["checkbox", "A dot in place of the tick", `<CheckIcon`, `<span data-dot /><CheckIcon`],
  ["dropdown-menu", "More room below the button", `sideOffset = 4`, `sideOffset = 12`],
  ["pagination", "Other words", `More pages`, `Further pages`],
  ["command", "A heading over the list", `<CommandPrimitive.List\n`, `<CommandPrimitive.List\n      aria-label="Results"\n`],
];
