import { canDraw } from "./barcode";
import { readCount, readMoney } from "./money";

/** Reads CSV with commas, semicolons or tabs, and with quotes around cells that need them. */
export function readCsv(text: string): string[][] {
  const plain = text.replace(/^\ufeff/, ""), first = plain.slice(0, plain.search(/\r?\n|$/)), sign = [";", "\t", ","].map((one) => ({ one, count: first.split(one).length })).sort((a, b) => b.count - a.count)[0]!.one;
  const rows: string[][] = []; let row: string[] = [], cell = "", isQuoted = false;
  for (let index = 0; index < plain.length; index++) {
    const letter = plain[index]!;
    if (isQuoted) { if (letter !== '"') cell += letter; else if (plain[index + 1] === '"') { cell += '"'; index++; } else isQuoted = false; }
    else if (letter === '"' && cell.trim() === "") { cell = ""; isQuoted = true; }
    else if (letter === sign) { row.push(cell.trim()); cell = ""; }
    else if (letter === "\n") { row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
    else if (letter !== "\r") cell += letter;
  }
  if (cell || row.length > 0) { row.push(cell.trim()); rows.push(row); }
  return rows;
}

export const productColumns = { sku: "SKU", name: "Name", barcode: "Barcode", category: "Category", description: "Description", place: "Place", quantity: "Stock", minimum: "Minimum", purchasePrice: "Purchase price", salePrice: "Sale price", supplier: "Supplier" } as const;
export const orderColumns = { order: "Order", customer: "Customer", email: "E-mail", phone: "Phone", street: "Street", city: "City", country: "Country", sku: "SKU", quantity: "Quantity", price: "Price", payment: "Paid", note: "Note" } as const;
export type Column = keyof typeof productColumns | keyof typeof orderColumns;
/** The names that other programs give to the same thing, in English, German and Albanian. */
const names: Record<Column, RegExp> = {
  sku: /^(sku|item ?(no|number|code)|article ?(no|number)|artikel(nr|nummer)?|kodi?|shifra|lineitem sku|variant sku)$/, name: /^(name|title|product( name)?|item|bezeichnung|produkt(name)?|emri|artikulli|emertimi)$/, barcode: /^(barcode|ean(13)?|gtin|variant barcode|barkodi?)$/,
  category: /^(category|type|product type|kategorie|kategoria)$/, description: /^(description|beschreibung|pershkrimi)$/, place: /^(place|shelf|location|bin|lagerplatz|rafti|vendi)$/, quantity: /^(stock|quantity|qty|on hand|amount|bestand|menge|anzahl|sasia|stoku|lineitem quantity)$/,
  minimum: /^(minimum|min( stock)?|reorder (point|level)|mindestbestand|minimumi)$/, purchasePrice: /^(purchase price|cost( per item)?|buying price|einkaufspreis|ek|cmimi (i )?blerjes)$/, salePrice: /^(sale price|price|selling price|verkaufspreis|vk|preis|cmimi( (i )?shitjes)?|variant price)$/, supplier: /^(supplier|vendor|lieferant|furnitori?|furnizuesi)$/,
  order: /^(order( (no|number|id))?|reference|bestellung|bestellnummer|porosia|nr porosise)$/, customer: /^(customer( name)?|buyer|name|kunde|bleresi|klienti|shipping name|emri)$/, email: /^(e ?mail)$/, phone: /^(phone|mobile|telefon(i)?|tel)$/, street: /^(street|address|strasse|adresse|adresa|rruga|shipping street)$/, city: /^(city|town|ort|stadt|qyteti|shipping city)$/, country: /^(country|land|shteti|shipping country)$/,
  price: /^(price|unit price|preis|cmimi|lineitem price)$/, payment: /^(paid|payment( status)?|bezahlt|pagesa|paguar|financial status)$/, note: /^(note|notes|comment|notiz|shenim)$/,
};
const plainName = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, " ").trim();
/** Guesses which column is which. A person can change it before anything is saved. */
export function guess<T extends Column>(head: string[], wanted: Record<T, string>): Partial<Record<T, number>> {
  const result: Partial<Record<T, number>> = {}, used = new Set<number>();
  for (const key of Object.keys(wanted) as T[]) { const at = head.findIndex((text, index) => !used.has(index) && names[key].test(plainName(text))); if (at >= 0) { result[key] = at; used.add(at); } }
  return result;
}

