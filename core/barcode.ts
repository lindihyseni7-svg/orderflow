/** Bars for labels: EAN-13 for goods, Code 128 for own numbers. The result is a row of 1 (black) and 0 (white). */
export const eanDigit = (twelve: string) => String((10 - ([...twelve].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0) % 10)) % 10);
export const isEan = (text: string) => /^\d{13}$/.test(text) && eanDigit(text.slice(0, 12)) === text[12];
const left = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"], sides = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
const flip = (bits: string) => [...bits].map((bit) => (bit === "1" ? "0" : "1")).join("");
function ean(text: string) {
  const digits = [...text].map(Number), side = sides[digits[0]!]!;
  return `101${digits.slice(1, 7).map((digit, index) => (side[index] === "L" ? left[digit]! : [...flip(left[digit]!)].reverse().join(""))).join("")}01010${digits.slice(7).map((digit) => flip(left[digit]!)).join("")}101`;
}
const widths = "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112".split(" ");
function code128(text: string) {
  // Pairs of digits take half of the space, so numbers use their own set.
  const isNumber = text.length % 2 === 0 && /^\d+$/.test(text), values = isNumber ? text.match(/../g)!.map(Number) : [...text].map((letter) => letter.charCodeAt(0) - 32), start = isNumber ? 105 : 104;
  const check = values.reduce((sum, value, index) => sum + value * (index + 1), start) % 103;
  return [start, ...values, check, 106].map((value) => [...widths[value]!].map((width, index) => (index % 2 ? "0" : "1").repeat(Number(width))).join("")).join("");
}
export const canDraw = (text: string) => /^[\x20-\x7e]{1,40}$/.test(text);
export const bars = (text: string) => (isEan(text) ? ean(text) : code128(text));
/** The same bars as one path, one unit wide each. */
export function barsPath(text: string, height: number) {
  const bits = bars(text); let path = "";
  for (let at = 0; at < bits.length;) { let end = at; while (bits[end] === bits[at]) end++; if (bits[at] === "1") path += `M${at} 0h${end - at}v${height}h-${end - at}z`; at = end; }
  return { path, width: bits.length };
}
