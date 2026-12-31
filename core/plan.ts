/**
 * When does a product run out, and how much should be bought? The method is old and simple on purpose, so that everybody can check it with a calculator.
 * Newer days count more than older ones: after three weeks a day counts half.
 */
export const halfLife = 21;
export type Forecast = { /** Pieces per day. */ rate: number; /** How much one day differs from another. */ spread: number; days: number; sold: number };
/** `sales` are the pieces sold per day, the oldest first and today last. Days before the product existed are not in there. */
export function forecast(sales: number[]): Forecast {
  let weights = 0, sum = 0;
  sales.forEach((value, index) => { const weight = 0.5 ** ((sales.length - 1 - index) / halfLife); weights += weight; sum += weight * value; });
  const rate = weights === 0 ? 0 : sum / weights;
  let squares = 0;
  sales.forEach((value, index) => { squares += 0.5 ** ((sales.length - 1 - index) / halfLife) * (value - rate) ** 2; });
  return { rate, spread: weights === 0 ? 0 : Math.sqrt(squares / weights), days: sales.length, sold: sales.reduce((all, one) => all + one, 0) };
}
export type Range = { early: number; likely: number; late: number | null };
/** In how many days the stock is gone: earliest, most likely and latest, for nine cases of ten. */
export function runsOut(available: number, { rate, spread }: Forecast): Range | null {
  if (rate <= 0) return null;
  if (available <= 0) return { early: 0, likely: 0, late: 0 };
  // The day on which rate × t ± 1.28 × spread × √t reaches the stock, solved for √t.
  const root = (sign: 1 | -1) => { const b = sign * 1.28 * spread; return ((-b + Math.sqrt(b * b + 4 * rate * available)) / (2 * rate)) ** 2; };
  const late = root(-1);
  return { early: Math.floor(root(1)), likely: Math.round(available / rate), late: late > 730 ? null : Math.ceil(late - 1e-6) };
}
export type Advice = { quantity: number; reorderAt: number; safety: number; isUrgent: boolean };
/** Buy when what is there and what is coming doesn't last until the next delivery plus a reserve. */
export function advise(input: { available: number; incoming: number; waiting: number; minimum: number; leadDays: number; coverDays: number; plan: Forecast }): Advice {
  const { rate, spread } = input.plan, safety = Math.ceil(1.28 * spread * Math.sqrt(Math.max(1, input.leadDays))), reorderAt = Math.max(input.minimum, Math.ceil(rate * input.leadDays + safety));
  const have = input.available + input.incoming - input.waiting;
  const quantity = have > reorderAt ? 0 : Math.max(0, Math.ceil(rate * (input.leadDays + input.coverDays) + safety) - have, input.minimum - have);
  return { quantity, reorderAt, safety, isUrgent: quantity > 0 && input.available - input.waiting <= Math.ceil(rate * input.leadDays) };
}
