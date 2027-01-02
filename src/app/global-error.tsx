"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/telemetry/reportError";

/**
 * Last-resort fallback when the root layout itself fails. It replaces the
 * whole document, so global styles are not loaded and everything is inline.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error("[commitfall] root error", error);
    reportClientError("root", error);
  }, [error]);

  const button = {
    padding: "10px 18px",
    borderRadius: 8,
    border: "1px solid #39d353",
    background: "transparent",
    color: "#dbe7f7",
    font: "inherit",
    cursor: "pointer",
    textDecoration: "none",
  } as const;

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#03050b",
          color: "#dbe7f7",
          fontFamily: "ui-monospace, monospace",
          textAlign: "center",
          padding: 24,
        }}
      >
        <title>Something went wrong · Commitfall</title>
        <div role="alert">
          <p style={{ color: "#ffc94d", fontSize: 20, fontWeight: 700, margin: 0 }}>System malfunction</p>
          <p style={{ marginTop: 12 }}>Commitfall hit an unexpected error.</p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 24 }}>
            <button type="button" style={button} onClick={() => retry()}>
              Try again
            </button>
            {/* A plain link: the app shell is gone, so client navigation isn't available. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={button}>
              Back to title
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
