import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { parseWorkbook, type FieldError } from "./workbook";
import { extract, stripReply, PARSER_VERSION, type Extraction } from "./classify";
import { decide, onTimer, reportRow, summarySubject, type Decision, type InviteState, type FinalStatus } from "./policy";
import { creatorEmail, escalationEmail, validationEmail } from "./emails";

export const db = () => createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const token = () => randomBytes(24).toString("base64url");
const mins = (k: string, d: number) => Number(process.env[k] ?? d);
const inboundDomain = () => process.env.RESEND_INBOUND_DOMAIN!;
export const replyAddress = (alias: string) => `reply-${alias}@${inboundDomain()}`;

type InviteRow = InviteState & {
  id: string; run_id: string; position: number; invite_id: string; name: string; email: string;
  campaign: string; post_deadline: string; manager_email: string; group_key: string; reply_alias: string;
  version: number; agreed_fee: number | null; reason: string | null; rule: string | null;
};
type RunRow = { id: string; token: string; mode: "live" | "sample"; status: string; reminder_at: string; close_at: string; created_at: string };

export type UploadResult =
  | { ok: true; run_id: string; status_url: string; duplicate: boolean; invites: number }
  | { ok: false; errors: FieldError[]; notified: string | null };

export async function createRun(buf: ArrayBuffer, mode: "live" | "sample", baseUrl: string): Promise<UploadResult> {
  const sb = db();
  const parsed = await parseWorkbook(buf);
  const hash = createHash("sha256").update(Buffer.from(buf)).digest("hex");
  if (!parsed.ok) {
    // notify only when exactly one manager is unambiguous; never guess a recipient
    const notified = parsed.managerEmails.length === 1 && mode === "live" ? parsed.managerEmails[0] : null;
    if (notified) {
      const m = validationEmail(parsed.errors);
      await sb.from("messages").upsert({ kind: "validation", audience: "manager", to_email: notified, subject: m.subject, text: m.text, idempotency_key: `validation:${hash}` }, { onConflict: "idempotency_key", ignoreDuplicates: true });
      await dispatch(5);
    }
    return { ok: false, errors: parsed.errors, notified };
  }

  // same file re-posted within 10 minutes is treated as an accidental retry, not a new campaign
  const since = new Date(Date.now() - 10 * 60e3).toISOString();
  const { data: dup } = await sb.from("runs").select("id, token").eq("file_hash", hash).eq("mode", mode).gte("created_at", since).limit(1).maybeSingle();
  if (dup) return { ok: true, run_id: dup.id, status_url: `${baseUrl}/runs/${dup.token}`, duplicate: true, invites: parsed.invitations.length };

  const now = Date.now();
  const sample = mode === "sample";
  const run = {
    token: token(), file_hash: hash, mode,
    reminder_at: new Date(now + (sample ? 2 : mins("REMINDER_MINUTES", 45)) * 60e3).toISOString(),
    close_at: new Date(now + (sample ? 4 : mins("CLOSE_MINUTES", 110)) * 60e3).toISOString(),
  };
  const { data: r, error } = await sb.from("runs").insert(run).select().single();
  if (error) throw error;
  try {
    const rows = parsed.invitations.map((i) => {
      const c = parsed.creators.get(i.creator_id)!;
      return {
        run_id: r.id, position: i.position, invite_id: i.invite_id, creator_id: c.creator_id, name: c.name, email: c.email, niche: c.niche,
        standard_fee: c.standard_fee, max_fee: c.max_fee, campaign: i.campaign, deliverables: i.deliverables, post_deadline: i.post_deadline,
        manager_email: i.manager_email, group_key: `${i.campaign}\u0000${i.manager_email}`, current_offer: c.standard_fee, reply_alias: token().slice(0, 16).toLowerCase(),
      };
    });
    const { data: inv, error: e2 } = await sb.from("invites").insert(rows).select();
    if (e2) throw e2;
    const msgs = (inv as InviteRow[]).map((i) => ({ run_id: r.id, invite_pk: i.id, ...outbound("offer", i) }));
    const { error: e3 } = await sb.from("messages").insert(msgs);
    if (e3) throw e3;
  } catch (e) {
    await sb.from("runs").delete().eq("id", r.id);
    throw e;
  }
  await dispatch(50);
  return { ok: true, run_id: r.id, status_url: `${baseUrl}/runs/${r.token}`, duplicate: false, invites: parsed.invitations.length };
}

