import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { AdSlot } from "@/components/monetization/AdSlot";
import { SupportBmcCard } from "@/components/monetization/SupportBmcCard";
import { EDITORIAL_GUIDES, getGuideBySlug } from "@/lib/seo/guides";
import { getToolBySlug } from "@/lib/tools/registry";

export function generateStaticParams() {
  return EDITORIAL_GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const guide = getGuideBySlug(slug);
  if (!guide) return { title: "Guide Not Found" };
  return {
    title: guide.title,
    description: guide.description,
  };
}

export default async function GuideArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const guide = getGuideBySlug(slug);
  if (!guide) notFound();

  const relatedTool = getToolBySlug(guide.relatedToolSlug);

  return (
    <article className="mx-auto max-w-3xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
      <header className="space-y-3">
        <div
          className="flex items-center gap-2 text-xs font-semibold"
          style={{ color: "var(--text-muted)" }}
        >
          <Link href="/guides" className="hover:underline">
            Guides
          </Link>
          <span>/</span>
          <span style={{ color: "var(--brand-primary)" }}>{guide.category}</span>
          <span>·</span>
          <span>{guide.readTime}</span>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
          {guide.title}
        </h1>
        <p className="text-base leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          {guide.description}
        </p>
      </header>

      <AdSlot variant="leaderboard" slotId={`guide-${guide.slug}-top`} />

      <div className="space-y-6">
        {guide.sections.map((section, idx) => (
          <section key={idx} className="space-y-3">
            <h2 className="text-xl font-bold">{section.heading}</h2>
            {section.paragraphs.map((p, pIdx) => (
              <p
                key={pIdx}
                className="text-sm leading-relaxed sm:text-base"
                style={{ color: "var(--text-secondary)" }}
              >
                {p}
              </p>
            ))}
          </section>
        ))}
      </div>

      {relatedTool && (
        <div
          className="flex flex-col gap-4 rounded-2xl border p-6 sm:flex-row sm:items-center sm:justify-between"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--brand-primary)",
          }}
        >
          <div>
            <div className="text-xs font-bold uppercase" style={{ color: "var(--brand-primary)" }}>
              Try It Free Now
            </div>
            <div className="text-lg font-bold">{relatedTool.name}</div>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              {relatedTool.description}
            </p>
          </div>
          <Link
            href={`/tools/${relatedTool.slug}`}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white"
            style={{ backgroundColor: "var(--brand-primary)" }}
          >
            <span>Open {relatedTool.name}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      <AdSlot variant="leaderboard" slotId={`guide-${guide.slug}-bottom`} />
      <SupportBmcCard />
    </article>
  );
}
