"use client";
import { use, useCallback, useEffect, useState } from "react";
import { remember } from "../../recent";

type Invite = { id: string; invite_id: string; name: string; email: string; deliverables: string; campaign: string; post_deadline: string; manager_email: string; status: string; stage: string; standard_fee: number; max_fee: number; current_offer: number | null; agreed_fee: number | null; reason: string | null; rule: string | null; consent_event: string | null; last_activity: string; reminder_sent: boolean; clarification_sent: boolean; max_counter_sent: boolean };
type Msg = { id: string; invite_pk: string | null; kind: string; audience: string; to_email: string; subject: string; text: string; status: string; error: string | null; created_at: string };
type Ev = { id: string; invite_pk: string; kind: string; body: string | null; extraction: { intent?: string; amount?: number | null; conditions?: { kind: string; text: string }[]; source?: string } | null; rule: string | null; created_at: string };
type View = { run: { mode: string; status: string; reminder_at: string; close_at: string; created_at: string }; invites: Invite[]; messages: Msg[]; events: Ev[]; summaries: { subject: string; body: string }[]; inbound: { invite_pk: string; status: string; error: string | null }[] };

const inr = (n: number | null | undefined) => (n == null ? "—" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n));
const time = (s: string) => new Date(s).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const LABEL: Record<string, string> = { OPEN: "In progress", CONFIRMED: "Confirmed", DECLINED: "Declined", NO_RESPONSE: "No response", ESCALATED: "Needs decision" };
const STAGE: Record<string, string> = { awaiting_reply: "Awaiting reply", awaiting_agreement: "Awaiting fee agreement", awaiting_clarification: "Clarification sent" };
const MSG: Record<string, string> = { captured: "Captured (sample)", accepted: "Accepted by mail provider", delivered: "Delivered", bounced: "Bounced", failed: "Failed to send", suppressed: "Not sent", queued: "Queued", sending: "Sending" };

