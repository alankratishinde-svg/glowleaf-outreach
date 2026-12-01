import { describe, it, expect } from "vitest";
import { ruleExtract, stripReply } from "../lib/classify";
import { decide, onTimer, reportRow, summarySubject, escalationSubject, type InviteState } from "../lib/policy";

const fresh = (o: Partial<InviteState> = {}): InviteState => ({ status: "OPEN", stage: "awaiting_reply", standard_fee: 10000, max_fee: 14000, current_offer: 10000, offer_version: 1, max_counter_sent: false, clarification_sent: false, reminder_sent: false, replied: false, deliverables: "1 organic Reel and 2 Stories", ...o });

/** Replays replies through rules + policy, applying patches like the engine does. */
function play(replies: (string | "TIMER_REMINDER" | "TIMER_CLOSE")[], s = fresh()) {
  const sent: string[] = [];
  let fee: number | null = null;
  for (const r of replies) {
    const d = r === "TIMER_REMINDER" ? onTimer(s, "reminder") : r === "TIMER_CLOSE" ? onTimer(s, "close") : decide(s, ruleExtract(r).x);
    if (!d) continue;
    Object.assign(s, d.patch);
    if (d.patch.agreed_fee !== undefined) fee = d.patch.agreed_fee ?? null;
    sent.push(...d.send);
  }
  return { status: s.status, fee, sent, s };
}

// Expected outcomes frozen from the brief's fixed acceptance case, computed by hand.
const CASE: [string, string[], string, number | null, string[]][] = [
  ["INV-101", ["Yes, your offer works for the listed deliverables."], "CONFIRMED", 10000, []],
  ["INV-102", ["Could you do 12k?", "Yes, agreed to ₹12,000."], "CONFIRMED", 12000, ["counter"]],
  ["INV-103", ["I charge 18k.", "I can come down to 16k, final."], "DECLINED", null, ["max_counter", "decline_polite"]],
  ["INV-104", ["₹12,000 works if you include paid-ad usage. Is that included?"], "ESCALATED", null, ["escalation"]],
  ["INV-105", ["TIMER_REMINDER", "TIMER_CLOSE"], "NO_RESPONSE", null, ["reminder"]],
  ["INV-106", ["Maybe, depends.", "TIMER_REMINDER", "Still not sure."], "DECLINED", null, ["clarification"]],
  ["INV-107", ["My usual rate is 18k.", "Yes, I agree to your ₹14,000 offer."], "CONFIRMED", 14000, ["max_counter"]],
  ["INV-108", ["Please stop emailing me.", "TIMER_REMINDER"], "DECLINED", null, []],
];

describe("fixed acceptance case", () => {
  it.each(CASE)("%s", (_id, replies, status, fee, sent) => {
    const r = play(replies);
    expect(r.status).toBe(status);
    expect(r.fee).toBe(fee);
    expect(r.sent).toEqual(sent);
  });
  it("INV-102 has no committed fee before the second message", () => expect(play(["Could you do 12k?"]).status).toBe("OPEN"));
  it("summary rows and subject", () => {
    const rows = CASE.map(([id, replies]) => { const r = play(replies); return reportRow(id, r.status as never, r.fee); });
    expect(rows.join("\n")).toBe("INV-101 | CONFIRMED | 10000\nINV-102 | CONFIRMED | 12000\nINV-103 | DECLINED | -\nINV-104 | ESCALATED | -\nINV-105 | NO_RESPONSE | -\nINV-106 | DECLINED | -\nINV-107 | CONFIRMED | 14000\nINV-108 | DECLINED | -");
    expect(summarySubject("INV-101")).toBe("[INV-101] Creator outreach summary");
    expect(escalationSubject("INV-004")).toBe("[INV-004] ESCALATION [INV-004]");
  });
});

