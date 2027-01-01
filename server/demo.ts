import { randomUUID } from "node:crypto";
import { after } from "next/server";
import type { Status } from "../core/flow";
import { sum } from "../core/money";
import { startSession } from "./auth";
import { json, sql } from "./db";
import { fillWaiting } from "./orders";
import { eanOf, goods, minimumOf, people, priceOf, story, suppliers } from "./story";

const hours = 24, ahead = 2, steps: Partial<Record<Status, Status[]>> = { CONFIRMED: ["CONFIRMED"], PROCESSING: ["CONFIRMED", "PROCESSING"], READY: ["CONFIRMED", "PROCESSING", "READY"], SHIPPED: ["CONFIRMED", "PROCESSING", "READY", "SHIPPED"], DELIVERED: ["CONFIRMED", "PROCESSING", "READY", "SHIPPED", "DELIVERED"], RETURNED: ["CONFIRMED", "SHIPPED", "RETURNED"], CANCELLED: ["CONFIRMED", "CANCELLED"] };
const words: Record<string, string> = { CONFIRMED: "confirmed it: everything is there and reserved", PROCESSING: "began to pack it", READY: "packed it: every piece scanned", SHIPPED: "shipped it", DELIVERED: "marked it as delivered", RETURNED: "took it back", CANCELLED: "cancelled it" };
/** Many rows with one statement: one JSON text is much faster to send than thousands of values. */
const from = (rows: object[], shape: string) => sql`from jsonb_to_recordset(${json(rows)}) as r(${sql.unsafe(shape)})`;
async function fill() {
  const { orders, purchases, moves } = story(), now = Date.now(), at = (ago: number) => new Date(now - ago).toISOString();
  return sql.begin(async (tx) => {
    const [workspace] = await tx<{ id: string }[]>`insert into workspaces (name, is_demo, is_waiting, expires_at, next_order, next_purchase) values ('Sample Store', true, true, now() + interval '7 days', ${1001 + orders.length}, ${101 + purchases.length}) returning id`, id = workspace!.id, mark = randomUUID().slice(0, 8);
    const [, helper] = await tx<{ id: string; name: string }[]>`insert into users ${tx([["You", "ADMIN"], ["Dren (example)", "STAFF"], ["Mira (example)", "VIEWER"]].map(([name, role], index) => ({ workspace_id: id, name: name!, role: role as "ADMIN", email: `${index}-${mark}@demo.invalid` })))} returning id, name`;
    const from_ = suppliers.map((one) => ({ id: randomUUID(), workspace_id: id, name: one.name, email: one.email, lead_days: one.leadDays })), items = goods.map(([sku, name, category, supplier, cost, price, rate, , place], index) => ({ id: randomUUID(), workspace_id: id, sku, name, category, place, barcode: eanOf(index), minimum: Math.max(3, minimumOf(rate)), purchase_price: priceOf(cost), sale_price: priceOf(price), supplier_id: from_[supplier]!.id, created_at: at(91 * 86_400_000) })), who = people.map((one) => ({ id: randomUUID(), workspace_id: id, ...one, created_at: at(90 * 86_400_000) }));
    await tx`insert into suppliers ${tx(from_)}`; await tx`insert into products ${tx(items)}`; await tx`insert into customers ${tx(who)}`;
    const list = orders.map((one, index) => ({ id: randomUUID(), number: 1001 + index, customer_id: who[one.person]!.id, status: one.status, payment: one.payment, origin: one.origin, external_id: one.origin === "PERSON" ? null : `SHOP-${3000 + index}`, total: sum(one.items.map(({ product, quantity }) => ({ quantity, price: items[product]!.sale_price }))), cancel_reason: one.reason, created_at: at(one.at), changed_at: at(one.changedAt), shipped_at: one.shippedAt === null ? null : at(one.shippedAt), tracking: one.shippedAt === null ? null : `EX${700000 + index * 37}KS` }));
    await tx`insert into orders (id, workspace_id, number, customer_id, status, payment, origin, external_id, total, cancel_reason, created_at, changed_at, shipped_at, tracking) select id, ${id}, number, customer_id, status, payment, origin, external_id, total, cancel_reason, created_at, changed_at, shipped_at, tracking ${from(list, "id uuid, number int, customer_id uuid, status order_status, payment text, origin text, external_id text, total numeric, cancel_reason text, created_at timestamptz, changed_at timestamptz, shipped_at timestamptz, tracking text")}`;
    await tx`insert into order_items (order_id, position, product_id, sku, name, quantity, price, cost, returned) select * ${from(orders.flatMap((one, index) => one.items.map(({ product, quantity, returned }, position) => ({ order_id: list[index]!.id, position, product_id: items[product]!.id, sku: items[product]!.sku, name: items[product]!.name, quantity, price: items[product]!.sale_price, cost: items[product]!.purchase_price, returned }))), "order_id uuid, position int, product_id uuid, sku text, name text, quantity int, price numeric, cost numeric, returned int")}`;
    const buys = purchases.map((one, index) => ({ id: randomUUID(), workspace_id: id, number: 101 + index, supplier_id: from_[one.supplier]!.id, status: one.receivedAt === null ? "ORDERED" : "RECEIVED", expected: at(one.expected * 86_400_000).slice(0, 10), created_at: at(one.at), received_at: one.receivedAt === null ? null : at(one.receivedAt) }));
    await tx`insert into purchases ${tx(buys)}`; await tx`insert into purchase_items ${tx(purchases.flatMap((one, index) => one.items.map(({ product, quantity, received }, position) => ({ purchase_id: buys[index]!.id, position, product_id: items[product]!.id, quantity, received, price: items[product]!.purchase_price }))))}`;
    await tx`insert into movements (workspace_id, product_id, kind, on_hand, reserved, order_id, purchase_id, user_id, actor, reason, at) select ${id}, product_id, kind, on_hand, reserved, order_id, purchase_id, user_id, actor, reason, at ${from(moves.map((one, n) => ({ n, product_id: items[one.product]!.id, kind: one.kind, on_hand: one.onHand, reserved: one.reserved, order_id: one.order === undefined ? null : list[one.order]!.id, purchase_id: one.purchase === undefined ? null : buys[one.purchase]!.id, user_id: one.kind === "RESERVED" ? null : helper!.id, actor: one.kind === "RESERVED" ? "OrderFlow" : helper!.name, reason: one.reason ?? null, at: at(one.at) })), "n int, product_id uuid, kind movement_kind, on_hand int, reserved int, order_id uuid, purchase_id uuid, user_id uuid, actor text, reason text, at timestamptz")} order by n`;
    const events = orders.flatMap((one, index) => { const base = { order_id: list[index]!.id }, path = steps[one.status] ?? [], end = one.shippedAt ?? one.changedAt; return [{ ...base, user_id: helper!.id, actor: helper!.name, message: `${one.origin === "FILE" ? "imported" : "created"} order ${1001 + index}`, ago: one.at }, ...(one.status === "NEW" ? [{ ...base, user_id: null, actor: "OrderFlow", message: "didn’t confirm it: not everything is in stock", ago: one.at }] : path.map((status, step) => ({ ...base, user_id: status === "CONFIRMED" ? null : helper!.id, actor: status === "CONFIRMED" ? "OrderFlow" : helper!.name, message: `${words[status]}${one.reason && step === path.length - 1 ? `: ${one.reason}` : ""}`, ago: status === "CONFIRMED" ? one.at : status === "PROCESSING" || status === "READY" ? Math.max(end, one.at - (one.at - end) * (step / 4)) : status === "SHIPPED" ? end : one.changedAt })))]; }).sort((a, b) => b.ago - a.ago);
    await tx`insert into events (workspace_id, order_id, user_id, actor, kind, message, at) select ${id}, order_id, user_id, actor, 'ORDER', message, at ${from(events.map(({ ago, ...one }, n) => ({ ...one, n, at: at(ago) })), "n int, order_id uuid, user_id uuid, actor text, message text, at timestamptz")} order by n`;
    await tx`insert into notices (workspace_id, kind, message, order_id, at) select ${id}, 'WAITING', 'Order ' || number || ' waits for stock', id, created_at from orders where workspace_id = ${id} and status = 'NEW' order by created_at`;
    await tx`insert into notices (workspace_id, kind, message, product_id) select ${id}, case when on_hand - reserved <= 0 then 'OUT' else 'LOW' end, case when on_hand - reserved <= 0 then name || ' is sold out' else name || ': only ' || (on_hand - reserved) || ' left, the minimum is ' || minimum end, id from products where workspace_id = ${id} and on_hand - reserved < minimum order by on_hand - reserved desc`;
    await tx`insert into notices (workspace_id, kind, message) select ${id}, 'LATE', 'Delivery ' || number || ' should be here since ' || to_char(expected, 'DD Mon') from purchases where workspace_id = ${id} and status = 'ORDERED' and expected < current_date`;
    return id;
  });
}
export async function startDemo() {
  const take = async () => (await sql<{ id: string }[]>`update workspaces set is_waiting = false, expires_at = now() + ${`${hours} hours`}::interval where id = (select id from workspaces where is_waiting and created_at > now() - interval '20 hours' order by created_at desc limit 1 for update skip locked) returning id`)[0]?.id;
  let id = await take();
  if (!id) { await fill(); id = await take(); }
  const [user] = await sql<{ id: string }[]>`select id from users where workspace_id = ${id!} and role = 'ADMIN'`;
  await startSession(user!.id, hours);
  after(keepDemosReady);
}
let filling: Promise<void> | null = null;
/** Two demos always wait, so nobody has to. */
export const keepDemosReady = () => (filling ??= (async () => {
  try { for (;;) { const [row] = await sql<{ count: number }[]>`select count(*)::int as count from workspaces where is_waiting and created_at > now() - interval '20 hours'`; if (row!.count >= ahead) break; await fill(); } }
  catch (error) { console.error("No demo was filled:", error instanceof Error ? error.message : error); }
  finally { filling = null; }
})());
export async function sweep() {
  await sql`delete from workspaces where expires_at < now() or (is_waiting and created_at < now() - interval '20 hours')`;
  await sql`delete from sessions where expires_at < now()`; await sql`delete from links where expires_at < now() - interval '30 days'`; await sql`delete from naive_stock where created_at < now() - interval '1 hour'`;
  // Late deliveries are said once.
  await sql`insert into notices (workspace_id, kind, message) select u.workspace_id, 'LATE', 'Delivery ' || u.number || ' should be here since ' || to_char(u.expected, 'DD Mon') from purchases u where u.status in ('ORDERED', 'PARTLY') and u.expected < current_date and not exists (select 1 from notices n where n.workspace_id = u.workspace_id and n.kind = 'LATE' and n.message like 'Delivery ' || u.number || ' %')`;
  // If the server stopped between a delivery and the orders that waited for it, they are found here.
  for (const { id } of await sql<{ id: string }[]>`select distinct workspace_id as id from orders where status = 'NEW'`) await fillWaiting(id);
}
