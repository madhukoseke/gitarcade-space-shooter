import { ImageResponse } from "next/og";

export const alt = "Commitfall: Space Shooter. A GitHub-style contribution calendar turned into an enemy fleet.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const LEVELS = ["#161b22", "#0e4429", "#006d32", "#26a641", "#39d353"];
const WEEKS = 52;
const CELL = 15;
const GAP = 4;

/** A fixed, decorative calendar pattern. Not anyone's real contribution data. */
function level(w: number, d: number): number {
  const wave = Math.sin(w / 4.2) + Math.cos((w + d * 3) / 6.5);
  const v = Math.floor((wave + 2) * 1.25 + ((w * 7 + d * 5) % 3) * 0.4);
  return Math.max(0, Math.min(4, v - 1));
}

/** Social preview for the landing page and /demo. Static, so it is rendered once at build time. */
export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 70px",
          background: "linear-gradient(135deg, #04070f 0%, #07122a 60%, #0a1f1a 100%)",
          color: "#dbe7f7",
          fontFamily: "monospace",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "#39d353", letterSpacing: 4 }}>COMMITFALL</div>
          <div style={{ display: "flex", fontSize: 76, fontWeight: 900, marginTop: 8 }}>Space Shooter</div>
          <div style={{ display: "flex", fontSize: 30, color: "#56e0ff", marginTop: 10 }}>Your contributions. Your battlefield.</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: GAP }}>
          {Array.from({ length: 7 }, (_, d) => (
            <div key={d} style={{ display: "flex", gap: GAP }}>
              {Array.from({ length: WEEKS }, (_, w) => (
                <div key={w} style={{ width: CELL, height: CELL, borderRadius: 3, background: LEVELS[level(w, d)] }} />
              ))}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: "#8b9bb3" }}>
          <span>Turn your GitHub contribution graph into a 3D arcade shooter</span>
          <span style={{ color: "#56e0ff" }}>Play free →</span>
        </div>
      </div>
    ),
    size,
  );
}
