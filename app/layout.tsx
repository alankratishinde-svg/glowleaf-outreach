import type { Metadata } from "next";
import { DM_Serif_Display, DM_Serif_Text, Fraunces } from "next/font/google";
import { Nav, Motion } from "./chrome";
import "./globals.css";

const display = DM_Serif_Display({ subsets: ["latin"], variable: "--display", weight: "400" });
const word = Fraunces({ subsets: ["latin"], variable: "--word", axes: ["SOFT", "WONK", "opsz"] });
const sans = DM_Serif_Text({ subsets: ["latin"], variable: "--sans", weight: "400" });

const description = "Upload a creator roster. Glowleaf emails each creator their fee, negotiates within your ceiling, escalates terms outside the brief and sends you one summary.";
export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_BASE_URL || "https://glowleaf-outreach-one.vercel.app"),
  title: "Glowleaf creator outreach",
  description,
  openGraph: { title: "Glowleaf creator outreach", description, type: "website" },
  twitter: { card: "summary_large_image", title: "Glowleaf creator outreach", description },
};
const ROLL = "Upload the roster ✱ Offers go out ✱ Creators reply ✱ Deals get confirmed ✱ You decide the tricky ones ✱ One summary, two hours ✱ ";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${word.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <header className="bar">
          <div className="bar-in">
            <a href="/" className="mark" aria-label="Glowleaf creator outreach desk, home"><i aria-hidden="true">✦</i><b>Glowleaf</b><i aria-hidden="true">✦</i><span>creator outreach desk</span></a>
            <Nav />
          </div>
        </header>
        <div className="marquee" aria-hidden="true"><span>{ROLL.repeat(3)}</span></div>
        <main id="main" className="wrap">{children}</main>
        <footer className="foot">
          <div className="foot-in">
            <span>Glowleaf Skincare, Mumbai. Creator outreach desk.</span>
            <nav aria-label="Legal"><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav>
          </div>
        </footer>
        <Motion />
      </body>
    </html>
  );
}
