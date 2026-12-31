import { randomUUID } from "node:crypto";
import type { Me } from "./auth";
import { sql } from "./db";
import { createOrder } from "./orders";

const buyers = 50;
export type Race = { buyers: number; careful: { sold: number; ms: number; order: { buyer: number; ms: number; isSold: boolean }[] }; naive: { sold: number; ms: number } };
/** Fifty people want the last piece in the same moment. Nothing here is acted: these are real transactions on a workspace that is deleted afterwards. */
export async function race(): Promise<Race> {
  const [workspace] = await sql<{ id: string }[]>`insert into workspaces (name, is_demo, expires_at) values ('Race', true, now() + interval '10 minutes') returning id`, workspaceId = workspace!.id;
  try {
    const [user] = await sql<{ id: string }[]>`insert into users (workspace_id, email, name, role) values (${workspaceId}, ${`race-${randomUUID()}@demo.invalid`}, 'Race', 'ADMIN') returning id`;
    const [product] = await sql<{ id: string }[]>`insert into products (workspace_id, sku, name, sale_price) values (${workspaceId}, 'LAST-ONE', 'The last one', 49) returning id`;
    await sql`insert into movements (workspace_id, product_id, kind, on_hand, on_hand_after, reserved_after, actor) values (${workspaceId}, ${product!.id}, 'RECEIVED', 1, 0, 0, 'Race')`;
    const me: Me = { id: user!.id, name: "Race", email: "", role: "ADMIN", isVerified: true, workspaceId, workspace: "Race", isDemo: true, expiresAt: null, autoConfirm: true, coverDays: 30 };
    const start = performance.now(), order: Race["careful"]["order"] = [];
    await Promise.all(Array.from({ length: buyers }, async (_, index) => { const { status } = await createOrder(me, { customer: { name: `Buyer ${index + 1}` }, items: [{ productId: product!.id, quantity: 1 }] }, "API"); order.push({ buyer: index + 1, ms: Math.round(performance.now() - start), isSold: status === "CONFIRMED" }); }));
    const careful = { sold: order.filter(({ isSold }) => isSold).length, ms: Math.round(performance.now() - start), order };
    // The usual way: look how many there are, and write the new number a moment later.
    const [row] = await sql<{ id: string }[]>`insert into naive_stock (stock) values (1) returning id`, begin = performance.now(); let sold = 0;
    await Promise.all(Array.from({ length: buyers }, async () => { const [now] = await sql<{ stock: number }[]>`select stock from naive_stock where id = ${row!.id}`; if (now!.stock > 0) { await sql`update naive_stock set stock = ${now!.stock - 1} where id = ${row!.id}`; sold++; } }));
    await sql`delete from naive_stock where id = ${row!.id}`;
    return { buyers, careful, naive: { sold, ms: Math.round(performance.now() - begin) } };
  } finally { await sql`delete from workspaces where id = ${workspaceId}`; }
}
