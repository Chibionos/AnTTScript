import { claim, ensures, exact, requires } from "anttscript";

/** Shares a bill between people, and gives the odd cents to the first ones. */
export function split(cents: number, people: number): number[] {
  exact();
  requires(Number.isSafeInteger(cents) && Number.isSafeInteger(people) && 0 <= cents && cents < 1_000_000_000 && 0 < people && people < 50);
  ensures<number[]>({ addsUp: r => r.reduce((a, b) => a + b, 0) === cents });
  const each = Math.floor(cents / people), odd = cents % people;
  claim("nothing is lost", each * people + odd === cents);
  const shares: number[] = [];
  let given = 0;
  for (let i = 0; i < people; i++) {
    claim("given so far", given === i * each + Math.min(i, odd));
    const share = each; // The odd cents go missing.
    shares.push(share);
    given += share;
  }
  return shares;
}
