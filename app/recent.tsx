"use client";
import { useEffect, useState } from "react";

type Saved = { token: string; title: string; invites: number; mode: string; at: string };
const KEY = "glowleaf.campaigns";

/** Campaign links live only in this browser: there is no login and no public list of creator records. */
export function remember(c: Saved) {
  try {
    const list: Saved[] = JSON.parse(localStorage.getItem(KEY) || "[]");
    localStorage.setItem(KEY, JSON.stringify([c, ...list.filter((x) => x.token !== c.token)].slice(0, 30)));
  } catch { /* storage blocked: the campaign link still works */ }
}

export default function Recent() {
  const [list, setList] = useState<Saved[] | null>(null);
  useEffect(() => { try { setList(JSON.parse(localStorage.getItem(KEY) || "[]")); } catch { setList([]); } }, []);
  if (!list) return null;
  return (
    <section aria-labelledby="recent-h" className="recent">
      <h2 id="recent-h">Opened in this browser</h2>
      {list.length === 0 ? (
        <p className="muted small">Rosters you upload in this browser appear here, so you can reopen their campaign pages. Links are private and are not shared with anyone else.</p>
      ) : (
        <ul>
          {list.map((c) => (
            <li key={c.token}>
              <a href={`/runs/${c.token}`}>{c.title}</a>
              <span className="muted small"> {c.invites} invitation{c.invites === 1 ? "" : "s"} · {c.mode === "sample" ? "sample" : "live"} · {new Date(c.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}</span>
            </li>
          ))}
        </ul>
      )}
      {list.length > 0 && <button className="btn ghost small" type="button" onClick={() => { localStorage.removeItem(KEY); setList([]); }}>Forget these links on this browser</button>}
      <style>{`.recent{display:grid;gap:var(--s3)}.recent ul{list-style:none;margin:0;padding:0;display:grid;gap:var(--s2)}.recent li{background:var(--surface);border:2px solid var(--maroon);border-radius:var(--r-in);padding:var(--s3) var(--s4)}.recent li a{font-family:var(--display)}.recent .btn{justify-self:start}`}</style>
    </section>
  );
}
