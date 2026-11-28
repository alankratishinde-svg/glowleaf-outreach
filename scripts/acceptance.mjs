// End-to-end acceptance case through the public interface (sample mode, captured mail).
// Usage: node scripts/acceptance.mjs https://glowleaf-outreach-one.vercel.app
import fs from "node:fs";
import { workbook, sampleCreators, sampleInvites } from "./fixtures.mjs";
const base = process.argv[2] ?? "http://localhost:3000";
// unique fees per run so the duplicate-upload guard never returns an old run
const bump = Date.now() % 997;
const xlsx = await workbook(sampleCreators.map((c) => [...c.slice(0, 4), 10000, 14000]), sampleInvites.map((i) => [i[0], i[1], i[2], `${i[3]} (run ${bump})`, i[4], i[5]]));
const form = new FormData(); form.set("file", new Blob([xlsx]), "acceptance.xlsx"); form.set("mode", "sample");
const up = await (await fetch(`${base}/api/campaigns`, { method: "POST", body: form })).json();
if (!up.ok) { console.error(up); process.exit(1); }
const tok = new URL(up.status_url).pathname.split("/").pop();
const sim = (body) => fetch(`${base}/api/runs/${tok}/simulate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => { if (!r.ok) throw new Error(r.status); });
const reply = (invite_id, text) => sim({ invite_id, text });
await reply("INV-101", "Yes, your offer works for the listed deliverables.");
await reply("INV-102", "Could you do 12k?");
const mid = await (await fetch(`${base}/api/runs/${tok}`)).json();
const pending102 = mid.invites.find((i) => i.invite_id === "INV-102");
await reply("INV-102", "Yes, agreed to ₹12,000.");
await reply("INV-103", "I charge 18k."); await reply("INV-103", "I can come down to 16k, final.");
await reply("INV-104", "₹12,000 works if you include paid-ad usage. Is that included?");
await reply("INV-106", "Maybe, depends.");
await reply("INV-107", "My usual rate is 18k."); await reply("INV-107", "Yes, I agree to your ₹14,000 offer.");
await reply("INV-108", "Please stop emailing me.");
await sim({ action: "advance", to: "reminder" });
await reply("INV-106", "Still not sure.");
await sim({ action: "advance", to: "close" });
// concurrent replays must not change anything
await Promise.all([sim({ action: "advance", to: "close" }), sim({ action: "advance", to: "close" })]);
const v = await (await fetch(`${base}/api/runs/${tok}`)).json();
const expect = "INV-101 | CONFIRMED | 10000\nINV-102 | CONFIRMED | 12000\nINV-103 | DECLINED | -\nINV-104 | ESCALATED | -\nINV-105 | NO_RESPONSE | -\nINV-106 | DECLINED | -\nINV-107 | CONFIRMED | 14000\nINV-108 | DECLINED | -";
const mgr = v.messages.filter((m) => m.audience === "manager");
const checks = {
  "INV-102 uncommitted before assent": pending102.status === "OPEN" && pending102.agreed_fee === null,
  "summary subject": v.summaries[0]?.subject === "[INV-101] Creator outreach summary",
  "summary body exact": v.summaries[0]?.body === expect,
  "one summary email": mgr.filter((m) => m.kind === "summary").length === 1,
  "one escalation [INV-104]": mgr.filter((m) => m.subject === "[INV-104] ESCALATION [INV-104]").length === 1 && mgr.length === 2,
  "committed 36000": v.invites.reduce((a, i) => a + (i.status === "CONFIRMED" ? i.agreed_fee : 0), 0) === 36000,
  "INV-105 exactly one reminder": v.messages.filter((m) => m.kind === "reminder" && m.to_email === "meera@example.com").length === 1,
  "INV-106 no generic reminder": !v.messages.some((m) => m.kind === "reminder" && m.to_email === "dev@example.com" && m.status !== "suppressed"),
  "INV-108 nothing sent after opt-out": v.messages.filter((m) => m.to_email === "neel@example.com" && m.status === "captured").length === 1,
};
let bad = 0;
for (const [k, ok] of Object.entries(checks)) { console.log(`${ok ? "PASS" : "FAIL"} ${k}`); if (!ok) bad++; }
console.log(`run ${up.status_url}`);
fs.mkdirSync("evidence", { recursive: true });
fs.writeFileSync(`evidence/acceptance-${new Date().toISOString().replace(/[:.]/g, "-")}.json`, JSON.stringify({ base, checks, summary: v.summaries }, null, 2));
process.exit(bad ? 1 : 0);
