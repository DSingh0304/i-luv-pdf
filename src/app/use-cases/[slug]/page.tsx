import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdSlot } from "@/components/monetization/AdSlot";
import { ToolWorkspace } from "@/components/tools/ToolWorkspace";
import { getUseCaseBySlug, SEO_USE_CASES } from "@/lib/seo/use-cases";
import { getToolBySlug } from "@/lib/tools/registry";

export function generateStaticParams() {
  return SEO_USE_CASES.map((uc) => ({ slug: uc.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const uc = getUseCaseBySlug(slug);
  if (!uc) return { title: "Use Case Not Found" };
  return {
    title: uc.title,
    description: uc.metaDescription,
  };
}

export default async function UseCasePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const uc = getUseCaseBySlug(slug);
  if (!uc) notFound();

  const tool = getToolBySlug(uc.toolSlug);
  if (!tool) notFound();

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: uc.faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />

      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
          <Link href="/use-cases" className="hover:underline">
            Use Cases
          </Link>
          <span>/</span>
          <span>{uc.badge}</span>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
          {uc.title}
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          {uc.intro}
        </p>
      </div>

      <ToolWorkspace tool={tool} initialOptions={uc.presetOptions} />

      <AdSlot variant="leaderboard" slotId={`usecase-${uc.slug}-mid`} />

      <section
        className="grid gap-8 rounded-2xl border p-6 md:grid-cols-2"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-default)",
        }}
      >
        <div className="space-y-3">
          <h2 className="text-lg font-bold">Step-by-Step Guide</h2>
          <ol
            className="list-inside list-decimal space-y-2 text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            {uc.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          <h3 className="pt-2 text-sm font-bold">Pro Tips</h3>
          <ul
            className="list-inside list-disc space-y-1.5 text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            {uc.tips.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold">Frequently Asked Questions</h2>
          <div className="space-y-4">
            {uc.faqs.map((f, i) => (
              <div key={i}>
                <h3 className="text-sm font-bold">{f.q}</h3>
                <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
                  {f.a}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
