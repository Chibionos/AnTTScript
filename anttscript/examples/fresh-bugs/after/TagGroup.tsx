import { useState } from "react";

export type TagGroupProps = { tags: readonly string[]; multiple: boolean; onChange: (picked: string | string[] | null) => void };
export function TagGroup({ tags, multiple, onChange }: TagGroupProps) {
  const [picked, setPicked] = useState<string | string[] | null>(null);
  const list = Array.isArray(picked) ? picked : picked === null ? [] : [picked];
  const toggle = (tag: string, on: boolean) => {
    const next = multiple ? (on ? [...list, tag] : list.filter(t => t !== tag)) : on ? tag : null;
    setPicked(next);
    onChange(next);
  };
  return <div role="group" aria-label="Tags">{tags.map(t => {
    const on = multiple ? list.includes(t) : list[0] === t;
    return <button key={t} type="button" aria-pressed={on} onClick={() => toggle(t, !on)}>{t}</button>;
  })}</div>;
}
