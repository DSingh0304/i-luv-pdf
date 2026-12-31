import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ToolRunner } from "@/components/tools/ToolRunner";
import { PrivacyBadge } from "@/components/ui/PrivacyBadge";
import {
  CATEGORY_LABELS,
  getToolBySlug,
  TOOL_CATALOG,
} from "@/lib/tools/registry";

export function generateStaticParams() {
  return TOOL_CATALOG.map((tool) => ({ slug: tool.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tool = getToolBySlug(slug);
  if (!tool) return { title: "Tool Not Found" };

  const kindLabel =
    tool.category === "image"
      ? "Free Online Image Tool"
      : "Free Online PDF Tool";
  return {
    title: `${tool.name} (${kindLabel})`,
    description: tool.description,
  };
}

export default async function ToolPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tool = getToolBySlug(slug);
  if (!tool) notFound();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: `I-Luv-PDF ${tool.name}`,
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Any",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    description: tool.description,
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Breadcrumb & Tool Header */}
      <header className="space-y-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-ink-3">
          <Link href="/" className="hover:text-ink-1 hover:underline">
            All Tools
          </Link>
          <span>/</span>
          <span>{CATEGORY_LABELS[tool.category]}</span>
          <span>/</span>
          <span className="font-medium text-ink-1">{tool.name}</span>
        </nav>

        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-ink-1 sm:text-3xl">
            {tool.name}
          </h1>
          <PrivacyBadge mode={tool.mode} />
        </div>

        <p className="max-w-2xl text-sm text-ink-2">{tool.description}</p>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-ink-3">
          <span className="rounded-full border border-line-1 bg-surface px-2.5 py-0.5">
            Accepts: {tool.acceptAttr}
          </span>
          <span className="rounded-full border border-line-1 bg-surface px-2.5 py-0.5">
            Max {tool.maxFileSizeMB} MB
          </span>
        </div>
      </header>

      <Suspense fallback={<div className="min-h-[300px] rounded-2xl border border-line-1 bg-surface" />}>
        <ToolRunner tool={tool} />
      </Suspense>
    </div>
  );
}
