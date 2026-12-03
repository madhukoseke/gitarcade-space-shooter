import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

/** Only the fixed pages. /play/<name> pages are generated per visitor and not listed. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: absoluteUrl("/"), changeFrequency: "monthly", priority: 1 },
    { url: absoluteUrl("/demo"), changeFrequency: "monthly", priority: 0.8 },
    { url: absoluteUrl("/demo/leaderboard"), changeFrequency: "daily", priority: 0.5 },
    { url: absoluteUrl("/privacy"), changeFrequency: "yearly", priority: 0.2 },
  ];
}
