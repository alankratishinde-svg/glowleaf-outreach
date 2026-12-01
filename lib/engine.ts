import { createHash, randomBytes } from "node:crypto";
import { sql } from "./db";
import nodemailer from "nodemailer";
import { parseWorkbook, type FieldError } from "./workbook";
import { extract, stripReply, PARSER_VERSION, type Extraction } from "./classify";
import { decide, onTimer, reportRow, summarySubject, type Decision, type InviteState, type FinalStatus } from "./policy";
import { creatorEmail, escalationEmail, validationEmail } from "./emails";

const token = () => randomBytes(24).toString("base64url");
const mins = (k: string, d: number) => Number(process.env[k] || d);
export const replyAddress = (alias: string) => `reply-${alias}@${process.env.RESEND_INBOUND_DOMAIN}`;

export type InviteRow = InviteState & {
  id: string; run_id: string; position: number; invite_id: string; name: string; email: string;
  campaign: string; post_deadline: string; manager_email: string; group_key: string; reply_alias: string;
  version: number; agreed_fee: number | null; reason: string | null; rule: string | null;
};
type RunRow = { id: string; token: string; mode: "live" | "sample"; status: string; reminder_at: Date; close_at: Date; created_at: Date };

export type UploadResult =
  | { ok: true; run_id: string; status_url: string; duplicate: boolean; invites: number }
  | { ok: false; errors: FieldError[]; notified: string | null };

export async function createRun(buf: ArrayBuffer, mode: "live" | "sample", baseUrl: string): Promise<UploadResult> {
  const db = sql();
  const parsed = await parseWorkbook(buf);
  const hash = createHash("sha256").update(Buffer.from(buf)).digest("hex");
  if (!parsed.ok) {
    // notify only when exactly one manager is unambiguous; never guess a recipient
    const notified = parsed.managerEmails.length === 1 && mode === "live" ? parsed.managerEmails[0] : null;
    if (notified) {
      const m = validationEmail(parsed.errors);
      await db`insert into messages (kind, audience, to_email, subject, text, idempotency_key)
        values ('validation', 'manager', ${notified}, ${m.subject}, ${m.text}, ${"validation:" + hash}) on conflict do nothing`;
      await dispatch(5);
    }
    return { ok: false, errors: parsed.errors, notified };
  }

  // the same file re-posted within 10 minutes is an accidental retry, not a new campaign
  const [dup] = await db`select id, token from runs where file_hash = ${hash} and mode = ${mode} and created_at > now() - interval '10 minutes' limit 1`;
  if (dup) return { ok: true, run_id: dup.id, status_url: `${baseUrl}/runs/${dup.token}`, duplicate: true, invites: parsed.invitations.length };

  const sample = mode === "sample";
  const reminder = sample ? 2 : mins("REMINDER_MINUTES", 45), close = sample ? 4 : mins("CLOSE_MINUTES", 110);
  const run = await db.begin(async (tx) => {
    const [r] = await tx`insert into runs (token, file_hash, mode, reminder_at, close_at)
      values (${token()}, ${hash}, ${mode}, now() + ${reminder + " minutes"}::interval, now() + ${close + " minutes"}::interval) returning *`;
    for (const i of parsed.invitations) {
      const c = parsed.creators.get(i.creator_id)!;
      const [inv] = await tx`insert into invites (run_id, position, invite_id, creator_id, name, email, niche, standard_fee, max_fee, campaign, deliverables, post_deadline, manager_email, group_key, current_offer, reply_alias)
        values (${r.id}, ${i.position}, ${i.invite_id}, ${c.creator_id}, ${c.name}, ${c.email}, ${c.niche}, ${c.standard_fee}, ${c.max_fee}, ${i.campaign}, ${i.deliverables}, ${i.post_deadline}, ${i.manager_email}, ${i.campaign + "\u0001" + i.manager_email}, ${c.standard_fee}, ${token().slice(0, 16).toLowerCase().replace(/_/g, "x")})
        returning *`;
      const m = outbound("offer", toInvite(inv));
      await tx`insert into messages (run_id, invite_pk, kind, audience, to_email, reply_to, subject, text, idempotency_key)
        values (${r.id}, ${inv.id}, ${m.kind}, ${m.audience}, ${m.to_email}, ${m.reply_to}, ${m.subject}, ${m.text}, ${m.idempotency_key})`;
    }
    return r;
  });
  await dispatch(50);
  return { ok: true, run_id: run.id, status_url: `${baseUrl}/runs/${run.token}`, duplicate: false, invites: parsed.invitations.length };
}

