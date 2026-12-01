import Recent from "../recent";
export const metadata = { title: "Your campaigns · Glowleaf creator outreach" };
export default function Campaigns() {
  return (
    <div className="stack" style={{ maxWidth: 880 }}>
      <h1>Your campaigns</h1>
      <p className="sub">Every roster uploaded or opened in this browser, newest first. Open one to see offers, replies, decisions and the summary.</p>
      <Recent />
      <p><a className="btn" href="/">Upload a new roster</a></p>
    </div>
  );
}
