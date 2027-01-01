import { Problem } from "./errors";

const counts = new Map<string, { count: number; until: number }>();
/** Counts in memory. That is right for one server; several would need one place to count. */
export function limit(key: string, most: number, time: number) {
  const now = Date.now(), entry = counts.get(key);
  if (counts.size > 20_000) for (const [old, { until }] of counts) if (until < now) counts.delete(old);
  if (!entry || entry.until < now) { counts.set(key, { count: 1, until: now + time }); return; }
  if (++entry.count > most) { const minutes = Math.ceil((entry.until - now) / 60_000); throw new Problem(429, `Too many tries. Please wait ${minutes === 1 ? "a minute" : `${minutes} minutes`}.`); }
}
/** Render puts Cloudflare in front, which writes the real address into its own header. On Vercel a visitor could invent that header, so it is not read there. Elsewhere the nearest proxy wrote the last one; the others can be invented. */
export const addressOf = (request: Request) => (process.env.VERCEL ? null : request.headers.get("cf-connecting-ip")) ?? (request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local");
