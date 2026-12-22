// Three mistakes that compile: the fee can't shrink and pushes Cancel off a
// phone, Pay uses the wrong token, and a raw style slips past the tokens.
import { Button, Row, Text } from "anttscript/layout";
import type { CheckoutProps } from "../src/Checkout.tsx";

export function BrokenCheckout({ title, feeCents, busy = false }: CheckoutProps) {
  return (
    <Row gap={8} padding={16}>
      <Text part="fee">{title}, service fee ${(feeCents / 100).toFixed(2)}</Text>
      <Button part="pay" background="danger" color="onDanger" disabled={busy}>Pay</Button>
      <div style={{ opacity: 0.9 }}><Button part="cancel">Cancel</Button></div>
    </Row>
  );
}
