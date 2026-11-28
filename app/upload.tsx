"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Err = { sheet: string; row: number | null; column: string | null; problem: string; fix: string };

export default function Upload() {
  const router = useRouter();
  const [busy, setBusy] = useState<"" | "live" | "sample">("");
  const [errors, setErrors] = useState<Err[] | null>(null);
  const [notified, setNotified] = useState<string | null>(null);
  const [fail, setFail] = useState("");

  async function send(form: FormData, mode: "live" | "sample") {
    setBusy(mode); setErrors(null); setFail("");
    try {
      const res = await fetch("/api/campaigns", { method: "POST", body: form });
      const j = await res.json();
      if (j.ok) return router.push(new URL(j.status_url).pathname);
      setErrors(j.errors); setNotified(j.notified ?? null);
    } catch { setFail("The upload did not reach Glowleaf. Check your connection and try again; no creator was contacted."); }
    setBusy("");
  }
  async function sample() {
    const blob = await (await fetch("/sample-campaign.xlsx")).blob();
    const f = new FormData(); f.set("file", new File([blob], "sample-campaign.xlsx")); f.set("mode", "sample");
    send(f, "sample");
  }

  return (
    <div className="stack">
      <form className="panel stack" onSubmit={(e) => { e.preventDefault(); send(new FormData(e.currentTarget), "live"); }}>
        <div className="field">
          <label htmlFor="file">Creator roster (.xlsx)</label>
          <input id="file" name="file" type="file" required accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-describedby="file-hint" />
          <span id="file-hint" className="hint">Two sheets, Creators and Invitations, with the headers in the <a href="/glowleaf-template.xlsx" download>Glowleaf template</a>. The whole file is checked before any creator is emailed.</span>
        </div>
        <div><button className="btn" disabled={!!busy}>{busy === "live" ? "Checking roster…" : "Upload and start outreach"}</button></div>
      </form>

      <div className="alt">
        <div>
          <h2>Try the sample campaign</h2>
          <p className="sub small">Eight example creators, captured mail only: nothing leaves Glowleaf, and you play each creator's reply.</p>
        </div>
        <button className="btn ghost" type="button" onClick={sample} disabled={!!busy}>{busy === "sample" ? "Starting…" : "Run sample campaign"}</button>
      </div>

      {fail && <p className="alert" role="alert">{fail}</p>}
      {errors && (
        <section className="stack" aria-live="polite">
          <div className="alert" role="alert">
            <strong>Roster rejected: {errors.length} problem{errors.length === 1 ? "" : "s"}. No creator was emailed.</strong>
            {notified ? <> A copy of this list was emailed to {notified}.</> : null} Fix the cells below and upload the file again.
          </div>
          <div className="panel" style={{ padding: 0, overflowX: "auto" }}>
            <table className="errors">
              <thead><tr><th>Where</th><th>Problem</th><th>How to fix</th></tr></thead>
              <tbody>{errors.map((e, k) => (
                <tr key={k}><td>{e.sheet}{e.row ? ` · row ${e.row}` : ""}{e.column ? ` · ${e.column}` : ""}</td><td>{e.problem}</td><td>{e.fix}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
      <style>{`.alt{display:flex;flex-wrap:wrap;gap:var(--s4);align-items:center;justify-content:space-between;padding:var(--s5);background:var(--pink);border:3px solid var(--maroon);border-radius:var(--r)}`}</style>
    </div>
  );
}
