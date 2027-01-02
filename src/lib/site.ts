export const SITE_NAME = "Commitfall: Space Shooter";
export const SITE_TAGLINE = "Your contributions. Your battlefield.";
export const SITE_DESCRIPTION =
  "Your contributions. Your battlefield. Turn a GitHub contribution calendar into a playable 3D arcade shooter.";

/** Absolute base for canonical and social image URLs: an explicit site URL, else Vercel's production domain. */
export function siteUrl(): URL | undefined {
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

/** Absolute URL for robots.txt and the sitemap, which need full URLs. Falls back to localhost in development. */
export function absoluteUrl(path: string): string {
  return new URL(path, siteUrl() ?? "http://localhost:3000").toString();
}

/**
 * Canonical URL plus the social tags for one page. Next merges metadata
 * shallowly, so a page that sets `openGraph` must repeat the whole object.
 */
export function pageMetadata({ path, title = SITE_NAME, description = SITE_DESCRIPTION }: { path: string; title?: string; description?: string }) {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website" as const, siteName: SITE_NAME, url: path, title, description },
    twitter: { card: "summary_large_image" as const, title, description },
  };
}
