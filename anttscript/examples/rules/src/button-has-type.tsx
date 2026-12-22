import { useState } from "react";

export function Password() {
  const [seen, setSeen] = useState(false);
  return <form action="/sign-in">
    <input name="password" type={seen ? "text" : "password"} />
    <button type="button" onClick={() => setSeen(!seen)}>Show password</button>
    <button>Sign in</button>
  </form>;
}
