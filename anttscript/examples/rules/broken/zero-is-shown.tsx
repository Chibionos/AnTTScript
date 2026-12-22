export function Inbox({ mail }: { mail: readonly string[] }) {
  return <section>{mail.length && <p>You have mail</p>}</section>;
}
