import type { Metadata } from "next";
import { Source_Serif_4, Public_Sans } from "next/font/google";
import "./globals.css";

const serif = Source_Serif_4({ subsets: ["latin"], variable: "--serif", weight: ["500", "600"] });
const sans = Public_Sans({ subsets: ["latin"], variable: "--sans" });

export const metadata: Metadata = { title: "Glowleaf creator outreach", description: "Upload a creator roster; Glowleaf negotiates and reports who committed." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable}`}>
      <body>
        <header className="bar"><a href="/" className="mark">Glowleaf <span>creator outreach</span></a></header>
        <main className="wrap">{children}</main>
      </body>
    </html>
  );
}
