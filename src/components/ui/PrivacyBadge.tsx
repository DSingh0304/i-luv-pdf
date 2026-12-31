import { Cloud, ShieldCheck } from "lucide-react";
import type { ToolExecutionMode } from "@/lib/tools/types";

export function PrivacyBadge({ mode }: { mode: ToolExecutionMode }) {
  if (mode === "client") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-ok/25 bg-ok/10 px-2.5 py-1 text-[11px] font-semibold text-ok">
        <ShieldCheck className="h-3.5 w-3.5" />
        <span>Local • Zero Upload</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-warn/25 bg-warn/10 px-2.5 py-1 text-[11px] font-semibold text-warn">
      <Cloud className="h-3.5 w-3.5" />
      <span>Edge • Auto-deletes 15m</span>
    </span>
  );
}
