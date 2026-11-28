// Applies db/migrations/*.sql in order, once each. Usage: DATABASE_URL=... node scripts/migrate.mjs
import fs from "node:fs";
import postgres from "postgres";
const sql = postgres(process.env.DATABASE_URL, { ssl: "require", max: 1 });
await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz default now())`;
for (const f of fs.readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
  const [done] = await sql`select 1 from schema_migrations where name = ${f}`;
  if (done) { console.log("skip", f); continue; }
  await sql.begin(async (tx) => { await tx.unsafe(fs.readFileSync(`db/migrations/${f}`, "utf8")); await tx`insert into schema_migrations (name) values (${f})`; });
  console.log("applied", f);
}
await sql.end();
