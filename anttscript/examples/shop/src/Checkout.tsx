import { Button, Row, Stack, Text } from "anttscript/layout";

export interface CheckoutProps {
  title: string;
  items: readonly { name: string; cents: number }[];
  feeCents: number;
  busy?: boolean;
  onPay?: () => void;
  onCancel?: () => void;
}
const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export function Checkout({ title, items, feeCents, busy = false, onPay, onCancel }: CheckoutProps) {
  const total = items.reduce((sum, i) => sum + i.cents, 0) + feeCents;
  return (
    <Stack gap={16} padding={16}>
      <Text shrink size={20} strong>{title}</Text>
      <Row gap={8}><Text part="fee" color="muted">Service fee {dollars(feeCents)}</Text></Row>
      <Row gap={8}><Text part="total" strong>Total {dollars(total)}</Text></Row>
      <Row gap={8}>
        <Button part="pay" background="primary" color="onPrimary" disabled={busy || items.length === 0} onClick={onPay}>{busy ? "Paying…" : "Pay"}</Button>
        <Button part="cancel" onClick={onCancel}>Cancel</Button>
      </Row>
    </Stack>
  );
}
