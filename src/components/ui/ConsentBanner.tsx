"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const CONSENT_KEY = "iluvpdf-consent-v2";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function ConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    window.dataLayer = window.dataLayer || [];
    window.gtag =
      window.gtag ||
      function gtag(...args: unknown[]) {
        window.dataLayer?.push(args);
      };

    const saved = localStorage.getItem(CONSENT_KEY);
    if (!saved) {
      window.gtag("consent", "default", {
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
        analytics_storage: "denied",
      });
      setVisible(true);
    } else if (saved === "granted") {
      window.gtag("consent", "update", {
        ad_storage: "granted",
        ad_user_data: "granted",
        ad_personalization: "granted",
        analytics_storage: "granted",
      });
    }
  }, []);

  const choose = (choice: "granted" | "denied") => {
    localStorage.setItem(CONSENT_KEY, choice);
    window.gtag?.("consent", "update", {
      ad_storage: choice,
      ad_user_data: choice,
      ad_personalization: choice,
      analytics_storage: choice,
    });
    window.dispatchEvent(new CustomEvent("iluvpdf-consent-updated", { detail: choice }));
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie consent"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-2xl rounded-2xl border p-4 shadow-lg sm:p-5"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          Your PDFs stay in your browser with zero uploads. We use cookies only
          for non-intrusive Google AdSense ads to keep all tools free.{" "}
          <Link href="/privacy" className="underline">
            Privacy Policy
          </Link>
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => choose("denied")}
            className="rounded-xl border px-3 py-1.5 text-xs font-medium"
            style={{
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            Essential Only
          </button>
          <button
            type="button"
            onClick={() => choose("granted")}
            className="rounded-xl px-3.5 py-1.5 text-xs font-semibold"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
          >
            Accept Ads
          </button>
        </div>
      </div>
    </div>
  );
}
