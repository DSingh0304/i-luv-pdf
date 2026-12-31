"use client";

import { useState } from "react";
import Link from "next/link";
import { Coffee, Command, FileHeart, Menu, Search, Sparkles, X } from "lucide-react";
import { ThemeToggle } from "../ui/ThemeToggle";

interface NavbarProps {
  onOpenPalette: () => void;
}

export function Navbar({ onOpenPalette }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const bmcHandle = process.env.NEXT_PUBLIC_BMC_HANDLE || "ysinghc";
  const bmcUrl = `https://www.buymeacoffee.com/${bmcHandle}`;

  return (
    <header className="sticky top-0 z-40 border-b border-line-1 bg-surface/90 backdrop-blur-md">
      <div className="mx-auto flex h-[54px] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-base font-bold tracking-tight text-ink-1"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand text-brand-ink">
            <FileHeart className="h-4 w-4" />
          </span>
          <span>
            I-Luv-<span className="text-brand">PDF</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-6 text-sm font-medium md:flex">
          <Link href="/" className="text-ink-2 transition-colors hover:text-ink-1">
            Tools
          </Link>
          <Link
            href="/ai"
            className="inline-flex items-center gap-1.5 text-ink-2 transition-colors hover:text-ink-1"
          >
            <Sparkles className="h-3.5 w-3.5 text-brand" />
            <span>AI Assistant</span>
          </Link>
          <Link
            href="/support"
            className="text-ink-2 transition-colors hover:text-ink-1"
          >
            Support
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenPalette}
            aria-label="Search tools (Command+K)"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-line-1 bg-subtle px-3 text-xs font-medium text-ink-2 transition-colors hover:border-line-2 hover:text-ink-1"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden items-center gap-0.5 rounded border border-line-1 bg-surface px-1.5 py-0.5 font-mono text-[10px] sm:inline-flex">
              <Command className="h-2.5 w-2.5" />K
            </kbd>
          </button>

          <ThemeToggle />

          <a
            href={bmcUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden min-h-[40px] items-center gap-1.5 rounded-full bg-bmc px-3.5 py-1.5 text-xs font-bold text-[#0F172A] transition-transform hover:-translate-y-0.5 sm:inline-flex"
          >
            <Coffee className="h-3.5 w-3.5" />
            <span>Buy Me a Coffee</span>
          </a>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-line-1 bg-surface text-ink-2 md:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-line-1 bg-surface px-4 py-3 md:hidden"
        >
          <div className="flex flex-col gap-2 text-sm font-medium">
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className="rounded-xl px-3 py-2 text-ink-1 hover:bg-subtle"
            >
              All PDF Tools
            </Link>
            <Link
              href="/ai"
              onClick={() => setMobileOpen(false)}
              className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-ink-1 hover:bg-subtle"
            >
              <Sparkles className="h-4 w-4 text-brand" />
              <span>AI Assistant</span>
            </Link>
            <Link
              href="/support"
              onClick={() => setMobileOpen(false)}
              className="rounded-xl px-3 py-2 text-ink-1 hover:bg-subtle"
            >
              Support
            </Link>
            <a
              href={bmcUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-bmc px-3 py-2.5 text-xs font-bold text-[#0F172A]"
            >
              <Coffee className="h-4 w-4" />
              <span>Buy Me a Coffee</span>
            </a>
          </div>
        </nav>
      )}
    </header>
  );
}
