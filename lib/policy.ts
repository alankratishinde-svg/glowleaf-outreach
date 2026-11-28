import type { Extraction } from "./classify";

export const FINAL = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"] as const;
export type FinalStatus = (typeof FINAL)[number];
export type Stage = "awaiting_reply" | "awaiting_agreement" | "awaiting_clarification";

export type InviteState = {
  status: "OPEN" | FinalStatus;
  stage: Stage;
  standard_fee: number;
  max_fee: number;
  current_offer: number | null;
  offer_version: number;
  max_counter_sent: boolean;
  clarification_sent: boolean;
  reminder_sent: boolean;
  replied: boolean;
  deliverables: string;
};
export type Outbound = "offer" | "counter" | "max_counter" | "clarification" | "decline_polite" | "escalation" | "reminder";
export type Decision = {
  patch: Partial<InviteState> & { agreed_fee?: number | null; reason?: string };
  send: Outbound[];
  rule: string;
  suppress?: boolean;
};

/** A condition is covered only when the brief names that same term; organic wording never implies paid-ad rights. */
export function briefCovers(kind: string, deliverables: string) {
  const d = deliverables.toLowerCase();
  if (kind === "paid_ads") return /\b(paid[- ]?ad|ad usage|usage rights|whitelist)/.test(d) && !/\b(no paid|organic only|organic[- ]?only)\b/.test(d);
  if (kind === "exclusivity") return /exclusiv/.test(d) && !/no exclusiv/.test(d);
  return false; // tax, currency, deliverable changes and other terms always need the manager
}

const confirm = (fee: number, rule: string): Decision => ({
  patch: { replied: true, status: "CONFIRMED", agreed_fee: fee, current_offer: fee }, send: [], rule,
});

export function decide(s: InviteState, x: Extraction): Decision {
  if (s.status !== "OPEN") return { patch: {}, send: [], rule: "Invite already closed; reply recorded only" };
  if (x.intent === "auto_reply") return { patch: {}, send: [], rule: "Automatic reply ignored as deal evidence" };
  const replied = { replied: true };
  if (x.intent === "opt_out")
    return { patch: { ...replied, status: "DECLINED", reason: "creator asked not to be contacted" }, send: [], suppress: true, rule: "Opt-out: decline and suppress all further creator email" };
  if (x.intent === "decline")
    return { patch: { ...replied, status: "DECLINED", reason: "creator declined" }, send: [], rule: "Explicit no recorded as DECLINED" };

  const open = x.conditions.filter((c) => !briefCovers(c.kind, s.deliverables));
  if (open.length)
    return { patch: { ...replied, status: "ESCALATED", reason: `needs manager: ${open.map((c) => c.kind).join(", ")}` }, send: ["escalation"], rule: "Material term outside the brief: escalate, neither grant nor refuse" };

  const A = x.amount;
  if (x.intent === "accept") {
    if (A === null) {
      if (s.current_offer === null) return unclear(s);
      return confirm(s.current_offer, `Clear yes bound to the single outstanding offer of ${s.current_offer}`);
    }
    if (A <= s.max_fee)
      return confirm(A, A === s.current_offer ? `Clear yes to the outstanding offer of ${A}` : `Explicit commitment at ${A}, within the approved ceiling`);
    return request(s, A);
  }
  if (x.intent === "request" && A !== null) return request(s, A);
  return unclear(s);
}

function request(s: InviteState, A: number): Decision {
  const replied = { replied: true };
  if (A <= s.max_fee)
    return { patch: { ...replied, stage: "awaiting_agreement", current_offer: A, offer_version: s.offer_version + 1 }, send: ["counter"], rule: `Price enquiry at ${A} is within the ceiling: offer ${A} and ask for assent` };
  if (!s.max_counter_sent)
    return { patch: { ...replied, stage: "awaiting_agreement", current_offer: s.max_fee, offer_version: s.offer_version + 1, max_counter_sent: true }, send: ["max_counter"], rule: `Ask of ${A} is above the ceiling: counter once at the maximum ${s.max_fee}` };
  return { patch: { ...replied, status: "DECLINED", reason: `insisted on ${A} after maximum counter` }, send: ["decline_polite"], rule: "Still above the ceiling after the one maximum counter: decline politely" };
}

function unclear(s: InviteState): Decision {
  if (!s.clarification_sent)
    return { patch: { replied: true, stage: "awaiting_clarification", clarification_sent: true }, send: ["clarification"], rule: "Unclear reply: ask one targeted clarification" };
  return { patch: { replied: true, status: "DECLINED", reason: "still unclear after clarification" }, send: [], rule: "Still unclear after the one clarification: close DECLINED" };
}

/** Timer decisions. `phase` is which deadline has passed. */
export function onTimer(s: InviteState, phase: "reminder" | "close"): Decision | null {
  if (s.status !== "OPEN") return null;
  if (phase === "reminder") return !s.replied && !s.reminder_sent ? { patch: { reminder_sent: true }, send: ["reminder"], rule: "Silence: one reminder" } : null;
  return s.replied
    ? { patch: { status: "DECLINED", reason: "agreement outstanding at cutoff" }, send: [], rule: "Cutoff reached with an offer or clarification outstanding" }
    : { patch: { status: "NO_RESPONSE", reason: "no reply by cutoff" }, send: [], rule: "Never replied: NO_RESPONSE, contact stops" };
}

export function reportRow(inviteId: string, status: FinalStatus, fee: number | null) {
  return `${inviteId} | ${status} | ${status === "CONFIRMED" ? String(fee) : "-"}`;
}
export const summarySubject = (firstInviteId: string) => `[${firstInviteId}] Creator outreach summary`;
export const escalationSubject = (inviteId: string) => `[${inviteId}] ESCALATION [${inviteId}]`;
export const subjectFor = (inviteId: string, label: string) => `[${inviteId}] ${label}`;
