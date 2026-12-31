import { canGo, moveFor, shortagesOf, type Status } from "../core/flow";
import { sum } from "../core/money";
import type { Me } from "./auth";
import { sql, type Tx } from "./db";
import { notFound, Problem } from "./errors";
import { actorOf, note, rule, type Actor } from "./log";
import { canMail, sendMail } from "./mail";
import { hold, move, type Held } from "./stock";

export type CustomerInput = { name: string; email?: string | null; phone?: string | null; street?: string | null; city?: string | null; country?: string | null };
export type OrderInput = { customerId?: string; customer?: CustomerInput; items: { productId?: string; sku?: string; quantity: number; price?: string | null }[]; isPaid?: boolean; note?: string | null; shipTo?: string | null; externalId?: string | null };
type Origin = "PERSON" | "FILE" | "API";
const did: Record<Status, string> = { NEW: "", CONFIRMED: "confirmed it: everything is there and reserved", PROCESSING: "began to pack it", READY: "packed it", SHIPPED: "shipped it", DELIVERED: "marked it as delivered", CANCELLED: "cancelled it", RETURNED: "took it back" };
const title: Record<Status, string> = { NEW: "new", CONFIRMED: "confirmed", PROCESSING: "in process", READY: "ready to ship", SHIPPED: "shipped", DELIVERED: "delivered", CANCELLED: "cancelled", RETURNED: "returned" };

/** Somebody with an e-mail address that is known already is the same customer. */
async function customerOf(tx: Tx, workspaceId: string, input: OrderInput) {
  if (input.customerId) { const [row] = await tx<{ id: string }[]>`select id from customers where id = ${input.customerId} and workspace_id = ${workspaceId}`; if (!row) throw new Problem(422, "Please check the form.", { customerId: "This customer doesn’t exist any more." }); return row.id; }
  const one = input.customer; if (!one) throw new Problem(422, "Please check the form.", { customerId: "Who is it for?" });
  const values = { workspace_id: workspaceId, name: one.name, email: one.email ?? null, phone: one.phone ?? null, street: one.street ?? null, city: one.city ?? null, country: one.country ?? null };
  if (!one.email) { const [known] = await tx<{ id: string }[]>`select id from customers where workspace_id = ${workspaceId} and email is null and lower(name) = lower(${one.name}) and phone is not distinct from ${values.phone} and city is not distinct from ${values.city} limit 1`; if (known) return known.id; }
  const [row] = await tx<{ id: string }[]>`insert into customers ${tx(values)} on conflict (workspace_id, lower(email)) do update set phone = coalesce(excluded.phone, customers.phone), street = coalesce(excluded.street, customers.street), city = coalesce(excluded.city, customers.city), country = coalesce(excluded.country, customers.country) returning id`;
  return row!.id;
}
const missing = (list: { sku: string; wanted: number; available: number }[]) => list.map(({ sku, wanted, available }) => `${wanted} × ${sku} wanted, ${available} free`).join("; ");

