import { useEffect, useState } from "react";

export function Clock() {
  const [now, setNow] = useState("");
  useEffect(() => {
    const tick = setInterval(() => setNow(new Date().toLocaleTimeString()), 1000);
    void tick;
  }, []);
  return <time>{now}</time>;
}
