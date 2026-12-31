import { advise, forecast, runsOut, type Advice, type Forecast, type Range } from "../core/plan";
import type { Me } from "./auth";
import { sql } from "./db";
import { notFound, Problem } from "./errors";
import { actorOf, note } from "./log";
import { fillWaiting } from "./orders";
import { hold, move } from "./stock";

const window = 90;
export type Plan = { id: string; sku: string; name: string; supplierId: string | null; supplier: string | null; leadDays: number; onHand: number; reserved: number; minimum: number; incoming: number; waiting: number; price: string; plan: Forecast; range: Range | null; advice: Advice };
/** The forecast of all products, or of one. Sales are read from the movements. */
export async function plans(me: Me, productId?: string): Promise<Plan[]> {
  const only = productId ? sql`and p.id = ${productId}` : sql``;
  const [products, sales] = await Promise.all([
    sql<(Omit<Plan, "plan" | "range" | "advice"> & { age: number })[]>`select p.id, p.sku, p.name, p.supplier_id as "supplierId", s.name as supplier, coalesce(s.lead_days, 7) as "leadDays", p.on_hand as "onHand", p.reserved, p.minimum, p.purchase_price as price,
      least(${window}, greatest(1, current_date - least(p.created_at::date, (select min(at)::date from movements m where m.product_id = p.id)) + 1))::int as age,
      coalesce((select sum(greatest(0, i.quantity - i.received)) from purchase_items i join purchases u on u.id = i.purchase_id where i.product_id = p.id and u.status in ('ORDERED', 'PARTLY')), 0)::int as incoming,
      coalesce((select sum(i.quantity) from order_items i join orders o on o.id = i.order_id where i.product_id = p.id and o.status = 'NEW'), 0)::int as waiting
      from products p left join suppliers s on s.id = p.supplier_id where p.workspace_id = ${me.workspaceId} and p.archived_at is null ${only} order by p.name`,
    sql<{ id: string; ago: number; pieces: number }[]>`select product_id as id, (current_date - at::date)::int as ago, sum(-reserved)::int as pieces from movements where workspace_id = ${me.workspaceId} and kind = 'SOLD' and at::date > current_date - ${window}::int ${productId ? sql`and product_id = ${productId}` : sql``} group by product_id, at::date`,
  ]);
  const byProduct = Map.groupBy(sales, ({ id }) => id);
  return products.map(({ age, ...product }) => {
    const days = Array<number>(age).fill(0); for (const { ago, pieces } of byProduct.get(product.id) ?? []) if (ago < age) days[age - 1 - ago] = pieces;
    const plan = forecast(days), available = product.onHand - product.reserved;
    return { ...product, plan, range: runsOut(available, plan), advice: advise({ available, incoming: product.incoming, waiting: product.waiting, minimum: product.minimum, leadDays: product.leadDays, coverDays: me.coverDays, plan }) };
  });
}

type Item = { productId: string; quantity: number; price?: string | null | undefined };
export async function order(me: Me, input: { supplierId: string; items: Item[]; expected?: string | null | undefined; note?: string | null | undefined }) {
  return sql.begin(async (tx) => {
    const [supplier] = await tx<{ name: string; lead_days: number }[]>`select name, lead_days from suppliers where id = ${input.supplierId} and workspace_id = ${me.workspaceId}`;
    if (!supplier) throw new Problem(422, "Please check the form.", { supplierId: "Which supplier?" });
    const products = await hold(tx, me.workspaceId, { ids: input.items.map(({ productId }) => productId) });
    if (products.length !== input.items.length) throw new Problem(422, "One of these products doesn’t exist any more, or is in the list twice.");
    const [counter] = await tx<{ number: number }[]>`update workspaces set next_purchase = next_purchase + 1 where id = ${me.workspaceId} returning next_purchase - 1 as number`, number = counter!.number;
    const [row] = await tx<{ id: string }[]>`insert into purchases (workspace_id, number, supplier_id, expected, note) values (${me.workspaceId}, ${number}, ${input.supplierId}, ${input.expected ?? sql`current_date + ${supplier.lead_days}::int`}, ${input.note ?? null}) returning id`;
    await tx`insert into purchase_items ${tx(input.items.map(({ productId, quantity, price }, position) => ({ purchase_id: row!.id, position, product_id: productId, quantity, price: price ?? products.find(({ id }) => id === productId)!.cost })))}`;
    await note(tx, actorOf(me), "PURCHASE", `ordered ${input.items.length} ${input.items.length === 1 ? "product" : "products"} from ${supplier.name}`, { purchaseId: row!.id });
    return { id: row!.id, number };
  });
}
/** What really arrived, which can be less or more than what was ordered. */
export async function receive(me: Me, id: string, items: { productId: string; quantity: number }[]) {
  const result = await sql.begin(async (tx) => {
    const [purchase] = await tx<{ number: number; status: string }[]>`select number, status from purchases where id = ${id} and workspace_id = ${me.workspaceId} for update`;
    if (!purchase) throw notFound();
    if (purchase.status === "RECEIVED" || purchase.status === "CANCELLED") throw new Problem(409, `This delivery is ${purchase.status.toLowerCase()} already.`);
    const known = new Set((await tx<{ product_id: string }[]>`select product_id from purchase_items where purchase_id = ${id}`).map(({ product_id }) => product_id)), here = items.filter(({ quantity }) => quantity > 0);
    if (here.length === 0) throw new Problem(422, "Nothing arrived? Then there is nothing to save.");
    if (here.some(({ productId }) => !known.has(productId))) throw new Problem(422, "This product was not ordered in this delivery.");
    const products = await hold(tx, me.workspaceId, { ids: here.map(({ productId }) => productId) });
    await move(tx, actorOf(me), here.map(({ productId, quantity }) => ({ product: products.find((one) => one.id === productId)!, kind: "RECEIVED", onHand: quantity, reserved: 0, purchaseId: id })));
    for (const { productId, quantity } of here) await tx`update purchase_items set received = received + ${quantity} where purchase_id = ${id} and product_id = ${productId}`;
    const isDone = (await tx`select 1 from purchase_items where purchase_id = ${id} and received < quantity`).length === 0, pieces = here.reduce((all, { quantity }) => all + quantity, 0);
    await tx`update purchases set status = ${isDone ? "RECEIVED" : "PARTLY"}, received_at = ${isDone ? sql`now()` : null} where id = ${id}`;
    await note(tx, actorOf(me), "PURCHASE", `received ${pieces} ${pieces === 1 ? "piece" : "pieces"} of delivery ${purchase.number}${isDone ? "" : ", the rest is still missing"}`, { purchaseId: id });
    return { isDone, pieces };
  });
  return { ...result, filled: await fillWaiting(me.workspaceId, items.map(({ productId }) => productId)) };
}
export const cancelPurchase = (me: Me, id: string) => sql.begin(async (tx) => {
  const [row] = await tx<{ number: number }[]>`update purchases set status = 'CANCELLED' where id = ${id} and workspace_id = ${me.workspaceId} and status in ('ORDERED', 'PARTLY') returning number`;
  if (!row) throw new Problem(409, "This delivery is closed already.");
  await note(tx, actorOf(me), "PURCHASE", `cancelled the rest of delivery ${row.number}`, { purchaseId: id });
});
