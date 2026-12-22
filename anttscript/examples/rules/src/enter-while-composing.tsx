import { useState } from "react";

export function Message({ send }: { send: (text: string) => void }) {
  const [text, setText] = useState("");
  return <textarea value={text} onChange={e => setText(e.target.value)} onKeyDown={e => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) { send(text); setText(""); }
  }} />;
}
