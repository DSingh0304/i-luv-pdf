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
  rail: "min-h-[250px] w-full max-w-[300px]",
  "in-feed": "min-h-[120px] w-full",
};

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/**
 * Zero-CLS manual Google AdSense slot.
 *
 * In Auto Ads mode, callers pass placeholder labels (e.g. "footer-banner")
 * rather than numeric AdSense unit IDs; in that case we render nothing so
 * Auto Ads can place ads cleanly without emitting invalid <ins> TagErrors
 * or duplicating Buy Me a Coffee cards on every page.
 */
export function AdSlot({ slotId, variant, className = "" }: AdSlotProps) {
  const rawClientId = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID?.trim() || "";
  const clientId = /^ca-pub-\d{16}$/.test(rawClientId) ? rawClientId : "";
  const isNumericSlot = /^\d+$/.test(slotId);

  const insRef = useRef<HTMLModElement>(null);
  const pushedRef = useRef(false);
  const [unfilled, setUnfilled] = useState(false);

  useEffect(() => {
    if (!clientId || !isNumericSlot || pushedRef.current) return;

    const el = insRef.current;
    if (!el) return;

    const observer = new MutationObserver(() => {
      if (el.getAttribute("data-ad-status") === "unfilled") {
        setUnfilled(true);
      }
    });
    observer.observe(el, {
      attributes: true,
      attributeFilter: ["data-ad-status"],
    });

    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
      pushedRef.current = true;
    } catch {
      setUnfilled(true);
    }

    return () => observer.disconnect();
  }, [clientId, isNumericSlot]);

  if (!clientId || !isNumericSlot) {
    return null;
  }

  if (unfilled) {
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
        ref={insRef}
        className="adsbygoogle block h-full w-full"
        style={{ display: "block" }}
        data-ad-client={clientId}
        data-ad-slot={slotId}
        data-ad-format={variant === "banner" ? "horizontal" : "auto"}
        data-full-width-responsive="true"
      />
    </aside>
  );
}
