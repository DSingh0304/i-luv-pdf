import type { MetadataRoute } from "next";
import { EDITORIAL_GUIDES } from "@/lib/seo/guides";
import { SEO_USE_CASES } from "@/lib/seo/use-cases";
import { TOOL_CATALOG } from "@/lib/tools/registry";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "https://iluvpdf.example.com";
  const staticPages = [
    "",
    "/workbench",
    "/pipeline",
    "/use-cases",
    "/guides",
    "/support",
    "/about",
    "/privacy",
    "/terms",
    "/contact",
  ].map((path) => ({
    url: `${base}${path}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: path === "" ? 1 : 0.7,
  }));

  const toolPages = TOOL_CATALOG.map((tool) => ({
    url: `${base}/tools/${tool.slug}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.9,
  }));

  const useCasePages = SEO_USE_CASES.map((uc) => ({
    url: `${base}/use-cases/${uc.slug}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.85,
  }));

  const guidePages = EDITORIAL_GUIDES.map((g) => ({
    url: `${base}/guides/${g.slug}`,
    lastModified: new Date(),
    changeFrequency: "monthly" as const,
    priority: 0.8,
  }));

  return [...staticPages, ...toolPages, ...useCasePages, ...guidePages];
}
