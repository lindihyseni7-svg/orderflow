import type { Kind, Status } from "../core/flow";
import type { Me } from "./auth";
import { sql } from "./db";
import { notFound } from "./errors";
import { plans } from "./purchases";

const like = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;
export type OrderFilter = { q?: string; status?: Status; payment?: string; origin?: string; customer?: string; from?: string; to?: string; short?: "yes"; sort?: "new" | "old" | "total" | "customer"; page?: number; size?: number };
/** True when a new order can't be confirmed because something is missing. */
const isShort = sql`(o.status = 'NEW' and exists (select 1 from order_items i join products p on p.id = i.product_id where i.order_id = o.id and p.on_hand - p.reserved < i.quantity))`;
export const orderWhere = (me: Me, filter: OrderFilter) => sql`o.workspace_id = ${me.workspaceId}
  ${filter.status ? sql`and o.status = ${filter.status}` : sql``} ${filter.payment ? sql`and o.payment = ${filter.payment}` : sql``} ${filter.origin ? sql`and o.origin = ${filter.origin}` : sql``} ${filter.customer ? sql`and o.customer_id = ${filter.customer}` : sql``}
  ${filter.from ? sql`and o.created_at >= ${filter.from}::date` : sql``} ${filter.to ? sql`and o.created_at < ${filter.to}::date + 1` : sql``} ${filter.short ? sql`and ${isShort}` : sql``}
  ${filter.q ? sql`and (o.number::text = ${filter.q.replace(/^\D+/, "")} or o.external_id ilike ${like(filter.q)} or o.tracking ilike ${like(filter.q)} or c.name ilike ${like(filter.q)} or c.email ilike ${like(filter.q)} or exists (select 1 from order_items i where i.order_id = o.id and (i.sku ilike ${like(filter.q)} or i.name ilike ${like(filter.q)})))` : sql``}`;
