/** Amounts are whole numbers of cents while calculating, and text like "12.50" everywhere else. */
export const cents = (plain: string) => { const [whole = "0", part = ""] = plain.replace("-", "").split("."), value = BigInt(whole || "0") * 100n + BigInt(part.padEnd(2, "0").slice(0, 2)); return plain.startsWith("-") ? -value : value; };
export const money = (value: bigint) => { const size = value < 0n ? -value : value; return `${value < 0n ? "-" : ""}${size / 100n}.${String(size % 100n).padStart(2, "0")}`; };
export const sum = (items: { quantity: number; price: string }[]) => money(items.reduce((total, { quantity, price }) => total + BigInt(quantity) * cents(price), 0n));
/** Reads 12.5, 12,50, 1.234,50 € and 1,234.50. Null when it is not an amount. */
export function readMoney(text: string): string | null {
  const bare = text.replace(/€|\$|£|\bEUR\b/gi, "").replace(/\s/g, "");
  if (!/^\d+([.,]\d{3})*([.,]\d{1,2})?$/.test(bare)) return null;
  const last = Math.max(bare.lastIndexOf("."), bare.lastIndexOf(",")), behind = bare.length - last - 1, isDecimal = last >= 0 && behind < 3;
  const whole = (isDecimal ? bare.slice(0, last) : bare).replace(/[.,]/g, "").replace(/^0+(?=\d)/, "");
  return whole.length > 9 ? null : `${whole}.${(isDecimal ? bare.slice(last + 1) : "").padEnd(2, "0")}`;
}
export const readCount = (text: string) => (/^\d{1,7}([.,]0+)?$/.test(text.trim()) ? parseInt(text, 10) : null);
