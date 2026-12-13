import { Coffee, ExternalLink, Heart } from "lucide-react";

interface SupportBmcCardProps {
  compact?: boolean;
  processingMs?: number;
}

export function SupportBmcCard({ compact = false, processingMs }: SupportBmcCardProps) {
  const handle = process.env.NEXT_PUBLIC_BMC_HANDLE || "iluvpdf";
  const bmcUrl = `https://www.buymeacoffee.com/${handle}`;

  return (
    <div
      className={`rounded-2xl border ${compact ? "p-4" : "p-6"}`}
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-default)",
      }}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Heart className="h-4 w-4" style={{ color: "var(--brand-primary)" }} />
            <span>
              {processingMs !== undefined
                ? `Processed locally in ${(processingMs / 1000).toFixed(2)}s — zero uploads`
                : "Keep I-Luv-PDF 100% Free & Ad-Light"}
            </span>
          </div>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            No paywalls, no watermarks, no file tracking. If this saved you time,
            consider buying me a coffee to cover Cloudflare &amp; domain costs.
          </p>
        </div>

        <a
          href={bmcUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold shadow-sm transition-transform hover:-translate-y-0.5"
          style={{
            backgroundColor: "var(--accent-bmc)",
            color: "#0F172A",
          }}
        >
          <Coffee className="h-4 w-4" />
          <span>Buy Me a Coffee</span>
          <ExternalLink className="h-3 w-3 opacity-70" />
        </a>
      </div>
    </div>
  );
}