const orderOrders = { new: sql`o.created_at desc, o.number desc`, old: sql`o.created_at, o.number`, total: sql`o.total desc, o.number desc`, customer: sql`lower(c.name), o.number desc` };
export type OrderLine = { id: string; number: number; status: Status; payment: string; origin: string; total: string; createdAt: string; version: number; customer: string; city: string | null; pieces: number; isShort: boolean; items: { name: string; quantity: number }[] };
const orderLines = sql`o.id, o.number, o.status, o.payment, o.origin, o.total, o.created_at as "createdAt", o.version, c.name as customer, c.city, ${isShort} as "isShort", (select sum(quantity)::int from order_items i where i.order_id = o.id) as pieces, (select json_agg(json_build_object('name', i.name, 'quantity', i.quantity) order by i.position) from order_items i where i.order_id = o.id) as items`;
export async function listOrders(me: Me, filter: OrderFilter) {
  const size = filter.size ?? 25, page = filter.page ?? 1;
  const [rows, counts] = await Promise.all([
    sql<(OrderLine & { count: number })[]>`select ${orderLines}, count(*) over ()::int as count from orders o join customers c on c.id = o.customer_id where ${orderWhere(me, filter)} order by ${orderOrders[filter.sort ?? "new"]} limit ${size} offset ${(page - 1) * size}`,
    sql<{ status: Status; count: number }[]>`select status, count(*)::int as count from orders where workspace_id = ${me.workspaceId} group by status`,
  ]);
  return { rows: rows.map(({ count: _, ...row }) => row), count: rows[0]?.count ?? 0, page, size, counts: Object.fromEntries(counts.map(({ status, count }) => [status, count])) as Partial<Record<Status, number>> };
}
/** The open orders as cards, the oldest on top because they waited longest. */
export async function board(me: Me) {
  const rows = await sql<OrderLine[]>`select * from (select ${orderLines}, row_number() over (partition by o.status order by case when o.status = 'SHIPPED' then -extract(epoch from o.shipped_at) else extract(epoch from o.created_at) end, o.number) as place from orders o join customers c on c.id = o.customer_id where o.workspace_id = ${me.workspaceId} and (o.status in ('NEW', 'CONFIRMED', 'PROCESSING', 'READY') or (o.status = 'SHIPPED'))) r where place <= 40`;
  const counts = await sql<{ status: Status; count: number }[]>`select status, count(*)::int as count from orders where workspace_id = ${me.workspaceId} group by status`;
  return { rows: [...rows], counts: Object.fromEntries(counts.map(({ status, count }) => [status, count])) as Partial<Record<Status, number>> };
}
export async function getOrder(me: Me, id: string) {
  type Head = { id: string; number: number; status: Status; version: number; payment: string; origin: string; externalId: string | null; shipTo: string | null; note: string | null; tracking: string | null; total: string; cancelReason: string | null; createdAt: string; shippedAt: string | null; customerId: string; customer: string; email: string | null; phone: string | null; street: string | null; city: string | null; country: string | null };
  const [head] = await sql<Head[]>`select o.id, o.number, o.status, o.version, o.payment, o.origin, o.external_id as "externalId", o.ship_to as "shipTo", o.note, o.tracking, o.total, o.cancel_reason as "cancelReason", o.created_at as "createdAt", o.shipped_at as "shippedAt", c.id as "customerId", c.name as customer, c.email, c.phone, c.street, c.city, c.country from orders o join customers c on c.id = o.customer_id where o.id = ${id} and o.workspace_id = ${me.workspaceId}`;
  if (!head) throw notFound();
  const [items, events, letters] = await Promise.all([
    sql<{ productId: string; sku: string; name: string; quantity: number; price: string; returned: number; barcode: string | null; place: string | null; onHand: number; reserved: number; incoming: string | null }[]>`select i.product_id as "productId", i.sku, i.name, i.quantity, i.price, i.returned, p.barcode, p.place, p.on_hand as "onHand", p.reserved, (select min(u.expected) from purchase_items x join purchases u on u.id = x.purchase_id where x.product_id = p.id and u.status in ('ORDERED', 'PARTLY') and x.received < x.quantity)::text as incoming from order_items i join products p on p.id = i.product_id where i.order_id = ${id} order by i.position`,
    sql<{ id: string; actor: string; message: string; at: string }[]>`select id::text, actor, message, at from events where order_id = ${id} order by events.id desc`,
    sql<{ id: string; recipient: string | null; subject: string; body: string; sentAt: string | null; createdAt: string }[]>`select id::text, recipient, subject, body, sent_at as "sentAt", created_at as "createdAt" from letters where order_id = ${id} order by letters.id desc`,
  ]);
  return { ...head, items: [...items], events: [...events], letters: [...letters] };
}
export type OrderDetail = Awaited<ReturnType<typeof getOrder>>;

export type ProductFilter = { q?: string; category?: string; supplier?: string; stock?: "low" | "out" | "ok"; archived?: "yes"; sort?: "name" | "available" | "value" | "sold"; page?: number; size?: number };
const available = sql`(p.on_hand - p.reserved)`;
export const productWhere = (me: Me, filter: ProductFilter) => sql`p.workspace_id = ${me.workspaceId} and p.archived_at is ${filter.archived ? sql`not null` : sql`null`}
  ${filter.category ? sql`and p.category = ${filter.category}` : sql``} ${filter.supplier ? sql`and p.supplier_id = ${filter.supplier}` : sql``}
  ${filter.stock === "out" ? sql`and ${available} <= 0` : filter.stock === "low" ? sql`and ${available} > 0 and ${available} < p.minimum` : filter.stock === "ok" ? sql`and ${available} >= greatest(p.minimum, 1)` : sql``}
  ${filter.q ? sql`and (p.sku ilike ${like(filter.q)} or p.name ilike ${like(filter.q)} or p.barcode = ${filter.q} or p.place ilike ${like(filter.q)})` : sql``}`;
