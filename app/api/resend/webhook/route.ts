import { Webhook } from "svix";
import { db, processInbound } from "../../../../lib/engine";

export const runtime = "nodejs";
export const maxDuration = 60;

const STATUS: Record<string, string> = { "email.delivered": "delivered", "email.bounced": "bounced", "email.failed": "failed" };
const addr = (s: string) => (s.match(/<([^>]+)>/)?.[1] ?? s).trim().toLowerCase();

export async function POST(req: Request) {
  const raw = await req.text();
  type Evt = { type: string; data: { email_id: string; from?: string; to?: string[]; subject?: string } };
  let evt: Evt;
  try {
    evt = new Webhook(process.env.RESEND_WEBHOOK_SECRET!).verify(raw, {
      "svix-id": req.headers.get("svix-id") ?? "", "svix-timestamp": req.headers.get("svix-timestamp") ?? "", "svix-signature": req.headers.get("svix-signature") ?? "",
    }) as unknown as Evt;
  } catch { return new Response("invalid signature", { status: 401 }); }
  const sb = db();
  if (STATUS[evt.type]) {
    // never downgrade a bounce back to delivered
    await sb.from("messages").update({ status: STATUS[evt.type] }).eq("provider_id", evt.data.email_id).in("status", ["accepted", "delivered"]);
    return Response.json({ ok: true });
  }
  if (evt.type !== "email.received") return Response.json({ ok: true, ignored: evt.type });

  const alias = (evt.data.to ?? []).map((t) => addr(t).match(/^reply-([a-z0-9_-]+)@/)?.[1]).find(Boolean);
  const { data: inv } = alias ? await sb.from("invites").select("id, email").eq("reply_alias", alias).maybeSingle() : { data: null };
  const from = addr(evt.data.from ?? "");
  const status = inv && inv.email === from ? "received" : "ignored";
  const { data: row } = await sb.from("inbound").upsert({
    provider_event_id: req.headers.get("svix-id"), email_id: evt.data.email_id, invite_pk: inv?.id ?? null,
    from_email: from, to_email: (evt.data.to ?? []).join(","), subject: evt.data.subject ?? "", status,
    error: status === "ignored" ? (inv ? "sender does not match invited creator" : "unknown reply address") : null,
  }, { onConflict: "provider_event_id", ignoreDuplicates: true }).select("id").maybeSingle();
  if (row && status === "received") await processInbound(row.id);
  return Response.json({ ok: true });
}
