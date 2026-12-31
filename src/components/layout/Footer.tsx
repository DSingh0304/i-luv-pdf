import Link from "next/link";
import { AdSlot } from "../ui/AdSlot";

export function Footer() {
  return (
    <footer className="mt-12 border-t border-line-1 bg-surface px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col items-center gap-6">
        <AdSlot slotId="footer-banner" variant="banner" />

        <div className="flex w-full flex-col items-center justify-between gap-4 border-t border-line-1 pt-6 text-xs text-ink-3 sm:flex-row">
          <span>
            © {new Date().getFullYear()} I-Luv-PDF · Built by Deep Shekhar Singh · Privacy-First Browser &amp; Cloudflare Serverless PDF Tools
          </span>
          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-4">
            <Link href="/about" className="hover:text-ink-1 hover:underline">
              About
            </Link>
            <Link href="/privacy" className="hover:text-ink-1 hover:underline">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-ink-1 hover:underline">
              Terms
            </Link>
            <Link href="/contact" className="hover:text-ink-1 hover:underline">
              Contact
            </Link>
            <Link href="/support" className="hover:text-ink-1 hover:underline">
              Support
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