export type ProductLine = { id: string; sku: string; barcode: string | null; name: string; category: string | null; place: string | null; supplier: string | null; onHand: number; reserved: number; minimum: number; salePrice: string; purchasePrice: string; sold: number };
const productOrders = { name: sql`lower(name), sku`, available: sql`"onHand" - reserved, lower(name)`, value: sql`"onHand" * "purchasePrice" desc, lower(name)`, sold: sql`sold desc, lower(name)` };
export async function listProducts(me: Me, filter: ProductFilter) {
  const size = filter.size ?? 25, page = filter.page ?? 1;
  const [rows, [counts], categories] = await Promise.all([
    sql<(ProductLine & { count: number })[]>`select *, count(*) over ()::int as count from (select p.id, p.sku, p.barcode, p.name, p.category, p.place, s.name as supplier, p.on_hand as "onHand", p.reserved, p.minimum, p.sale_price as "salePrice", p.purchase_price as "purchasePrice", coalesce((select sum(-m.reserved) from movements m where m.product_id = p.id and m.kind = 'SOLD' and m.at > now() - interval '30 days'), 0)::int as sold from products p left join suppliers s on s.id = p.supplier_id where ${productWhere(me, filter)}) r order by ${productOrders[filter.sort ?? "name"]} limit ${size} offset ${(page - 1) * size}`,
    sql<{ all: number; low: number; out: number; archived: number }[]>`select count(*) filter (where archived_at is null)::int as all, count(*) filter (where archived_at is null and ${available} > 0 and ${available} < minimum)::int as low, count(*) filter (where archived_at is null and ${available} <= 0)::int as out, count(*) filter (where archived_at is not null)::int as archived from products p where workspace_id = ${me.workspaceId}`,
    sql<{ category: string }[]>`select distinct category from products where workspace_id = ${me.workspaceId} and category is not null order by category`,
  ]);
  return { rows: rows.map(({ count: _, ...row }) => row), count: rows[0]?.count ?? 0, page, size, counts: counts!, categories: categories.map(({ category }) => category) };
}
export type Movement = { id: string; kind: Kind; onHand: number; reserved: number; onHandAfter: number; reservedAfter: number; actor: string; reason: string | null; at: string; orderId: string | null; order: number | null; purchaseId: string | null; purchase: number | null; productId: string; product: string; sku: string };
export async function movements(me: Me, filter: { product?: string; kind?: string; before?: string }, size = 40) {
  const rows = await sql<Movement[]>`select m.id::text, m.kind, m.on_hand as "onHand", m.reserved, m.on_hand_after as "onHandAfter", m.reserved_after as "reservedAfter", m.actor, m.reason, m.at, m.order_id as "orderId", o.number as "order", m.purchase_id as "purchaseId", u.number as purchase, m.product_id as "productId", p.name as product, p.sku from movements m join products p on p.id = m.product_id left join orders o on o.id = m.order_id left join purchases u on u.id = m.purchase_id where m.workspace_id = ${me.workspaceId} ${filter.product ? sql`and m.product_id = ${filter.product}` : sql``} ${filter.kind ? sql`and m.kind::text = ${filter.kind}` : sql``} ${filter.before ? sql`and m.id < ${filter.before}` : sql``} order by m.id desc limit ${size + 1}`;
  return { rows: rows.slice(0, size), next: rows.length > size ? rows[size - 1]!.id : null };
}
export async function getProduct(me: Me, id: string) {
  type Head = { id: string; sku: string; barcode: string | null; name: string; category: string | null; description: string | null; place: string | null; minimum: number; purchasePrice: string; salePrice: string; supplierId: string | null; supplier: string | null; onHand: number; reserved: number; archivedAt: string | null };
  const [head] = await sql<Head[]>`select p.id, p.sku, p.barcode, p.name, p.category, p.description, p.place, p.minimum, p.purchase_price as "purchasePrice", p.sale_price as "salePrice", p.supplier_id as "supplierId", s.name as supplier, p.on_hand as "onHand", p.reserved, p.archived_at as "archivedAt" from products p left join suppliers s on s.id = p.supplier_id where p.id = ${id} and p.workspace_id = ${me.workspaceId}`;
  if (!head) throw notFound();
  const [[plan], sums, series] = await Promise.all([
    head.archivedAt ? [undefined] : plans(me, id),
    sql<{ kind: Kind; onHand: number; reserved: number; count: number }[]>`select kind, sum(on_hand)::int as "onHand", sum(reserved)::int as reserved, count(*)::int as count from movements where product_id = ${id} group by kind`,
    // What lay on the shelf at the end of every day.
    sql<{ day: string; onHand: number | null; reserved: number | null }[]>`select d::date::text as day, m.on_hand_after as "onHand", m.reserved_after as reserved from generate_series(current_date - 59, current_date, interval '1 day') d left join lateral (select on_hand_after, reserved_after from movements where product_id = ${id} and at < d + interval '1 day' order by movements.id desc limit 1) m on true order by d`,
  ]);
  return { ...head, plan: plan ?? null, sums: [...sums], series: [...series] };
}
export type ProductDetail = Awaited<ReturnType<typeof getProduct>>;

