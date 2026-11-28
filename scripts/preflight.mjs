// Reports which settings are present. Prints names only, never values.
const need = ["RESEND_API_KEY", "RESEND_WEBHOOK_SECRET", "RESEND_FROM_EMAIL", "RESEND_INBOUND_DOMAIN", "SUPABASE_URL", "SUPABASE_SECRET_KEY", "WORKER_SECRET", "APP_BASE_URL", "GEMINI_API_KEY"];
let missing = 0;
for (const k of need) { const ok = !!process.env[k]; if (!ok) missing++; console.log(`${ok ? "set    " : "MISSING"} ${k}`); }
console.log(`GEMINI_MODEL=${process.env.GEMINI_MODEL || "(default gemini-2.5-flash)"}`);
process.exit(missing ? 1 : 0);
