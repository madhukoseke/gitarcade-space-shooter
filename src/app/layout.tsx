import type { Metadata, Viewport } from "next";
import { Geist_Mono, Orbitron } from "next/font/google";
import "./globals.css";

const display = Orbitron({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "700", "900"],
});

const mono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/** Absolute base for social image URLs: an explicit site URL, else Vercel's production domain. */
function siteUrl(): URL | undefined {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  try {
    if (explicit) return new URL(explicit);
    if (vercel) return new URL(`https://${vercel}`);
  } catch {
    return undefined;
  }
  return undefined;
}

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: "GitArcade: Space Shooter",
  description:
    "Your contributions. Your battlefield. Turn a GitHub contribution calendar into a playable 3D arcade shooter.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#03050b",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${mono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col" suppressHydrationWarning>{children}</body>
    </html>
  );
}
