import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service | I-Luv-PDF",
  description: "Terms of Service for using I-Luv-PDF.",
};

export default function TermsPage() {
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
        <h1 className="text-2xl font-bold tracking-tight">Terms of Service</h1>
        <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          I-Luv-PDF is provided &ldquo;as is&rdquo; without warranties of any kind. You retain 100%
          ownership and responsibility for all documents you process. Always keep backups of
          important files before editing or redacting.
        </p>
      </div>
    </div>
  );
}
