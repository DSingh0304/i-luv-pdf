import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { PdfToolDefinition } from "@/lib/tools/types";
import { ToolIcon } from "./ToolIcon";

export function ToolCard({ tool }: { tool: PdfToolDefinition }) {
  return (
    <Link
      href={`/tools/${tool.slug}`}
      className="group flex flex-col justify-between rounded-2xl border border-line-1 bg-surface p-4 transition-all hover:-translate-y-0.5 hover:border-line-2 hover:shadow-sm"
    >
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-subtle">
            <ToolIcon name={tool.iconName} className="h-5 w-5 text-brand" />
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
              tool.mode === "client"
                ? "bg-ok/10 text-ok"
                : "bg-warn/10 text-warn"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                tool.mode === "client" ? "bg-ok" : "bg-warn"
              }`}
            />
            {tool.mode === "client" ? "Local" : "Edge"}
          </span>
        </div>

        <h3 className="text-sm font-bold text-ink-1">{tool.name}</h3>
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-2">
          {tool.description}
        </p>
      </div>

      <div className="mt-3 flex items-center gap-1 text-xs font-semibold text-brand opacity-85 transition-opacity group-hover:opacity-100">
        <span>Open</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </div>
    </Link>
  );
}