/** Checks everything, reserves everything or nothing, and writes the order down. Runs inside of the transaction of the caller. */
export async function place(tx: Tx, actor: Actor, input: OrderInput, origin: Origin, autoConfirm: boolean) {
  if (input.externalId) { const [known] = await tx<{ id: string; number: number; status: Status }[]>`select id, number, status from orders where workspace_id = ${actor.workspaceId} and external_id = ${input.externalId}`; if (known) return { ...known, isNew: false, shortages: [] }; }
  const customerId = await customerOf(tx, actor.workspaceId, input), ids = input.items.flatMap(({ productId }) => productId ?? []), byId = ids.length === input.items.length;
  const products = await hold(tx, actor.workspaceId, byId ? { ids } : { skus: input.items.map(({ sku }) => sku ?? "") }), errors: Record<string, string> = {}, used = new Set<string>();
  const items = input.items.flatMap((item, index) => {
    const product = products.find((one) => (byId ? one.id === item.productId : one.sku === item.sku));
    if (!product || product.isArchived) { errors[`items.${index}.quantity`] = `${item.sku ?? "This product"} is not sold here.`; return []; }
    if (used.has(product.id)) errors[`items.${index}.quantity`] = `${product.sku} is in this order twice.`;
    used.add(product.id); return [{ product, quantity: item.quantity, price: item.price ?? product.price }];
  });
  if (Object.keys(errors).length > 0) throw new Problem(422, Object.values(errors)[0]!, errors);
  const shortages = shortagesOf(items.map(({ product, quantity }) => ({ sku: product.sku, name: product.name, quantity, available: product.onHand - product.reserved })));
  const isConfirmed = autoConfirm && shortages.length === 0;
  const [counter] = await tx<{ number: number }[]>`update workspaces set next_order = next_order + 1 where id = ${actor.workspaceId} returning next_order - 1 as number`, number = counter!.number;
  const [row] = await tx<{ id: string }[]>`insert into orders (workspace_id, number, customer_id, status, payment, origin, external_id, ship_to, note, total) values (${actor.workspaceId}, ${number}, ${customerId}, ${isConfirmed ? "CONFIRMED" : "NEW"}, ${input.isPaid ? "PAID" : "UNPAID"}, ${origin}, ${input.externalId ?? null}, ${input.shipTo ?? null}, ${input.note ?? null}, ${sum(items)}) returning id`, id = row!.id;
  await tx`insert into order_items ${tx(items.map(({ product, quantity, price }, position) => ({ order_id: id, position, product_id: product.id, sku: product.sku, name: product.name, quantity, price, cost: product.cost })))}`;
  await note(tx, actor, "ORDER", `${origin === "FILE" ? "imported" : "created"} order ${number}`, { orderId: id });
  if (isConfirmed) { await reserve(tx, actor, id, items); await note(tx, rule(actor.workspaceId), "ORDER", "confirmed it: everything is there and reserved", { orderId: id }); await prepare(tx, actor.workspaceId, id, "CONFIRMED"); }
  else if (shortages.length > 0) { await tx`insert into notices (workspace_id, kind, message, order_id) values (${actor.workspaceId}, 'WAITING', ${`Order ${number} waits for stock: ${missing(shortages)}`}, ${id})`; await note(tx, rule(actor.workspaceId), "ORDER", `didn’t confirm it: ${missing(shortages)}`, { orderId: id }); }
  return { id, number, status: (isConfirmed ? "CONFIRMED" : "NEW") as Status, isNew: true, shortages };
}
const reserve = (tx: Tx, actor: Actor, orderId: string, items: { product: Held; quantity: number }[]) => move(tx, actor, items.map(({ product, quantity }) => ({ product, kind: "RESERVED", onHand: 0, reserved: quantity, orderId })));
export const createOrder = async (me: Me, input: OrderInput, origin: Origin = "PERSON") => {
  const result = await sql.begin((tx) => place(tx, actorOf(me), input, origin, me.autoConfirm)).catch((error: { code?: string; constraint_name?: string }) => {
    // The same order arrived twice in the same moment. One of them won, and both get its answer.
    if (error.code === "23505" && error.constraint_name === "orders_workspace_id_external_id_key") return sql.begin((tx) => place(tx, actorOf(me), input, origin, me.autoConfirm));
    throw error;
  });
  void post(me.workspaceId, me.isDemo, result.id); return result;
};

