import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "About",
  description: "About I-Luv-PDF — privacy-first PDF utilities on Cloudflare Serverless.",
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold tracking-tight">About I-Luv-PDF</h1>
      <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
        I-Luv-PDF is a modern, privacy-first PDF toolkit built with Next.js,
        WebAssembly, and Cloudflare Serverless. Most tools run directly inside
        your browser so sensitive documents never leave your device.
      </p>
      <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
        Our mission is simple: deliver every essential PDF workflow—merging,
        splitting, compressing, converting, OCR, signing, and redacting—with
        clean design, instant local caching, and zero dark patterns.
      </p>
    </div>
  );
}
