export function Inbox({ mail }: { mail: readonly string[] }) {
  return <section>{mail.length > 0 && <p>You have mail</p>}</section>;
}