describe("boundaries and edge cases", () => {
  it("exact cap accepted, one rupee above countered", () => {
    expect(play(["I confirm the listed deliverables at ₹14,000"]).fee).toBe(14000);
    expect(play(["I confirm the listed deliverables at ₹14,001"]).sent).toEqual(["max_counter"]);
  });
  it("standard equals max", () => expect(play(["I charge 12k."], fresh({ max_fee: 10000 })).sent).toEqual(["max_counter"]));
  it("compound exclusivity escalates with no spend", () => { const r = play(["I agree to 12k if you grant exclusivity."]); expect([r.status, r.fee]).toEqual(["ESCALATED", null]); });
  it("exclusivity covered by brief does not escalate but organic never implies paid ads", () => {
    expect(play(["I agree to 12k with exclusivity."], fresh({ deliverables: "1 Reel, 30-day category exclusivity" })).status).toBe("CONFIRMED");
    expect(play(["Yes if paid ads are included"], fresh({ deliverables: "organic Reel only" })).status).toBe("ESCALATED");
  });
  it("GST, foreign currency and alternatives escalate", () => {
    for (const t of ["₹12k plus GST works", "I can do $200", "14k for ads, 12k organic"]) expect(play([t]).status).toBe("ESCALATED");
  });
  it("another brand's offer is not the ask", () => expect(ruleExtract("Another brand offered 20k. I'd do 13k.").x.amount).toBe(13000));
  it("negotiation without a number asks to clarify", () => expect(play(["Open to negotiating"]).sent).toEqual(["clarification"]));
  it("counter below cap is offered, not accepted", () => { const r = play(["Could you do 11000?"]); expect([r.status, r.s.current_offer]).toEqual(["OPEN", 11000]); });
  it("max counter spent only once", () => expect(play(["I charge 18k.", "I charge 18k."]).sent).toEqual(["max_counter", "decline_polite"]));
  it("responsive creator without assent closes DECLINED at cutoff", () => { const r = play(["Could you do 12k?", "TIMER_REMINDER", "TIMER_CLOSE"]); expect([r.status, r.sent]).toEqual(["DECLINED", ["counter"]]); });
  it("quoted history is ignored", () => expect(stripReply("Yes agreed\n\nOn Mon, Glowleaf wrote:\n> Fee: INR 99999")).toBe("Yes agreed"));
  it("auto replies are not evidence", () => expect(play(["Out of office until Monday"]).status).toBe("OPEN"));
});

describe("invariants over generated cases", () => {
  it("only CONFIRMED carries a fee, always within cap", () => {
    const pool = ["Yes", "I charge 20k.", "Could you do 12k?", "Maybe", "No thanks", "Stop emailing me", "I agree to 13k", "TIMER_REMINDER", "TIMER_CLOSE", "Yes, agreed to ₹12,000."];
    for (let seed = 1; seed < 400; seed++) {
      let x = seed; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
      const max = 10000 + Math.floor(rnd() * 8) * 1000;
      const r = play([...Array(4)].map(() => pool[Math.floor(rnd() * pool.length)]).concat("TIMER_CLOSE"), fresh({ max_fee: max }));
      expect(r.status).not.toBe("OPEN");
      if (r.status === "CONFIRMED") expect(r.fee! <= max).toBe(true); else expect(r.fee).toBeNull();
    }
  });
});

describe("live regressions", () => {
  it("signature with a phone number is not a fee", () => {
    const r = ruleExtract("Yes\n\n\nKinds Regards,\nAlankrati Shinde\n*Contact : 7067516881*").x;
    expect([r.intent, r.amount]).toEqual(["accept", null]);
    expect(play(["Could you do 12k?", "Yes\n\nRegards,\nA\n9876543210"]).fee).toBe(12000);
  });
});

describe("review regression: creator names a fee above the ceiling", () => {
  const ask17 = "Yes, the date works for me. Could you do ₹17,000 for the Reel and Stories?";
  const again17 = "My fee for this campaign is ₹17,000.";
  it("first message is a fee request, not unclear: one ₹14,000 counter", () => {
    expect(ruleExtract(ask17).x).toMatchObject({ intent: "request", amount: 17000 });
    const r = play([ask17]);
    expect([r.status, r.s.current_offer, r.sent]).toEqual(["OPEN", 14000, ["max_counter"]]);
  });
  it("then acceptance confirms ₹14,000", () => {
    const r = play([ask17, "Yes, I agree to ₹14,000."]);
    expect([r.status, r.fee, r.sent]).toEqual(["CONFIRMED", 14000, ["max_counter"]]);
  });
  it("then insisting on ₹17,000 declines politely", () => {
    expect(ruleExtract(again17).x).toMatchObject({ intent: "request", amount: 17000 });
    const r = play([ask17, again17]);
    expect([r.status, r.fee, r.sent]).toEqual(["DECLINED", null, ["max_counter", "decline_polite"]]);
  });
});

describe("live regression: Gmail reply with wrapped quote header", () => {
  const reply = "I want more price\n\nOn Tue, 1 Dec 2026 at 12:20, Glowleaf <alankrati_shinde@pg27.mesaschool.co>\nwrote:\n\n> Hi, Fee: INR 10000";
  it("drops the quoted header and never reads the year as a fee", () => {
    expect(stripReply(reply)).toBe("I want more price");
    const r = ruleExtract(reply).x;
    expect([r.intent, r.amount]).toEqual(["unclear", null]);
    expect(play([reply]).sent).toEqual(["clarification"]);
  });
  it("a bare year is not a fee, but a rupee amount is", () => {
    expect(ruleExtract("Posting by 2026 works, could you do ₹2,500?").x.amount).toBe(2500);
  });
});
