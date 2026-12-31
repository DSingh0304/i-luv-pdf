import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy — I-Luv-PDF",
  description:
    "How I-Luv-PDF handles your documents, browser cache, AI planning metadata, and advertising consent.",
  alternates: { canonical: "/privacy" },
};

const TOC = [
  { id: "local-files", label: "Local File Processing" },
  { id: "ai-metadata", label: "AI Planner Metadata" },
  { id: "cookies-ads", label: "Cookies & Consent Mode v2" },
  { id: "contact", label: "Privacy Questions" },
];

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-12">
      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-ink-3 hover:text-ink-1"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Workspace</span>
      </Link>

      <article className="space-y-8 rounded-2xl border border-line-1 bg-surface p-6 sm:p-8">
        <header className="border-b border-line-1 pb-5">
          <p className="font-mono text-xs text-ink-3">
            Last updated: December 2026
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink-1 sm:text-3xl">
            Privacy Policy
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">
            I-Luv-PDF is engineered so your PDF bytes stay on your own device by
            default.
          </p>
        </header>

        <nav aria-label="Table of contents" className="rounded-xl bg-subtle p-4">
          <div className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-3">
            Contents
          </div>
          <ul className="space-y-1 text-xs font-medium text-ink-2">
            {TOC.map((item) => (
              <li key={item.id}>
                <a href={`#${item.id}`} className="hover:text-brand">
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <section id="local-files" className="space-y-2">
          <h2 className="text-lg font-bold text-ink-1">Local File Processing</h2>
          <p className="text-sm leading-relaxed text-ink-2">
            All manual PDF tools execute locally inside your browser tab. Your
            documents are not uploaded to our servers during merge, split, compress,
            redact, sign, or conversion workflows. Temporary tool-chaining payloads
            are stored only in your browser&apos;s IndexedDB and clear on session reset.
          </p>
        </section>

        <section id="ai-metadata" className="space-y-2">
          <h2 className="text-lg font-bold text-ink-1">AI Planner Metadata</h2>
          <p className="text-sm leading-relaxed text-ink-2">
            When you use the AI PDF Assistant, your prompt and lightweight file
            metadata (file name, page count, and file size) are sent to the planner
            endpoint to build a deterministic execution plan. Binary PDF files are
            not uploaded, and actual PDF edits still run locally in your browser.
          </p>
        </section>

        <section id="cookies-ads" className="space-y-2">
          <h2 className="text-lg font-bold text-ink-1">
            Cookies &amp; Consent Mode v2
          </h2>
          <p className="text-sm leading-relaxed text-ink-2">
            We store your light/dark theme preference in browser local storage.
            Optional advertising scripts load only when enabled and respect Google
            Consent Mode v2 preferences—you can decline ad personalization at any
            time without losing access to any feature.
          </p>
        </section>

        <section id="contact" className="space-y-2">
          <h2 className="text-lg font-bold text-ink-1">Privacy Questions</h2>
          <p className="text-sm leading-relaxed text-ink-2">
            For any privacy questions or data inquiries, please reach out via our{" "}
            <Link href="/contact" className="font-medium text-brand underline">
              Contact page
            </Link>
            .
          </p>
        </section>
      </article>
    </div>
  );
}
