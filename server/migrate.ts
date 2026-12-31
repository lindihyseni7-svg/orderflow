import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import postgres from "postgres";

/** Runs every new file once, in order. The lock lets only one server do it when two start together. */
export async function migrate(url = process.env.DATABASE_URL ?? "postgres://orderflow:orderflow@localhost:5432/orderflow") {
  const sql = postgres(url, { max: 1, onnotice: () => undefined }), folder = join(process.cwd(), "server/migrations");
  try {
    await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(5080)`;
      await tx`create table if not exists migrations (name text primary key, at timestamptz not null default now())`;
      const done = new Set((await tx<{ name: string }[]>`select name from migrations`).map(({ name }) => name));
      for (const name of readdirSync(folder).filter((file) => file.endsWith(".sql")).sort()) {
        if (done.has(name)) continue;
        await tx.unsafe(readFileSync(join(folder, name), "utf8"));
        await tx`insert into migrations (name) values (${name})`;
        console.log(`Migrated ${name}`);
      }
    });
  } finally { await sql.end(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await migrate();
