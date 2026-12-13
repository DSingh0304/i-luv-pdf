import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "Terms of Service for using I-Luv-PDF.",
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold tracking-tight">Terms of Service</h1>
      <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
        I-Luv-PDF is provided &ldquo;as is&rdquo; without warranties of any
        kind. You retain 100% ownership and responsibility for all documents you
        process using our tools. Always keep backups of critical files.
      </p>
    </div>
  );
}
