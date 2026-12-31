import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, Sparkles } from "lucide-react";
import { AiMode } from "@/components/ai/AiMode";

export const metadata: Metadata = {
  title: "AI PDF & Image Assistant: Chat, Edit & Chain in Plain English",
  description:
    "Chat about your documents and run multi-step PDF and image edits in plain English. Runs privately in your browser with verified execution, per-step revert, and instant download.",
  alternates: {
    canonical: "/ai",
  },
};

export default function AiPage() {
  return (
    <div className="mx-auto flex h-[calc(100dvh-76px)] min-h-[600px] max-w-7xl flex-col px-3 py-3 sm:px-6 sm:py-4">
      <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-1 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-2 transition-colors hover:border-line-2 hover:text-ink-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>All Tools</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-1">
            <Sparkles className="h-3.5 w-3.5 text-brand" />
            <span>AI PDF &amp; Image Assistant</span>
          </span>
        </div>
        <span className="hidden text-[11px] text-ink-3 sm:inline">
          Chat, inspect, or edit 39 tools locally in your browser
        </span>
      </div>

      <div className="min-h-0 flex-1">
        <Suspense
          fallback={
            <div className="h-full min-h-[520px] animate-pulse rounded-2xl border border-line-1 bg-surface" />
          }
        >
          <AiMode />
        </Suspense>
      </div>
    </div>
  );
}
