import { subjectFor, escalationSubject, type Outbound } from "./policy";

export type InviteCtx = {
  invite_id: string; name: string; campaign: string; deliverables: string;
  post_deadline: string; current_offer: number | null;
};
const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const brief = (i: InviteCtx) => `Campaign: ${i.campaign}\nDeliverables: ${i.deliverables}\nPosting deadline: ${fmtDate(i.post_deadline)}`;
const sign = "\n\nWarm regards,\nGlowleaf Skincare partnerships";

/** Creator-facing emails. Fees are plain numbers, as the brief requires in email. */
export function creatorEmail(kind: Exclude<Outbound, "escalation">, i: InviteCtx): { subject: string; text: string } {
  const fee = i.current_offer;
  const body: Record<typeof kind, [string, string]> = {
    offer: ["Collaboration offer from Glowleaf", `Hi ${i.name},\n\nWe'd love to work with you on our next campaign.\n\n${brief(i)}\nFee: INR ${fee}\n\nPlease reply to accept this fee for the listed deliverables, or tell us your counter-offer.`],
    counter: [`Updated offer: INR ${fee}`, `Hi ${i.name},\n\nThanks for your reply. We can offer INR ${fee} for the listed deliverables.\n\n${brief(i)}\n\nPlease reply "Yes, agreed to INR ${fee}" to confirm.`],
    max_counter: [`Our best offer: INR ${fee}`, `Hi ${i.name},\n\nThank you for sharing your rate. The most we can offer for this campaign is INR ${fee}.\n\n${brief(i)}\n\nPlease reply to confirm whether you agree to INR ${fee}.`],
    clarification: ["Quick question about our offer", `Hi ${i.name},\n\nThanks for getting back to us. To make sure we read you correctly: do you accept INR ${fee} for the deliverables below? A simple yes, no, or your fee is perfect.\n\n${brief(i)}`],
    reminder: ["Reminder: collaboration offer", `Hi ${i.name},\n\nJust following up on our offer of INR ${fee}.\n\n${brief(i)}\n\nPlease reply to accept or share your counter-offer.`],
    decline_polite: ["Thank you", `Hi ${i.name},\n\nThank you for considering this. Unfortunately we can't go above INR ${fee} for this campaign, so we'll pass this time. We hope to work together in future.`],
  };
  const [label, t] = body[kind];
  return { subject: subjectFor(i.invite_id, label), text: t + sign };
}

export function escalationEmail(i: InviteCtx & { creator_email: string }, words: string, terms: string[]) {
  return {
    subject: escalationSubject(i.invite_id),
    text: `Invitation: ${i.invite_id}\nCreator: ${i.name} <${i.creator_email}>\n\nCreator's words:\n"${words}"\n\nTerms outside the brief: ${terms.join(", ")}\n\nRelevant brief text:\n${brief(i)}\nOffer under discussion: ${i.current_offer ?? "-"}\n\nDecision needed: decide whether to grant these terms and at what fee. Glowleaf has neither granted nor refused them, and no fee is committed for this invitation. This invitation is marked ESCALATED in the outreach summary.`,
  };
}

export function validationEmail(errors: { sheet: string; row: number | null; column: string | null; problem: string; fix: string }[]) {
  return {
    subject: "Creator roster upload rejected: no creator emails sent",
    text: `Your creator roster could not be processed, so no creator was contacted.\n\n${errors.slice(0, 50).map((e) => `- ${e.sheet}${e.row ? ` row ${e.row}` : ""}${e.column ? `, ${e.column}` : ""}: ${e.problem}. Fix: ${e.fix}`).join("\n")}\n\nCorrect the file and upload it again.`,
  };
}
