/** Seven decimals, the same as USDC on Stellar. */
const UNIT = 10_000_000n;

export function dollars(amount: bigint): string {
  const sign = amount < 0n ? "-" : "";
  const abs = amount < 0n ? -amount : amount;
  // Round down: never show a member more than they will get.
  const cents = (abs % UNIT) / 100_000n;
  const whole = (abs / UNIT).toLocaleString("en-US");
  return `${sign}$${whole}${cents ? `.${cents.toString().padStart(2, "0")}` : ""}`;
}

/** A price rounds up instead, so nobody pays more than they were shown. */
export const price = (amount: bigint) => dollars(((amount + 99_999n) / 100_000n) * 100_000n);

/** "12.50" to units. Returns null for anything that is not a plain positive price. */
export function parseDollars(text: string): bigint | null {
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const amount = BigInt(match[1]) * UNIT + BigInt((match[2] ?? "").padEnd(2, "0")) * 100_000n;
  return amount > 0n ? amount : null;
}
