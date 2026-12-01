import { Webhook } from "svix";
import { sql } from "../../../../lib/db";
import { processInbound, tick } from "../../../../lib/engine";

export const runtime = "nodejs";
export const maxDuration = 60;

type Evt = { type: string; data: { email_id: string; from?: string; to?: string[]; subject?: string } };
const STATUS: Record<string, string> = { "email.delivered": "delivered", "email.bounced": "bounced", "email.failed": "failed" };
const addr = (s: string) => (s.match(/<([^>]+)>/)?.[1] ?? s).trim().toLowerCase();

export async function POST(req: Request) {
  const raw = await req.text();
  let evt: Evt;
  try {
    // svix 2.x verify() throws on a bad signature and returns nothing, so parse the verified body ourselves
    new Webhook(process.env.RESEND_WEBHOOK_SECRET!).verify(raw, {
      "svix-id": req.headers.get("svix-id") ?? "", "svix-timestamp": req.headers.get("svix-timestamp") ?? "", "svix-signature": req.headers.get("svix-signature") ?? "",
    });
    evt = JSON.parse(raw) as Evt;
  } catch { return new Response("invalid signature", { status: 401 }); }
  const db = sql();
  if (STATUS[evt.type]) {
    // a bounce is never downgraded back to delivered
    await db`update messages set status = ${STATUS[evt.type]} where provider_id = ${evt.data.email_id} and status in ('accepted','delivered')`;
    return Response.json({ ok: true });
  }
  if (evt.type !== "email.received") return Response.json({ ok: true, ignored: evt.type });

  const alias = (evt.data.to ?? []).map((t) => addr(t).match(/^reply-([a-z0-9_-]+)@/)?.[1]).find(Boolean);
  const [inv] = alias ? await db`select id, email from invites where reply_alias = ${alias}` : [];
  const from = addr(evt.data.from ?? "");
  const status = inv && inv.email === from ? "received" : "ignored";
  const error = status === "ignored" ? (inv ? "sender does not match invited creator" : "unknown reply address") : null;
  const [row] = await db`insert into inbound (provider_event_id, email_id, invite_pk, from_email, to_email, subject, status, error)
    values (${req.headers.get("svix-id")}, ${evt.data.email_id}, ${inv?.id ?? null}, ${from}, ${(evt.data.to ?? []).join(",")}, ${evt.data.subject ?? ""}, ${status}, ${error})
    on conflict do nothing returning id`;
  // answer now and send the summary if this reply settled the last invite, instead of waiting for the scheduler
  if (row && status === "received") { await processInbound(row.id); await tick(); }
  return Response.json({ ok: true });
}
