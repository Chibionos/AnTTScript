import { useId, useState } from "react";

export interface ComboboxProps { label: string; options: readonly string[]; onPick?: (option: string) => void }
export function Combobox({ label, options, onPick }: ComboboxProps) {
  const id = useId(), [open, setOpen] = useState(false), [at, setAt] = useState<number | null>(null);
  const close = () => { setOpen(false); setAt(null); };
  const pick = (i: number) => { close(); onPick?.(options[i]!); };
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input
        id={id} role="combobox" aria-expanded={open} aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open && at !== null ? `${id}-${at}` : undefined}
        onClick={() => setOpen(true)}
        onKeyDown={e => {
          if (e.key === "Escape") close();
          if (e.key === "ArrowDown" && options.length > 0) { setOpen(true); setAt(at === null ? 0 : Math.min(at + 1, options.length - 1)); }
          if (e.key === "Enter" && !e.nativeEvent.isComposing && open && at !== null) pick(at);
        }}
      />
      {open && <ul id={`${id}-list`} role="listbox" aria-label={label}>{options.map((o, i) => (
        <li key={o} id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseDown={e => e.preventDefault()} onClick={() => pick(i)}>{o}</li>
      ))}</ul>}
    </div>
  );
}
