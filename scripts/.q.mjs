import postgres from "postgres";
const sql = postgres(process.env.DATABASE_URL, { ssl: "require", max: 1 });
console.log(await sql`update messages set status = 'suppressed', error = 'cancelled: signature phone number misread as fee' where kind = 'max_counter' and status in ('queued','sending') and invite_pk = '302d96b0-4b5c-4b8b-b1d8-e080cde3f65f' returning kind, status`);
await sql.end();
