import { eanDigit } from "../core/barcode";
import type { Kind, Status } from "../core/flow";
import { money } from "../core/money";

/** A made-up shop with 90 days behind it. The same numbers every time, so tests and pictures don't change. */
export const suppliers = [{ name: "Example Wood Sh.p.k.", leadDays: 9, email: "orders@wood.example.com" }, { name: "Sample Ceramics GmbH", leadDays: 14, email: "sales@ceramics.example.com" }, { name: "Demo Textiles Sh.p.k.", leadDays: 6, email: "info@textiles.example.com" }, { name: "Muster Licht KG", leadDays: 11, email: "post@licht.example.com" }];
type Seed = [sku: string, name: string, category: string, supplier: number, cost: number, price: number, /** Pieces per day. */ rate: number, /** How the sales change over the 90 days. */ trend: number, place: string];
export const goods: Seed[] = [
  ["LAMP-01", "Desk lamp, black", "Lamps", 3, 19.5, 39.9, 1.1, 0.3, "A1-1"], ["LAMP-02", "Desk lamp, white", "Lamps", 3, 19.5, 39.9, 0.7, 0, "A1-2"], ["LAMP-10", "Floor lamp, oak", "Lamps", 3, 48, 99, 0.35, 0.8, "A1-3"], ["BULB-E27", "LED bulb E27, warm", "Lamps", 3, 1.9, 4.9, 2.6, 0, "A2-1"],
  ["CHAIR-01", "Folding chair, beech", "Furniture", 0, 24, 49, 0.6, 0.2, "B1-1"], ["TABLE-01", "Side table, round", "Furniture", 0, 31, 69, 0.35, 0, "B1-2"], ["SHELF-01", "Wall shelf, 60 cm", "Furniture", 0, 11.5, 24.9, 1.2, 0.5, "B2-1"], ["SHELF-02", "Wall shelf, 90 cm", "Furniture", 0, 15.8, 34.9, 0.6, 0, "B2-2"], ["STOOL-01", "Stool, pine", "Furniture", 0, 14, 29.9, 0.5, -0.4, "B2-3"], ["HOOK-04", "Coat hooks, set of 4", "Furniture", 0, 4.2, 11.9, 1.0, 0, "B3-1"],
  ["MUG-01", "Mug, sand", "Kitchen", 1, 3.1, 8.9, 2.2, 0.4, "C1-1"], ["MUG-02", "Mug, sea blue", "Kitchen", 1, 3.1, 8.9, 1.9, 0, "C1-2"], ["BOWL-01", "Bowl, 16 cm", "Kitchen", 1, 4.4, 12.5, 1.2, 0, "C1-3"], ["PLATE-26", "Dinner plate, 26 cm", "Kitchen", 1, 5.2, 14.9, 1.3, 0.2, "C2-1"], ["TEAPOT-1", "Teapot, 1 litre", "Kitchen", 1, 13.5, 32, 0.3, 0.6, "C2-2"], ["VASE-01", "Vase, tall", "Decoration", 1, 9.8, 26, 0.4, -0.5, "C3-1"], ["CANDLE-3", "Candles, set of 3", "Decoration", 1, 3.6, 9.9, 1.5, 0.9, "C3-2"],
  ["CUSH-01", "Cushion, rust", "Textiles", 2, 7.4, 19.9, 1.0, 0.3, "D1-1"], ["CUSH-02", "Cushion, olive", "Textiles", 2, 7.4, 19.9, 0.8, 0, "D1-2"], ["THROW-01", "Throw, wool", "Textiles", 2, 26, 59, 0.5, 1.1, "D1-3"], ["TOWEL-2", "Kitchen towels, pair", "Textiles", 2, 3.9, 10.9, 1.6, 0, "D2-1"], ["RUG-120", "Rug, 120 × 170 cm", "Textiles", 2, 39, 89, 0.25, 0, "D2-2"], ["CLOCK-01", "Wall clock, 30 cm", "Decoration", 3, 12.2, 29.9, 0, 0, "A3-1"], ["FRAME-A4", "Picture frame A4", "Decoration", 0, 3.3, 9.5, 0.9, -0.3, "B3-2"],
];
const first = ["Arta", "Besnik", "Clara", "Dren", "Elira", "Finn", "Greta", "Hana", "Ilir", "Jana", "Kaltrina", "Leon", "Mira", "Noah", "Olta", "Petrit", "Rina", "Sokol", "Tea", "Valon"], last = ["Example", "Sample", "Muster", "Shembull", "Testi", "Demo"], cities: [string, string][] = [["Prishtina", "Kosovo"], ["Prizren", "Kosovo"], ["Peja", "Kosovo"], ["Tirana", "Albania"], ["Skopje", "North Macedonia"], ["Vienna", "Austria"], ["Munich", "Germany"]], streets = ["Sample Street", "Example Road", "Musterweg", "Rruga Shembull"];
export const people = Array.from({ length: 48 }, (_, index) => { const name = `${first[index % 20]} ${last[(index * 7 + Math.floor(index / 20)) % 6]}`, [city, country] = cities[(index * 5) % 7]!; return { name, email: `${name.toLowerCase().replace(" ", ".")}${index}@example.com`, phone: `+383 44 000 ${String(index).padStart(3, "0")}`, street: `${streets[index % 4]} ${(index * 13) % 90 + 1}`, city, country }; });
export const eanOf = (index: number) => { const twelve = `200000${String(index + 101).padStart(6, "0")}`; return twelve + eanDigit(twelve); };