export default function RunPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [v, setV] = useState<View | null>(null);
  const [missing, setMissing] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch(`/api/runs/${token}`, { cache: "no-store" });
    if (r.status === 404) return setMissing(true);
    if (r.ok) {
      const j: View = await r.json();
      setV(j);
      remember({ token, title: [...new Set(j.invites.map((i) => i.campaign))].join(", ") || "Campaign", invites: j.invites.length, mode: j.run.mode, at: String(j.run.created_at) });
    }
  }, [token]);
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);

  if (missing) return <section className="stack" style={{ maxWidth: 680 }}><h1>Campaign not found</h1><p className="alert">This campaign link is not valid. Campaign links are long and private, so copy the whole address, or upload the roster again.</p><p><a className="btn" href="/">Upload creator roster</a></p></section>;
  if (!v) return (
    <div aria-busy="true" aria-label="Loading campaign" style={{ display: "grid", gap: 16, paddingTop: 16 }}>
      <div className="skel" style={{ height: 48, width: "min(480px, 80%)" }} />
      <div className="skel" style={{ height: 32 }} />
      <div className="skel" style={{ height: 96 }} />
      {[0, 1, 2, 3, 4].map((k) => <div key={k} className="skel" style={{ height: 56 }} />)}
    </div>
  );

  const inv = v.invites;
  const count = (s: string) => inv.filter((i) => i.status === s).length;
  const committed = inv.reduce((a, i) => a + (i.status === "CONFIRMED" ? i.agreed_fee ?? 0 : 0), 0);
  const current = inv.find((i) => i.id === sel) ?? null;
  const sample = v.run.mode === "sample";
  const campaigns = [...new Set(inv.map((i) => i.campaign))].join(", ");
  // "sent" only once the provider accepted every summary email
  const sums = v.messages.filter((m) => m.kind === "summary");
  const summarySent = sums.length > 0 && sums.every((m) => ["accepted", "delivered"].includes(m.status));
  const failed = v.messages.filter((m) => m.status === "failed" || m.status === "bounced" || (m.status === "queued" && m.error));

  return (
    <div className="run">
      <header className="title">
        <div>
          <h1>{campaigns}</h1>
          <p className="sub">
            {inv.length} invitation{inv.length === 1 ? "" : "s"} · started {time(v.run.created_at)} ·{" "}
            {v.run.status !== "complete" ? `reminders at ${time(v.run.reminder_at)}, closes ${time(v.run.close_at)}`
              : sample ? <>summary captured. <a href="#report">View report</a></>
              : summarySent ? `summary sent to ${[...new Set(inv.map((i) => i.manager_email))].join(", ")}`
              : <>summary ready, email not yet accepted by the provider. <a href="#report">View report</a></>}
          </p>
        </div>
        {sample && <SampleClock token={token} done={v.run.status === "complete"} onDone={load} />}
      </header>
      {sample && <p className="note small">Sample campaign: emails are captured here and never sent. Play each creator's reply from their detail panel.</p>}
      {failed.length > 0 && <p className="alert small" role="status">{failed.length} email{failed.length === 1 ? "" : "s"} could not be delivered: {failed.map((m) => `${m.subject} to ${m.to_email} (${m.error ?? MSG[m.status]})`).join("; ")}. These are delivery problems, not creator decisions.</p>}

      <div className="checker" aria-hidden="true" />
      <dl className="kpis" aria-label="Campaign totals">
        <div><dt>Confirmed</dt><dd className="num">{count("CONFIRMED")} <span>of {inv.length}</span></dd></div>
        <div><dt>Committed fees</dt><dd className="num">{inr(committed)}</dd></div>
        <div><dt>Needs your decision</dt><dd className="num">{count("ESCALATED")}</dd></div>
        <div><dt>Declined</dt><dd className="num">{count("DECLINED")}</dd></div>
        <div><dt>No response</dt><dd className="num">{count("NO_RESPONSE")}</dd></div>
        <div><dt>In progress</dt><dd className="num">{count("OPEN")}</dd></div>
      </dl>

      <div className={`grid ${current ? "has-detail" : ""}`}>
        <section aria-labelledby="roster-h" className="roster">
          <h2 id="roster-h">Roster</h2>
          <div className="panel tablewrap">
            <table>
              <thead><tr><th>Invite</th><th>Creator</th><th className="hide-s">Deliverables</th><th className="r">Offer</th><th className="r">Committed</th><th>Status</th><th className="hide-s">Last activity</th></tr></thead>
              <tbody>{inv.map((i) => (
                <tr key={i.id} className={i.id === sel ? "sel" : ""}>
                  <td><button className="linkbtn" onClick={() => setSel(i.id)} aria-label={`Open ${i.invite_id}, ${i.name}`}>{i.invite_id}</button></td>
                  <td>{i.name}<div className="muted small">{i.email}</div></td>
                  <td className="hide-s small">{i.deliverables}</td>
                  <td className="r">{inr(i.current_offer)}</td>
                  <td className="r">{i.status === "CONFIRMED" ? inr(i.agreed_fee) : "—"}</td>
                  <td><span className={`pill ${i.status}`}>{LABEL[i.status]}</span>{i.status === "OPEN" && <div className="muted small">{STAGE[i.stage]}{i.reminder_sent ? " · reminded" : ""}</div>}</td>
                  <td className="hide-s small muted num">{time(i.last_activity)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Summary v={v} />
        </section>
        {current && <Detail key={current.id} i={current} v={v} token={token} sample={sample} close={() => setSel(null)} reload={load} />}
      </div>
      <style>{css}</style>
    </div>
  );
}

function Summary({ v }: { v: View }) {
  if (!v.summaries.length) return (
    <div className="panel small muted">The manager summary is sent once every invitation is confirmed, declined, escalated or closed without response. {v.invites.filter((i) => i.status === "OPEN").length} still open.</div>
  );
  return (<>{v.summaries.map((s) => (
    <section key={s.subject} id="report" className="panel stack" aria-label="Manager summary">
      <div className="row"><h2>{s.subject}</h2><a className="btn ghost small" download="creator-outreach-summary.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(s.body)}`}>Download report</a></div>
      <pre className="plain num">{s.body}</pre>
    </section>))}</>);
}

function Detail({ i, v, token, sample, close, reload }: { i: Invite; v: View; token: string; sample: boolean; close: () => void; reload: () => void }) {
  const msgs = v.messages.filter((m) => m.invite_pk === i.id);
  const evs = v.events.filter((e) => e.invite_pk === i.id);
  const consent = evs.find((e) => e.id === i.consent_event);
  const lastDecision = [...evs].reverse().find((e) => e.kind === "decision" && e.extraction?.conditions?.length);
  const stuck = v.inbound.filter((b) => b.invite_pk === i.id && b.status !== "processed" && b.status !== "ignored");
  const items: { t: string; m?: Msg; e?: Ev }[] = [...msgs.map((m) => ({ t: m.created_at, m })), ...evs.map((e) => ({ t: e.created_at, e }))].sort((a, b) => a.t.localeCompare(b.t));
  return (
    <aside className="detail panel" aria-label={`${i.invite_id} details`}>
      <div className="row"><h2>{i.invite_id} · {i.name}</h2><button className="btn ghost small" onClick={close}>Close</button></div>
      <p className="small muted">{i.deliverables} · post by {i.post_deadline}</p>
      <dl className="facts num">
        <div><dt>Opening offer</dt><dd>{inr(i.standard_fee)}</dd></div>
        <div><dt>Approved ceiling (internal)</dt><dd>{inr(i.max_fee)}</dd></div>
        <div><dt>Offer under discussion</dt><dd>{i.status === "OPEN" ? inr(i.current_offer) : "—"}</dd></div>
        <div><dt>Committed fee</dt><dd>{i.status === "CONFIRMED" ? inr(i.agreed_fee) : "—"}</dd></div>
      </dl>
      <div className={i.status === "CONFIRMED" ? "ok small" : i.status === "ESCALATED" ? "note small" : "panel small"}>
        <strong>Why {LABEL[i.status].toLowerCase()}?</strong> {i.rule ?? "Opening offer sent; waiting for the creator."}
        {consent && <> Creator&apos;s words: <q>{consent.body}</q></>}
        {i.status === "ESCALATED" && lastDecision && <> Outstanding: {lastDecision.extraction!.conditions!.map((c) => `${c.kind.replace("_", " ")} (“${c.text}”)`).join(", ")}. No fee is committed until you decide.</>}
      </div>
      {stuck.length > 0 && <p className="alert small">A reply is waiting to be read ({stuck[0].error ?? "queued"}). It will be retried; it is not counted as a decision.</p>}
      <h3 className="h3">Thread</h3>
      <ol className="thread">{items.map((x, k) => x.m ? (
        <li key={k}><div className="small muted">{time(x.t)} · to {x.m.audience === "creator" ? "creator" : "manager"} · {MSG[x.m.status]}{x.m.error ? ` (${x.m.error})` : ""}</div><details><summary>{x.m.subject}</summary><pre className="plain">{x.m.text}</pre></details></li>
      ) : x.e && x.e.kind === "decision" ? (
        <li key={k} className="in"><div className="small muted">{time(x.t)} · creator replied · read as {x.e.extraction?.intent}{x.e.extraction?.amount ? ` ${inr(x.e.extraction.amount)}` : ""} by {x.e.extraction?.source}</div><q>{x.e.body}</q><div className="small">{x.e.rule}</div>{<Feedback ev={x.e} token={token} reload={reload} />}</li>
      ) : x.e ? <li key={k}><div className="small muted">{time(x.t)} · {x.e.body === "reminder" ? "reminder timer" : "cutoff"} · {x.e.rule}</div></li> : null)}</ol>
      {sample && i.status === "OPEN" && <SampleReply token={token} inviteId={i.invite_id} reload={reload} />}
    </aside>
  );
}

function SampleReply({ token, inviteId, reload }: { token: string; inviteId: string; reload: () => void }) {
  const [text, setText] = useState(""); const [busy, setBusy] = useState(false);
  return (
    <form className="field" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await fetch(`/api/runs/${token}/simulate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invite_id: inviteId, text }) }); setText(""); setBusy(false); reload(); }}>
      <label htmlFor="sim">Play the creator&apos;s reply (sample only)</label>
      <textarea id="sim" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Could you do 12k?" required />
      <div><button className="btn small" disabled={busy}>{busy ? "Reading reply…" : "Send as creator"}</button></div>
    </form>
  );
}

function SampleClock({ token, done, onDone }: { token: string; done: boolean; onDone: () => void }) {
  const go = async (to: string) => { await fetch(`/api/runs/${token}/simulate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "advance", to }) }); onDone(); };
  if (done) return null;
  return <div className="clock"><button className="btn ghost small" onClick={() => go("reminder")}>Skip to reminder time</button><button className="btn ghost small" onClick={() => go("close")}>Skip to cutoff</button></div>;
}

function Feedback({ ev, token, reload }: { ev: Ev; token: string; reload: () => void }) {
  const [open, setOpen] = useState(false); const [res, setRes] = useState<{ note: string; preview: { before: { status: string; fee: number | null; rule: string }; after: { status: string; fee: number | null; rule: string } } } | null>(null);
  if (!open) return <button className="linkbtn small" onClick={() => setOpen(true)}>Flag a misread</button>;
  const submit = async (f: FormData, apply: boolean) => {
    const r = await fetch(`/api/runs/${token}/feedback`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event_id: ev.id, quote: f.get("quote"), suggested_intent: f.get("intent"), suggested_amount: f.get("amount"), reviewer: f.get("reviewer"), apply }) });
    setRes(r.ok ? await r.json() : { note: await r.text(), preview: null as never }); reload();
  };
  return (
    <form className="fb stack small" onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget), (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "apply"); }}>
      <div className="field"><label htmlFor={`q-${ev.id}`}>Disputed passage</label><textarea id={`q-${ev.id}`} name="quote" defaultValue={ev.body ?? ""} required /></div>
      <div className="two">
        <div className="field"><label htmlFor={`i-${ev.id}`}>Correct reading</label><select id={`i-${ev.id}`} name="intent" defaultValue="unclear">{["accept", "request", "decline", "opt_out", "unclear", "auto_reply"].map((o) => <option key={o}>{o}</option>)}</select></div>
        <div className="field"><label htmlFor={`a-${ev.id}`}>Fee in reply (₹)</label><input id={`a-${ev.id}`} name="amount" type="number" min={0} step={1} /></div>
      </div>
      <div className="field"><label htmlFor={`r-${ev.id}`}>Reviewed by</label><input id={`r-${ev.id}`} name="reviewer" type="text" required /></div>
      <div className="clock"><button className="btn ghost small" value="preview">Preview change</button><button className="btn small" value="apply">Apply if still open</button></div>
      {res && <p className="panel">{res.preview && <>Before: {LABEL[res.preview.before.status] ?? res.preview.before.status} {inr(res.preview.before.fee)}. After: {LABEL[res.preview.after.status] ?? res.preview.after.status} {inr(res.preview.after.fee)}, because {res.preview.after.rule.toLowerCase()}. </>}{res.note}</p>}
    </form>
  );
}

