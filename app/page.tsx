import Upload from "./upload";
import Recent from "./recent";

const STEPS = [
  ["Upload your roster", "Two sheets: Creators with each standard fee and ceiling, Invitations with the brief. Every cell is checked before anyone is emailed."],
  ["Glowleaf negotiates", "Each creator gets their standard fee. Counters stay within the ceiling, terms outside the brief come to you, silence gets one reminder."],
  ["You get one summary", "When every invitation is settled, the manager receives one plain text report: who committed, and at what fee."],
];
const FAQ = [
  ["What happens to my file?", "It is stored with the campaign and used only to run this outreach. See the privacy page."],
  ["What if my file has a mistake?", "Nothing is sent. You see each problem by sheet, row and column with how to fix it, and can upload the corrected file straight away."],
  ["Can a creator get more than the ceiling?", "No. Above the ceiling, Glowleaf counters once at the ceiling. If the creator still asks for more, it declines politely."],
  ["What does escalated mean?", "The creator asked for something the brief does not cover, such as exclusivity or paid ad usage. You get a separate email with their exact words, and no fee is committed."],
  ["When do reminders and the summary go out?", "One reminder after 45 minutes of silence. Outreach closes 110 minutes after upload, or earlier once every invitation is settled."],
  ["What if a creator asks to stop?", "Glowleaf records the decline and sends that address nothing further, including queued reminders."],
];
const TAGLINE = "Every creator answered. Every rupee inside the budget you set.";

export default function Home() {
  return (
    <div className="page">
    <aside className="art" aria-hidden="true"><img src="/skincare-illustration.webp" alt="" width={736} height={981} /></aside>
    <div className="home">
      <section className="intro">
        <h1>Upload creator roster</h1>
        <p className="sub">Glowleaf emails every invited creator their standard fee, negotiates within each approved ceiling, sends terms outside the brief to you, and delivers one summary within two hours.</p>
        <p className="proof">In the sample campaign of 8 creators: 3 confirmed for ₹36,000, 1 escalated to the manager, 0 fees above ceiling.</p>
      </section>
      <Upload />
      <Recent />

      <section className="reveal" aria-labelledby="how-h">
        <h2 id="how-h">How it works</h2>
        <ol className="steps">{STEPS.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}</ol>
      </section>

      <section className="tagline" aria-label="Glowleaf promise">
        <p>{TAGLINE.split(" ").map((w, k) => <span key={k} className="w">{w} </span>)}</p>
      </section>

      <section className="reveal" aria-labelledby="faq-h">
        <h2 id="faq-h">Questions managers ask</h2>
        <div className="faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
      </section>

      <section className="reveal final">
        <h2>Ready when your roster is</h2>
        <p><a className="btn" href="#file">Upload creator roster</a></p>
      </section>
      </div>
      <style>{`
.page{display:grid;gap:var(--s7)}
.art{display:none}
@media(min-width:1100px){.page{grid-template-columns:minmax(0,720px) minmax(0,1fr);gap:var(--s5)}.art{display:block;grid-column:2;grid-row:1;position:sticky;top:0;align-self:start;margin-right:calc((min(100vw,1264px) - 100vw)/2 - var(--gutter));margin-top:calc(-1 * var(--s6))}.art img{display:block;width:100%;height:auto;max-height:100vh;object-fit:contain;mix-blend-mode:multiply;-webkit-mask-image:radial-gradient(closest-side,#000 92%,transparent);mask-image:radial-gradient(closest-side,#000 92%,transparent)}}
.home{display:grid;gap:var(--s8);padding-top:var(--s5);grid-column:1;grid-row:1}
.intro{display:grid;gap:var(--s3)}
.proof{margin:0;font:400 14px/20px var(--display);color:var(--accent-ink);background:var(--accent-tint);border:2px solid var(--green);border-radius:999px;padding:var(--s2) var(--s4);justify-self:start}
.steps{list-style:none;margin:var(--s5) 0 0;padding:0;display:grid;gap:var(--s4)}
@media(min-width:768px){.steps{grid-template-columns:repeat(3,1fr)}}
.steps li{background:var(--pink);border:3px solid var(--maroon);border-radius:var(--r);padding:var(--s5);display:grid;gap:var(--s2);align-content:start}
.steps li:nth-child(2){background:var(--lime)}
.steps p{margin:0}
.tagline p{margin:0;max-width:680px;font:400 36px/40px var(--display)}
@media(min-width:768px){.tagline p{font-size:48px;line-height:48px}}
.faq{margin-top:var(--s5);display:grid;gap:var(--s3)}
.faq details{background:var(--surface);border:3px solid var(--maroon);border-radius:var(--r-in);padding:var(--s3) var(--s4)}
.faq summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font:400 18px/28px var(--display)}
.faq p{margin:var(--s2) 0 0}
.final{display:grid;gap:var(--s4);justify-items:start;padding:var(--s6);background:var(--maroon);border-radius:var(--r)}
.final h2{color:var(--lime)}
`}</style>
    </div>
  );
}
