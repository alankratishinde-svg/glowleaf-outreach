"use client";
import { useState } from "react";

export default function Lookup() {
  const [state, setState] = useState<"" | "busy" | "sent" | string>("");
  return (
    <form className="panel stack" onSubmit={async (e) => {
      e.preventDefault(); setState("busy");
      const email = new FormData(e.currentTarget).get("email");
      const r = await fetch("/api/campaigns/lookup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      setState(r?.ok ? "sent" : j.error || "Could not reach Glowleaf. Try again.");
    }}>
      <div className="field">
        <label htmlFor="lookup-email">Email me every campaign I manage</label>
        <input id="lookup-email" name="email" type="email" required autoComplete="email" placeholder="manager_email from your roster" aria-describedby="lookup-hint" style={{ minHeight: 44, padding: "8px 12px", border: "2px solid var(--maroon)", borderRadius: 12, font: "inherit" }} />
        <span id="lookup-hint" className="hint">Works from any browser. Glowleaf emails links to all live campaigns where this address is the manager_email.</span>
      </div>
      <div><button className="btn" disabled={state === "busy"}>{state === "busy" ? "Sending…" : "Email me my campaigns"}</button></div>
      {state === "sent" && <p className="ok" role="status">If any campaigns use that address, their links are on the way. Check the inbox and spam folder.</p>}
      {state && state !== "busy" && state !== "sent" && <p className="alert" role="alert">{state}</p>}
    </form>
  );
}
