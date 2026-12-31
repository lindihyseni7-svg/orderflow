import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { sql, type Tx } from "./db";
import { Problem } from "./errors";
import { limit } from "./limit";
import { canMail, sendMail, siteUrl } from "./mail";
import { log } from "./log";

export type Role = "ADMIN" | "STAFF" | "VIEWER";
export type Me = { id: string; name: string; email: string; role: Role; isVerified: boolean; workspaceId: string; workspace: string; isDemo: boolean; expiresAt: string | null; autoConfirm: boolean; coverDays: number };
export const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

const derive = (password: string, salt: Buffer) => new Promise<Buffer>((done, fail) => scrypt(password.normalize("NFKC"), salt, 32, { N: 16384, r: 8, p: 1 }, (error, key) => (error ? fail(error) : done(key))));
export async function hashPassword(password: string) { const salt = randomBytes(16); return `scrypt$${salt.toString("base64")}$${(await derive(password, salt)).toString("base64")}`; }
async function isPassword(password: string, stored: string) { const [, salt, key] = stored.split("$"); return timingSafeEqual(await derive(password, Buffer.from(salt!, "base64")), Buffer.from(key!, "base64")); }
/** Compared against when nobody has the address, so the answer takes the same time. */
const nobody = hashPassword("nobody");

const cookie = "orderflow", days = 14;
export async function startSession(userId: string, hours = days * 24) {
  const token = newToken(), expires = new Date(Date.now() + hours * 3_600_000);
  await sql`insert into sessions (token_hash, user_id, expires_at) values (${hashOf(token)}, ${userId}, ${expires})`;
  (await cookies()).set(cookie, token, { httpOnly: true, sameSite: "lax", secure: siteUrl.startsWith("https://"), path: "/", expires });
}
export async function endSession() {
  const store = await cookies(), token = store.get(cookie)?.value;
  if (token) await sql`delete from sessions where token_hash = ${hashOf(token)}`;
  store.delete(cookie);
}

type Row = { id: string; name: string; email: string; role: Role; verified_at: Date | null; workspace_id: string; workspace: string; is_demo: boolean; expires_at: Date | null; auto_confirm: boolean; cover_days: number };
const person = (row: Row): Me => ({ id: row.id, name: row.name, email: row.email, role: row.role, isVerified: row.verified_at !== null, workspaceId: row.workspace_id, workspace: row.workspace, isDemo: row.is_demo, expiresAt: row.expires_at?.toISOString() ?? null, autoConfirm: row.auto_confirm, coverDays: row.cover_days });
const people = sql`select u.id, u.name, u.email, u.role, u.verified_at, u.workspace_id, w.name as workspace, w.is_demo, w.expires_at, w.auto_confirm, w.cover_days from users u join workspaces w on w.id = u.workspace_id`;

/** Who asks: a browser with its cookie, or a program with an API key. */
export async function whoIs(request?: Request): Promise<Me | null> {
  const key = request?.headers.get("authorization")?.match(/^Bearer (of_[\w-]{43})$/)?.[1];
  if (key) {
    const [row] = await sql<Row[]>`${people} join api_keys k on k.user_id = u.id where k.key_hash = ${hashOf(key)} and k.workspace_id = u.workspace_id and (w.expires_at is null or w.expires_at > now())`;
    if (row) void sql`update api_keys set last_used_at = now() where key_hash = ${hashOf(key)}`.catch(() => undefined);
    return row ? person(row) : null;
  }
  const token = (await cookies()).get(cookie)?.value;
  if (!token) return null;
  const [row] = await sql<Row[]>`${people} join sessions s on s.user_id = u.id where s.token_hash = ${hashOf(token)} and s.expires_at > now() and (w.expires_at is null or w.expires_at > now())`;
  return row ? person(row) : null;
}

export async function register(input: { name: string; company: string; email: string; password: string }) {
  const hash = await hashPassword(input.password);
  const id = await sql.begin(async (tx) => {
    if ((await tx`select 1 from users where lower(email) = lower(${input.email})`).length > 0) throw new Problem(409, "Please check the form.", { email: "There is an account with this address already." });
    const [workspace] = await tx<{ id: string }[]>`insert into workspaces (name) values (${input.company}) returning id`;
    const [user] = await tx<{ id: string }[]>`insert into users (workspace_id, email, name, password_hash, role) values (${workspace!.id}, ${input.email}, ${input.name}, ${hash}, 'ADMIN') returning id`;
    await log(tx, { workspaceId: workspace!.id, userId: user!.id, actor: input.name, kind: "ACCOUNT", message: "created the workspace" });
    return user!.id;
  });
  await startSession(id);
  if (canMail) await sendLink("VERIFY", id, input.email);
}

export async function login(email: string, password: string) {
  // Many wrong passwords for one address, wherever they come from.
  limit(`login:${email.toLowerCase()}`, 10, 15 * 60_000);
  const [user] = await sql<{ id: string; password_hash: string | null }[]>`select id, password_hash from users where lower(email) = lower(${email})`;
  const isRight = await isPassword(password, user?.password_hash ?? (await nobody));
  if (!user?.password_hash || !isRight) throw new Problem(401, "The address or the password is wrong.");
  await startSession(user.id);
}

