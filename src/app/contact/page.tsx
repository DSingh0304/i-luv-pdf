import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contact",
  description: "Contact the I-Luv-PDF team.",
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold tracking-tight">Contact</h1>
      <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
        Found a bug, have a feature request, or want to report a privacy
        concern? Open an issue on our GitHub repository or reach out via our
        Buy Me a Coffee supporter page.
      </p>
    </div>
  );
}
