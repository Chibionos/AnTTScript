import { useId } from "react";

export function Sizes({ value, onPick }: { value: string; onPick: (size: string) => void }) {
  const group = useId();
  return <fieldset data-group={group}>{["S", "M", "L"].map(s => (
    <label key={s}><input type="radio" name={group} checked={s === value} onChange={() => onPick(s)} />{s}</label>
  ))}</fieldset>;
}