const css = `
.run{display:grid;gap:var(--s5);padding-top:var(--s4)}
.title{display:flex;flex-wrap:wrap;gap:var(--s4);justify-content:space-between;align-items:flex-end}
.kpis{display:grid;grid-template-columns:repeat(2,1fr);margin:0;background:var(--pink);border:3px solid var(--maroon);border-radius:var(--r);overflow:hidden}
.kpis div{padding:var(--s4) var(--s5);border-top:2px solid var(--maroon)}
.kpis div:nth-child(-n+2){border-top:0}
.kpis dt{font:400 14px/20px var(--display)} .kpis dd{margin:var(--s1) 0 0;font:400 30px/36px var(--display)} .kpis dd span{font-size:14px;font-weight:400;color:var(--muted)}
.kpis div:nth-child(1){background:var(--green);color:var(--lime)} .kpis div:nth-child(1) dd,.kpis div:nth-child(1) dd span{color:var(--lime)} .kpis div:nth-child(3){background:var(--lime)}
@media(min-width:1024px){.kpis{grid-template-columns:repeat(6,1fr)}.kpis div{border-top:0;border-left:2px solid var(--maroon)}.kpis div:first-child{border-left:0}}
.grid{display:grid;gap:var(--s5);align-items:start}
@media(min-width:1024px){.grid.has-detail{grid-template-columns:minmax(0,1fr) 400px}.detail{position:sticky;top:var(--s4);max-height:calc(100vh - 32px);overflow:auto}}
.roster{display:grid;gap:var(--s3)}
.tablewrap{padding:var(--s2);overflow-x:auto} tr.sel td:first-child{border-radius:var(--r-in) 0 0 var(--r-in)} tr.sel td:last-child{border-radius:0 var(--r-in) var(--r-in) 0}
tr.sel td{background:var(--lime)}
.linkbtn{background:none;border:0;padding:0;font:inherit;font-family:var(--display);color:var(--accent-ink);text-decoration:underline;text-underline-offset:3px;cursor:pointer;min-height:44px;min-width:44px;text-align:left}
.detail{display:grid;gap:var(--s4)}
.row{display:flex;gap:var(--s3);justify-content:space-between;align-items:center;flex-wrap:wrap}
.facts{display:grid;grid-template-columns:1fr 1fr;gap:var(--s3);margin:0}
.facts dt{font-size:14px;line-height:20px;color:var(--muted)} .facts dd{margin:0;font-family:var(--display)}
.h3{font:400 18px/28px var(--display);margin:0}
.thread{list-style:none;margin:0;padding:0;display:grid;gap:var(--s3)}
.thread li{padding:var(--s3);background:var(--raised);border-radius:var(--r-in);display:grid;gap:var(--s1)}
.thread li.in{background:var(--pink);border:2px solid var(--maroon)}
.thread summary{cursor:pointer;font-family:var(--display);min-height:32px;display:flex;align-items:center}
q{font-style:normal;font-family:var(--display)}
pre.plain{font:16px/24px var(--sans);white-space:pre-wrap;margin:var(--s2) 0 0;overflow-wrap:anywhere}
.clock{display:flex;gap:var(--s2);flex-wrap:wrap}
.two{display:grid;grid-template-columns:1fr 1fr;gap:var(--s3)}
.fb{padding-top:var(--s2)}
@media(max-width:767px){.hide-s{display:none}.detail{order:-1}}
`;
