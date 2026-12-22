import { useId } from "react";

export function Amount() {
  const id = useId();
  return <div>
    <label htmlFor={id}>Amount</label>
    <input id={id} />
    <output htmlFor={id}>0</output>
  </div>;
}