type Row = { id: string; number: number; status: Status; version: number; payment: string; customer_id: string };
type Change = { version?: number | undefined; to: Status; reason?: string | null | undefined; tracking?: string | null | undefined; /** Pieces that can be sold again, when goods come back. */ good?: Record<string, number> | undefined };
async function go(tx: Tx, actor: Actor, id: string, change: Change) {
  const [order] = await tx<Row[]>`select id, number, status, version, payment, customer_id from orders where id = ${id} and workspace_id = ${actor.workspaceId} for update`;
  if (!order) throw notFound();
  if (change.version !== undefined && change.version !== order.version) throw new Problem(409, "Somebody else changed this order in the meantime. This is how it looks now.");
  const { to } = change;
  if (!canGo(order.status, to)) throw new Problem(409, `An order that is ${title[order.status]} can’t become ${title[to]}.`);
  const items = await tx<{ product_id: string; sku: string; name: string; quantity: number }[]>`select product_id, sku, name, quantity from order_items where order_id = ${id} order by position`;
  const products = await hold(tx, actor.workspaceId, { ids: items.map(({ product_id }) => product_id) }), rows = items.map((item) => ({ ...item, product: products.find((one) => one.id === item.product_id)! }));
  if (to === "CONFIRMED") { const shortages = shortagesOf(rows.map(({ product, ...item }) => ({ ...item, available: product.onHand - product.reserved }))); if (shortages.length > 0) throw new Problem(409, `Order ${order.number} can’t be confirmed: ${missing(shortages)}.`); }
  const steps = rows.flatMap(({ product, quantity }) => { const step = moveFor(order.status, to, quantity); return step ? [{ product, ...step, orderId: id, reason: change.reason ?? null }] : []; });
  if (to === "RETURNED") for (const { product, product_id, quantity } of rows) {
    const good = change.good?.[product_id] ?? quantity;
    if (good > quantity) throw new Problem(422, `Only ${quantity} pieces of ${product.name} were sent.`);
    await tx`update order_items set returned = ${good} where order_id = ${id} and product_id = ${product_id}`;
    if (good > 0) steps.push({ product, kind: "RETURNED", onHand: good, reserved: 0, orderId: id, reason: change.reason ?? null });
  }
  await move(tx, actor, steps);
  await tx`update orders set status = ${to}, version = version + 1, changed_at = now(), shipped_at = ${to === "SHIPPED" ? sql`now()` : sql`shipped_at`}, tracking = coalesce(${change.tracking ?? null}, tracking), cancel_reason = ${to === "CANCELLED" || to === "RETURNED" ? (change.reason ?? null) : null} where id = ${id}`;
  await note(tx, actor, "ORDER", `${to === "PROCESSING" && order.status === "READY" ? "opened the parcel again" : did[to]}${change.reason ? `: ${change.reason}` : ""}`, { orderId: id });
  if (to === "CONFIRMED" || to === "SHIPPED") await prepare(tx, actor.workspaceId, id, to);
  return { products: to === "CANCELLED" || to === "RETURNED" ? steps.map(({ product }) => product.id) : [] };
}
export async function changeStatus(me: Me, id: string, change: Change) {
  const { products } = await sql.begin((tx) => go(tx, actorOf(me), id, change));
  void post(me.workspaceId, me.isDemo, id);
  if (products.length > 0) await fillWaiting(me.workspaceId, products);
}
/** Every order is its own transaction: one that can't go on doesn't stop the others. */
export async function changeMany(me: Me, ids: string[], to: Status) {
  const failed: string[] = []; let done = 0;
  for (const id of ids) await changeStatus(me, id, { to }).then(() => { done++; }, (error) => { if (!(error instanceof Problem)) throw error; failed.push(error.message); });
  return { done, failed };
}
/** Every piece was scanned. The server counts again, so nothing is packed that wasn't ordered. */
export async function pack(me: Me, id: string, version: number, scanned: Record<string, number>) {
  const items = await sql<{ product_id: string; sku: string; quantity: number }[]>`select i.product_id, i.sku, i.quantity from order_items i join orders o on o.id = i.order_id where o.id = ${id} and o.workspace_id = ${me.workspaceId}`;
  if (items.length === 0) throw notFound();
  const wrong = items.filter(({ product_id, quantity }) => scanned[product_id] !== quantity);
  if (wrong.length > 0 || Object.keys(scanned).length !== items.length) throw new Problem(409, `The parcel is not complete: ${wrong.map(({ sku, quantity, product_id }) => `${sku} ${scanned[product_id] ?? 0} of ${quantity}`).join(", ") || "something in it was not ordered"}.`);
  await sql.begin(async (tx) => {
    const [order] = await tx<{ status: Status; version: number }[]>`select status, version from orders where id = ${id} for update`;
    if (order!.version !== version) throw new Problem(409, "Somebody else changed this order in the meantime.");
    if (order!.status === "CONFIRMED") await go(tx, actorOf(me), id, { to: "PROCESSING" });
    await go(tx, actorOf(me), id, { to: "READY" });
    await note(tx, actorOf(me), "ORDER", `packed it: ${items.reduce((all, { quantity }) => all + quantity, 0)} pieces scanned`, { orderId: id });
  });
}
export async function changeOrder(me: Me, id: string, input: { payment?: "UNPAID" | "PAID" | "REFUNDED" | undefined; note?: string | null | undefined; tracking?: string | null | undefined; shipTo?: string | null | undefined }) {
  await sql.begin(async (tx) => {
    const [before] = await tx<{ payment: string }[]>`select payment from orders where id = ${id} and workspace_id = ${me.workspaceId} for update`;
    if (!before) throw notFound();
    const values = { ...(input.payment && { payment: input.payment }), ...(input.note !== undefined && { note: input.note }), ...(input.tracking !== undefined && { tracking: input.tracking }), ...(input.shipTo !== undefined && { ship_to: input.shipTo }) };
    if (Object.keys(values).length === 0) return;
    await tx`update orders set ${tx(values)}, version = version + 1, changed_at = now() where id = ${id}`;
    await note(tx, actorOf(me), "ORDER", input.payment && input.payment !== before.payment ? `marked it as ${input.payment.toLowerCase()}` : "changed the details", { orderId: id });
  });
}

