import * as React from "react"
/** The page around a component: something to press beside it, and a form that says what it would send. */
export const Page = ({ children }) => <><button data-antt="page">Elsewhere</button>{children}</>
export const InForm = ({ onSend, onReset, children }) => <form onReset={() => onReset?.()} onSubmit={e => { e.preventDefault(); onSend?.(Object.fromEntries(new FormData(e.currentTarget))) }}>{children}<button type="submit">Send</button><button type="reset">Start again</button></form>
/** Who holds the value: the component, the parent, or a parent that never changes it. */
export function useHeld({ held, stuck, first, stuckAt = first, value, onValue, initial, call }) {
  const [v, set] = React.useState(first)
  const tell = next => { call?.(next); if (held) set(next) }
  return held || stuck ? { [value]: stuck ? stuckAt : v, [onValue]: tell } : { ...(first === undefined ? {} : { [initial]: first }), [onValue]: tell }
}