export async function overview(me: Me) {
  const id = me.workspaceId;
  const [[totals], days, months, status, top, low, waiting, late, stock] = await Promise.all([
    sql<{ orders: number; open: number; today: number; done: number; cancelled: number; products: number; low: number; out: number; value: string; unpaid: string }[]>`select (select count(*) from orders where workspace_id = ${id})::int as orders, (select count(*) from orders where workspace_id = ${id} and status in ('NEW', 'CONFIRMED', 'PROCESSING', 'READY'))::int as open, (select count(*) from orders where workspace_id = ${id} and created_at::date = current_date)::int as today, (select count(*) from orders where workspace_id = ${id} and status in ('SHIPPED', 'DELIVERED'))::int as done, (select count(*) from orders where workspace_id = ${id} and status in ('CANCELLED', 'RETURNED'))::int as cancelled,
      count(*)::int as products, count(*) filter (where ${available} > 0 and ${available} < minimum)::int as low, count(*) filter (where ${available} <= 0)::int as out, coalesce(sum(on_hand * purchase_price), 0)::numeric(14, 2) as value, (select coalesce(sum(total), 0) from orders where workspace_id = ${id} and payment = 'UNPAID' and status in ('SHIPPED', 'DELIVERED'))::numeric(14, 2) as unpaid from products p where workspace_id = ${id} and archived_at is null`,
    sql<{ day: string; count: number }[]>`select d::date::text as day, (select count(*) from orders where workspace_id = ${id} and created_at >= d and created_at < d + interval '1 day')::int as count from generate_series(current_date - 29, current_date, interval '1 day') d order by d`,
    sql<{ month: string; total: string }[]>`select to_char(d, 'YYYY-MM') as month, (select coalesce(sum(total), 0) from orders where workspace_id = ${id} and status in ('SHIPPED', 'DELIVERED') and shipped_at >= d and shipped_at < d + interval '1 month')::numeric(14, 2) as total from generate_series(date_trunc('month', current_date) - interval '3 months', date_trunc('month', current_date), interval '1 month') d order by d`,
    sql<{ status: Status; count: number }[]>`select status, count(*)::int as count from orders where workspace_id = ${id} group by status`,
    sql<{ id: string; name: string; pieces: number; total: string }[]>`select p.id, p.name, sum(i.quantity)::int as pieces, sum(i.quantity * i.price)::numeric(14, 2) as total from order_items i join orders o on o.id = i.order_id join products p on p.id = i.product_id where o.workspace_id = ${id} and o.status in ('SHIPPED', 'DELIVERED') and o.shipped_at > now() - interval '30 days' group by p.id order by sum(i.quantity * i.price) desc limit 6`,
    sql<ProductLine[]>`select p.id, p.sku, p.barcode, p.name, p.category, p.place, null as supplier, p.on_hand as "onHand", p.reserved, p.minimum, p.sale_price as "salePrice", p.purchase_price as "purchasePrice", 0 as sold from products p where workspace_id = ${id} and archived_at is null and ${available} < minimum order by ${available}::float / greatest(minimum, 1), name limit 6`,
    sql<OrderLine[]>`select ${orderLines} from orders o join customers c on c.id = o.customer_id where o.workspace_id = ${id} and ${isShort} order by o.created_at limit 5`,
    sql<{ id: string; number: number; supplier: string; expected: string }[]>`select u.id, u.number, s.name as supplier, u.expected from purchases u join suppliers s on s.id = u.supplier_id where u.workspace_id = ${id} and u.status in ('ORDERED', 'PARTLY') and u.expected < current_date order by u.expected limit 5`,
    sql<{ category: string; pieces: number; value: string }[]>`select coalesce(category, 'Without category') as category, sum(on_hand)::int as pieces, sum(on_hand * purchase_price)::numeric(14, 2) as value from products where workspace_id = ${id} and archived_at is null group by 1 order by 3 desc limit 8`,
  ]);
  return { totals: totals!, days: [...days], months: [...months], status: Object.fromEntries(status.map((one) => [one.status, one.count])) as Partial<Record<Status, number>>, top: [...top], low: [...low], waiting: [...waiting], late: [...late], stock: [...stock] };
}
export type Overview = Awaited<ReturnType<typeof overview>>;

