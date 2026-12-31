import { readBarcodes, prepareZXingModule } from "zxing-wasm/reader";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { bars, isEan } from "./barcode";
import { canGo, moveFor, next, shortagesOf, statuses } from "./flow";
import { cents, money, readCount, readMoney, sum } from "./money";
import { advise, forecast, runsOut } from "./plan";
import { guess, orderColumns, productColumns, readCsv, readOrders, readProducts } from "./table";

test("money without floating point", () => {
  expect(sum([{ quantity: 3, price: "0.10" }, { quantity: 1, price: "19.99" }])).toBe("20.29"); expect(money(cents("-1.05"))).toBe("-1.05");
  expect(["12.5", "12,50", "1.234,50 €", "1,234.50", "1.234", "007"].map(readMoney)).toEqual(["12.50", "12.50", "1234.50", "1234.50", "1234.00", "7.00"]);
  expect(["", "abc", "-3", "1.2.3"].map(readMoney)).toEqual([null, null, null, null]); expect(["5", "5.0", "5.5", "x"].map(readCount)).toEqual([5, 5, null, null]);
});
test("an order only goes ways that exist", () => {
  expect(canGo("NEW", "SHIPPED")).toBe(false); expect(canGo("CONFIRMED", "PROCESSING")).toBe(true); expect(next.CANCELLED).toEqual([]);
  // Whatever way an order takes, at its end nothing is reserved for it any more.
  const walk = (at: (typeof statuses)[number], reserved: number, seen: string[]): void => { expect(reserved).toBeGreaterThanOrEqual(0); if (["SHIPPED", "DELIVERED", "CANCELLED", "RETURNED"].includes(at)) expect(reserved, seen.join(" ")).toBe(0); for (const to of next[at]) if (!seen.includes(to)) walk(to, reserved + (moveFor(at, to, 5)?.reserved ?? 0), [...seen, to]); };
  walk("NEW", 0, ["NEW"]);
  expect(shortagesOf([{ sku: "A", name: "a", quantity: 2, available: 2 }, { sku: "B", name: "b", quantity: 3, available: 1 }])).toEqual([{ sku: "B", name: "b", wanted: 3, available: 1 }]);
});
test("the forecast follows the last weeks", () => {
  const steady = forecast(Array(60).fill(2)); expect(steady.rate).toBeCloseTo(2); expect(steady.spread).toBeCloseTo(0); expect(runsOut(20, steady)).toEqual({ early: 10, likely: 10, late: 10 });
  const rising = forecast([...Array(45).fill(1), ...Array(45).fill(5)]); expect(rising.rate).toBeGreaterThan(3.8);
  const jumpy = runsOut(40, forecast(Array.from({ length: 60 }, (_, day) => (day % 2 ? 4 : 0))))!; expect(jumpy.early).toBeLessThan(jumpy.likely); expect(jumpy.late).toBeGreaterThan(jumpy.likely);
  expect(runsOut(5, forecast(Array(30).fill(0)))).toBeNull(); expect(runsOut(0, steady)).toEqual({ early: 0, likely: 0, late: 0 });
});
test("the range of the forecast holds what it promises", () => {
  // 400 made-up shops with random buyers. The real day has to be inside of the range in about eight of ten cases.
  let seed = 7, inside = 0; const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }, day = (rate: number) => { const floor = Math.exp(-rate); let count = 0, p = random(); while (p > floor) { count++; p *= random(); } return count; };
  for (let shop = 0; shop < 400; shop++) { const rate = 0.5 + random() * 6, plan = forecast(Array.from({ length: 90 }, () => day(rate))), stock = Math.round(rate * (8 + random() * 20)), range = runsOut(stock, plan)!; let left = stock, days = 0; while (left > 0) { left -= day(rate); days++; } if (days >= range.early && days <= (range.late ?? 9999) + 1) inside++; }
  expect(inside / 400).toBeGreaterThan(0.76);
});
test("buys enough, but only when it is needed", () => {
  const plan = forecast(Array(60).fill(2)), base = { incoming: 0, waiting: 0, minimum: 5, leadDays: 7, coverDays: 30, plan };
  expect(advise({ ...base, available: 40 }).quantity).toBe(0); expect(advise({ ...base, available: 10 })).toMatchObject({ quantity: 64, reorderAt: 14, isUrgent: true }); expect(advise({ ...base, available: 10, incoming: 60 }).quantity).toBe(0);
  expect(advise({ ...base, available: 1, plan: forecast([]) })).toMatchObject({ quantity: 4, reorderAt: 5 });
});
test("real readers can read the barcodes", async () => {
  prepareZXingModule({ overrides: { wasmBinary: readFileSync("node_modules/zxing-wasm/dist/reader/zxing_reader.wasm").buffer as ArrayBuffer } });
  for (const text of ["4006381333931", "9783161484100", "LAMP-01", "OF-1042", "123456"]) {
    const row = `${"0".repeat(14)}${bars(text)}${"0".repeat(14)}`, scale = 3, width = row.length * scale, data = new Uint8ClampedArray(width * 60 * 4).fill(255);
    for (let y = 0; y < 60; y++) for (let x = 0; x < width; x++) if (row[Math.floor(x / scale)] === "1") data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
    expect((await readBarcodes({ data, width, height: 60, colorSpace: "srgb" } as ImageData))[0]?.text).toBe(text);
  }
  expect(isEan("4006381333931")).toBe(true); expect(isEan("4006381333932")).toBe(false);
});
test("reads the files of other programs", () => {
  expect(readCsv('a;b\r\n"x;1";"say ""hi"""\n;')).toEqual([["a", "b"], ["x;1", 'say "hi"'], ["", ""]]);
  expect(guess(["Emri", "Çmimi i shitjes", "Barkodi", "Sasia", "SKU"], productColumns)).toEqual({ name: 0, salePrice: 1, barcode: 2, quantity: 3, sku: 4 });
  const rows = readCsv("SKU,Name,Stock,Price\nA-1,Lamp,5,\"12,50\"\nA-1,Lamp,5,1\n,No code,x,1\nB-1,Chair,2.5,1"), products = readProducts(rows, guess(rows[0]!, productColumns));
  expect(products.list).toMatchObject([{ sku: "A-1", quantity: 5, salePrice: "12.50" }]); expect(products.troubles.map(({ row, message }) => `${row} ${message}`)).toEqual(["3 The SKU A-1 is in row 2 already.", "4 The SKU is missing.", "4 The stock “x” is not a whole number.", "5 The stock “2.5” is not a whole number."]);
  const shop = readCsv("Order;Name;Email;Lineitem sku;Lineitem quantity;Financial Status\n#1;Ana;ana@example.com;A-1;2;paid\n#1;;;B-1;1;\n#2;Ben;no;A-1;1;"), orders = readOrders(shop, guess(shop[0]!, orderColumns));
  expect(orders.list).toMatchObject([{ order: "#1", customer: "Ana", isPaid: true, items: [{ sku: "A-1", quantity: 2 }, { sku: "B-1", quantity: 1 }] }]); expect(orders.troubles).toHaveLength(1);
});
