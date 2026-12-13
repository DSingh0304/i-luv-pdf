"use client";

import Link from "next/link";
import { Coffee, Command, FileHeart, Moon, Search, Sun } from "lucide-react";
import { useTheme } from "./ThemeProvider";

interface NavbarProps {
  onOpenPalette: () => void;
}

export function Navbar({ onOpenPalette }: NavbarProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-md"
      style={{
        backgroundColor: "color-mix(in srgb, var(--bg-surface) 88%, transparent)",
        borderColor: "var(--border-default)",
      }}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight"
          style={{ color: "var(--text-primary)" }}
        >
          <span
            className="flex h-9 w-9 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: "var(--brand-primary)" }}
          >
            <FileHeart className="h-5 w-5" />
          </span>
          <span>
            I-Luv-<span style={{ color: "var(--brand-primary)" }}>PDF</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-6 text-sm font-medium md:flex">
          <Link
            href="/tools/merge-pdf"
            className="transition-colors hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
          >
            Merge PDF
          </Link>
          <Link
            href="/tools/split-pdf"
            className="transition-colors hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
          >
            Split PDF
          </Link>
          <Link
            href="/tools/compress-pdf"
            className="transition-colors hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
          >
            Compress PDF
          </Link>
          <Link
            href="/tools/pdf-to-word"
            className="transition-colors hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
          >
            PDF to Word
          </Link>
          <Link
            href="/pipeline"
            className="transition-colors hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
          >
            Pipeline
          </Link>
          <Link
            href="/use-cases"
            className="transition-colors hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
          >
            Use Cases
          </Link>
          <Link
            href="/guides"
            className="transition-colors hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
          >
            Guides
          </Link>
          <Link
            href="/workbench"
            className="transition-colors hover:opacity-80"
            style={{ color: "var(--brand-primary)" }}
          >
            AI Workbench
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenPalette}
            className="flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border-default)",
              color: "var(--text-secondary)",
            }}
            aria-label="Search tools (Command+K)"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Search tools</span>
            <kbd
              className="hidden items-center gap-0.5 rounded border px-1.5 py-0.5 font-mono text-[10px] sm:inline-flex"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-default)",
              }}
            >
              <Command className="h-2.5 w-2.5" />K
            </kbd>
          </button>

          <Link
            href="/support"
            className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-transform hover:-translate-y-0.5"
            style={{
              backgroundColor: "var(--accent-bmc)",
              color: "#0F172A",
            }}
          >
            <Coffee className="h-3.5 w-3.5" />
            <span>Support</span>
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-9 w-9 items-center justify-center rounded-xl border transition-colors"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
              color: "var(--text-secondary)",
            }}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
          >
            {theme === "light" ? (
              <Moon className="h-4 w-4" />
            ) : (
              <Sun className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
