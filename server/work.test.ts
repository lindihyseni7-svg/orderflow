import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { readCsv } from "../core/table";

const jar = new Map<string, string>();
// The tests call the server without a request, so "after the answer" is now.
vi.mock("next/server", () => ({ after: (run: () => unknown) => void run() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined), set: (name: string, value: string) => jar.set(name, value), delete: (name: string) => jar.delete(name) }) }));
const { sql } = await import("./db"), { migrate } = await import("./migrate"), auth = await import("./auth"), orders = await import("./orders"), stock = await import("./stock"), lists = await import("./lists"), buying = await import("./purchases"), { bringIn, takeOut } = await import("./files"), { startDemo, sweep, keepDemosReady } = await import("./demo"), { race } = await import("./race"), { handle } = await import("./api"), { sampleFiles } = await import("./story"), { readSheet } = await import("./sheet"), goods = await import("./products");
let me: import("./auth").Me, people = 0;

beforeAll(async () => { const admin = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => undefined }); await admin.unsafe("drop schema public cascade; create schema public"); await admin.end(); await migrate(); await migrate(); });
afterAll(async () => { await keepDemosReady(); await sql.end(); });
beforeEach(async () => { await auth.register({ name: "Ana", company: "Test Store", email: `ana${++people}@example.com`, password: "a good password" }); me = (await auth.whoIs())!; });

const fails = (action: Promise<unknown>, status: number, message?: RegExp) => expect(action).rejects.toMatchObject({ status, ...(message && { message: expect.stringMatching(message) }) });
const product = async (sku: string, quantity: number, more = {}) => (await goods.addProduct(me, { sku, barcode: null, name: `Name of ${sku}`, category: null, description: null, place: null, minimum: 0, purchasePrice: "2.00", salePrice: "5.00", supplierId: null, quantity, ...more })).id;
const buy = (items: Record<string, number>, more = {}) => orders.createOrder(me, { customer: { name: "Ben", email: "ben@example.com" }, items: Object.entries(items).map(([sku, quantity]) => ({ sku, quantity })), ...more });
const at = async (id: string) => { const { onHand, reserved } = await lists.getProduct(me, id); return [onHand, reserved]; };
const go = async (id: string, ...path: import("../core/flow").Status[]) => { for (const to of path) await orders.changeStatus(me, id, { to }); };
const right = async () => expect((await stock.proof(me)).wrong).toBe(0);

