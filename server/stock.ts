import type { Kind } from "../core/flow";
import type { Me } from "./auth";
import { sql, type Tx } from "./db";
import { notFound, Problem } from "./errors";
import { actorOf, note, type Actor } from "./log";

export type Held = { id: string; sku: string; name: string; onHand: number; reserved: number; minimum: number; price: string; cost: string; isArchived: boolean };
/** Locks the products until the transaction ends. Always in the same order, so two orders never wait for each other. */
export async function hold(tx: Tx, workspaceId: string, by: { ids?: string[]; skus?: string[] }) {
  const rows = await tx<Held[]>`select id, sku, name, on_hand as "onHand", reserved, minimum, sale_price as price, purchase_price as cost, archived_at is not null as "isArchived" from products where workspace_id = ${workspaceId} and ${by.ids ? tx`id in ${tx(by.ids)}` : tx`sku in ${tx(by.skus!)}`} order by id for update`;
  return rows as Held[];
}
type Step = { product: Held; kind: Kind; onHand: number; reserved: number; reason?: string | null; orderId?: string; purchaseId?: string };
/** Writes movements for products that this transaction holds. The database adds them up and refuses anything below zero. */
export async function move(tx: Tx, actor: Actor, steps: Step[]) {
  if (steps.length === 0) return;
  await tx`insert into movements ${tx(steps.map(({ product, kind, onHand, reserved, reason, orderId, purchaseId }) => ({ workspace_id: actor.workspaceId, product_id: product.id, kind, on_hand: onHand, reserved, order_id: orderId ?? null, purchase_id: purchaseId ?? null, user_id: actor.id, actor: actor.name, reason: reason ?? null })) as never)}`;
  for (const { product, onHand, reserved } of steps) {
    const before = product.onHand - product.reserved, after = before + onHand - reserved;
    product.onHand += onHand; product.reserved += reserved;
    const kind = after <= 0 && before > 0 ? "OUT" : after < product.minimum && before >= product.minimum ? "LOW" : null;
    if (kind) await tx`insert into notices (workspace_id, kind, message, product_id) values (${actor.workspaceId}, ${kind}, ${kind === "OUT" ? `${product.name} is sold out` : `${product.name}: only ${after} left, the minimum is ${product.minimum}`}, ${product.id})`;
  }
}

/** Somebody counted what really lies on the shelf. The difference becomes a movement with a reason. */
export async function count(me: Me, items: { productId: string; counted: number }[], reason: string | null) {
  const changed = await sql.begin(async (tx) => {
    const products = await hold(tx, me.workspaceId, { ids: items.map(({ productId }) => productId) });
    if (products.length !== items.length) throw notFound();
    const steps = items.flatMap(({ productId, counted }) => {
      const product = products.find(({ id }) => id === productId)!, onHand = counted - product.onHand;
      if (counted < product.reserved) throw new Problem(409, `${product.reserved} pieces of ${product.name} are promised to orders, but only ${counted} were counted. Cancel an order first, then count again.`);
      return onHand === 0 ? [] : [{ product, kind: "ADJUSTED" as const, onHand, reserved: 0, reason: reason ?? "Counted" }];
    });
    await move(tx, actorOf(me), steps);
    if (items.length > 1) await note(tx, actorOf(me), "STOCK", `counted ${items.length} products, ${steps.length} ${steps.length === 1 ? "was" : "were"} different`);
    return steps;
  });
  return { changed: changed.length, up: changed.filter(({ onHand }) => onHand > 0).map(({ product }) => product.id) };
}
/** Adds everything up again and compares. When this finds a difference, there is a bug. */
export async function proof(me: Me) {
  const [row] = await sql<{ products: number; movements: number; wrong: number }[]>`
    with sums as (select product_id, sum(on_hand) as on_hand, sum(reserved) as reserved, count(*) as count from movements where workspace_id = ${me.workspaceId} group by product_id),
      promised as (select i.product_id, sum(i.quantity) as quantity from order_items i join orders o on o.id = i.order_id where o.workspace_id = ${me.workspaceId} and o.status in ('CONFIRMED', 'PROCESSING', 'READY') group by i.product_id)
    select count(*)::int as products, coalesce(sum(s.count), 0)::int as movements, count(*) filter (where p.on_hand <> coalesce(s.on_hand, 0) or p.reserved <> coalesce(s.reserved, 0) or p.reserved <> coalesce(q.quantity, 0))::int as wrong
    from products p left join sums s on s.product_id = p.id left join promised q on q.product_id = p.id where p.workspace_id = ${me.workspaceId}`;
  return row!;
}