function outbound(kind: string, i: InviteRow, extra?: { words: string; terms: string[] }) {
  if (kind === "escalation") {
    const m = escalationEmail({ ...i, creator_email: i.email }, extra!.words, extra!.terms);
    return { kind, audience: "manager", to_email: i.manager_email, reply_to: null, ...m, idempotency_key: `escalation:${i.id}` };
  }
  const m = creatorEmail(kind as Parameters<typeof creatorEmail>[0], i);
  const key = kind === "counter" ? `counter:${i.id}:${i.offer_version}` : `${kind}:${i.id}`;
  return { kind, audience: "creator", to_email: i.email, reply_to: replyAddress(i.reply_alias), ...m, idempotency_key: key };
}

const suppressScope = (run: RunRow) => (run.mode === "live" ? "brand" : run.id);

async function transition(inviteId: string, make: (i: InviteRow, run: RunRow) => (Decision & { event: object; extra?: { words: string; terms: string[] } }) | null) {
  const sb = db();
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: i } = await sb.from("invites").select("*").eq("id", inviteId).single();
    const { data: run } = await sb.from("runs").select("*").eq("id", i.run_id).single();
    const d = make(i as InviteRow, run as RunRow);
    if (!d) return null;
    const next = { ...(i as InviteRow), ...d.patch } as InviteRow;
    const msgs = d.send.map((k) => outbound(k, next, d.extra));
    const { data: ok, error } = await sb.rpc("apply_transition", {
      p_invite: i.id, p_version: i.version, p_patch: d.patch, p_messages: msgs,
      p_event: { ...d.event, rule: d.rule }, p_suppress_scope: d.suppress ? suppressScope(run as RunRow) : null,
    });
    if (error) throw error;
    if (ok) return d;
  }
  throw new Error(`transition conflict on invite ${inviteId}`);
}

