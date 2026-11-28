import postgres from "postgres";

let client: ReturnType<typeof postgres> | null = null;
/** One pooled connection per serverless instance (Neon pooler URL). */
export function sql() {
  client ??= postgres(process.env.DATABASE_URL!, { prepare: false, max: 3, idle_timeout: 20, ssl: "require" });
  return client;
}
