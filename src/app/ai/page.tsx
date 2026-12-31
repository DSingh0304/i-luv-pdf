import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, Sparkles } from "lucide-react";
import { AiMode } from "@/components/ai/AiMode";
import { PrivacyBadge } from "@/components/ui/PrivacyBadge";

export const metadata: Metadata = {
  title: "AI PDF Assistant — Chain & Edit PDFs in Plain English",
  description:
    "Describe multi-step PDF edits in plain English. Runs client-side with verified step-by-step execution, interactive confirmations, and instant download.",
  alternates: {
    canonical: "/ai",
  },
};

export default function AiPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-1 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-2 hover:border-line-2 hover:text-ink-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>All Tools</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2">
            <Sparkles className="h-3.5 w-3.5 text-brand" />
            <span>AI PDF Assistant</span>
          </span>
        </div>
        <PrivacyBadge mode="client" />
      </div>

      <Suspense
        fallback={
          <div className="h-[520px] animate-pulse rounded-2xl border border-line-1 bg-surface" />
        }
      >
        <AiMode />
      </Suspense>
    </div>
  );
}
