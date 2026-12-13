import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { AdSlot } from "@/components/monetization/AdSlot";
import { SEO_USE_CASES } from "@/lib/seo/use-cases";

export const metadata: Metadata = {
  title: "PDF Use Cases & Solutions",
  description:
    "Pre-configured PDF workflows for compressing under 100KB, merging bank statements, redacting SSNs, and court PDF/A archiving.",
};

export default function UseCasesIndexPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <div
          className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-default)",
            color: "var(--brand-primary)",
          }}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Pre-Configured Workflows</span>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight">
          Popular PDF Use Cases
        </h1>
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Jump straight into a pre-configured tool for exact KB size limits,
          financial statement merging, PII redaction, and archival compliance.
        </p>
      </div>

      <AdSlot variant="leaderboard" slotId="use-cases-index-top" />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SEO_USE_CASES.map((uc) => (
          <Link
            key={uc.slug}
            href={`/use-cases/${uc.slug}`}
            className="flex flex-col justify-between rounded-2xl border p-5 transition-all hover:-translate-y-0.5 hover:shadow-sm"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
            }}
          >
            <div>
              <span
                className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  color: "var(--brand-primary)",
                }}
              >
                {uc.badge}
              </span>
              <h2 className="mt-3 text-base font-bold">{uc.title}</h2>
              <p
                className="mt-1.5 text-xs leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                {uc.metaDescription}
              </p>
            </div>
            <div
              className="mt-4 flex items-center gap-1 text-xs font-semibold"
              style={{ color: "var(--brand-primary)" }}
            >
              <span>Open workflow</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
