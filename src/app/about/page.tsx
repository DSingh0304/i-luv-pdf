import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = {
  title: "About — I-Luv-PDF",
  description:
    "About I-Luv-PDF — fast, privacy-first AI and visual manual PDF workspace running locally in your browser.",
  alternates: { canonical: "/about" },
};

const TOC = [
  { id: "mission", label: "Our Mission" },
  { id: "architecture", label: "Client-First Architecture" },
  { id: "ai-assistant", label: "Verified AI Assistant" },
];

export default function AboutPage() {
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
            About I-Luv-PDF
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">
            I-Luv-PDF, created and maintained by{" "}
            <strong className="font-semibold text-ink-1">Deep Shekhar Singh</strong>,
            combines an AI natural-language PDF assistant with 29 visual manual PDF
            tools—running privately in your browser on Cloudflare Workers.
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

        <section id="mission" className="space-y-2">
          <h2 className="text-lg font-bold text-ink-1">Our Mission</h2>
          <p className="text-sm leading-relaxed text-ink-2">
            Everyday PDF tasks should not require uploading confidential contracts,
            IDs, or invoices to unknown third-party servers or hitting sudden
            paywalls after two files. I-Luv-PDF keeps every core PDF operation free,
            fast, and local-first.
          </p>
        </section>

        <section id="architecture" className="space-y-2">
          <h2 className="text-lg font-bold text-ink-1">
            Client-First Architecture
          </h2>
          <p className="text-sm leading-relaxed text-ink-2">
            Merging, splitting, rotating, organizing, compressing, watermarking,
            redacting, and converting happen inside your browser via pdf-lib,
            PDF.js, and client-side WebAssembly. Results stay in memory or local
            IndexedDB cache so you can chain tools without re-uploading.
          </p>
        </section>

        <section id="ai-assistant" className="space-y-2">
          <h2 className="text-lg font-bold text-ink-1">
            Verified AI Assistant
          </h2>
          <p className="text-sm leading-relaxed text-ink-2">
            Describe multi-step workflows in plain English and inspect every action
            before execution. An immutable audit trail lets you revert any step back
            to the original document cleanly.
          </p>
        </section>
      </article>
    </div>
  );
}
