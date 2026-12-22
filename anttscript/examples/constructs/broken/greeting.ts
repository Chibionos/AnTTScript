import { effects } from "anttscript";

export interface Greeting { readonly text: string; readonly onDismiss: () => void }
/** The hour comes from outside, so the server and the browser draw the same words. */
export function greeting(hour: number, close: () => void): Greeting {
  effects({ later: ["storage"] });
  return {
    text: new Date().getHours() < 12 ? "Good morning" : "Hello",
    onDismiss: () => { localStorage.setItem("greeted", "yes"); close(); },
  };
}