export async function report(me: Me, from: string, to: string) {
  const id = me.workspaceId, sold = sql`from order_items i join orders o on o.id = i.order_id join products p on p.id = i.product_id where o.workspace_id = ${id} and o.status in ('SHIPPED', 'DELIVERED') and o.shipped_at >= ${from}::date and o.shipped_at < ${to}::date + 1`;
  const [[sum], products, categories, [speed], back, dead] = await Promise.all([
    sql<{ orders: number; pieces: number; revenue: string; profit: string }[]>`select count(distinct o.id)::int as orders, coalesce(sum(i.quantity), 0)::int as pieces, coalesce(sum(i.quantity * i.price), 0)::numeric(14, 2) as revenue, coalesce(sum(i.quantity * (i.price - i.cost)), 0)::numeric(14, 2) as profit ${sold}`,
    sql<{ id: string; sku: string; name: string; pieces: number; revenue: string; profit: string }[]>`select p.id, p.sku, p.name, sum(i.quantity)::int as pieces, sum(i.quantity * i.price)::numeric(14, 2) as revenue, sum(i.quantity * (i.price - i.cost))::numeric(14, 2) as profit ${sold} group by p.id order by 6 desc`,
    sql<{ category: string; revenue: string; pieces: number }[]>`select coalesce(p.category, 'Without category') as category, sum(i.quantity * i.price)::numeric(14, 2) as revenue, sum(i.quantity)::int as pieces ${sold} group by 1 order by 2 desc`,
    sql<{ hours: number | null; first: number | null }[]>`select (percentile_cont(0.5) within group (order by extract(epoch from shipped_at - created_at)) / 3600)::float as hours, (count(*) filter (where shipped_at - created_at < interval '24 hours'))::float / nullif(count(*), 0) as first from orders where workspace_id = ${id} and shipped_at >= ${from}::date and shipped_at < ${to}::date + 1`,
    sql<{ reason: string; count: number }[]>`select coalesce(cancel_reason, 'No reason') as reason, count(*)::int as count from orders where workspace_id = ${id} and status in ('CANCELLED', 'RETURNED') and changed_at >= ${from}::date and changed_at < ${to}::date + 1 group by 1 order by 2 desc limit 8`,
    sql<{ id: string; name: string; onHand: number; value: string; last: string | null }[]>`select p.id, p.name, p.on_hand as "onHand", (p.on_hand * p.purchase_price)::numeric(14, 2) as value, (select max(at) from movements m where m.product_id = p.id and m.kind = 'SOLD') as last from products p where p.workspace_id = ${id} and p.archived_at is null and p.on_hand > 0 and not exists (select 1 from movements m where m.product_id = p.id and m.kind = 'SOLD' and m.at > now() - interval '45 days') order by 4 desc limit 8`,
  ]);
  return { ...sum!, products: [...products], categories: [...categories], hours: speed?.hours ?? null, first: speed?.first ?? null, back: [...back], dead: [...dead] };
}
export type Report = Awaited<ReturnType<typeof report>>;

