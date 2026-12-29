import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy | I-Luv-PDF",
  description: "How I-Luv-PDF protects your documents and handles Google AdSense cookies.",
};

export default function PrivacyPage() {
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
        <h1 className="text-2xl font-bold tracking-tight">Privacy Policy</h1>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">1. Local Browser PDF Processing</h2>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            All manual PDF tools and document previews run locally inside your browser using
            WebAssembly and HTML5 Canvas. Your PDF files are never uploaded to our servers.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">2. AI Assistant Prompts</h2>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            When using AI Mode, only your text prompt and basic metadata (page count and file count)
            are sent to plan tool actions. Your PDF file bytes remain on your device.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">3. Google AdSense &amp; Cookies</h2>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            We use Google AdSense to keep I-Luv-PDF free. AdSense scripts only activate after you
            grant consent via our cookie banner. You can manage ad personalization in Google Ads Settings.
          </p>
        </section>
      </div>
    </div>
  );
}
