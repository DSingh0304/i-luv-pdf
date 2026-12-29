"use client";

import { useEffect, useRef, useState } from "react";
import { Coffee, ShieldCheck } from "lucide-react";

interface AdPlaceholderProps {
  slotId: string;
  variant: "rail" | "banner" | "card";
  className?: string;
}

const DIMENSIONS: Record<AdPlaceholderProps["variant"], string> = {
  rail: "min-h-[360px] w-[160px]",
  banner: "min-h-[54px] w-full max-w-[728px]",
  card: "min-h-[250px] w-full",
};

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

export function AdPlaceholder({
  slotId,
  variant,
  className = "",
}: AdPlaceholderProps) {
  const clientId = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID;
  const bmcHandle = process.env.NEXT_PUBLIC_BMC_HANDLE || "ysinghc";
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

  return (
    <aside
      aria-label="Advertisement"
      data-ad-slot={slotId}
      className={`relative flex shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl border px-3 py-2 text-center ${DIMENSIONS[variant]} ${className}`}
      style={{
        backgroundColor: "var(--ad-bg)",
        borderColor: "var(--ad-border)",
        color: "var(--text-muted)",
      }}
    >
      {showRealAd ? (
        <>
          <span className="mb-1 font-mono text-[9px] uppercase tracking-[0.14em] opacity-65">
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
        </>
      ) : variant === "banner" ? (
        <div className="flex flex-wrap items-center justify-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" style={{ color: "var(--status-ok)" }} />
            <span>100% Private · Processed Locally in Your Browser</span>
          </span>
          <a
            href={`https://www.buymeacoffee.com/${bmcHandle}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold underline"
            style={{ color: "var(--text-primary)" }}
          >
            <Coffee className="h-3 w-3" />
            <span>Support Free Tools</span>
          </a>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 px-2">
          <ShieldCheck className="h-5 w-5" style={{ color: "var(--status-ok)" }} />
          <p className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
            Zero Uploads. Zero Watermarks.
          </p>
          <a
            href={`https://www.buymeacoffee.com/${bmcHandle}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-opacity hover:opacity-85"
            style={{
              backgroundColor: "var(--bmc-bg)",
              borderColor: "var(--bmc-border)",
              color: "var(--bmc-fg)",
            }}
          >
            <Coffee className="h-3 w-3" />
            <span>Buy Me a Coffee</span>
          </a>
        </div>
      )}
    </aside>
  );
}