export type Customer = { id: string; name: string; email: string | null; phone: string | null; street: string | null; city: string | null; country: string | null; note: string | null; orders: number; spent: string; last: string | null; back: number };
const customerLines = (me: Me) => sql`select c.id, c.name, c.email, c.phone, c.street, c.city, c.country, c.note, count(o.id)::int as orders, coalesce(sum(o.total) filter (where o.status in ('SHIPPED', 'DELIVERED')), 0)::numeric(14, 2) as spent, max(o.created_at) as last, count(o.id) filter (where o.status = 'RETURNED')::int as back from customers c left join orders o on o.customer_id = c.id where c.workspace_id = ${me.workspaceId}`;
export async function listCustomers(me: Me, filter: { q?: string; sort?: "name" | "spent" | "last"; page?: number }) {
  const size = 25, page = filter.page ?? 1, order = { name: sql`lower(name)`, spent: sql`spent desc, lower(name)`, last: sql`last desc nulls last, lower(name)` }[filter.sort ?? "last"];
  const rows = await sql<(Customer & { count: number })[]>`select *, count(*) over ()::int as count from (${customerLines(me)} ${filter.q ? sql`and (c.name ilike ${like(filter.q)} or c.email ilike ${like(filter.q)} or c.phone ilike ${like(filter.q)} or c.city ilike ${like(filter.q)})` : sql``} group by c.id) r order by ${order} limit ${size} offset ${(page - 1) * size}`;
  return { rows: rows.map(({ count: _, ...row }) => row), count: rows[0]?.count ?? 0, page, size };
}
export async function getCustomer(me: Me, id: string) { const [row] = await sql<Customer[]>`${customerLines(me)} and c.id = ${id} group by c.id`; if (!row) throw notFound(); return { ...row, list: (await listOrders(me, { customer: id, size: 50 })).rows }; }

export type Supplier = { id: string; name: string; email: string | null; phone: string | null; leadDays: number; note: string | null; products: number; purchases: number; spent: string; open: number; /** Real days between ordering and arriving. */ realDays: number | null };
export const listSuppliers = async (me: Me) => [...await sql<Supplier[]>`select s.id, s.name, s.email, s.phone, s.lead_days as "leadDays", s.note, (select count(*) from products p where p.supplier_id = s.id and p.archived_at is null)::int as products, count(u.id)::int as purchases, count(u.id) filter (where u.status in ('ORDERED', 'PARTLY'))::int as open, coalesce((select sum(i.received * i.price) from purchase_items i join purchases x on x.id = i.purchase_id where x.supplier_id = s.id), 0)::numeric(14, 2) as spent, (avg(extract(epoch from u.received_at - u.created_at) / 86400) filter (where u.status = 'RECEIVED'))::float as "realDays" from suppliers s left join purchases u on u.supplier_id = s.id where s.workspace_id = ${me.workspaceId} group by s.id order by lower(s.name)`];
export type PurchaseLine = { id: string; number: number; status: string; supplier: string; supplierId: string; expected: string | null; createdAt: string; receivedAt: string | null; total: string; isLate: boolean; items: { productId: string; name: string; sku: string; barcode: string | null; quantity: number; received: number; price: string }[] };
const purchaseLines = sql`select u.id, u.number, u.status, s.name as supplier, s.id as "supplierId", u.expected, u.created_at as "createdAt", u.received_at as "receivedAt", (u.status in ('ORDERED', 'PARTLY') and u.expected < current_date) as "isLate", (select sum(i.quantity * i.price)::numeric(14, 2) from purchase_items i where i.purchase_id = u.id) as total, (select json_agg(json_build_object('productId', i.product_id, 'name', p.name, 'sku', p.sku, 'barcode', p.barcode, 'quantity', i.quantity, 'received', i.received, 'price', i.price::text) order by i.position) from purchase_items i join products p on p.id = i.product_id where i.purchase_id = u.id) as items from purchases u join suppliers s on s.id = u.supplier_id`;
export const listPurchases = async (me: Me, filter: { open?: boolean; supplier?: string }) => [...await sql<PurchaseLine[]>`${purchaseLines} where u.workspace_id = ${me.workspaceId} ${filter.open ? sql`and u.status in ('ORDERED', 'PARTLY')` : sql``} ${filter.supplier ? sql`and u.supplier_id = ${filter.supplier}` : sql``} order by (u.status in ('ORDERED', 'PARTLY')) desc, u.number desc limit 100`];
export async function getPurchase(me: Me, id: string) { const [row] = await sql<PurchaseLine[]>`${purchaseLines} where u.workspace_id = ${me.workspaceId} and u.id = ${id}`; if (!row) throw notFound(); return row; }

