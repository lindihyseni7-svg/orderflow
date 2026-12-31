import type { Me } from "./auth";
import { sql, type Tx } from "./db";

/** Who does it: a person, or a rule of the program. */
export type Actor = { workspaceId: string; id: string | null; name: string };
export const rule = (workspaceId: string): Actor => ({ workspaceId, id: null, name: "OrderFlow" });
export const actorOf = (me: Me): Actor => ({ workspaceId: me.workspaceId, id: me.id, name: me.name });
type Event = { workspaceId: string; userId?: string | null; actor: string; kind: "ACCOUNT" | "PEOPLE" | "SETTINGS" | "ORDER" | "PRODUCT" | "STOCK" | "PURCHASE" | "CUSTOMER" | "SUPPLIER" | "FILE"; message: string; orderId?: string; productId?: string; purchaseId?: string };
/** Writes into the history in the same transaction as the change, so neither can exist without the other. */
export const log = (tx: Tx | typeof sql, event: Event) => tx`insert into events (workspace_id, user_id, actor, kind, message, order_id, product_id, purchase_id) values (${event.workspaceId}, ${event.userId ?? null}, ${event.actor}, ${event.kind}, ${event.message}, ${event.orderId ?? null}, ${event.productId ?? null}, ${event.purchaseId ?? null})`;
export const note = (tx: Tx | typeof sql, actor: Actor, kind: Event["kind"], message: string, about: Pick<Event, "orderId" | "productId" | "purchaseId"> = {}) => log(tx, { workspaceId: actor.workspaceId, userId: actor.id, actor: actor.name, kind, message, ...about });
