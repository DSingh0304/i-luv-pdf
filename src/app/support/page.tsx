import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  Coffee,
  ExternalLink,
  Heart,
  Server,
  ShieldCheck,
  Star,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Support I-Luv-PDF — Keep Every Tool Free",
  description:
    "Help keep I-Luv-PDF 100% free, fast, and privacy-first with zero paywalls and zero file uploads.",
  alternates: {
    canonical: "/support",
  },
};

const COST_ITEMS = [
  { label: "Cloudflare Workers & Edge DNS", monthly: "$5 / mo" },
  { label: "Custom Domain & TLS", monthly: "$2 / mo" },
  { label: "AI Planner Inference Quota", monthly: "$12 / mo" },
];

const SUPPORT_FAQS = [
  {
    q: "Why is I-Luv-PDF free without file size paywalls?",
    a: "All 29 PDF tools run directly inside your browser using WebAssembly and Web Workers. Because your files never touch our servers for processing, our compute cost stays tiny.",
  },
  {
    q: "What does supporting on Buy Me a Coffee fund?",
    a: "Contributions cover domain renewal, Cloudflare Workers edge routing, and free daily AI Assistant runs so nobody hits a paywall.",
  },
  {
    q: "I use an ad blocker — is that okay?",
    a: "Yes! Every tool works identically with or without an ad blocker. When an ad slot is blocked or consent is declined, we show a subtle support card with zero nag popups.",
  },
];

export default function SupportPage() {
  const handle = process.env.NEXT_PUBLIC_BMC_HANDLE || "ysinghc";
  const bmcUrl = `https://www.buymeacoffee.com/${handle}`;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-12">
      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-ink-3 hover:text-ink-1"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Workspace</span>
      </Link>

      <div className="space-y-8">
        {/* Hero */}
        <section className="rounded-2xl border border-line-1 bg-surface p-6 sm:p-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand-wash px-3 py-1 text-xs font-semibold text-brand">
            <Heart className="h-3.5 w-3.5" />
            <span>Community Supported · Zero Paywalls</span>
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink-1 sm:text-3xl">
            Keep I-Luv-PDF Fast, Private &amp; 100% Free
          </h1>
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-ink-2">
            Built by <strong className="font-semibold text-ink-1">Deep Shekhar Singh</strong>.
            Every PDF merge, split, compress, redact, and AI edit runs privately in
            your browser. No account required, no watermarks added, and no daily
            paywalls.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a
              href={bmcUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-bmc px-5 py-2.5 text-sm font-bold text-[#0F172A] shadow-xs transition-transform hover:-translate-y-0.5"
            >
              <Coffee className="h-4 w-4" />
              <span>Buy Deep Shekhar Singh a Coffee</span>
              <ExternalLink className="h-3.5 w-3.5 opacity-70" />
            </a>

            <a
              href="https://github.com/ysinghc/i-luv-pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-line-1 bg-subtle px-4 py-2.5 text-sm font-semibold text-ink-1 hover:border-line-2"
            >
              <Star className="h-4 w-4 text-warn" />
              <span>Star on GitHub</span>
              <ExternalLink className="h-3.5 w-3.5 opacity-60" />
            </a>
          </div>
        </section>

        {/* Monthly Cost Meter */}
        <section className="rounded-2xl border border-line-1 bg-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-brand" />
              <h2 className="text-base font-bold text-ink-1">
                Monthly Operating Cost Breakdown
              </h2>
            </div>
            <span className="font-mono text-xs font-semibold text-ink-2">
              ~$19 / month total
            </span>
          </div>

          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-subtle">
            <div className="h-full w-2/3 rounded-full bg-ok" />
          </div>
          <p className="mt-2 text-xs text-ink-3">
            Running client-first architecture keeps server bills minimal—every
            coffee covers weeks of free public access.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {COST_ITEMS.map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-line-1 bg-subtle p-3.5"
              >
                <div className="font-mono text-sm font-bold text-ink-1">
                  {item.monthly}
                </div>
                <div className="mt-1 text-xs text-ink-2">{item.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Ad-block & privacy note */}
        <section className="rounded-2xl border border-line-1 bg-surface p-6">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-ok" />
            <div>
              <h2 className="text-sm font-bold text-ink-1">
                Ad-Blocker &amp; Consent Friendly
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">
                We respect your privacy choices and Consent Mode v2 settings. If you
                block ads or decline ad cookies, every tool stays unlocked and fast.
                Sharing I-Luv-PDF with a friend or starring on GitHub helps just as
                much.
              </p>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="space-y-3">
          <h2 className="text-base font-bold text-ink-1">
            Frequently Asked Questions
          </h2>
          <div className="space-y-2.5">
            {SUPPORT_FAQS.map((faq) => (
              <details
                key={faq.q}
                className="rounded-xl border border-line-1 bg-surface p-4"
              >
                <summary className="cursor-pointer text-sm font-semibold text-ink-1">
                  {faq.q}
                </summary>
                <p className="mt-2 text-xs leading-relaxed text-ink-2">
                  {faq.a}
                </p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
