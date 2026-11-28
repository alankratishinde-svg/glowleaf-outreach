import type { Metadata } from "next";
import { DM_Serif_Display, DM_Serif_Text, Fraunces } from "next/font/google";
import "./globals.css";

const display = DM_Serif_Display({ subsets: ["latin"], variable: "--display", weight: "400" });
const word = Fraunces({ subsets: ["latin"], variable: "--word", axes: ["SOFT", "WONK", "opsz"] });
const sans = DM_Serif_Text({ subsets: ["latin"], variable: "--sans", weight: "400" });

export const metadata: Metadata = { title: "Glowleaf creator outreach", description: "Upload a creator roster; Glowleaf negotiates and reports who committed." };
const ROLL = "Upload the roster ✱ Offers go out ✱ Creators reply ✱ Deals get confirmed ✱ You decide the tricky ones ✱ One summary, two hours ✱ ";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${word.variable}`}>
      <body>
        <header className="bar">
          <div className="bar-in">
            <a href="/" className="mark" aria-label="Glowleaf creator outreach desk, home"><i aria-hidden="true">✦</i><b>Glowleaf</b><i aria-hidden="true">✦</i><span>creator outreach desk</span></a>
            <span className="tag" aria-hidden="true">Skincare ✱ Mumbai</span>
          </div>
        </header>
        <div className="marquee" aria-hidden="true"><span>{ROLL.repeat(3)}</span></div>
        <main className="wrap">{children}</main>
      </body>
    </html>
  );
}
