import postgres from "postgres";

const url = process.env.DATABASE_URL ?? "postgres://orderflow:orderflow@localhost:5432/orderflow";
/** Dates stay text (2026-01-31), so no time zone can move them to another day. Amounts are text too and never a float. */
const connect = () => postgres(url, { max: 8, idle_timeout: process.env.VERCEL ? 10 : 240, connect_timeout: 15, onnotice: () => undefined, types: { date: { to: 1082, from: [1082], serialize: (value: string) => value, parse: (value: string) => value } } });
declare global { var orderflowSql: ReturnType<typeof connect> | undefined }
/** The development server loads this file again and again, but needs only one pool. */
export const sql = (globalThis.orderflowSql ??= connect());
export type Sql = typeof sql;
export type Tx = postgres.TransactionSql<{ date: string }>;
export const json = (value: unknown) => sql.json(value as postgres.JSONValue);
