import Upload from "./upload";
export default function Home() {
  return (
    <div className="home">
      <section className="intro">
        <h1>Upload creator roster</h1>
        <p className="sub">Glowleaf emails every invited creator their standard fee, negotiates within each approved ceiling, escalates terms outside the brief to you, and sends you one summary when every invitation is settled, within two hours.</p>
      </section>
      <Upload />
      <style>{`.home{display:grid;gap:var(--s6);padding-top:var(--s5);max-width:880px}`}</style>
    </div>
  );
}
