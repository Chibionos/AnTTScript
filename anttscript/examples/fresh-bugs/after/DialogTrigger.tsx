import { useEffect, useRef, useState } from "react";

export type DialogProps = { startsOpen: boolean };
export function DialogTrigger({ startsOpen }: DialogProps) {
  const [open, setOpen] = useState(startsOpen), trigger = useRef<HTMLButtonElement>(null);
  return <>
    <button type="button" ref={trigger} onClick={() => setOpen(true)}>Open</button>
    {open && <Dialog close={() => setOpen(false)} fallback={() => trigger.current} />}
  </>;
}
function Dialog({ close, fallback }: { close: () => void; fallback: () => HTMLElement | null }) {
  const first = useRef<HTMLButtonElement>(null), before = useRef<HTMLElement | null>(null);
  useEffect(() => {
    // Only the first time, since an effect can start again.
    if (!first.current?.contains(document.activeElement) && document.activeElement !== document.body) before.current = document.activeElement as HTMLElement;
    void fallback;
    first.current?.focus();
    return () => (before.current ?? fallback())?.focus();
  }, []);
  return <div role="dialog" aria-label="Settings"><button type="button" ref={first} onClick={close}>Close</button></div>;
}
