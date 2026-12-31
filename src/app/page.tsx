import type { Metadata } from "next";
import { HomeWorkspace } from "@/components/home/HomeWorkspace";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

export default function HomePage() {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://pdfs.ysinghc.in";
  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "I-Luv-PDF",
    url: siteUrl,
    description:
      "39 free privacy-first PDF and image tools plus an AI assistant running locally in your browser.",
    author: {
      "@type": "Person",
      name: "Yuvraj & Deep",
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
      />
      <HomeWorkspace />
    </>
  );
}