/** Interpret one stored inbound reply. Model/infra failures leave it queued for retry; they never decide for the creator. */
export async function processInbound(inboundId: string) {
  const sb = db();
  const { data: m } = await sb.from("inbound").select("*").eq("id", inboundId).single();
  if (!m || m.status !== "received") return;
  try {
    let body: string | null = m.body;
    if (!body && m.email_id) {
      const res = await fetch(`https://api.resend.com/emails/receiving/${m.email_id}`, { headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` } });
      if (!res.ok) throw new Error(`inbound fetch ${res.status}`);
      const j = await res.json();
      body = j.text || String(j.html ?? "").replace(/<[^>]+>/g, " ");
      await sb.from("inbound").update({ body }).eq("id", m.id);
    }
    const { data: inv } = await sb.from("invites").select("*").eq("id", m.invite_pk).single();
    const { data: run } = await sb.from("runs").select("mode").eq("id", inv.run_id).single();
    const x = await extract(body ?? "", { deliverables: inv.deliverables, currentOffer: inv.current_offer }, run!.mode === "live" && !!process.env.GEMINI_API_KEY);
    await applyExtraction(inv.id, x, body ?? "", { kind: "inbound", inbound_id: m.id });
    await sb.from("inbound").update({ status: "processed", error: null }).eq("id", m.id);
  } catch (e) {
    const attempts = m.attempts + 1;
    await sb.from("inbound").update({ attempts, error: String((e as Error).message ?? e).slice(0, 500), status: attempts >= 6 ? "failed" : "received" }).eq("id", m.id);
  }
}

export async function applyExtraction(invitePk: string, x: Extraction, body: string, meta: object) {
  return transition(invitePk, (i) => {
    const d = decide(i, x);
    if (x.intent === "opt_out") d.suppress = true; // opt-out suppresses even after closure
    return { ...d, event: { kind: "decision", body: stripReply(body), extraction: { ...x, parser_version: PARSER_VERSION, ...meta } }, extra: { words: x.evidence || stripReply(body), terms: x.conditions.map((c) => `${c.kind} ("${c.text}")`) } };
  });
}

export async function dispatch(limit = 25) {
  const sb = db();
  const { data: claimed } = await sb.rpc("claim_messages", { p_limit: limit });
  for (const m of claimed ?? []) {
    const done = (patch: object) => sb.from("messages").update({ locked_until: null, ...patch }).eq("id", m.id);
    if (m.audience === "creator") {
      const { data: inv } = await sb.from("invites").select("status, email").eq("id", m.invite_pk).single();
      const { data: run } = await sb.from("runs").select("id, mode").eq("id", m.run_id).single();
      const { data: sup } = await sb.from("suppressions").select("email").eq("email", m.to_email).in("scope", [suppressScope(run as RunRow)]).maybeSingle();
      if (sup) { await done({ status: "suppressed", error: "creator opted out" }); continue; }
      if (inv!.status !== "OPEN" && m.kind !== "decline_polite") { await done({ status: "suppressed", error: "invite already closed" }); continue; }
      if (run!.mode === "sample") { await done({ status: "captured", sent_at: new Date().toISOString() }); continue; }
    } else if (m.run_id) {
      const { data: run } = await sb.from("runs").select("mode").eq("id", m.run_id).single();
      if (run!.mode === "sample") { await done({ status: "captured", sent_at: new Date().toISOString() }); continue; }
    }
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": m.idempotency_key },
        body: JSON.stringify({ from: process.env.RESEND_FROM_EMAIL, to: [m.to_email], subject: m.subject, text: m.text, ...(m.reply_to ? { reply_to: m.reply_to } : {}) }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`${res.status} ${j.message ?? ""}`);
      await done({ status: "accepted", provider_id: j.id, sent_at: new Date().toISOString(), error: null });
    } catch (e) {
      const fail = m.attempts >= 5;
      await done({ status: fail ? "failed" : "queued", error: String((e as Error).message).slice(0, 300), next_attempt_at: new Date(Date.now() + 2 ** m.attempts * 15e3).toISOString() });
    }
  }
  return claimed?.length ?? 0;
}

/** One worker pass: replies first (so cutoff never outruns a received reply), then timers, finalise, send. */
export async function tick() {
  const sb = db();
  const { data: pending } = await sb.from("inbound").select("id").eq("status", "received").limit(25);
  for (const p of pending ?? []) await processInbound(p.id);

  const { data: runs } = await sb.from("runs").select("*").eq("status", "active");
  const now = Date.now();
  for (const run of (runs ?? []) as RunRow[]) {
    const { data: inv } = await sb.from("invites").select("*").eq("run_id", run.id).eq("status", "OPEN");
    for (const i of (inv ?? []) as InviteRow[]) {
      const phase = now >= Date.parse(run.close_at) ? "close" : now >= Date.parse(run.reminder_at) ? "reminder" : null;
      if (!phase) continue;
      if (phase === "close") {
        const { count } = await sb.from("inbound").select("id", { count: "exact", head: true }).eq("invite_pk", i.id).eq("status", "received");
        if (count) continue; // a reply received before cutoff is still being read
      }
      await transition(i.id, (cur) => { const d = onTimer(cur, phase); return d && { ...d, event: { kind: "timer", body: phase } }; });
    }
    await finalize(run);
  }
  return dispatch(50);
}

export async function finalize(run: RunRow) {
  const sb = db();
  const { data: inv } = await sb.from("invites").select("*").eq("run_id", run.id).order("position");
  const all = (inv ?? []) as InviteRow[];
  if (!all.length || all.some((i) => i.status === "OPEN")) return false;
  const groups = new Map<string, InviteRow[]>();
  for (const i of all) groups.set(i.group_key, [...(groups.get(i.group_key) ?? []), i]);
  for (const [key, list] of groups) {
    const subject = summarySubject(list[0].invite_id);
    const body = list.map((i) => reportRow(i.invite_id, i.status as FinalStatus, i.agreed_fee)).join("\n");
    const { error } = await sb.from("summaries").insert({ run_id: run.id, group_key: key, subject, body });
    if (error && error.code !== "23505") throw error;
    const { data: snap } = await sb.from("summaries").select("*").eq("run_id", run.id).eq("group_key", key).single();
    await sb.from("messages").upsert({ run_id: run.id, kind: "summary", audience: "manager", to_email: list[0].manager_email, subject: snap.subject, text: snap.body, idempotency_key: `summary:${run.id}:${key}` }, { onConflict: "idempotency_key", ignoreDuplicates: true });
  }
  await sb.from("runs").update({ status: "complete" }).eq("id", run.id);
  return true;
}

export async function runView(tok: string) {
  const sb = db();
  const { data: run } = await sb.from("runs").select("*").eq("token", tok).maybeSingle();
  if (!run) return null;
  const [inv, msgs, evs, sums, inb] = await Promise.all([
    sb.from("invites").select("*").eq("run_id", run.id).order("position"),
    sb.from("messages").select("id, invite_pk, kind, audience, to_email, subject, text, status, error, created_at, sent_at").eq("run_id", run.id).order("created_at"),
    sb.from("events").select("id, invite_pk, kind, body, extraction, rule, created_at").eq("run_id", run.id).order("created_at"),
    sb.from("summaries").select("*").eq("run_id", run.id),
    sb.from("inbound").select("id, invite_pk, status, error, attempts, received_at").in("invite_pk", [...new Set(((await sb.from("invites").select("id").eq("run_id", run.id)).data ?? []).map((x) => x.id))]),
  ]);
  return { run: { id: run.id, mode: run.mode, status: run.status, reminder_at: run.reminder_at, close_at: run.close_at, created_at: run.created_at }, invites: inv.data ?? [], messages: msgs.data ?? [], events: evs.data ?? [], summaries: sums.data ?? [], inbound: inb.data ?? [] };
}
