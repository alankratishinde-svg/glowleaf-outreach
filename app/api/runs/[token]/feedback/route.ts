import { applyExtraction } from "../../../../../lib/engine";
import { sql } from "../../../../../lib/db";
import { decide, type InviteState } from "../../../../../lib/policy";
import { PARSER_VERSION, conditions, type Extraction } from "../../../../../lib/classify";
export const runtime = "nodejs";

const INTENTS = ["accept", "request", "decline", "opt_out", "unclear", "auto_reply"] as const;

/** Manager flags a misread reply. Always previews; applies only to open invites and never manufactures an acceptance. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const db = sql();
  const b = await req.json().catch(() => ({}));
  const [run] = await db`select id from runs where token = ${(await params).token}`;
  const uuid = /^[0-9a-f-]{36}$/i.test(String(b.event_id));
  const [ev] = run && uuid ? await db`select * from events where id = ${b.event_id} and run_id = ${run.id}` : [];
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

  const [inv] = await db`select id, status from invites where id = ${ev.invite_pk}`;
  let applied = false, note = "Preview only";
  if (b.apply) {
    if (x.intent === "accept") note = "Not applied: a manager label cannot create a creator's acceptance";
    else if (inv!.status !== "OPEN") note = "Not applied: invite already closed and its summary is preserved; feedback recorded separately";
    else { await applyExtraction(inv!.id, x, b.quote, { kind: "feedback" }); applied = true; note = "Applied through the same policy checks"; }
  }
  await db`insert into feedback (invite_pk, event_id, quote, suggested_intent, suggested_amount, reviewer, parser_version, preview, applied)
    values (${ev.invite_pk}, ${ev.id}, ${b.quote}, ${x.intent}, ${amount}, ${b.reviewer.slice(0, 120)}, ${PARSER_VERSION}, ${db.json(preview as never)}, ${applied})`;
  return Response.json({ ok: true, preview, applied, note });
}
