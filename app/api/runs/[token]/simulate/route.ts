import { randomUUID } from "node:crypto";
import { sql } from "../../../../../lib/db";
import { processInbound, tick } from "../../../../../lib/engine";
export const runtime = "nodejs";
export const maxDuration = 60;

/** Sample runs only: inject a creator reply or move the clock forward. Live runs refuse. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const db = sql();
  const [run] = await db`select id, mode from runs where token = ${(await params).token}`;
  if (!run || run.mode !== "sample") return new Response("simulation is only available on sample runs", { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (b.action === "advance") {
    if (b.to === "close") await db`update runs set reminder_at = least(reminder_at, now()), close_at = now() where id = ${run.id}`;
    else await db`update runs set reminder_at = now() where id = ${run.id}`;
    await tick();
    return Response.json({ ok: true });
  }
  const [inv] = await db`select id, email from invites where run_id = ${run.id} and invite_id = ${String(b.invite_id)}`;
  if (!inv || typeof b.text !== "string" || !b.text.trim()) return new Response("invite_id and text required", { status: 400 });
  const [row] = await db`insert into inbound (provider_event_id, invite_pk, from_email, body, status)
    values (${"sim:" + randomUUID()}, ${inv.id}, ${inv.email}, ${b.text.slice(0, 5000)}, 'received') returning id`;
  await processInbound(row.id);
  await tick();
  return Response.json({ ok: true });
}
