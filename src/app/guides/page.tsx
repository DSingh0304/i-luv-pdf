import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { AdSlot } from "@/components/monetization/AdSlot";
import { EDITORIAL_GUIDES } from "@/lib/seo/guides";

export const metadata: Metadata = {
  title: "PDF Guides & Best Practices",
  description:
    "In-depth guides on PDF compression under 100KB, GDPR/HIPAA redaction, PDF/A archiving, and local WebAssembly privacy.",
};

export default function GuidesIndexPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <div
          className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-default)",
            color: "var(--brand-primary)",
          }}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>Knowledge Base</span>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight">
          PDF Guides &amp; Compliance Playbooks
        </h1>
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Practical tutorials for hitting strict upload limits, securing PII,
          and mastering modern document workflows.
        </p>
      </div>

      <AdSlot variant="leaderboard" slotId="guides-index-top" />

      <div className="grid gap-5 sm:grid-cols-2">
        {EDITORIAL_GUIDES.map((guide) => (
          <Link
            key={guide.slug}
            href={`/guides/${guide.slug}`}
            className="flex flex-col justify-between rounded-2xl border p-6 transition-all hover:-translate-y-0.5 hover:shadow-sm"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
            }}
          >
            <div>
              <div
                className="flex items-center gap-2 text-[11px] font-semibold uppercase"
                style={{ color: "var(--text-muted)" }}
              >
                <span style={{ color: "var(--brand-primary)" }}>{guide.category}</span>
                <span>·</span>
                <span>{guide.readTime}</span>
              </div>
              <h2 className="mt-2 text-lg font-bold leading-snug">{guide.title}</h2>
              <p
                className="mt-2 text-xs leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                {guide.description}
              </p>
            </div>
            <div
              className="mt-4 flex items-center gap-1 text-xs font-semibold"
              style={{ color: "var(--brand-primary)" }}
            >
              <span>Read guide</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
