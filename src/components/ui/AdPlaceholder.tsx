"use client";

import { useEffect, useState } from "react";

interface AdPlaceholderProps {
  slotId: string;
  variant: "rail" | "banner" | "card";
  className?: string;
}

const DIMENSIONS: Record<AdPlaceholderProps["variant"], string> = {
  rail: "h-[360px] w-[128px]",
  banner: "h-[46px] w-full max-w-[728px]",
  card: "h-[140px] w-full",
};

const PLACEHOLDER_COPY: Record<AdPlaceholderProps["variant"], string> = {
  rail: "128 × 360",
  banner: "728 × 46",
  card: "300 × 140",
};

export function AdPlaceholder({
  slotId,
  variant,
  className = "",
}: AdPlaceholderProps) {
  const clientId = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID;
  const [adReady, setAdReady] = useState(false);

  useEffect(() => {
    if (!clientId) return;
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
      script.onerror = () => setAdReady(false);
      document.head.appendChild(script);
    } else {
      setAdReady(true);
    }
  }, [clientId]);

  return (
    <aside
      aria-label="Advertisement"
      data-ad-slot={slotId}
      className={`relative flex shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed text-center select-none ${DIMENSIONS[variant]} ${className}`}
      style={{
        backgroundColor: "var(--ad-bg)",
        borderColor: "var(--ad-border)",
        color: "var(--text-muted)",
      }}
    >
      <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] opacity-75">
        Advertisement
      </span>

      {clientId && adReady ? (
        <ins
          className="adsbygoogle block h-full w-full"
          style={{ display: "block" }}
          data-ad-client={clientId}
          data-ad-slot={slotId}
          data-ad-format={variant === "banner" ? "horizontal" : "rectangle"}
          data-full-width-responsive="true"
        />
      ) : (
        <span className="mt-1 font-mono text-[10px] opacity-55">
          Slot · {PLACEHOLDER_COPY[variant]}
        </span>
      )}
    </aside>
  );
}
