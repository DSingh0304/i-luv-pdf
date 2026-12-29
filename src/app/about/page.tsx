import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "About | I-Luv-PDF",
  description: "About I-Luv-PDF — fast, privacy-first AI and manual PDF workspace.",
};

export default function AboutPage() {
  return (
    <div
      className="min-h-dvh px-4 py-12 sm:px-6"
      style={{ backgroundColor: "var(--bg-app)", color: "var(--text-primary)" }}
    >
      <div
        className="mx-auto max-w-3xl space-y-6 rounded-2xl border p-6 sm:p-8"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <Link href="/" className="text-xs font-medium underline" style={{ color: "var(--text-muted)" }}>
          ← Back to Workspace
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">About I-Luv-PDF</h1>
        <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          I-Luv-PDF combines an AI-powered natural-language PDF assistant (with an immutable v0
          audit trail and per-step revert) with a full suite of visual manual PDF studios—merging,
          splitting, compressing, watermarking, redacting, OCR, and converting—running privately in
          your browser on Cloudflare Workers.
        </p>
      </div>
    </div>
  );
}
