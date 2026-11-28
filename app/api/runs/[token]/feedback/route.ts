import { db, applyExtraction } from "../../../../../lib/engine";
import { decide, type InviteState } from "../../../../../lib/policy";
import { PARSER_VERSION, conditions, type Extraction } from "../../../../../lib/classify";
export const runtime = "nodejs";

const INTENTS = ["accept", "request", "decline", "opt_out", "unclear", "auto_reply"] as const;

/** Manager flags a misread reply. Always previews; applies only to open invites and never manufactures an acceptance. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const sb = db();
  const b = await req.json().catch(() => ({}));
  const { data: run } = await sb.from("runs").select("id").eq("token", (await params).token).maybeSingle();
  const { data: ev } = run ? await sb.from("events").select("*").eq("id", String(b.event_id)).eq("run_id", run.id).maybeSingle() : { data: null };
  if (!ev || ev.kind !== "decision") return new Response("decision event not found", { status: 404 });
  if (!INTENTS.includes(b.suggested_intent) || typeof b.quote !== "string" || !b.quote.trim() || typeof b.reviewer !== "string" || !b.reviewer.trim())
    return new Response("quote, reviewer and a valid suggested_intent are required", { status: 400 });
  const amount = b.suggested_amount === "" || b.suggested_amount == null ? null : Number(b.suggested_amount);
  if (amount !== null && (!Number.isSafeInteger(amount) || amount < 0)) return new Response("suggested_amount must be a whole number", { status: 400 });

  const x: Extraction = { intent: b.suggested_intent, amount, conditions: conditions(b.quote), evidence: b.quote.slice(0, 280), source: "manager" };
  const before = ev.state_before as InviteState;
  const was = decide(before, ev.extraction as Extraction);
  const now = decide(before, x);
  const preview = { before: { status: was.patch.status ?? "OPEN", fee: was.patch.agreed_fee ?? null, send: was.send, rule: was.rule }, after: { status: now.patch.status ?? "OPEN", fee: now.patch.agreed_fee ?? null, send: now.send, rule: now.rule } };

  const { data: inv } = await sb.from("invites").select("id, status").eq("id", ev.invite_pk).single();
  let applied = false, note = "Preview only";
  if (b.apply) {
    if (x.intent === "accept") note = "Not applied: a manager label cannot create a creator's acceptance";
    else if (inv!.status !== "OPEN") note = "Not applied: invite already closed and its summary is preserved; feedback recorded separately";
    else { await applyExtraction(inv!.id, x, b.quote, { kind: "feedback" }); applied = true; note = "Applied through the same policy checks"; }
  }
  await sb.from("feedback").insert({ invite_pk: ev.invite_pk, event_id: ev.id, quote: b.quote, suggested_intent: x.intent, suggested_amount: amount, reviewer: b.reviewer.slice(0, 120), parser_version: PARSER_VERSION, preview, applied });
  return Response.json({ ok: true, preview, applied, note });
}