export async function sendLink(kind: "RESET" | "VERIFY", userId: string, email: string) {
  const token = newToken(), url = `${siteUrl}/${kind === "RESET" ? "reset" : "verify"}?token=${token}`;
  await sql`insert into links (token_hash, kind, user_id, expires_at) values (${hashOf(token)}, ${kind}, ${userId}, now() + ${kind === "RESET" ? "1 hour" : "7 days"}::interval)`;
  await sendMail(email, kind === "RESET" ? "A new password for OrderFlow" : "Confirm your address for OrderFlow", kind === "RESET" ? `Somebody asked for a new password for this address. If it was you, open this link within one hour:\n\n${url}\n\nIf not, you don't have to do anything.` : `Open this link to confirm that this address is yours:\n\n${url}`);
}
/** Says the same for an address that nobody has, so it can't be used to find out who has an account. */
export async function forgot(email: string) {
  if (!canMail) throw new Problem(503, "This server can’t send e-mails. Ask an admin of your workspace for a link to a new password.");
  const [user] = await sql<{ id: string; email: string }[]>`select u.id, u.email from users u join workspaces w on w.id = u.workspace_id where lower(u.email) = lower(${email}) and not w.is_demo`;
  if (user) await sendLink("RESET", user.id, user.email);
}
async function useLink(tx: Tx, kind: string, token: string) {
  const [link] = await tx<{ user_id: string | null; workspace_id: string | null; email: string | null; role: Role | null }[]>`update links set used_at = now() where token_hash = ${hashOf(token)} and kind = ${kind} and used_at is null and expires_at > now() returning user_id, workspace_id, email, role`;
  if (!link) throw new Problem(410, "This link was used already or is too old.");
  return link;
}
export async function reset(token: string, password: string) {
  const hash = await hashPassword(password);
  const id = await sql.begin(async (tx) => {
    const { user_id } = await useLink(tx, "RESET", token);
    await tx`update users set password_hash = ${hash} where id = ${user_id}`;
    // Whoever had the old password is out now.
    await tx`delete from sessions where user_id = ${user_id}`;
    return user_id!;
  });
  await startSession(id);
}
export const verify = (token: string) => sql.begin(async (tx) => { const { user_id } = await useLink(tx, "VERIFY", token); await tx`update users set verified_at = coalesce(verified_at, now()) where id = ${user_id}`; });

export async function invite(me: Me, email: string, role: Role) {
  if ((await sql`select 1 from users where lower(email) = lower(${email})`).length > 0) throw new Problem(409, "Please check the form.", { email: "Somebody uses this address already." });
  const token = newToken(), url = `${siteUrl}/join?token=${token}`;
  await sql.begin(async (tx) => {
    await tx`insert into links (token_hash, kind, workspace_id, email, role, expires_at) values (${hashOf(token)}, 'INVITE', ${me.workspaceId}, ${email}, ${role}, now() + interval '7 days')`;
    await log(tx, { workspaceId: me.workspaceId, userId: me.id, actor: me.name, kind: "PEOPLE", message: `invited ${email}` });
  });
  // A demo never sends anything to a real person.
  const isSent = canMail && !me.isDemo;
  if (isSent) await sendMail(email, `${me.name} invites you to ${me.workspace}`, `${me.name} wants to work on orders together with you. Open this link within a week:\n\n${url}`);
  return { url, isSent };
}
export async function invitation(token: string) {
  const [row] = await sql<{ email: string; role: Role; workspace: string }[]>`select l.email, l.role, w.name as workspace from links l join workspaces w on w.id = l.workspace_id where l.token_hash = ${hashOf(token)} and l.kind = 'INVITE' and l.used_at is null and l.expires_at > now()`;
  if (!row) throw new Problem(410, "This invitation was used already or is too old.");
  return row;
}
export async function join(token: string, name: string, password: string) {
  const hash = await hashPassword(password);
  const id = await sql.begin(async (tx) => {
    const link = await useLink(tx, "INVITE", token);
    const [user] = await tx<{ id: string }[]>`insert into users (workspace_id, email, name, password_hash, role, verified_at) values (${link.workspace_id}, ${link.email}, ${name}, ${hash}, ${link.role}, now()) on conflict do nothing returning id`;
    if (!user) throw new Problem(409, "Somebody uses this address already.");
    await log(tx, { workspaceId: link.workspace_id!, userId: user.id, actor: name, kind: "PEOPLE", message: "joined the workspace" });
    return user.id;
  });
  await startSession(id);
}
/** For servers without e-mail: an admin gives the link to the person in another way. */
export async function resetFor(me: Me, userId: string) {
  const [user] = await sql<{ id: string; name: string }[]>`select id, name from users where id = ${userId} and workspace_id = ${me.workspaceId}`;
  if (!user) throw new Problem(404, "This person is not in your workspace.");
  const token = newToken();
  await sql.begin(async (tx) => {
    await tx`insert into links (token_hash, kind, user_id, expires_at) values (${hashOf(token)}, 'RESET', ${user.id}, now() + interval '1 hour')`;
    await log(tx, { workspaceId: me.workspaceId, userId: me.id, actor: me.name, kind: "PEOPLE", message: `made a link to a new password for ${user.name}` });
  });
  return { url: `${siteUrl}/reset?token=${token}` };
}
export async function changePassword(me: Me, now: string, next: string) {
  limit(`password:${me.id}`, 10, 15 * 60_000);
  const [user] = await sql<{ password_hash: string | null }[]>`select password_hash from users where id = ${me.id}`;
  if (!user?.password_hash || !(await isPassword(now, user.password_hash))) throw new Problem(400, "Please check the form.", { now: "This is not your password." });
  await sql`update users set password_hash = ${await hashPassword(next)} where id = ${me.id}`;
  await sql`delete from sessions where user_id = ${me.id}`;
  await startSession(me.id);
}
