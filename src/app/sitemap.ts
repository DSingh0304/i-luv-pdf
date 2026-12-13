import type { MetadataRoute } from "next";
import { TOOL_CATALOG } from "@/lib/tools/registry";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "https://iluvpdf.example.com";
  const staticPages = ["", "/workbench", "/pipeline", "/support", "/about", "/privacy", "/terms", "/contact"].map(
    (path) => ({
      url: `${base}${path}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: path === "" ? 1 : 0.7,
    })
  );

  const toolPages = TOOL_CATALOG.map((tool) => ({
    url: `${base}/tools/${tool.slug}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.9,
  }));

  return [...staticPages, ...toolPages];
}
