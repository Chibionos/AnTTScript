import { useState } from "react";

export function Slider() {
  const [x, setX] = useState(0);
  return (
    <span style={{ touchAction: "none" }}
      onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setX(e.clientX); }}
    >{x}</span>
  );
}
