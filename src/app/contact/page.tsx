import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Coffee, ExternalLink, Mail, MessageSquare } from "lucide-react";

export const metadata: Metadata = {
  title: "Contact — I-Luv-PDF",
  description:
    "Report bugs, request PDF tools, or get in touch with the I-Luv-PDF team.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  const handle = process.env.NEXT_PUBLIC_BMC_HANDLE || "ysinghc";
  const bmcUrl = `https://www.buymeacoffee.com/${handle}`;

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
            Contact &amp; Feedback
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">
            Have feedback, a tool suggestion, or found a bug? Reach out to{" "}
            <strong className="font-semibold text-ink-1">Deep Shekhar Singh</strong>{" "}
            through any of the channels below.
          </p>
        </header>

        <div className="grid gap-4 sm:grid-cols-2">
          <a
            href="https://github.com/ysinghc/i-luv-pdf/issues/new"
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col justify-between rounded-xl border border-line-1 bg-subtle p-4 transition-colors hover:border-line-2"
          >
            <div className="flex items-center justify-between">
              <MessageSquare className="h-5 w-5 text-ink-1" />
              <ExternalLink className="h-3.5 w-3.5 text-ink-3" />
            </div>
            <div className="mt-4">
              <div className="text-sm font-bold text-ink-1">GitHub Issues</div>
              <p className="mt-1 text-xs text-ink-2">
                Best for bug reports, PDF edge cases, and feature requests.
              </p>
            </div>
          </a>

          <a
            href="mailto:hello@ysinghc.in?subject=I-Luv-PDF%20Feedback"
            className="flex flex-col justify-between rounded-xl border border-line-1 bg-subtle p-4 transition-colors hover:border-line-2"
          >
            <div className="flex items-center justify-between">
              <Mail className="h-5 w-5 text-brand" />
              <ExternalLink className="h-3.5 w-3.5 text-ink-3" />
            </div>
            <div className="mt-4">
              <div className="text-sm font-bold text-ink-1">Direct Email</div>
              <p className="mt-1 text-xs text-ink-2">
                Send feedback directly to hello@ysinghc.in.
              </p>
            </div>
          </a>
        </div>

        <section className="flex flex-col gap-3 rounded-xl border border-line-1 bg-subtle p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-sm font-bold text-ink-1">
              Want to support development?
            </div>
            <p className="mt-0.5 text-xs text-ink-2">
              Help cover Cloudflare Workers and AI planner costs.
            </p>
          </div>
          <a
            href={bmcUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-xl bg-bmc px-4 py-2 text-xs font-bold text-[#0F172A]"
          >
            <Coffee className="h-4 w-4" />
            <span>Buy Deep Shekhar Singh a Coffee</span>
          </a>
        </section>
      </article>
    </div>
  );
}