/** postgres returns DATE as a JS Date; keep it as the calendar string. */
function toInvite(r: Record<string, unknown>): InviteRow {
  const d = r.post_deadline instanceof Date ? r.post_deadline.toISOString().slice(0, 10) : String(r.post_deadline);
  return { ...(r as InviteRow), post_deadline: d };
}

function outbound(kind: string, i: InviteRow, extra?: { words: string; terms: string[] }) {
  if (kind === "escalation") {
    const m = escalationEmail({ ...i, creator_email: i.email }, extra!.words, extra!.terms);
    return { kind, audience: "manager", to_email: i.manager_email, reply_to: null, ...m, idempotency_key: `escalation:${i.id}` };
  }
  const m = creatorEmail(kind as Parameters<typeof creatorEmail>[0], i);
  const key = kind === "counter" ? `counter:${i.id}:${i.offer_version}` : `${kind}:${i.id}`;
  return { kind, audience: "creator", to_email: i.email, reply_to: process.env.RESEND_INBOUND_DOMAIN ? replyAddress(i.reply_alias) : null, ...m, idempotency_key: key };
}

const suppressScope = (run: { id: string; mode: string }) => (run.mode === "live" ? "brand" : run.id);

type Made = Decision & { event: object; extra?: { words: string; terms: string[] } };
async function transition(invitePk: string, make: (i: InviteRow) => Made | null) {
  const db = sql();
  for (let attempt = 0; attempt < 4; attempt++) {
    const [row] = await db`select * from invites where id = ${invitePk}`;
    const [run] = await db`select id, mode from runs where id = ${row.run_id}`;
    const i = toInvite(row);
    const d = make(i);
    if (!d) return null;
    const next = { ...i, ...d.patch } as InviteRow;
    const msgs = d.send.map((k) => outbound(k, next, d.extra));
    const [{ ok }] = await db`select apply_transition(${i.id}, ${i.version}, ${db.json(d.patch as never)}, ${db.json(msgs as never)},
      ${db.json({ ...d.event, rule: d.rule } as never)}, ${d.suppress ? suppressScope(run as RunRow) : null}) as ok`;
    if (ok) return d;
  }
  throw new Error(`transition conflict on invite ${invitePk}`);
}

