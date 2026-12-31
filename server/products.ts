import type { Me } from "./auth";
import { sql } from "./db";
import { notFound, Problem } from "./errors";
import { actorOf, note } from "./log";
import { hold, move } from "./stock";

export type ProductInput = { sku: string; barcode: string | null; name: string; category: string | null; description: string | null; place: string | null; minimum: number; purchasePrice: string; salePrice: string; supplierId: string | null };
const columns = (input: ProductInput) => ({ sku: input.sku, barcode: input.barcode, name: input.name, category: input.category, description: input.description, place: input.place, minimum: input.minimum, purchase_price: input.purchasePrice, sale_price: input.salePrice, supplier_id: input.supplierId });
const taken = (error: { code?: string; constraint_name?: string }): never => { if (error.code === "23505") throw new Problem(409, "Please check the form.", error.constraint_name === "products_barcode" ? { barcode: "Another product has this barcode." } : { sku: "Another product has this SKU." }); throw error; };
async function ownSupplier(me: Me, id: string | null) { if (id && (await sql`select 1 from suppliers where id = ${id} and workspace_id = ${me.workspaceId}`).length === 0) throw new Problem(422, "Please check the form.", { supplierId: "This supplier doesn’t exist any more." }); }
export async function addProduct(me: Me, input: ProductInput & { quantity: number }) {
  await ownSupplier(me, input.supplierId);
  return sql.begin(async (tx) => {
    const [row] = await tx<{ id: string }[]>`insert into products ${tx({ workspace_id: me.workspaceId, ...columns(input) })} returning id`, id = row!.id;
    await note(tx, actorOf(me), "PRODUCT", "added the product", { productId: id });
    if (input.quantity > 0) await move(tx, actorOf(me), [{ product: (await hold(tx, me.workspaceId, { ids: [id] }))[0]!, kind: "ADJUSTED", onHand: input.quantity, reserved: 0, reason: "First stock" }]);
    return { id };
  }).catch(taken);
}
export async function changeProduct(me: Me, id: string, input: ProductInput) {
  await ownSupplier(me, input.supplierId);
  await sql.begin(async (tx) => {
    const [before] = await tx<{ sale_price: string; purchase_price: string }[]>`select sale_price, purchase_price from products where id = ${id} and workspace_id = ${me.workspaceId} for update`;
    if (!before) throw notFound();
    await tx`update products set ${tx(columns(input))} where id = ${id}`;
    await note(tx, actorOf(me), "PRODUCT", before.sale_price === input.salePrice ? "changed the product" : `changed the price from ${before.sale_price} to ${input.salePrice} EUR`, { productId: id });
  }).catch(taken);
}
/** Products are never deleted, because old orders point to them. They leave the lists. */
export const archive = (me: Me, id: string, isGone: boolean) => sql.begin(async (tx) => {
  const [row] = await tx<{ reserved: number }[]>`select reserved from products where id = ${id} and workspace_id = ${me.workspaceId} for update`;
  if (!row) throw notFound();
  if (isGone && ((await tx`select 1 from order_items i join orders o on o.id = i.order_id where i.product_id = ${id} and o.status in ('NEW', 'CONFIRMED', 'PROCESSING', 'READY')`).length > 0)) throw new Problem(409, "Open orders still need this product.");
  await tx`update products set archived_at = ${isGone ? sql`now()` : null} where id = ${id}`;
  await note(tx, actorOf(me), "PRODUCT", isGone ? "took it out of the range" : "sells it again", { productId: id });
});
