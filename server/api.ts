import { z } from "zod";
import { canDraw } from "../core/barcode";
import { statuses } from "../core/flow";
import { orderColumns, productColumns } from "../core/table";
import { changePassword, endSession, forgot, hashOf, invitation, invite, join, login, newToken, register, reset, resetFor, sendLink, verify, whoIs, type Me, type Role } from "./auth";
import { sql } from "./db";
import { startDemo } from "./demo";
import { notFound, Problem } from "./errors";
import { bringIn, takeOut } from "./files";
import { addressOf, limit } from "./limit";
import { activity, board, findCode, getCustomer, getOrder, getProduct, getPurchase, listCustomers, listOrders, listProducts, listPurchases, listSuppliers, movements, notices, overview, report } from "./lists";
import { actorOf, log, note } from "./log";
import { canMail, siteUrl } from "./mail";
import { changeMany, changeOrder, changeStatus, createOrder, fillWaiting, pack } from "./orders";
import { addProduct, archive, changeProduct } from "./products";
import { cancelPurchase, order, plans, receive } from "./purchases";
import { race } from "./race";
import { count, proof } from "./stock";
import { sampleFiles } from "./story";
import { tidyAfter } from "./worker";

type Input<S> = S extends z.ZodType ? z.infer<S> : undefined;
type Context<S> = { request: Request; id: string; me: Me; query: URLSearchParams; input: Input<S> };
type Route = { method: string; path: RegExp; role: Role | null; body?: z.ZodType; run: (context: Context<z.ZodType>) => Promise<unknown> };
const routes: Route[] = [];
/** The least role that may do it. An admin may do what the staff may, and everybody may look. */
const rank: Record<Role, number> = { VIEWER: 0, STAFF: 1, ADMIN: 2 };
function on<S extends z.ZodType | undefined>(method: string, path: string, role: Role | null, body: S, run: (context: Context<S>) => Promise<unknown>) {
  routes.push({ method, path: new RegExp(`^${path.replace(":id", "([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})")}$`), role, ...(body && { body }), run: run as Route["run"] });
}
const form = z.object;
const text = (most: number, message = "Please fill this in.") => z.string().trim().min(1, message).max(most, `At most ${most} letters.`);
const email = z.string().trim().toLowerCase().max(200).pipe(z.email("This is not an e-mail address."));
const password = z.string().min(10, "Please use at least 10 letters.").max(200);
const token = z.string().min(20).max(100);
const none = undefined, optional = (most: number) => z.string().trim().max(most, `At most ${most} letters.`).nullish().transform((value) => value || null);
const id = z.uuid(), day = z.string().refine((value) => /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value), "This is not a date.");

on("GET", "health", null, none, async () => { await sql`select 1`; return { ok: true }; });
on("GET", "me", null, none, async ({ me }) => ({ me: me ?? null, canMail }));
on("POST", "register", null, form({ name: text(80), company: text(80), email, password }), async ({ request, input }) => { limit(`register:${addressOf(request)}`, 10, 3_600_000); await register(input); });
on("POST", "login", null, form({ email: text(200), password: z.string().min(1, "Please fill this in.").max(200) }), async ({ request, input }) => { limit(`login-from:${addressOf(request)}`, 40, 15 * 60_000); await login(input.email, input.password); });
on("POST", "logout", null, none, endSession);
on("POST", "demo", null, none, async ({ request }) => { limit(`demo:${addressOf(request)}`, 12, 3_600_000); await startDemo(); });
on("POST", "forgot", null, form({ email }), async ({ request, input }) => { limit(`forgot:${addressOf(request)}`, 6, 3_600_000); await forgot(input.email); });
on("POST", "reset", null, form({ token, password }), ({ input }) => reset(input.token, input.password));
on("POST", "verify", null, form({ token }), ({ input }) => verify(input.token));
on("GET", "invitation", null, none, ({ query }) => invitation(query.get("token") ?? ""));
on("POST", "join", null, form({ token, name: text(80), password }), ({ input }) => join(input.token, input.name, input.password));