/** Interpret one stored reply. Model or infrastructure failures leave it queued; they never decide for the creator. */
export async function processInbound(inboundId: string) {
  const db = sql();
  const [m] = await db`select * from inbound where id = ${inboundId}`;
  if (!m || m.status !== "received") return;
  try {
    let body: string | null = m.body;
    if (!body && m.email_id) {
      const res = await fetch(`https://api.resend.com/emails/receiving/${m.email_id}`, { signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` } });
      if (!res.ok) throw new Error(`inbound fetch ${res.status}`);
      const j = await res.json();
      body = j.text || String(j.html ?? "").replace(/<[^>]+>/g, " ");
      await db`update inbound set body = ${body} where id = ${m.id}`;
    }
    const [inv] = await db`select i.*, r.mode from invites i join runs r on r.id = i.run_id where i.id = ${m.invite_pk}`;
    const x = await extract(body ?? "", { deliverables: inv.deliverables, currentOffer: inv.current_offer }, inv.mode === "live" && !!process.env.OPENROUTER_API_KEY);
    await applyExtraction(inv.id, x, body ?? "", { inbound_id: m.id });
    await db`update inbound set status = 'processed', error = null where id = ${m.id}`;
  } catch (e) {
    const attempts = m.attempts + 1;
    await db`update inbound set attempts = ${attempts}, error = ${String((e as Error).message ?? e).slice(0, 500)},
      status = ${attempts >= 6 ? "failed" : "received"} where id = ${m.id}`;
  }
}

export async function applyExtraction(invitePk: string, x: Extraction, body: string, meta: object) {
  return transition(invitePk, (i) => {
    const d = decide(i, x);
    if (x.intent === "opt_out") d.suppress = true; // opt-out suppresses even after closure
    return {
      ...d,
      event: { kind: "decision", body: stripReply(body), extraction: { ...x, parser_version: PARSER_VERSION, ...meta } },
      extra: { words: x.evidence || stripReply(body), terms: x.conditions.map((c) => `${c.kind} ("${c.text}")`) },
    };
  });
}

export async function dispatch(limit = 25) {
  const db = sql();
  const claimed = await db`select * from claim_messages(${limit})`;
  for (const m of claimed) {
    const done = (status: string, extra: { provider_id?: string; error?: string | null; next?: Date } = {}) =>
      db`update messages set status = ${status}, locked_until = null, provider_id = coalesce(${extra.provider_id ?? null}, provider_id),
        error = ${extra.error ?? null}, next_attempt_at = coalesce(${extra.next ?? null}, next_attempt_at),
        sent_at = case when ${status} in ('accepted','captured') then now() else sent_at end where id = ${m.id}`;
    const [run] = m.run_id ? await db`select id, mode from runs where id = ${m.run_id}` : [null];
    if (m.audience === "creator") {
      const [inv] = await db`select status from invites where id = ${m.invite_pk}`;
      const [sup] = await db`select 1 from suppressions where email = ${m.to_email} and scope = ${suppressScope(run as RunRow)}`;
      if (sup) { await done("suppressed", { error: "creator opted out" }); continue; }
      if (inv.status !== "OPEN" && m.kind !== "decline_polite") { await done("suppressed", { error: "invite already closed" }); continue; }
    }
    if (run?.mode === "sample") { await done("captured"); continue; }
    if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) { await sendGmail(m, done); continue; }
    try {
      const res = await fetch("https://api.resend.com/emails", {
        signal: AbortSignal.timeout(15_000),
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": encodeURIComponent(m.idempotency_key).slice(0, 256) },
        body: JSON.stringify({ from: process.env.RESEND_FROM_EMAIL, to: [m.to_email], subject: m.subject, text: m.text, ...(m.reply_to ? { reply_to: m.reply_to } : {}) }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(`${res.status} ${j.message ?? ""}`.trim()), { status: res.status });
      await done("accepted", { provider_id: j.id });
    } catch (e) {
      // a 4xx other than 429 (e.g. recipient not allowed) will never succeed on retry: fail now so the manager sees it
      const st = (e as { status?: number }).status ?? 0;
      const permanent = st >= 400 && st < 500 && st !== 429;
      await done(permanent || m.attempts >= 5 ? "failed" : "queued", { error: String((e as Error).message).slice(0, 300), next: new Date(Date.now() + 2 ** m.attempts * 15e3) });
    }
  }
  return claimed.length;
}

/** One worker pass: replies first (so the cutoff never outruns a received reply), then timers, finalise, send. */
export async function tick() {
  const db = sql();
  for (const p of await db`select id from inbound where status = 'received' order by received_at limit 25`) await processInbound(p.id);
  const runs = (await db`select * from runs where status = 'active'`) as unknown as RunRow[];
  for (const run of runs) {
    const now = Date.now();
    const phase = now >= +run.close_at ? "close" : now >= +run.reminder_at ? "reminder" : null;
    if (phase) {
      const open = await db`select i.id from invites i where i.run_id = ${run.id} and i.status = 'OPEN'
        and not (${phase} = 'close' and exists (select 1 from inbound b where b.invite_pk = i.id and b.status = 'received'))`;
      for (const i of open) await transition(i.id, (cur) => { const d = onTimer(cur, phase); return d && { ...d, event: { kind: "timer", body: phase } }; });
    }
    await finalize(run.id);
  }
  return dispatch(50);
}

export async function finalize(runId: string) {
  const db = sql();
  const all = (await db`select * from invites where run_id = ${runId} order by position`).map(toInvite);
  if (!all.length || all.some((i) => i.status === "OPEN")) return false;
  const groups = new Map<string, InviteRow[]>();
  for (const i of all) groups.set(i.group_key, [...(groups.get(i.group_key) ?? []), i]);
  for (const [key, list] of groups) {
    const body = list.map((i) => reportRow(i.invite_id, i.status as FinalStatus, i.agreed_fee)).join("\n");
    // first writer wins; the email always carries the frozen snapshot
    await db`insert into summaries (run_id, group_key, subject, body) values (${runId}, ${key}, ${summarySubject(list[0].invite_id)}, ${body}) on conflict do nothing`;
    await db`insert into messages (run_id, kind, audience, to_email, subject, text, idempotency_key)
      select run_id, 'summary', 'manager', ${list[0].manager_email}, subject, body, ${`summary:${runId}:${key}`} from summaries where run_id = ${runId} and group_key = ${key}
      on conflict do nothing`;
  }
  await db`update runs set status = 'complete' where id = ${runId}`;
  return true;
}

export async function runView(tok: string) {
  const db = sql();
  const [run] = await db`select id, mode, status, reminder_at, close_at, created_at from runs where token = ${tok}`;
  if (!run) return null;
  const [invites, messages, events, summaries, inbound] = await Promise.all([
    db`select * from invites where run_id = ${run.id} order by position`,
    db`select id, invite_pk, kind, audience, to_email, subject, text, status, error, created_at from messages where run_id = ${run.id} order by created_at`,
    db`select id, invite_pk, kind, body, extraction, rule, created_at from events where run_id = ${run.id} order by created_at`,
    db`select subject, body from summaries where run_id = ${run.id}`,
    db`select b.invite_pk, b.status, b.error from inbound b join invites i on i.id = b.invite_pk where i.run_id = ${run.id}`,
  ]);
  return { run: { mode: run.mode, status: run.status, reminder_at: run.reminder_at, close_at: run.close_at, created_at: run.created_at }, invites: invites.map(toInvite), messages, events, summaries, inbound };
}

// shortcut: Gmail SMTP has no idempotency key or delivery webhooks; a crash between send and the status update can resend once. Use Resend with a verified domain when one exists.
let smtp: ReturnType<typeof nodemailer.createTransport> | null = null;
async function sendGmail(m: Record<string, string | number | null>, done: (status: string, extra?: { provider_id?: string; error?: string | null; next?: Date }) => unknown) {
  smtp ??= nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD }, connectionTimeout: 15_000, socketTimeout: 20_000 });
  try {
    const info = await smtp.sendMail({
      from: `Glowleaf <${process.env.GMAIL_USER}>`, to: String(m.to_email), subject: String(m.subject), text: String(m.text),
      ...(m.reply_to ? { replyTo: String(m.reply_to) } : {}), headers: { "X-Glowleaf-Key": encodeURIComponent(String(m.idempotency_key)) },
    });
    await done("accepted", { provider_id: info.messageId });
  } catch (e) {
    const code = (e as { responseCode?: number }).responseCode ?? 0;
    const permanent = code >= 500 && code < 600; // 5xx SMTP replies (bad address, auth) will not succeed on retry
    await done(permanent || Number(m.attempts) >= 5 ? "failed" : "queued", { error: String((e as Error).message).slice(0, 300), next: new Date(Date.now() + 2 ** Number(m.attempts) * 15e3) });
  }
}
