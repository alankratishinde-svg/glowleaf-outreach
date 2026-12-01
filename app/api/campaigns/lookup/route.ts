import { sql } from "../../../../lib/db";
import { dispatch } from "../../../../lib/engine";
import { isEmail } from "../../../../lib/workbook";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Emails a manager the links to their live campaigns. The response never reveals whether any exist. */
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const email = String(b.email ?? "").trim().toLowerCase();
  if (!isEmail(email)) return Response.json({ ok: false, error: "Enter a full email address, like manager@brand.com" }, { status: 400 });
  const db = sql();
  const runs = await db`select r.token, r.created_at, r.status, min(i.campaign) as campaign, count(*)::int as invites,
      count(*) filter (where i.status = 'CONFIRMED')::int as confirmed
    from runs r join invites i on i.run_id = r.id
    where r.mode = 'live' and i.manager_email = ${email}
    group by r.id order by r.created_at desc limit 50`;
  if (runs.length) {
    const base = process.env.APP_BASE_URL || new URL(req.url).origin;
    const lines = runs.map((r) => `${new Date(r.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}  ${r.campaign}  (${r.invites} invitations, ${r.confirmed} confirmed, ${r.status === "complete" ? "complete" : "in progress"})\n${base}/runs/${r.token}`);
    // one lookup email per address per 10 minutes
    const slot = Math.floor(Date.now() / 600_000);
    await db`insert into messages (kind, audience, to_email, subject, text, idempotency_key)
      values ('lookup', 'manager', ${email}, 'Your Glowleaf campaigns', ${`Here are the campaigns where you are the manager, newest first:\n\n${lines.join("\n\n")}\n\nThese links are private. Anyone with a link can view that campaign.`}, ${`lookup:${email}:${slot}`})
      on conflict do nothing`;
    await dispatch(5);
  }
  return Response.json({ ok: true });
}
