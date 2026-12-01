import { ImageResponse } from "next/og";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Glowleaf creator outreach desk";
export default function OG() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "#fff8ea", color: "#6a1724", borderTop: "48px solid #e53a2f" }}>
      <div style={{ fontSize: 96, color: "#a3191c" }}>Glowleaf</div>
      <div style={{ fontSize: 44, marginTop: 24 }}>Upload a creator roster. Get one summary of who committed, at what fee.</div>
    </div>,
    size,
  );
}
