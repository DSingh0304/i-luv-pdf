"use client";

import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search, X } from "lucide-react";
import { TOOL_CATALOG } from "@/lib/tools/registry";
import { ToolIcon } from "../ui/ToolIcon";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const router = useRouter();

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return TOOL_CATALOG;
    return TOOL_CATALOG.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.slug.includes(q)
    );
  }, [query]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const navigateTo = (slug: string) => {
    onClose();
    router.push(`/tools/${slug}`);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length === 0 ? 0 : (prev + 1) % results.length
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length === 0 ? 0 : (prev - 1 + results.length) % results.length
      );
    } else if (e.key === "Enter" && results[activeIndex]) {
      e.preventDefault();
      navigateTo(results[activeIndex].slug);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-20 backdrop-blur-xs"
      onClick={onClose}
      onKeyDown={onKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search PDF tools"
        className="anim-scale-in w-full max-w-xl overflow-hidden rounded-2xl border border-line-1 bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-line-1 px-4 py-3">
          <Search className="h-4 w-4 text-ink-3" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any PDF tool (e.g. merge, compress, ocr, redact)..."
            className="w-full bg-transparent text-sm text-ink-1 placeholder:text-ink-3 outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="rounded-lg p-1 text-ink-3 hover:bg-subtle hover:text-ink-1"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul role="listbox" className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 ? (
            <li className="px-4 py-8 text-center text-sm text-ink-3">
              No matching PDF tools found.
            </li>
          ) : (
            results.map((tool, idx) => {
              const active = idx === activeIndex;
              return (
                <li key={tool.slug} role="option" aria-selected={active}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => navigateTo(tool.slug)}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition-colors ${
                      active ? "bg-subtle" : "hover:bg-subtle/60"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface border border-line-1">
                        <ToolIcon name={tool.iconName} className="h-4 w-4 text-brand" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink-1">
                          {tool.name}
                        </div>
                        <div className="truncate text-xs text-ink-2">
                          {tool.description}
                        </div>
                      </div>
                    </div>
                    <div className="ml-3 flex shrink-0 items-center gap-2">
                      <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-ink-3 border border-line-1">
                        {tool.mode === "client" ? "Local" : "Edge"}
                      </span>
                      <ArrowRight className="h-4 w-4 text-ink-3" />
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