test("an order from the first click to the parcel and back", async () => {
  const lamp = await product("LAMP", 5), mug = await product("MUG", 3), order = await buy({ LAMP: 2, MUG: 1 });
  expect(order).toMatchObject({ number: 1001, status: "CONFIRMED", shortages: [] }); expect(await at(lamp)).toEqual([5, 2]);
  await go(order.id, "PROCESSING", "READY"); await orders.changeStatus(me, order.id, { to: "SHIPPED", tracking: "T-1" }); expect(await at(lamp)).toEqual([3, 0]);
  const detail = await lists.getOrder(me, order.id); expect(detail).toMatchObject({ total: "15.00", tracking: "T-1", customer: "Ben" }); expect(detail.letters.map(({ subject }) => subject)).toEqual(["Your order 1001 is on its way", "Your order 1001 is confirmed"]); expect(detail.letters[0]!.body).toContain("T-1");
  await fails(go(order.id, "PROCESSING"), 409, /shipped can’t become in process/);
  // One lamp came back broken, so only one goes back on the shelf.
  await orders.changeStatus(me, order.id, { to: "RETURNED", good: { [lamp]: 1, [mug]: 1 }, reason: "Too small" }); expect(await at(lamp)).toEqual([4, 0]); expect(await at(mug)).toEqual([3, 0]);
  expect((await lists.movements(me, { product: lamp })).rows.map(({ kind, onHand, onHandAfter }) => [kind, onHand, onHandAfter])).toEqual([["RETURNED", 1, 4], ["SOLD", -2, 3], ["RESERVED", 0, 5], ["ADJUSTED", 5, 5]]); await right();
});
test("nobody can buy what isn’t there, and the one who waited longest is first", async () => {
  const lamp = await product("LAMP", 2), first = await buy({ LAMP: 3 }), second = await buy({ LAMP: 2 }), third = await buy({ LAMP: 1 });
  expect([first.status, second.status, third.status]).toEqual(["NEW", "CONFIRMED", "NEW"]); expect(first.shortages).toEqual([{ sku: "LAMP", name: "Name of LAMP", wanted: 3, available: 2 }]);
  await fails(go(first.id, "CONFIRMED"), 409, /3 × LAMP wanted, 0 free/);
  const { rows: [shelf] } = await lists.listProducts(me, {}); expect(shelf).toMatchObject({ onHand: 2, reserved: 2 });
  const [supplier] = await sql<{ id: string }[]>`insert into suppliers (workspace_id, name, lead_days) values (${me.workspaceId}, 'Wood', 5) returning id`, purchase = await buying.order(me, { supplierId: supplier!.id, items: [{ productId: lamp, quantity: 4 }] });
  expect(await buying.receive(me, purchase.id, [{ productId: lamp, quantity: 3 }])).toEqual({ isDone: false, pieces: 3, filled: 1 }); expect((await lists.getOrder(me, first.id)).status).toBe("CONFIRMED"); expect((await lists.getOrder(me, third.id)).status).toBe("NEW");
  expect(await buying.receive(me, purchase.id, [{ productId: lamp, quantity: 1 }])).toMatchObject({ isDone: true, filled: 1 }); await fails(buying.receive(me, purchase.id, [{ productId: lamp, quantity: 1 }]), 409);
  // A cancelled order gives its goods to the next one.
  const fourth = await buy({ LAMP: 2 }); expect(fourth.status).toBe("NEW"); await go(second.id, "CANCELLED"); expect((await lists.getOrder(me, fourth.id)).status).toBe("CONFIRMED"); expect(await at(lamp)).toEqual([6, 6]); await right();
});
test("fifty buyers, one last piece", async () => {
  const result = await race(); expect(result.careful.sold).toBe(1); expect(result.careful.order).toHaveLength(50); expect(result.naive.sold).toBeGreaterThan(1); expect(await sql`select 1 from workspaces where name = 'Race'`).toHaveLength(0);
});
test("many orders for many products at once never block each other", async () => {
  const names = ["A", "B", "C", "D", "E"], ids = await Promise.all(names.map((sku) => product(sku, 40)));
  const all = await Promise.all(Array.from({ length: 60 }, (_, index) => buy(Object.fromEntries([...names].sort((a, b) => ((a.charCodeAt(0) * (index + 3)) % 7) - ((b.charCodeAt(0) * (index + 3)) % 7)).slice(0, 3).map((sku) => [sku, 1 + (index % 3)])), { customer: { name: `B${index % 5}`, email: `b${index % 5}@example.com` } })));
  await Promise.all(all.map(({ id, status }, index) => (status === "CONFIRMED" && index % 2 ? go(id, "CANCELLED") : undefined)));
  expect(new Set(all.map(({ number }) => number)).size).toBe(60); for (const id of ids) { const [onHand, reserved] = await at(id); expect(reserved).toBeLessThanOrEqual(onHand!); } await right();
  expect((await lists.listCustomers(me, {})).count).toBe(5);
}, 30_000);
test("the database itself refuses wrong stock", async () => {
  const lamp = await product("LAMP", 1), insert = (kind: string, onHand: number, reserved: number) => sql`insert into movements (workspace_id, product_id, kind, on_hand, reserved, on_hand_after, reserved_after, actor) values (${me.workspaceId}, ${lamp}, ${kind}::movement_kind, ${onHand}, ${reserved}, 0, 0, 'x')`;
  await expect(insert("RESERVED", 0, 2)).rejects.toThrow(/reserved_exists/); await expect(insert("ADJUSTED", -2, 0)).rejects.toThrow(/_exists/); await expect(insert("RECEIVED", -1, 0)).rejects.toThrow(/kind_fits/);
  await expect(sql`update products set on_hand = 99 where id = ${lamp}`).rejects.toThrow(/only through a movement/); await expect(sql`update movements set on_hand = 7 where product_id = ${lamp}`).rejects.toThrow(/never changed/); await expect(sql`delete from movements where product_id = ${lamp}`).rejects.toThrow(/never changed/); expect(await at(lamp)).toEqual([1, 0]);
});
test("the same order sent twice exists once", async () => {
  await product("LAMP", 5); const [one, two] = await Promise.all([buy({ LAMP: 1 }, { externalId: "S-1" }), buy({ LAMP: 1 }, { externalId: "S-1" })]); expect(one.id).toBe(two.id); expect([one.isNew, two.isNew].sort()).toEqual([false, true]); expect((await lists.listOrders(me, {})).count).toBe(1); await right();
});
test("packing with a scanner counts every piece", async () => {
  const lamp = await product("LAMP", 5), mug = await product("MUG", 5), order = await buy({ LAMP: 2, MUG: 1 }), { version } = await lists.getOrder(me, order.id);
  await fails(orders.pack(me, order.id, version, { [lamp]: 1, [mug]: 1 }), 409, /LAMP 1 of 2/); await fails(orders.pack(me, order.id, version, { [lamp]: 2, [mug]: 2 }), 409); await orders.pack(me, order.id, version, { [lamp]: 2, [mug]: 1 }); expect((await lists.getOrder(me, order.id)).status).toBe("READY");
  expect(await lists.findCode(me, "of-1001")).toMatchObject({ kind: "order", number: 1001 }); expect(await lists.findCode(me, "lamp")).toMatchObject({ kind: "product", onHand: 5 }); await fails(lists.findCode(me, "nothing"), 404);
});
test("counting changes the stock with a reason, but not below what is promised", async () => {
  const lamp = await product("LAMP", 5, { minimum: 3 }), mug = await product("MUG", 5); await buy({ LAMP: 2 });
  await fails(stock.count(me, [{ productId: lamp, counted: 1 }], null), 409, /2 pieces/); expect(await stock.count(me, [{ productId: lamp, counted: 4 }, { productId: mug, counted: 5 }], "Year end")).toMatchObject({ changed: 1, up: [] });
  expect((await lists.movements(me, { product: lamp })).rows[0]).toMatchObject({ kind: "ADJUSTED", onHand: -1, reason: "Year end" }); expect((await lists.notices(me)).rows[0]).toMatchObject({ kind: "LOW", message: "Name of LAMP: only 2 left, the minimum is 3" }); await right();
  await fails(goods.archive(me, lamp, true), 409); await goods.archive(me, mug, true); await fails(buy({ MUG: 1 }), 422);
});
test("files are tried first and saved only without mistakes", async () => {
  const bytes = (text: string) => new TextEncoder().encode(text), good = "SKU;Name;Stock;Price;Supplier\nA;Lamp;5;12,50;Wood\nB;Mug;0;3;Wood", tried = await bringIn(me, "products", bytes(good), null, false);
  expect(tried).toMatchObject({ news: "2 new, 0 changed, 0 with another stock", good: 2, troubles: [], done: false }); expect((await lists.listProducts(me, {})).count).toBe(0); expect(await lists.listSuppliers(me)).toHaveLength(0);
  await bringIn(me, "products", bytes(good), null, true); expect((await lists.listProducts(me, {})).rows).toMatchObject([{ sku: "A", onHand: 5, salePrice: "12.50" }, { sku: "B", onHand: 0 }]);
  const waiting = await buy({ B: 1 }); await bringIn(me, "products", bytes("SKU,Name,Stock\nB,Mug,4"), null, true); expect((await lists.getOrder(me, waiting.id)).status).toBe("CONFIRMED"); expect((await lists.listProducts(me, {})).rows[1]).toMatchObject({ onHand: 4, reserved: 1, salePrice: "3.00" });
  const shop = "Order,Customer,Email,SKU,Quantity\nX1,Ana,a@example.com,A,2\nX1,,,B,1\nX2,Ben,b@example.com,Z,1"; expect((await bringIn(me, "orders", bytes(shop), null, false)).troubles).toEqual([{ row: 4, message: "There is no product Z." }]); await fails(bringIn(me, "orders", bytes(shop), null, true), 422); expect((await lists.listOrders(me, {})).count).toBe(1);
  const fixed = shop.replace("Z,1", "A,9"); expect((await bringIn(me, "orders", bytes(fixed), null, true)).news).toBe("1 confirmed, 1 new"); expect((await bringIn(me, "orders", bytes(fixed), null, true)).news).toBe("0 confirmed, 0 new, 2 known already and left alone"); await right();
  const out = await takeOut(me, "products", "xlsx", {}); expect(readSheet(out.body as Uint8Array)[1]!.slice(0, 2)).toEqual(["A", "Lamp"]); expect((await bringIn(me, "products", out.body as Uint8Array, null, false)).news).toBe("0 new, 2 changed, 0 with another stock");
  expect(readCsv(new TextDecoder().decode((await takeOut(me, "orders", "csv", {})).body as Uint8Array))).toHaveLength(4); await fails(bringIn(me, "products", new Uint8Array([0x50, 0x4b, 1, 2]), null, false), 422);
});
test("the demo is a shop with a history that adds up", async () => {
  await startDemo(); me = (await auth.whoIs())!; expect(me).toMatchObject({ isDemo: true, role: "ADMIN" }); await right();
  const view = await lists.overview(me), all = await buying.plans(me); expect(view.totals.orders).toBeGreaterThan(900); expect(view.totals.out).toBeGreaterThan(1); expect(view.waiting.length).toBeGreaterThan(2); expect(view.late.length).toBeGreaterThan(0);
  for (const { advice } of all) expect(advice.quantity).toBeGreaterThanOrEqual(0); expect(all.filter(({ advice }) => advice.quantity > 0).length).toBeGreaterThan(3); expect(all.find(({ sku }) => sku === "CLOCK-01")).toMatchObject({ range: null });
  const file = async (name: string, what: "orders" | "products") => bringIn(me, what, new TextEncoder().encode(sampleFiles[name]!()), null, false); expect((await file("products.csv", "products")).troubles).toEqual([]); expect((await file("products-with-mistakes.csv", "products")).troubles.length).toBe(4); expect(await file("orders.csv", "orders")).toMatchObject({ troubles: [], news: "2 confirmed, 1 new" });
  const report = await lists.report(me, "2020-01-01", new Date().toISOString().slice(0, 10)); expect(Number(report.revenue)).toBeGreaterThan(Number(report.profit)); expect(report.dead).toMatchObject([{ name: "Wall clock, 30 cm" }]);
  await sql`update workspaces set expires_at = now() - interval '1 second' where id = ${me.workspaceId}`; await sweep(); expect(await auth.whoIs()).toBeNull();
}, 30_000);
test("workspaces, roles and strangers", async () => {
  const lamp = await product("LAMP", 5), order = await buy({ LAMP: 1 }), call = async (method: string, path: string, body?: unknown, headers = {}) => { const response = await handle(new Request(`http://localhost:5080/api/${path}`, { method, headers: { host: "localhost:5080", ...headers }, ...(body !== undefined && { body: JSON.stringify(body) }) })); return { status: response.status, body: response.status === 204 ? null : ((await response.json()) as Record<string, unknown>) }; };
  expect((await call("GET", `orders/${order.id}`)).status).toBe(200); expect((await call("POST", "orders", { items: [] })).status).toBe(422); expect((await call("POST", `orders/${order.id}/status`, { to: "PROCESSING" }, { origin: "https://evil.example.com" })).status).toBe(403);
  const key = (await call("POST", "keys", { name: "Shop" })).body!.key as string, token = jar.get("orderflow")!; jar.clear();
  expect((await call("GET", "orders")).status).toBe(401); expect(await call("POST", "orders", { customer: { name: "Web", email: "w@example.com" }, externalId: "W1", items: [{ sku: "LAMP", quantity: 1, price: "4,5" }] }, { authorization: `Bearer ${key}` })).toMatchObject({ status: 200, body: { status: "CONFIRMED" } });
  jar.set("orderflow", token); const { url } = await auth.invite(me, `v${people}@example.com`, "VIEWER"); await auth.join(new URL(url).searchParams.get("token")!, "Vi", "another password"); expect((await call("POST", `orders/${order.id}/status`, { to: "PROCESSING" })).status).toBe(403); expect((await call("GET", "overview")).status).toBe(200); expect((await call("GET", "keys")).status).toBe(403);
  await auth.register({ name: "Eve", company: "Other", email: `eve${people}@example.com`, password: "a good password" }); for (const path of [`orders/${order.id}`, `products/${lamp}`, "scan?code=LAMP"]) expect((await call("GET", path)).status, path).toBe(404); expect((await call("POST", `orders/${order.id}/status`, { to: "CANCELLED" })).status).toBe(404); expect((await call("POST", "counts", { items: [{ productId: lamp, counted: 1 }] })).status).toBe(404); expect((await call("POST", "orders", { customer: { name: "X" }, items: [{ productId: lamp, quantity: 1 }] })).status).toBe(422);
});
