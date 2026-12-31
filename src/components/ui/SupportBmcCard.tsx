import { Coffee, ExternalLink, Heart } from "lucide-react";

interface SupportBmcCardProps {
  compact?: boolean;
  processingMs?: number;
}

export function SupportBmcCard({
  compact = false,
  processingMs,
}: SupportBmcCardProps) {
  const handle = process.env.NEXT_PUBLIC_BMC_HANDLE || "ysinghc";
  const bmcUrl = `https://www.buymeacoffee.com/${handle}`;

  return (
    <div
      className={`rounded-2xl border border-line-1 bg-surface ${
        compact ? "p-4" : "p-6"
      }`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-bold text-ink-1">
            <Heart className="h-4 w-4 text-brand" />
            <span>
              {processingMs !== undefined
                ? `Processed locally in ${(processingMs / 1000).toFixed(2)}s with zero uploads`
                : "Keep I-Luv-PDF 100% Free & Ad-Light"}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-ink-2">
            No paywalls, no watermarks, no file tracking. Maintained by{" "}
            <strong className="font-semibold text-ink-1">Yuvraj &amp; Deep</strong>.
            If this saved you time, consider buying a coffee to cover Cloudflare
            &amp; domain costs.
          </p>
        </div>

        <a
          href={bmcUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-xl bg-bmc px-4 py-2 text-xs font-bold text-[#0F172A] shadow-xs transition-transform hover:-translate-y-0.5"
        >
          <Coffee className="h-4 w-4" />
          <span>Buy Yuvraj &amp; Deep a Coffee</span>
          <ExternalLink className="h-3 w-3 opacity-70" />
        </a>
      </div>
    </div>
  );
}