export type StoryOrder = { person: number; at: number; status: Status; payment: "PAID" | "UNPAID" | "REFUNDED"; origin: "PERSON" | "FILE" | "API"; items: { product: number; quantity: number; returned: number }[]; shippedAt: number | null; reason: string | null; changedAt: number };
export type StoryPurchase = { supplier: number; at: number; expected: number; receivedAt: number | null; items: { product: number; quantity: number; received: number }[] };
export type StoryMove = { product: number; kind: Kind; onHand: number; reserved: number; at: number; order?: number; purchase?: number; reason?: string };
const hour = 3_600_000, day = 24 * hour, length = 90;
/** Time is in milliseconds before now, so 0 is this moment. */
export function story() {
  let seed = 20240; const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const poisson = (rate: number) => { let count = 0, p = random(); const left = Math.exp(-rate); while (p > left) { count++; p *= random(); } return count; };
  const orders: StoryOrder[] = [], purchases: StoryPurchase[] = [], moves: StoryMove[] = [], free = goods.map(([, , , , , , rate]) => Math.max(12, Math.round(rate * 38))), coming = goods.map(() => 0), arriving: { due: number; purchase: number }[] = [];
  goods.forEach((_, product) => moves.push({ product, kind: "ADJUSTED", onHand: free[product]!, reserved: 0, at: length * day + 5 * hour, reason: "First stock" }));
  for (let ago = length - 1; ago >= 0; ago--) {
    for (const { purchase } of arriving.filter(({ due }) => due === ago)) { const one = purchases[purchase]!, at = ago * day + 14 * hour; one.receivedAt = at; for (const item of one.items) { item.received = item.quantity; free[item.product]! += item.quantity; coming[item.product]! -= item.quantity; moves.push({ product: item.product, kind: "RECEIVED", onHand: item.quantity, reserved: 0, at, purchase }); } }
    // What people want today, spread over a few baskets.
    const wanted = goods.flatMap(([, , , , , , rate, trend], product) => Array.from({ length: poisson(rate * (1 + trend * (0.5 - ago / length)) * (ago % 7 === 2 ? 1.5 : 0.92)) }, () => product)).sort(() => random() - 0.5);
    while (wanted.length > 0) {
      const basket = new Map<number, number>(); for (const product of wanted.splice(0, 1 + Math.floor(random() * 3))) basket.set(product, (basket.get(product) ?? 0) + 1);
      // The clock product never sells, and two products are sold out near the end, so the demo has something to show.
      const items = [...basket].filter(([product, quantity]) => free[product]! >= quantity || ago < 2), at = ago * day + Math.floor((ago === 0 ? 0.3 + random() * 5 : 2 + random() * 13) * hour); if (items.length === 0) continue;
      const isShort = items.some(([product, quantity]) => free[product]! < quantity), luck = random(), ship = 3 + random() * 30, index = orders.length, shippedAt = Math.max(0, at - Math.floor(ship * hour));
      let status: Status = isShort ? "NEW" : ago > 5 ? (luck < 0.035 ? "CANCELLED" : luck < 0.065 ? "RETURNED" : "DELIVERED") : ago > 2 ? (luck < 0.05 ? "CANCELLED" : "SHIPPED") : ago === 2 ? (luck < 0.55 ? "SHIPPED" : luck < 0.75 ? "READY" : "PROCESSING") : ago === 1 ? (luck < 0.3 ? "READY" : luck < 0.7 ? "PROCESSING" : "CONFIRMED") : luck < 0.3 ? "PROCESSING" : "CONFIRMED";
      if (status === "SHIPPED" && shippedAt === 0) status = "READY";
      const reason = status === "CANCELLED" ? ["Customer changed their mind", "Wrong address", "Ordered twice"][index % 3]! : status === "RETURNED" ? ["Didn’t like the colour", "Arrived damaged", "Too large"][index % 3]! : null, isSent = ["SHIPPED", "DELIVERED", "RETURNED"].includes(status);
      const back = Math.max(0, shippedAt - 4 * day);
      orders.push({ person: Math.floor(random() ** 1.6 * people.length), at, status, payment: status === "RETURNED" ? "REFUNDED" : status === "CANCELLED" ? "UNPAID" : random() < 0.74 ? "PAID" : "UNPAID", origin: luck > 0.6 ? "API" : luck > 0.35 ? "FILE" : "PERSON", shippedAt: isSent ? shippedAt : null, reason, changedAt: status === "RETURNED" ? back : isSent ? shippedAt : at, items: items.map(([product, quantity]) => ({ product, quantity, returned: status === "RETURNED" && reason !== "Arrived damaged" ? quantity : 0 })) });
      if (isShort) continue;
      for (const [product, quantity] of items) {
        free[product]! -= quantity; moves.push({ product, kind: "RESERVED", onHand: 0, reserved: quantity, at, order: index });
        if (isSent) moves.push({ product, kind: "SOLD", onHand: -quantity, reserved: -quantity, at: shippedAt, order: index });
        if (status === "CANCELLED") { free[product]! += quantity; moves.push({ product, kind: "RELEASED", onHand: 0, reserved: -quantity, at: Math.max(0, at - 2 * hour), order: index, reason: reason! }); }
        if (status === "RETURNED" && reason !== "Arrived damaged") { free[product]! += quantity; moves.push({ product, kind: "RETURNED", onHand: quantity, reserved: 0, at: back, order: index, reason: reason! }); }
      }
    }
    if (ago === 31) for (const [product, onHand] of [[11, -2], [3, 3], [20, -1]] as const) { free[product]! += onHand; moves.push({ product, kind: "ADJUSTED", onHand, reserved: 0, at: ago * day + 6 * hour, reason: "Counted" }); }
    if (ago % 6 === 0 && ago > 0) suppliers.forEach((supplier, index) => {
      const items = goods.flatMap(([sku, , , from, , , rate], product) => { const need = Math.round(rate * (supplier.leadDays + 32)); return from !== index || rate === 0 || ["SHELF-01", "THROW-01", "CANDLE-3"].includes(sku) && ago < 40 || free[product]! + coming[product]! > rate * (supplier.leadDays + 9) ? [] : [{ product, quantity: Math.max(5, Math.ceil((need - free[product]! - coming[product]!) / 5) * 5), received: 0 }]; });
      if (items.length === 0) return;
      const expected = ago - supplier.leadDays, due = expected - (random() < 0.25 ? 2 : 0) + (random() < 0.3 ? 1 : 0); purchases.push({ supplier: index, at: ago * day + 7 * hour, expected, receivedAt: null, items }); for (const { product, quantity } of items) coming[product]! += quantity; arriving.push({ due: index === 1 && due < 6 ? -99 : Math.max(due, due < 0 ? due : 0), purchase: purchases.length - 1 });
    });
  }
  // Reserved before sold before returned: the time decides, and nothing can happen in the future.
  moves.sort((a, b) => b.at - a.at);
  return { orders, purchases, moves };
}
export const minimumOf = (rate: number) => Math.round(rate * 9);
export const priceOf = (value: number) => money(BigInt(Math.round(value * 100)));

