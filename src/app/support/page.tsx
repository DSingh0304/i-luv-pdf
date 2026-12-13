import type { Metadata } from "next";
import { Coffee, Server, ShieldCheck } from "lucide-react";
import { SupportBmcCard } from "@/components/monetization/SupportBmcCard";

export const metadata: Metadata = {
  title: "Support I-Luv-PDF",
  description: "Help keep I-Luv-PDF 100% free, fast, and privacy-first.",
};

export default function SupportPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <div
          className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold"
          style={{ backgroundColor: "var(--accent-bmc)", color: "#0F172A" }}
        >
          <Coffee className="h-3.5 w-3.5" />
          <span>Community Funded</span>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight">
          Support Free, Privacy-First PDF Tools
        </h1>
        <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          I-Luv-PDF will never lock core PDF tools behind paywalls or add
          watermarks. We run 100% on Cloudflare Serverless and browser WebAssembly
          to keep costs ultra-low.
        </p>
      </div>

      <SupportBmcCard />

      <div
        className="grid gap-4 rounded-2xl border p-6 sm:grid-cols-2"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-default)",
        }}
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Server className="h-4 w-4" style={{ color: "var(--brand-primary)" }} />
            <span>Infrastructure Transparency</span>
          </div>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Cloudflare Workers, R2 ephemeral storage, KV caching, and domain
            renewal cost ~$15–$25/month. Every coffee directly extends free hosting.
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <ShieldCheck className="h-4 w-4" style={{ color: "var(--status-success)" }} />
            <span>Zero Data Selling</span>
          </div>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            We never sell user documents or analytics. Non-intrusive Google
            AdSense ads only load with explicit cookie consent.
          </p>
        </div>
      </div>
    </div>
  );
}