export type Trouble = { row: number; message: string };
const cellOf = <T extends string>(row: string[], columns: Partial<Record<T, number>>, key: T) => { const at = columns[key]; return at === undefined ? "" : (row[at] ?? "").trim(); };
export type ProductRow = { row: number; sku: string; name: string; barcode: string | null; category: string | null; description: string | null; place: string | null; quantity: number | null; minimum: number | null; purchasePrice: string | null; salePrice: string | null; supplier: string | null };
export function readProducts(rows: string[][], columns: Partial<Record<keyof typeof productColumns, number>>) {
  const list: ProductRow[] = [], troubles: Trouble[] = [], seen = new Map<string, number>(), codes = new Map<string, number>();
  rows.slice(1).forEach((cells, index) => {
    const row = index + 2; if (cells.every((cell) => !cell)) return;
    const get = (key: keyof typeof productColumns) => cellOf(cells, columns, key), say = (message: string) => troubles.push({ row, message }), before = troubles.length;
    const sku = get("sku"), name = get("name"), barcode = get("barcode") || null;
    if (!sku) say("The SKU is missing."); else if (sku.length > 40 || !canDraw(sku)) say(`The SKU “${sku.slice(0, 40)}” has letters that don’t fit on a barcode, or more than 40.`); else if (seen.has(sku)) say(`The SKU ${sku} is in row ${seen.get(sku)} already.`); else seen.set(sku, row);
    if (!name) say("The name is missing."); else if (name.length > 160) say("The name is longer than 160 letters.");
    if (barcode) { if (!canDraw(barcode)) say("The barcode has letters that don’t exist on barcodes."); else if (codes.has(barcode)) say(`The barcode ${barcode} is in row ${codes.get(barcode)} already.`); else codes.set(barcode, row); }
    const count = (key: "quantity" | "minimum", title: string) => { const text = get(key); if (!text) return null; const value = readCount(text); if (value === null) say(`${title} “${text}” is not a whole number.`); return value; };
    const price = (key: "purchasePrice" | "salePrice", title: string) => { const text = get(key); if (!text) return null; const value = readMoney(text); if (value === null) say(`${title} “${text}” is not an amount.`); return value; };
    const one = { row, sku, name, barcode, category: get("category").slice(0, 60) || null, description: get("description").slice(0, 2000) || null, place: get("place").slice(0, 40) || null, quantity: count("quantity", "The stock"), minimum: count("minimum", "The minimum"), purchasePrice: price("purchasePrice", "The purchase price"), salePrice: price("salePrice", "The sale price"), supplier: get("supplier").slice(0, 120) || null };
    if (troubles.length === before) list.push(one);
  });
  return { list, troubles };
}
export type OrderRow = { row: number; order: string; customer: string; email: string | null; phone: string | null; street: string | null; city: string | null; country: string | null; isPaid: boolean; note: string | null; items: { row: number; sku: string; quantity: number; price: string | null }[] };
/** Several rows with the same order number are one order with several items. */
export function readOrders(rows: string[][], columns: Partial<Record<keyof typeof orderColumns, number>>) {
  const orders = new Map<string, OrderRow>(), troubles: Trouble[] = [];
  rows.slice(1).forEach((cells, index) => {
    const row = index + 2; if (cells.every((cell) => !cell)) return;
    const get = (key: keyof typeof orderColumns) => cellOf(cells, columns, key), say = (message: string) => { troubles.push({ row, message }); };
    const order = get("order"), sku = get("sku"), quantity = readCount(get("quantity") || "1"), priceText = get("price"), price = priceText ? readMoney(priceText) : null, email = get("email").toLowerCase() || null, known = orders.get(order);
    if (!order) return say("The order number is missing."); if (order.length > 60) return say("The order number is longer than 60 letters.");
    if (!known && !get("customer")) return say("The customer is missing.");
    if (!known && email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say(`“${email.slice(0, 60)}” is not an e-mail address.`);
    if (!sku) return say("The SKU is missing."); if (!quantity) return say(`The quantity “${get("quantity")}” is not a whole number above zero.`); if (priceText && price === null) return say(`The price “${priceText}” is not an amount.`);
    if (known?.items.some((item) => item.sku === sku)) return say(`${sku} is in this order twice.`);
    const one = known ?? { row, order, customer: get("customer").slice(0, 120), email, phone: get("phone").slice(0, 40) || null, street: get("street").slice(0, 160) || null, city: get("city").slice(0, 80) || null, country: get("country").slice(0, 60) || null, isPaid: /^(paid|yes|true|1|ja|po|bezahlt|paguar)$/i.test(get("payment")), note: get("note").slice(0, 500) || null, items: [] };
    one.items.push({ row, sku, quantity, price }); orders.set(order, one);
  });
  return { list: [...orders.values()], troubles };
}
