"use client";

import { useEffect, useState } from "react";
import { SupportBmcCard } from "./SupportBmcCard";

interface AdSlotProps {
  slotId?: string;
  variant: "leaderboard" | "rectangle";
}

export function AdSlot({ slotId = "default", variant }: AdSlotProps) {
  const clientId = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID;
  const [consentGranted, setConsentGranted] = useState(false);
  const [adBlocked, setAdBlocked] = useState(false);

  useEffect(() => {
    const check = () => {
      setConsentGranted(localStorage.getItem("iluvpdf-consent-v2") === "granted");
    };
    check();
    window.addEventListener("iluvpdf-consent-updated", check);
    return () => window.removeEventListener("iluvpdf-consent-updated", check);
  }, []);

  useEffect(() => {
    if (!clientId || !consentGranted) return;
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-iluvpdf-adsense="true"]'
    );
    if (!existing) {
      const script = document.createElement("script");
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${clientId}`;
      script.async = true;
      script.crossOrigin = "anonymous";
      script.dataset.iluvpdfAdsense = "true";
      script.onerror = () => setAdBlocked(true);
      document.head.appendChild(script);
    }
  }, [clientId, consentGranted]);

  const minHeightClass =
    variant === "leaderboard" ? "min-h-[90px]" : "min-h-[250px]";

  if (!clientId || !consentGranted || adBlocked) {
    return (
      <div className={`my-6 w-full ${minHeightClass} flex items-center`}>
        <div className="w-full">
          <SupportBmcCard compact />
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="Advertisement"
      className={`my-6 flex w-full flex-col items-center justify-center rounded-2xl border p-2 ${minHeightClass}`}
      style={{
        backgroundColor: "var(--bg-subtle)",
        borderColor: "var(--border-default)",
      }}
    >
      <span
        className="mb-1 text-[11px] uppercase tracking-wider"
        style={{ color: "var(--text-muted)" }}
      >
        Advertisement
      </span>
      <ins
        className="adsbygoogle block w-full"
        style={{ display: "block" }}
        data-ad-client={clientId}
        data-ad-slot={slotId}
        data-ad-format={variant === "leaderboard" ? "horizontal" : "rectangle"}
        data-full-width-responsive="true"
      />
    </aside>
  );
}
