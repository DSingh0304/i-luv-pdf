import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = {
  title: "Terms of Use — I-Luv-PDF",
  description: "Terms of use and acceptable usage guidelines for I-Luv-PDF.",
  alternates: { canonical: "/terms" },
};

const TOC = [
  { id: "service", label: "Service Overview" },
  { id: "acceptable-use", label: "Acceptable Use" },
  { id: "warranty", label: "Disclaimer of Warranty" },
];

export default function TermsPage() {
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
            Terms of Use
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">
            By using I-Luv-PDF, you agree to these straightforward terms.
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

        <section id="service" className="space-y-2">
          <h2 className="text-lg font-bold text-ink-1">Service Overview</h2>
          <p className="text-sm leading-relaxed text-ink-2">
            I-Luv-PDF provides free browser-based PDF manipulation tools and an
            AI workflow assistant. You retain full ownership and responsibility for
            all files you process.
          </p>
        </section>

        <section id="acceptable-use" className="space-y-2">
          <h2 className="text-lg font-bold text-ink-1">Acceptable Use</h2>
          <p className="text-sm leading-relaxed text-ink-2">
            Do not attempt to abuse API rate limits, automate denial-of-service
            requests against the AI planner endpoint, or use the service for
            unlawful document forgery.
          </p>
        </section>

        <section id="warranty" className="space-y-2">
          <h2 className="text-lg font-bold text-ink-1">
            Disclaimer of Warranty
          </h2>
          <p className="text-sm leading-relaxed text-ink-2">
            The tools are provided &ldquo;as is&rdquo; without warranty of any kind.
            Always keep a backup copy of critical documents before applying
            destructive edits such as redaction or page removal.
          </p>
        </section>
      </article>
    </div>
  );
}
