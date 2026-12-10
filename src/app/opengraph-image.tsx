import { ImageResponse } from "next/og";

/** Default social preview for every public page (1200×630). */
export const alt = "Karobar.shop — Apna business, ab smart tareeqay se!";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "linear-gradient(135deg, #003d35 0%, #00372f 55%, #002c27 100%)", color: "white" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <div style={{ width: 88, height: 88, borderRadius: 24, background: "linear-gradient(135deg, #34d399, #059669)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
              <path d="M3 6h18" />
              <path d="M16 10a4 4 0 0 1-8 0" />
            </svg>
          </div>
          <div style={{ display: "flex", fontSize: 52, fontWeight: 800, letterSpacing: -1 }}>
            Karobar<span style={{ color: "#34d399" }}>.shop</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", fontSize: 66, fontWeight: 800, lineHeight: 1.08, letterSpacing: -2, maxWidth: 1000 }}>Sell on WhatsApp &amp; Instagram. We handle the rest.</div>
          <div style={{ display: "flex", fontSize: 30, color: "#a7f3d0" }}>AI orders in Urdu · Cheapest courier with COD · JazzCash, EasyPaisa & bank</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 28 }}>
          <div style={{ display: "flex", color: "#d1fae5", fontStyle: "italic" }}>Apna business, ab smart tareeqay se!</div>
          <div style={{ display: "flex", background: "#bef264", color: "#022c22", padding: "10px 22px", borderRadius: 999, fontWeight: 700 }}>Free for beta sellers</div>
        </div>
      </div>
    ),
    size
  );
}
