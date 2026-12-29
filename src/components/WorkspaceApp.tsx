"use client";

import { useState } from "react";
import Link from "next/link";
import { Coffee, Sparkles, Wrench } from "lucide-react";
import { AiMode } from "./ai/AiMode";
import { ManualMode } from "./manual/ManualMode";
import { AdPlaceholder } from "./ui/AdPlaceholder";
import { ThemeSwitcher } from "./ui/ThemeSwitcher";

type WorkspaceMode = "ai" | "manual";

export function WorkspaceApp() {
  const [mode, setMode] = useState<WorkspaceMode>("ai");
  const bmcHandle = process.env.NEXT_PUBLIC_BMC_HANDLE || "ysinghc";
  const bmcUrl = `https://www.buymeacoffee.com/${bmcHandle}`;

  return (
    <div
      className="flex h-dvh flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-app)" }}
    >
      {/* Ultra-slim top bar */}
      <header
        className="flex h-[54px] shrink-0 items-center justify-between gap-3 border-b px-4 sm:px-5"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {/* Left: Minimal logo */}
        <div className="flex shrink-0 items-center gap-2">
          <span
            className="flex h-7 w-7 items-center justify-center rounded-lg"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
            aria-hidden="true"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M3.5 2H9.5L12.5 5V13.5C12.5 13.78 12.28 14 12 14H3.5C3.22 14 3 13.78 3 13.5V2.5C3 2.22 3.22 2 3.5 2Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <circle cx="8" cy="9.5" r="1.5" fill="var(--brand-dot)" />
            </svg>
          </span>
          <span className="hidden text-sm font-semibold tracking-tight sm:inline">
            I-Luv-PDF
          </span>
        </div>

        {/* Center: Animated 2-option segmented toggle */}
        <div
          role="tablist"
          aria-label="Workspace mode"
          className="relative grid grid-cols-2 rounded-xl border p-0.5"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-[9px] border shadow-xs transition-transform duration-250"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              transform: mode === "ai" ? "translateX(0%)" : "translateX(100%)",
              transitionTimingFunction: "var(--ease-out-expo)",
            }}
          />

          <button
            type="button"
            role="tab"
            aria-selected={mode === "ai"}
            onClick={() => setMode("ai")}
            className="relative z-10 inline-flex items-center justify-center gap-1.5 rounded-[9px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors sm:px-4"
            style={{
              color:
                mode === "ai" ? "var(--text-primary)" : "var(--text-muted)",
            }}
          >
            <Sparkles
              className="h-3.5 w-3.5"
              style={mode === "ai" ? { color: "var(--brand-dot)" } : undefined}
            />
            <span>AI Assistant</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === "manual"}
            onClick={() => setMode("manual")}
            className="relative z-10 inline-flex items-center justify-center gap-1.5 rounded-[9px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors sm:px-4"
            style={{
              color:
                mode === "manual"
                  ? "var(--text-primary)"
                  : "var(--text-muted)",
            }}
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Manual Tools</span>
          </button>
        </div>

        {/* Right: Theme Picker + Tasteful Buy Me a Coffee button */}
        <div className="flex shrink-0 items-center gap-2">
          <ThemeSwitcher />
          <a
            href={bmcUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all hover:opacity-90 active:scale-[0.98]"
            style={{
              backgroundColor: "var(--bmc-bg)",
              borderColor: "var(--bmc-border)",
              color: "var(--bmc-fg)",
            }}
            aria-label="Buy Me a Coffee"
          >
            <Coffee className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Buy Me a Coffee</span>
          </a>
        </div>
      </header>

      {/* Main stage — uses full 16:9 desktop width efficiently */}
      <div className="flex min-h-0 flex-1 items-stretch gap-4 px-4 pt-3 pb-3">
        <div className="hidden items-center min-[1880px]:flex">
          <AdPlaceholder slotId="rail-left" variant="rail" />
        </div>

        <main className="flex min-h-0 w-full flex-1 flex-col">
          <div
            role="tabpanel"
            aria-label="AI Assistant workspace"
            className={mode === "ai" ? "flex h-full min-h-0 flex-1 flex-col" : "hidden"}
          >
            <AiMode />
          </div>

          <div
            role="tabpanel"
            aria-label="Manual Tools workspace"
            className={mode === "manual" ? "flex h-full min-h-0 flex-1 flex-col" : "hidden"}
          >
            <ManualMode />
          </div>
        </main>

        <div className="hidden items-center min-[1880px]:flex">
          <AdPlaceholder slotId="rail-right" variant="rail" />
        </div>
      </div>

      {/* Slim bottom advertisement banner (CLS-safe) + AdSense-required footer links */}
      <footer className="flex shrink-0 flex-col items-center justify-center gap-1.5 px-4 pb-2.5">
        <AdPlaceholder slotId="bottom-banner" variant="banner" />
        <nav
          aria-label="Legal and info"
          className="flex flex-wrap items-center justify-center gap-3 text-[11px]"
          style={{ color: "var(--text-muted)" }}
        >
          <Link href="/about" className="hover:underline">About</Link>
          <span aria-hidden="true">·</span>
          <Link href="/privacy" className="hover:underline">Privacy Policy</Link>
          <span aria-hidden="true">·</span>
          <Link href="/terms" className="hover:underline">Terms</Link>
          <span aria-hidden="true">·</span>
          <Link href="/contact" className="hover:underline">Contact</Link>
        </nav>
      </footer>
    </div>
  );
}
