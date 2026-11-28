import { randomUUID } from "node:crypto";
import { db, processInbound, tick } from "../../../../../lib/engine";
export const runtime = "nodejs";

/** Sample runs only: inject a creator reply or advance the clock. Live runs refuse. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const sb = db();
  const { data: run } = await sb.from("runs").select("id, mode").eq("token", (await params).token).maybeSingle();
  if (!run || run.mode !== "sample") return new Response("simulation is only available on sample runs", { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (b.action === "advance") {
    await sb.from("runs").update({ [b.to === "close" ? "close_at" : "reminder_at"]: new Date().toISOString(), ...(b.to === "close" ? { reminder_at: new Date().toISOString() } : {}) }).eq("id", run.id);
    await tick();
    return Response.json({ ok: true });
  }
  const { data: inv } = await sb.from("invites").select("id, email").eq("run_id", run.id).eq("invite_id", String(b.invite_id)).maybeSingle();
  if (!inv || typeof b.text !== "string" || !b.text.trim()) return new Response("invite_id and text required", { status: 400 });
  const { data: row } = await sb.from("inbound").insert({ provider_event_id: `sim:${randomUUID()}`, invite_pk: inv.id, from_email: inv.email, body: b.text.slice(0, 5000), status: "received" }).select("id").single();
  await processInbound(row!.id);
  await tick();
  return Response.json({ ok: true });
}
