import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How I-Luv-PDF handles your documents, local cache, and Google AdSense cookies.",
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold tracking-tight">Privacy Policy</h1>
      <section className="space-y-2">
        <h2 className="text-lg font-bold">1. Local Browser Processing</h2>
        <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          Client-side tools (Merge, Split, Rotate, Watermark, Compress, OCR,
          Redact, Sign, and PDF conversions) execute entirely inside your web
          browser. Your files are never uploaded to our servers.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-bold">2. Local IndexedDB Cache</h2>
        <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          Processed results may be cached locally in your browser&apos;s
          IndexedDB (up to 50 MB / 24 hours) to enable instant tool chaining. You
          can clear browser site data at any time.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-bold">3. Google AdSense &amp; Cookies</h2>
        <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          We use Google AdSense to keep all tools free. AdSense scripts only
          activate after you grant cookie consent via our Consent Mode v2 banner.
          Google may use cookies to serve ads based on prior visits; you can opt
          out via Google Ads Settings.
        </p>
      </section>
    </div>
  );
}