/** New goods are here: the orders that waited longest get them first. */
export async function fillWaiting(workspaceId: string, productIds?: string[]) {
  const [workspace] = await sql<{ auto_confirm: boolean; is_demo: boolean }[]>`select auto_confirm, is_demo from workspaces where id = ${workspaceId}`;
  if (!workspace?.auto_confirm) return 0;
  const waiting = await sql<{ id: string; number: number }[]>`select id, number from orders o where workspace_id = ${workspaceId} and status = 'NEW' ${productIds ? sql`and exists (select 1 from order_items i where i.order_id = o.id and i.product_id in ${sql(productIds)})` : sql``}
    and not exists (select 1 from order_items i join products p on p.id = i.product_id where i.order_id = o.id and p.on_hand - p.reserved < i.quantity) order by created_at, number limit 500`;
  let filled = 0;
  for (const { id, number } of waiting) {
    try { await sql.begin(async (tx) => { await go(tx, rule(workspaceId), id, { to: "CONFIRMED" }); await tx`insert into notices (workspace_id, kind, message, order_id) values (${workspaceId}, 'FILLED', ${`Order ${number} got its stock and is confirmed`}, ${id})`; }); filled++; void post(workspaceId, workspace.is_demo, id); }
    catch (error) { if (!(error instanceof Problem)) throw error; }
  }
  return filled;
}

/** The letter to the customer is written together with the change. Without a mail server a person can copy it. */
async function prepare(tx: Tx, workspaceId: string, orderId: string, kind: "CONFIRMED" | "SHIPPED") {
  const [order] = await tx<{ number: number; total: string; name: string; email: string | null; workspace: string; tracking: string | null }[]>`select o.number, o.total, c.name, c.email, w.name as workspace, o.tracking from orders o join customers c on c.id = o.customer_id join workspaces w on w.id = o.workspace_id where o.id = ${orderId}`;
  const items = await tx<{ name: string; quantity: number; price: string }[]>`select name, quantity, price from order_items where order_id = ${orderId} order by position`, { number, total, name, email, workspace, tracking } = order!;
  const list = items.map((item) => `${item.quantity} × ${item.name}, ${item.price} EUR each`).join("\n");
  const body = kind === "CONFIRMED" ? `Hello ${name},\n\nthank you for your order. Everything is in stock and reserved for you:\n\n${list}\n\nTotal: ${total} EUR\n\nWe write again when the parcel leaves.\n\n${workspace}` : `Hello ${name},\n\nyour order ${number} is on its way.${tracking ? ` The tracking number is ${tracking}.` : ""}\n\n${list}\n\n${workspace}`;
  await tx`insert into letters (workspace_id, order_id, recipient, subject, body) values (${workspaceId}, ${orderId}, ${email}, ${kind === "CONFIRMED" ? `Your order ${number} is confirmed` : `Your order ${number} is on its way`}, ${body})`;
}
/** Sends what was prepared. A demo never writes to anybody. */
async function post(workspaceId: string, isDemo: boolean, orderId: string) {
  if (!canMail || isDemo) return;
  try { for (const letter of await sql<{ id: string; recipient: string; subject: string; body: string }[]>`update letters set sent_at = now() where workspace_id = ${workspaceId} and order_id = ${orderId} and sent_at is null and recipient is not null returning id::text, recipient, subject, body`) await sendMail(letter.recipient, letter.subject, letter.body); }
  catch (error) { console.error("Letters were not sent:", error); }
}
