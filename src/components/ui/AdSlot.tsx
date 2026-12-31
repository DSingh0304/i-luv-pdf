"use client";

import { useEffect, useRef, useState } from "react";
import { SupportBmcCard } from "./SupportBmcCard";

interface AdSlotProps {
  slotId: string;
  variant: "banner" | "rail" | "in-feed";
  className?: string;
}

const SLOT_CLASSES: Record<AdSlotProps["variant"], string> = {
  banner: "min-h-[90px] w-full max-w-[728px]",
  rail: "min-h-[250px] w-[160px]",
  "in-feed": "min-h-[120px] w-full",
};

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

export function AdSlot({ slotId, variant, className = "" }: AdSlotProps) {
  const clientId = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID;
  const [consentGranted, setConsentGranted] = useState(false);
  const [adReady, setAdReady] = useState(false);
  const [adBlocked, setAdBlocked] = useState(false);
  const pushedRef = useRef(false);

  useEffect(() => {
    const syncConsent = () => {
      setConsentGranted(localStorage.getItem("iluvpdf-consent-v2") === "granted");
    };
    syncConsent();
    window.addEventListener("iluvpdf-consent-updated", syncConsent);
    return () => window.removeEventListener("iluvpdf-consent-updated", syncConsent);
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
      script.onload = () => setAdReady(true);
      script.onerror = () => {
        setAdReady(false);
        setAdBlocked(true);
      };
      document.head.appendChild(script);
    } else {
      setAdReady(true);
    }
  }, [clientId, consentGranted]);

  useEffect(() => {
    if (clientId && consentGranted && adReady && !pushedRef.current) {
      try {
        window.adsbygoogle = window.adsbygoogle || [];
        window.adsbygoogle.push({});
        pushedRef.current = true;
      } catch {
        setAdBlocked(true);
      }
    }
  }, [clientId, consentGranted, adReady]);

  const showRealAd = Boolean(clientId && consentGranted && adReady && !adBlocked);

  if (!showRealAd) {
    if (variant === "rail") {
      return (
        <aside
          aria-label="Support"
          data-ad-slot={slotId}
          className={`flex shrink-0 flex-col items-center justify-center rounded-2xl border border-line-1 bg-subtle p-3 text-center ${SLOT_CLASSES.rail} ${className}`}
        >
          <span className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
            Ad-Free Fallback
          </span>
          <p className="mt-2 text-xs text-ink-2">
            Zero uploads. Free forever.
          </p>
        </aside>
      );
    }

    return (
      <div
        data-ad-slot={slotId}
        className={`my-6 flex items-center ${SLOT_CLASSES[variant]} ${className}`}
      >
        <div className="w-full">
          <SupportBmcCard compact />
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="Advertisement"
      data-ad-slot={slotId}
      className={`my-6 flex shrink-0 flex-col items-center justify-center overflow-hidden rounded-2xl border border-line-1 bg-subtle p-2 text-center ${SLOT_CLASSES[variant]} ${className}`}
    >
      <span className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-3">
        Advertisement
      </span>
      <ins
        className="adsbygoogle block h-full w-full"
        style={{ display: "block" }}
        data-ad-client={clientId}
        data-ad-slot={slotId}
        data-ad-format={variant === "banner" ? "horizontal" : "rectangle"}
        data-full-width-responsive="true"
      />
    </aside>
  );
}