const real = (me: Me) => { if (me.isDemo) throw new Problem(403, "This is only possible in your own workspace, not in a demo."); };
on("POST", "me/password", "VIEWER", form({ now: z.string().max(200), password }), async ({ me, input }) => { real(me); await changePassword(me, input.now, input.password); });
on("PATCH", "me", "VIEWER", form({ name: text(80) }), async ({ me, input }) => { await sql`update users set name = ${input.name} where id = ${me.id}`; });
on("POST", "me/verify", "VIEWER", none, async ({ me }) => { real(me); if (!canMail) throw new Problem(503, "This server can’t send e-mails."); limit(`verify:${me.id}`, 3, 3_600_000); await sendLink("VERIFY", me.id, me.email); });


const choice = <T extends string>(...values: [T, ...T[]]) => z.enum(values).optional().catch(undefined), paging = { page: z.coerce.number().int().min(1).max(10_000).optional().catch(1), size: z.coerce.number().int().min(1).max(100).optional().catch(25), q: z.string().trim().max(100).optional().catch(undefined) };
const given = (query: URLSearchParams) => Object.fromEntries([...query].filter(([, value]) => value !== ""));
const amount = z.string().trim().transform((value) => value.replace(",", ".")).pipe(z.string().regex(/^\d{1,8}(\.\d{1,2})?$/, "Please write an amount like 12.50."));
const pieces = z.coerce.number("Please write a whole number.").int("Please write a whole number.").min(0, "This can’t be less than zero.").max(1_000_000, "This is too much."), some = pieces.min(1, "At least one."), unique = "This is in the list twice.";
const send = (body: Uint8Array | string, type: string, name: string) => new Response(body as BodyInit, { headers: { "content-type": type, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
on("GET", "overview", "VIEWER", none, ({ me }) => overview(me));
on("GET", "report", "VIEWER", none, ({ me, query }) => { const { from, to } = form({ from: day, to: day }).parse({ from: new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10), ...given(query) }); return report(me, from, to); });
on("GET", "proof", "VIEWER", none, ({ me }) => proof(me));

const orderFilter = form({ ...paging, status: z.enum(statuses).optional().catch(undefined), payment: choice("UNPAID", "PAID", "REFUNDED"), origin: choice("PERSON", "FILE", "API"), customer: id.optional().catch(undefined), from: day.optional().catch(undefined), to: day.optional().catch(undefined), short: choice("yes"), sort: choice("new", "old", "total", "customer") });
on("GET", "orders", "VIEWER", none, ({ me, query }) => listOrders(me, orderFilter.parse(given(query)) as Parameters<typeof listOrders>[1]));
on("GET", "board", "VIEWER", none, ({ me }) => board(me));
const customer = form({ name: text(120), email: z.union([z.literal("").transform(() => null), z.null(), email]).optional(), phone: optional(40), street: optional(160), city: optional(80), country: optional(60) });
on("POST", "orders", "STAFF", form({ customerId: id.optional(), customer: customer.optional(), items: z.array(form({ productId: id.optional(), sku: z.string().max(40).optional(), quantity: some, price: amount.nullish() }).refine(({ productId, sku }) => productId || sku, "Which product?")).min(1, "Add at least one product.").max(100), isPaid: z.boolean().optional(), note: optional(500), shipTo: optional(300), externalId: optional(60) }), async ({ me, input, request }) => { limit(`order:${me.workspaceId}`, 2000, 3_600_000); return createOrder(me, input as Parameters<typeof createOrder>[1], request.headers.has("authorization") ? "API" : "PERSON"); });
on("GET", "orders/:id", "VIEWER", none, ({ me, id }) => getOrder(me, id));
on("PATCH", "orders/:id", "STAFF", form({ payment: z.enum(["UNPAID", "PAID", "REFUNDED"]).optional(), note: optional(500).optional(), tracking: optional(80).optional(), shipTo: optional(300).optional() }), async ({ me, id, input }) => { await changeOrder(me, id, input); return getOrder(me, id); });
on("POST", "orders/:id/status", "STAFF", form({ version: z.int().optional(), to: z.enum(statuses), reason: optional(300), tracking: optional(80), good: z.record(id, pieces).optional() }), async ({ me, id, input }) => { await changeStatus(me, id, input); return getOrder(me, id); });
on("POST", "orders/:id/pack", "STAFF", form({ version: z.int(), scanned: z.record(id, some) }), async ({ me, id, input }) => { await pack(me, id, input.version, input.scanned as Record<string, number>); return getOrder(me, id); });
on("POST", "orders/status", "STAFF", form({ ids: z.array(id).min(1).max(200), to: z.enum(statuses) }), ({ me, input }) => changeMany(me, input.ids, input.to));

const productFilter = form({ ...paging, category: z.string().max(60).optional(), supplier: id.optional().catch(undefined), stock: choice("low", "out", "ok"), archived: choice("yes"), sort: choice("name", "available", "value", "sold") });
on("GET", "products", "VIEWER", none, ({ me, query }) => listProducts(me, productFilter.parse(given(query)) as Parameters<typeof listProducts>[1]));
const code = z.string().trim().max(40).nullish().transform((value) => value || null).refine((value) => value === null || canDraw(value), "Only letters, digits and signs that exist on barcodes.");
const product = { sku: text(40).refine(canDraw, "Only letters, digits and signs that exist on barcodes."), barcode: code, name: text(160), category: optional(60), description: optional(2000), place: optional(40), minimum: pieces, purchasePrice: amount, salePrice: amount, supplierId: z.union([z.literal("").transform(() => null), z.null(), id]) };
on("POST", "products", "STAFF", form({ ...product, quantity: pieces }), ({ me, input }) => addProduct(me, input as Parameters<typeof addProduct>[1]));
on("GET", "products/:id", "VIEWER", none, ({ me, id }) => getProduct(me, id));
on("PATCH", "products/:id", "STAFF", form(product), async ({ me, id, input }) => { await changeProduct(me, id, input as Parameters<typeof changeProduct>[2]); });
on("POST", "products/:id/archive", "STAFF", form({ isGone: z.boolean() }), ({ me, id, input }) => archive(me, id, input.isGone));
on("GET", "movements", "VIEWER", none, ({ me, query }) => { const { product, kind, before } = form({ product: id.optional().catch(undefined), kind: z.string().max(20).optional(), before: z.string().regex(/^\d{1,18}$/).optional().catch(undefined) }).parse(given(query)); return movements(me, { ...(product && { product }), ...(kind && { kind }), ...(before && { before }) }); });
on("POST", "counts", "STAFF", form({ items: z.array(form({ productId: id, counted: pieces })).min(1).max(500).refine((list) => new Set(list.map(({ productId }) => productId)).size === list.length, unique), reason: optional(200) }), async ({ me, input }) => { const { changed, up } = await count(me, input.items, input.reason); return { changed, filled: up.length > 0 ? await fillWaiting(me.workspaceId, up) : 0 }; });
on("GET", "scan", "VIEWER", none, ({ me, query }) => findCode(me, (query.get("code") ?? "").trim().slice(0, 60)));

on("GET", "plans", "VIEWER", none, ({ me }) => plans(me));
on("GET", "purchases", "VIEWER", none, ({ me, query }) => listPurchases(me, { open: query.get("open") === "yes", ...(id.safeParse(query.get("supplier")).success && { supplier: query.get("supplier")! }) }));
on("GET", "purchases/:id", "VIEWER", none, ({ me, id }) => getPurchase(me, id));
const list = z.array(form({ productId: id, quantity: some, price: amount.nullish() })).min(1, "Add at least one product.").max(200).refine((all) => new Set(all.map(({ productId }) => productId)).size === all.length, unique);
on("POST", "purchases", "STAFF", form({ supplierId: id, items: list, expected: z.union([z.literal("").transform(() => null), day]).nullish(), note: optional(500) }), ({ me, input }) => order(me, input));
on("POST", "purchases/:id/receive", "STAFF", form({ items: z.array(form({ productId: id, quantity: pieces })).min(1).max(200).refine((all) => new Set(all.map(({ productId }) => productId)).size === all.length, unique) }), ({ me, id, input }) => receive(me, id, input.items));
on("POST", "purchases/:id/cancel", "STAFF", none, ({ me, id }) => cancelPurchase(me, id));

const supplier = form({ name: text(120), email: z.union([z.literal("").transform(() => null), z.null(), email]).optional(), phone: optional(40), leadDays: pieces.max(365, "At most a year."), note: optional(500) });
on("GET", "suppliers", "VIEWER", none, ({ me }) => listSuppliers(me));
const sameName = (error: { code?: string }): never => { if (error.code === "23505") throw new Problem(409, "Please check the form.", { name: "There is a supplier with this name already." }); throw error; };
on("POST", "suppliers", "STAFF", supplier, async ({ me, input }) => { const [row] = await sql<{ id: string }[]>`insert into suppliers (workspace_id, name, email, phone, lead_days, note) values (${me.workspaceId}, ${input.name}, ${input.email ?? null}, ${input.phone}, ${input.leadDays}, ${input.note}) returning id`.catch(sameName); await note(sql, actorOf(me), "SUPPLIER", `added the supplier ${input.name}`); return row; });
on("PATCH", "suppliers/:id", "STAFF", supplier, async ({ me, id, input }) => { const rows = await sql`update suppliers set name = ${input.name}, email = ${input.email ?? null}, phone = ${input.phone}, lead_days = ${input.leadDays}, note = ${input.note} where id = ${id} and workspace_id = ${me.workspaceId} returning id`.catch(sameName); if (rows.length === 0) throw notFound(); await note(sql, actorOf(me), "SUPPLIER", `changed the supplier ${input.name}`); });
on("GET", "customers", "VIEWER", none, ({ me, query }) => listCustomers(me, form({ ...paging, sort: choice("name", "spent", "last") }).parse(given(query)) as Parameters<typeof listCustomers>[1]));
on("GET", "customers/:id", "VIEWER", none, ({ me, id }) => getCustomer(me, id));
on("PATCH", "customers/:id", "STAFF", customer.extend({ note: optional(500) }), async ({ me, id, input }) => { const rows = await sql`update customers set name = ${input.name}, email = ${input.email ?? null}, phone = ${input.phone}, street = ${input.street}, city = ${input.city}, country = ${input.country}, note = ${input.note} where id = ${id} and workspace_id = ${me.workspaceId} returning id`.catch((error: { code?: string }): never => { if (error.code === "23505") throw new Problem(409, "Please check the form.", { email: "Another customer has this address." }); throw error; }); if (rows.length === 0) throw notFound(); await note(sql, actorOf(me), "CUSTOMER", `changed the customer ${input.name}`); });

on("POST", "import", "STAFF", none, async ({ me, request }) => {
  limit(`import:${me.workspaceId}`, 120, 3_600_000);
  if (Number(request.headers.get("content-length") ?? 0) > 4.5 * 1024 * 1024) throw new Problem(413, "This file is larger than 4 MB.");
  const data = await request.formData().catch(() => null), file = data?.get("file"), what = z.enum(["products", "orders"]).safeParse(data?.get("what"));
  if (!(file instanceof File) || !what.success) throw new Problem(422, "Please choose a file.");
  const names = Object.keys(what.data === "products" ? productColumns : orderColumns) as [string, ...string[]], text = data!.get("columns");
  const columns = typeof text === "string" ? z.partialRecord(z.enum(names), z.int().min(0).max(100)).safeParse(JSON.parse(text.slice(0, 5000)) as unknown) : null;
  if (columns && !columns.success) throw new Problem(422, "These columns don’t exist.");
  return bringIn(me, what.data, new Uint8Array(await file.arrayBuffer()), (columns?.data as Record<string, number> | undefined) ?? null, data!.get("commit") === "yes");
});
on("GET", "export", "VIEWER", none, async ({ me, query }) => { limit(`export:${me.workspaceId}`, 60, 3_600_000); const what = z.enum(["products", "orders", "movements"]).catch("orders").parse(query.get("what")), format = z.enum(["csv", "xlsx"]).catch("csv").parse(query.get("format")), file = await takeOut(me, what, format, orderFilter.parse(given(query))); return send(file.body, file.type, file.name); });
on("GET", "notices", "VIEWER", none, ({ me }) => notices(me));
on("POST", "notices", "VIEWER", none, async ({ me }) => { await sql`update notices set read_at = now() where workspace_id = ${me.workspaceId} and read_at is null`; });
on("GET", "activity", "VIEWER", none, ({ me, query }) => activity(me, { ...(/^\d{1,18}$/.test(query.get("before") ?? "") && { before: query.get("before")! }), ...(query.get("kind") && { kind: query.get("kind")!.slice(0, 20) }), ...(query.get("q") && { q: query.get("q")!.slice(0, 100) }) }));
on("PATCH", "workspace", "ADMIN", form({ name: text(80), autoConfirm: z.boolean(), coverDays: pieces.min(1, "At least one day.").max(365, "At most a year.") }), async ({ me, input }) => {
  await sql.begin(async (tx) => { await tx`update workspaces set name = ${input.name}, auto_confirm = ${input.autoConfirm}, cover_days = ${input.coverDays} where id = ${me.workspaceId}`; await log(tx, { workspaceId: me.workspaceId, userId: me.id, actor: me.name, kind: "SETTINGS", message: input.autoConfirm === me.autoConfirm ? "changed the settings" : `turned the automatic confirmation ${input.autoConfirm ? "on" : "off"}` }); });
  if (input.autoConfirm && !me.autoConfirm) await fillWaiting(me.workspaceId);
});
on("GET", "people", "VIEWER", none, async ({ me }) => ({ people: [...await sql`select id, name, email, role, created_at as "createdAt" from users where workspace_id = ${me.workspaceId} order by created_at, name`], invited: [...await sql`select email, role, expires_at as "expiresAt" from links where workspace_id = ${me.workspaceId} and kind = 'INVITE' and used_at is null and expires_at > now() order by created_at`] }));
on("POST", "people", "ADMIN", form({ email, role: z.enum(["ADMIN", "STAFF", "VIEWER"]) }), ({ me, input }) => { limit(`invite:${me.workspaceId}`, 20, 3_600_000); return invite(me, input.email, input.role as Role); });
const lastAdmin = "A workspace needs at least one admin.";
on("PATCH", "people/:id", "ADMIN", form({ role: z.enum(["ADMIN", "STAFF", "VIEWER"]) }), ({ me, id, input }) => sql.begin(async (tx) => {
  await tx`select 1 from workspaces where id = ${me.workspaceId} for update`;
  const [user] = await tx<{ name: string }[]>`update users set role = ${input.role} where id = ${id} and workspace_id = ${me.workspaceId} returning name`;
  if (!user) throw notFound();
  if ((await tx`select 1 from users where workspace_id = ${me.workspaceId} and role = 'ADMIN'`).length === 0) throw new Problem(409, lastAdmin);
  await log(tx, { workspaceId: me.workspaceId, userId: me.id, actor: me.name, kind: "PEOPLE", message: `made ${user.name} ${{ ADMIN: "an admin", STAFF: "staff", VIEWER: "a viewer" }[input.role as Role]}` });
}));
on("DELETE", "people/:id", "ADMIN", none, ({ me, id }) => sql.begin(async (tx) => {
  if (id === me.id) throw new Problem(409, "You can’t remove yourself.");
  const [user] = await tx<{ name: string }[]>`delete from users where id = ${id} and workspace_id = ${me.workspaceId} returning name`;
  if (!user) throw notFound();
  await log(tx, { workspaceId: me.workspaceId, userId: me.id, actor: me.name, kind: "PEOPLE", message: `removed ${user.name}` });
}));
on("POST", "people/:id/reset", "ADMIN", none, ({ me, id }) => { real(me); return resetFor(me, id); });
on("GET", "keys", "ADMIN", none, async ({ me }) => [...await sql`select id, name, start, last_used_at as "lastUsedAt", created_at as "createdAt" from api_keys where workspace_id = ${me.workspaceId} order by created_at`]);
on("POST", "keys", "ADMIN", form({ name: text(60) }), async ({ me, input }) => {
  if ((await sql`select 1 from api_keys where workspace_id = ${me.workspaceId}`).length >= 10) throw new Problem(409, "Ten keys are enough. Delete one that nobody uses.");
  const key = `of_${newToken()}`;
  await sql`insert into api_keys (workspace_id, user_id, name, key_hash, start) values (${me.workspaceId}, ${me.id}, ${input.name}, ${hashOf(key)}, ${key.slice(0, 8)})`;
  await log(sql, { workspaceId: me.workspaceId, userId: me.id, actor: me.name, kind: "SETTINGS", message: `made the API key ${input.name}` });
  return { key };
});
on("DELETE", "keys/:id", "ADMIN", none, async ({ me, id }) => { const [key] = await sql<{ name: string }[]>`delete from api_keys where id = ${id} and workspace_id = ${me.workspaceId} returning name`; if (!key) throw notFound(); await log(sql, { workspaceId: me.workspaceId, userId: me.id, actor: me.name, kind: "SETTINGS", message: `deleted the API key ${key.name}` }); });
on("GET", "samples", null, none, ({ query, request }) => { limit(`samples:${addressOf(request)}`, 60, 3_600_000); const name = query.get("name") ?? "", make = Object.hasOwn(sampleFiles, name) ? sampleFiles[name] : undefined; if (!make) throw notFound(); return Promise.resolve(send(make(), "text/csv; charset=utf-8", name)); });
/** The race on the start page. One at a time for everybody, because it keeps the whole database busy for a moment. */
let running: ReturnType<typeof race> | null = null;
on("POST", "race", null, none, ({ request }) => { limit(`race:${addressOf(request)}`, 10, 10 * 60_000); return (running ??= race().finally(() => { running = null; })); });

const answer = (status: number, body: unknown) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
export async function handle(request: Request): Promise<Response> {
  tidyAfter();
  const url = new URL(request.url), path = url.pathname.replace(/^\/api\//, "");
  try {
    const fitting = routes.filter((route) => route.path.test(path)), route = fitting.find(({ method }) => method === request.method);
    if (!route) throw fitting.length > 0 ? new Problem(405, "This can’t be done here.") : notFound();
    // Another website can't send changes with the cookie of a visitor.
    const origin = request.headers.get("origin");
    if (request.method !== "GET" && origin && new URL(origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host")) && origin !== siteUrl) throw new Problem(403, "This request came from another website.");
    const me = await whoIs(request);
    if (route.role !== null) { if (!me) throw new Problem(401, "Please log in."); if (rank[me.role] < rank[route.role]) throw new Problem(403, route.role === "ADMIN" ? "Only an admin can do this." : "You can look at everything here, but not change it."); }
    let input: unknown;
    if (route.body) {
      if (Number(request.headers.get("content-length") ?? 0) > 300_000) throw new Problem(413, "This is too much.");
      const parsed = route.body.safeParse(await request.json().catch(() => null));
      if (!parsed.success) throw new Problem(422, "Please check the form.", Object.fromEntries(parsed.error.issues.map(({ path: at, message }) => [at.map(String).join("."), message]).reverse()));
      input = parsed.data;
    }
    const result = await route.run({ request, id: route.path.exec(path)![1] ?? "", me: me!, query: url.searchParams, input: input as never });
    return result instanceof Response ? result : result === undefined || result === null ? new Response(null, { status: 204 }) : answer(200, result);
  } catch (error) {
    if (error instanceof Problem) return answer(error.status, { message: error.message, ...(error.fields && { fields: error.fields }) });
    console.error(`${request.method} ${path}`, error);
    return answer(500, { message: "Something went wrong on our side. Please try again." });
  }
}
