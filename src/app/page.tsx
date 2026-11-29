import type { Metadata } from "next";
import { Hero } from "@/components/landing/Hero";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({ path: "/" });

export default function Home() {
  return <Hero />;
}