/** Files to try the import with. They fit to the products of the demo. The second one has mistakes in it on purpose. */
const csv = (rows: (string | number)[][]) => `\ufeff${rows.map((row) => row.map((cell) => (/[",\n]/.test(String(cell)) ? `"${String(cell).replace(/"/g, '""')}"` : cell)).join(",")).join("\r\n")}\r\n`;
export const sampleFiles: Record<string, () => string> = {
  "products.csv": () => csv([["SKU", "Name", "Barcode", "Category", "Stock", "Minimum", "Purchase price", "Sale price", "Supplier"], ["LAMP-20", "Pendant lamp, brass", eanOf(40), "Lamps", 18, 5, "36.00", "79.00", "Muster Licht KG"], ["MUG-03", "Mug, moss green", eanOf(41), "Kitchen", 60, 20, "3.10", "8.90", "Sample Ceramics GmbH"], ["BASKET-1", "Basket, seagrass", eanOf(42), "Decoration", 24, 8, "8.20", "21.90", "Demo Textiles Sh.p.k."], ["SHELF-01", "Wall shelf, 60 cm", eanOf(6), "Furniture", 40, 11, "11.50", "24.90", "Example Wood Sh.p.k."]]),
  "products-with-mistakes.csv": () => csv([["SKU", "Name", "Barcode", "Stock", "Sale price"], ["TRAY-01", "Tray, birch", eanOf(43), 15, "18.90"], ["TRAY-01", "Tray, walnut", "", 10, "19.90"], ["", "Without a number", "", 5, "9.90"], ["COASTER", "Coasters, cork", eanOf(0), 30, "7.50"], ["JAR-01", "Jar, 1 litre", "", "many", "12,50"]]),
  "orders.csv": () => csv([["Order", "Customer", "Email", "Street", "City", "Country", "SKU", "Quantity", "Price", "Paid"], ["SHOP-5001", "Arta Example", "arta.example@example.com", "Sample Street 4", "Prishtina", "Kosovo", "PLATE-26", 4, "14.90", "yes"], ["SHOP-5001", "", "", "", "", "", "BOWL-01", 2, "12.50", ""], ["SHOP-5002", "Finn Muster", "finn.muster@example.com", "Musterweg 12", "Munich", "Germany", "TOWEL-2", 1, "10.90", "yes"], ["SHOP-5003", "Olta Shembull", "olta.shembull@example.com", "Rruga Shembull 8", "Tirana", "Albania", "HOOK-04", 90, "11.90", "no"]]),
};
