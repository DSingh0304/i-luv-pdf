import Link from "next/link";
import { Coffee, ShieldCheck } from "lucide-react";

export function Footer() {
  return (
    <footer
      className="mt-16 border-t py-12"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-default)",
      }}
    >
      <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-base font-bold">
            <span>I-Luv-PDF</span>
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{
                backgroundColor: "var(--bg-subtle)",
                color: "var(--status-success)",
              }}
            >
              <ShieldCheck className="h-3 w-3" />
              Privacy-First
            </span>
          </div>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Fast, zero-clutter PDF tools powered by browser WebAssembly and
            Cloudflare Serverless. Your files stay private.
          </p>
        </div>

        <div>
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Popular Tools
          </h3>
          <ul className="space-y-2 text-sm" style={{ color: "var(--text-secondary)" }}>
            <li><Link href="/tools/merge-pdf" className="hover:underline">Merge PDF</Link></li>
            <li><Link href="/use-cases/compress-pdf-under-100kb" className="hover:underline">Compress Under 100KB</Link></li>
            <li><Link href="/use-cases" className="hover:underline">All Use Cases</Link></li>
            <li><Link href="/guides" className="hover:underline">PDF Guides</Link></li>
            <li><Link href="/workbench" className="hover:underline">AI Workbench</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Company & Legal
          </h3>
          <ul className="space-y-2 text-sm" style={{ color: "var(--text-secondary)" }}>
            <li><Link href="/about" className="hover:underline">About</Link></li>
            <li><Link href="/privacy" className="hover:underline">Privacy Policy</Link></li>
            <li><Link href="/terms" className="hover:underline">Terms of Service</Link></li>
            <li><Link href="/contact" className="hover:underline">Contact</Link></li>
          </ul>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Keep It Free
          </h3>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            No paywalls, no watermarks. Supported by non-intrusive ads and community coffees.
          </p>
          <Link
            href="/support"
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-transform hover:-translate-y-0.5"
            style={{
              backgroundColor: "var(--accent-bmc)",
              color: "#0F172A",
            }}
          >
            <Coffee className="h-4 w-4" />
            Buy Me a Coffee
          </Link>
        </div>
      </div>

      <div
        className="mx-auto mt-10 flex max-w-7xl flex-col items-center justify-between gap-2 border-t px-4 pt-6 text-xs sm:flex-row sm:px-6 lg:px-8"
        style={{
          borderColor: "var(--border-default)",
          color: "var(--text-muted)",
        }}
      >
        <span>© {new Date().getFullYear()} I-Luv-PDF. 100% Cloudflare Serverless.</span>
        <span>Zero-CLS AdSense &amp; Privacy-First Architecture</span>
      </div>
    </footer>
  );
}
