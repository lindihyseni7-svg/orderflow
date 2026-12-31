import { guess, orderColumns, productColumns, readCsv, readOrders, readProducts, type Trouble } from "../core/table";
import type { Me } from "./auth";
import { sql, type Tx } from "./db";
import { Problem } from "./errors";
import { listOrders, type OrderFilter } from "./lists";
import { actorOf, note } from "./log";
import { fillWaiting, place } from "./orders";
import { readSheet, writeSheet, type Cell } from "./sheet";
import { hold, move } from "./stock";

export type What = "products" | "orders";
export type Preview = { head: string[]; columns: Record<string, number>; rows: number; good: number; troubles: Trouble[]; news: string; sample: string[][]; done: boolean };
class Undo extends Error {}
function rowsOf(bytes: Uint8Array) {
  if (bytes.length > 4 * 1024 * 1024) throw new Problem(413, "This file is larger than 4 MB.");
  let rows: string[][];
  try { rows = bytes[0] === 0x50 && bytes[1] === 0x4b ? readSheet(bytes) : readCsv(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { try { if (bytes[0] === 0x50) throw new Error(); rows = readCsv(new TextDecoder("windows-1252").decode(bytes)); } catch { throw new Problem(422, "This is not an Excel (.xlsx) or CSV file."); } }
  if (rows.length < 2 || rows[0]!.filter(Boolean).length < 2) throw new Problem(422, "The file needs a first row with names, and at least one row below it.");
  if (rows.length > 5001) throw new Problem(422, "At most 5,000 rows at once, please.");
  return rows;
}
/** Without `commit` everything is tried in the database and then taken back. So the preview says exactly what will happen. */
export async function bringIn(me: Me, what: What, bytes: Uint8Array, chosen: Record<string, number> | null, commit: boolean): Promise<Preview> {
  const rows = rowsOf(bytes), head = rows[0]!, columns = (chosen ?? (what === "products" ? guess(head, productColumns) : guess(head, orderColumns))) as Record<string, number>, needed = what === "products" ? ["sku", "name"] : ["order", "customer", "sku"];
  const lost = needed.filter((key) => columns[key] === undefined);
  const base = { head, columns, rows: rows.length - 1, sample: rows.slice(1, 6), done: false };
  if (lost.length > 0) return { ...base, good: 0, news: "", troubles: [{ row: 1, message: `Which column is the ${lost.map((key) => ({ ...productColumns, ...orderColumns })[key as "sku"]).join(", and which the ")}?` }] };
  const read = what === "products" ? readProducts(rows, columns) : readOrders(rows, columns), troubles = [...read.troubles]; let news = "", good = 0; const up: string[] = [];
  try {
    await sql.begin(async (tx) => {
      if (what === "products") ({ news, good } = await products(tx, me, read.list as ReturnType<typeof readProducts>["list"], troubles, up)); else ({ news, good } = await orders(tx, me, read.list as ReturnType<typeof readOrders>["list"], troubles));
      if (!commit) throw new Undo();
      if (troubles.length > 0) throw new Problem(422, "The file still has problems, so nothing was saved.");
      await note(tx, actorOf(me), "FILE", `imported ${what}: ${news}`);
    });
  } catch (error) { if (!(error instanceof Undo)) throw error; }
  if (commit && up.length > 0) await fillWaiting(me.workspaceId, up);
  return { ...base, good, news, troubles: troubles.sort((a, b) => a.row - b.row).slice(0, 100), done: commit };
}
async function products(tx: Tx, me: Me, list: ReturnType<typeof readProducts>["list"], troubles: Trouble[], up: string[]) {
  const known = list.length ? await hold(tx, me.workspaceId, { skus: list.map(({ sku }) => sku) }) : [], bySku = new Map(known.map((one) => [one.sku, one])), codes = new Map((await tx<{ barcode: string; sku: string }[]>`select barcode, sku from products where workspace_id = ${me.workspaceId} and barcode is not null`).map((one) => [one.barcode, one.sku]));
  const suppliers = new Map((await tx<{ id: string; name: string }[]>`select id, name from suppliers where workspace_id = ${me.workspaceId}`).map(({ id, name }) => [name.toLowerCase(), id]));
  let added = 0, changed = 0, moved = 0; const steps: Parameters<typeof move>[2] = [], fresh: { sku: string; quantity: number }[] = [];
  for (const one of list) {
    const old = bySku.get(one.sku), owner = one.barcode ? codes.get(one.barcode) : undefined;
    if (owner && owner !== one.sku) { troubles.push({ row: one.row, message: `The barcode ${one.barcode} belongs to ${owner}.` }); continue; }
    if (old && one.quantity !== null && one.quantity < old.reserved) { troubles.push({ row: one.row, message: `${old.reserved} pieces of ${one.sku} are promised to orders, so the stock can’t be ${one.quantity}.` }); continue; }
    let supplier: string | null = null;
    if (one.supplier) { supplier = suppliers.get(one.supplier.toLowerCase()) ?? null; if (!supplier) { const [row] = await tx<{ id: string }[]>`insert into suppliers (workspace_id, name) values (${me.workspaceId}, ${one.supplier}) returning id`; supplier = row!.id; suppliers.set(one.supplier.toLowerCase(), supplier); } }
    const values = Object.fromEntries(Object.entries({ name: one.name, barcode: one.barcode, category: one.category, description: one.description, place: one.place, minimum: one.minimum, purchase_price: one.purchasePrice, sale_price: one.salePrice, supplier_id: supplier }).filter(([, value]) => value !== null));
    if (old) { await tx`update products set ${tx(values)} where id = ${old.id}`; changed++; if (one.quantity !== null && one.quantity !== old.onHand) { steps.push({ product: old, kind: "ADJUSTED", onHand: one.quantity - old.onHand, reserved: 0, reason: "From a file" }); if (one.quantity > old.onHand) up.push(old.id); moved++; } }
    else { await tx`insert into products ${tx({ workspace_id: me.workspaceId, sku: one.sku, ...values })}`; added++; if (one.quantity) fresh.push({ sku: one.sku, quantity: one.quantity }); }
  }
  if (fresh.length > 0) { const held = new Map((await hold(tx, me.workspaceId, { skus: fresh.map(({ sku }) => sku) })).map((one) => [one.sku, one])); for (const { sku, quantity } of fresh) steps.push({ product: held.get(sku)!, kind: "ADJUSTED", onHand: quantity, reserved: 0, reason: "First stock" }); }
  await move(tx, actorOf(me), steps);
  return { news: `${added} new, ${changed} changed, ${moved} with another stock`, good: added + changed };
}
async function orders(tx: Tx, me: Me, list: ReturnType<typeof readOrders>["list"], troubles: Trouble[]) {
  let confirmed = 0, waiting = 0, known = 0;
  // All of them at once and in one order, so an order that comes in meanwhile waits instead of blocking.
  const all = new Set(list.length ? (await hold(tx, me.workspaceId, { skus: [...new Set(list.flatMap(({ items }) => items.map(({ sku }) => sku)))] })).filter(({ isArchived }) => !isArchived).map(({ sku }) => sku) : []);
  for (const one of list) {
    const strange = one.items.filter(({ sku }) => !all.has(sku));
    if (strange.length > 0) { for (const { row, sku } of strange) troubles.push({ row, message: `There is no product ${sku}.` }); continue; }
    const result = await place(tx, actorOf(me), { customer: { ...one, name: one.customer }, items: one.items, isPaid: one.isPaid, note: one.note, externalId: one.order }, "FILE", me.autoConfirm);
    if (!result.isNew) known++; else if (result.status === "CONFIRMED") confirmed++; else waiting++;
  }
  return { news: `${confirmed} confirmed, ${waiting} new${known ? `, ${known} known already and left alone` : ""}`, good: confirmed + waiting + known };
}

/** A text that starts like a formula would run in Excel. The mark in front stops that. */
const csvCell = (value: Cell) => { const text = value === null ? "" : String(value), safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
export async function takeOut(me: Me, what: What | "movements", format: "csv" | "xlsx", filter: object) {
  let rows: Cell[][];
  if (what === "products") rows = [Object.values(productColumns), ...(await sql<Record<string, string | number | null>[]>`select p.sku, p.name, p.barcode, p.category, p.description, p.place, p.on_hand, p.minimum, p.purchase_price::float, p.sale_price::float, s.name as supplier from products p left join suppliers s on s.id = p.supplier_id where p.workspace_id = ${me.workspaceId} and p.id in (select id from products where workspace_id = ${me.workspaceId} and archived_at is null) order by p.sku`).map((row) => Object.values(row))];
  else if (what === "orders") { const { rows: list } = await listOrders(me, { ...(filter as OrderFilter), page: 1, size: 5000 }); rows = [["Order", "Date", "Customer", "City", "Status", "Payment", "Pieces", "Items", "Total"], ...list.map((one): Cell[] => [one.number, new Date(one.createdAt).toISOString().slice(0, 10), one.customer, one.city, one.status, one.payment, one.pieces, one.items.map(({ name, quantity }) => `${quantity} × ${name}`).join(", "), Number(one.total)])]; }
  else rows = [["Number", "Time", "SKU", "Product", "Movement", "On the shelf", "Reserved", "On the shelf after", "Reserved after", "Order", "By", "Reason"], ...(await sql<Record<string, string | number | null>[]>`select m.id::int, to_char(m.at, 'YYYY-MM-DD HH24:MI'), p.sku, p.name, m.kind, m.on_hand, m.reserved, m.on_hand_after, m.reserved_after, o.number as order_number, m.actor, m.reason from movements m join products p on p.id = m.product_id left join orders o on o.id = m.order_id where m.workspace_id = ${me.workspaceId} order by m.id desc limit 20000`).map((row) => Object.values(row))];
  if (rows.length === 1) throw new Problem(422, "There is nothing to export.");
  await note(sql, actorOf(me), "FILE", `exported ${rows.length - 1} ${what} as ${format.toUpperCase()}`);
  const name = `${what}-${new Date().toISOString().slice(0, 10)}.${format}`;
  return format === "csv" ? { name, type: "text/csv; charset=utf-8", body: new TextEncoder().encode(`\ufeff${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`) } : { name, type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", body: writeSheet([{ name: what[0]!.toUpperCase() + what.slice(1), rows }]) };
}

