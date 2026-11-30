// Reports which settings are present. Prints names only, never values.
const need = ["RESEND_API_KEY", "RESEND_WEBHOOK_SECRET", "RESEND_FROM_EMAIL", "RESEND_INBOUND_DOMAIN", "DATABASE_URL", "WORKER_SECRET", "APP_BASE_URL", "OPENROUTER_API_KEY"];
let missing = 0;
for (const k of need) { const ok = !!process.env[k]; if (!ok) missing++; console.log(`${ok ? "set    " : "MISSING"} ${k}`); }
console.log(`GEMINI_MODEL=${process.env.GEMINI_MODEL || "(default google/gemini-3.7-flash)"}`);
process.exit(missing ? 1 : 0);
