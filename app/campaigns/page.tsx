import Recent from "../recent";
import Lookup from "./lookup";
export const metadata = { title: "Your campaigns · Glowleaf creator outreach" };
export default function Campaigns() {
  return (
    <div className="stack" style={{ maxWidth: 880 }}>
      <h1>Your campaigns</h1>
      <p className="sub">Open a campaign to see offers, replies, decisions and the summary.</p>
      <Lookup />
      <Recent />
      <p><a className="btn" href="/">Upload a new roster</a></p>
    </div>
  );
}
