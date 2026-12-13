import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdSlot } from "@/components/monetization/AdSlot";
import { ToolWorkspace } from "@/components/tools/ToolWorkspace";
import { SEO_USE_CASES } from "@/lib/seo/use-cases";
import { getToolBySlug, TOOL_CATALOG } from "@/lib/tools/registry";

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

  return {
    title: `${tool.name} — Free Online PDF Tool`,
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
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <ToolWorkspace tool={tool} />

      {/* SEO & User Guidance Section */}
      <section
        className="mt-12 grid gap-8 rounded-2xl border p-6 md:grid-cols-2"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-default)",
        }}
      >
        <div>
          <h2 className="mb-3 text-lg font-bold">How {tool.name} Works</h2>
          <ol
            className="list-inside list-decimal space-y-2 text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            {tool.howItWorks.map((step, idx) => (
              <li key={idx}>{step}</li>
            ))}
          </ol>
        </div>

        <div>
          <h2 className="mb-3 text-lg font-bold">Privacy &amp; Speed</h2>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {tool.mode === "client"
              ? "This tool executes inside your browser using WebAssembly and JavaScript. Your files never leave your device, and repeated runs hit your local IndexedDB cache instantaneously."
              : "This tool runs on Cloudflare Serverless Edge with ephemeral processing and strict magic-byte validation. No files are stored permanently."}
          </p>
        </div>
      </section>

      <AdSlot variant="leaderboard" slotId={`tool-${tool.slug}-bottom`} />

      {/* Internal SEO Links to Popular Use Cases */}
      <section className="mt-8 space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
          Popular PDF Workflows
        </h2>
        <div className="flex flex-wrap gap-2">
          {SEO_USE_CASES.slice(0, 6).map((uc) => (
            <Link
              key={uc.slug}
              href={`/use-cases/${uc.slug}`}
              className="rounded-full border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-80"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-default)",
                color: "var(--text-secondary)",
              }}
            >
              {uc.title}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
