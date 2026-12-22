export type FormItemProps = { label: string; error: string | null; bare: boolean };
/** A field with its label and message. `bare` draws only the field. */
export function FormItem({ label, error, bare }: FormItemProps) {
  const input = <input id={label} aria-label={label} aria-describedby={error && !bare ? `${label}_help` : undefined} />;
  if (bare) return input;
  return <div>{input}{error && <p id={`${label}_help`}>{error}</p>}</div>;
}
