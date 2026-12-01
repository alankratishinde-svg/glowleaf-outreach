import postgres from "postgres";
const sql = postgres(process.env.DATABASE_URL, { ssl: "require", max: 1 });
console.log(await sql`update messages set status = 'suppressed', error = 'cancelled: quoted date misread as fee' where kind = 'counter' and status in ('queued','sending') and invite_pk = 'ae193e12-e02b-429b-82c6-a540ca422b02' returning kind, status`);
await sql.end();