export async function activity(me: Me, filter: { before?: string; kind?: string; q?: string }) {
  const rows = await sql<{ id: string; actor: string; kind: string; message: string; at: string; orderId: string | null; order: number | null; productId: string | null; product: string | null; purchaseId: string | null; purchase: number | null }[]>`select e.id::text, e.actor, e.kind, e.message, e.at, e.order_id as "orderId", o.number as order, e.product_id as "productId", p.name as product, e.purchase_id as "purchaseId", u.number as purchase from events e left join orders o on o.id = e.order_id left join products p on p.id = e.product_id left join purchases u on u.id = e.purchase_id where e.workspace_id = ${me.workspaceId} ${filter.before ? sql`and e.id < ${filter.before}` : sql``} ${filter.kind ? sql`and e.kind = ${filter.kind}` : sql``} ${filter.q ? sql`and (e.message ilike ${like(filter.q)} or e.actor ilike ${like(filter.q)} or o.number::text = ${filter.q})` : sql``} order by e.id desc limit 51`;
  return { rows: rows.slice(0, 50), next: rows.length > 50 ? rows[49]!.id : null };
}
export async function notices(me: Me) {
  const rows = await sql<{ id: string; kind: string; message: string; productId: string | null; orderId: string | null; readAt: string | null; at: string }[]>`select id::text, kind, message, product_id as "productId", order_id as "orderId", read_at as "readAt", at from notices where workspace_id = ${me.workspaceId} order by notices.id desc limit 40`;
  const [row] = await sql<{ count: number }[]>`select count(*)::int as count from notices where workspace_id = ${me.workspaceId} and read_at is null`;
  return { rows: [...rows], unread: row!.count };
}
/** A code from a scanner: goods by their barcode or SKU, a parcel by its order number, a delivery by its number. */
export async function findCode(me: Me, code: string) {
  const [product] = await sql<{ id: string; sku: string; name: string; onHand: number; reserved: number }[]>`select id, sku, name, on_hand as "onHand", reserved from products where workspace_id = ${me.workspaceId} and archived_at is null and (barcode = ${code} or lower(sku) = lower(${code}) or barcode = ${`0${code}`} or '0' || barcode = ${code}) limit 1`;
  if (product) return { kind: "product" as const, ...product };
  const number = /^(?:OF-|#)?(\d{1,9})$/i.exec(code)?.[1];
  if (number) { const [order] = await sql<{ id: string; number: number; status: Status }[]>`select id, number, status from orders where workspace_id = ${me.workspaceId} and number = ${number}`; if (order) return { kind: "order" as const, ...order }; }
  throw notFound();
}
