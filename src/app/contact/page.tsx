import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Contact | I-Luv-PDF",
  description: "Contact the I-Luv-PDF team.",
};

export default function ContactPage() {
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
        <h1 className="text-2xl font-bold tracking-tight">Contact</h1>
        <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          Have feedback, a feature request, or a bug report? Open an issue on our GitHub repository
          or support the project via Buy Me a Coffee.
        </p>
      </div>
    </div>
  );
}
