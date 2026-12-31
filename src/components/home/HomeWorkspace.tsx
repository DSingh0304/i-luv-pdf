"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  FileUp,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { saveHandoffFiles } from "@/lib/cache/handoff-store";
import {
  CATEGORY_LABELS,
  getCompatibleToolsForMime,
  TOOL_CATALOG,
} from "@/lib/tools/registry";
import type { InputFilePayload, ToolCategory } from "@/lib/tools/types";
import { AdSlot } from "../ui/AdSlot";
import { SupportBmcCard } from "../ui/SupportBmcCard";
import { ToolCard } from "../ui/ToolCard";

const CATEGORIES = Object.keys(CATEGORY_LABELS) as ("all" | ToolCategory)[];
const CATEGORY_STORAGE_KEY = "iluvpdf-home-category";

export function HomeWorkspace() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [droppedFiles, setDroppedFiles] = useState<File[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>("merge-pdf");
  const [navigating, setNavigating] = useState(false);

  const [category, setCategory] = useState<"all" | ToolCategory>("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const saved = sessionStorage.getItem(CATEGORY_STORAGE_KEY) as
      | ("all" | ToolCategory)
      | null;
    if (saved && saved in CATEGORY_LABELS) {
      setCategory(saved);
    }
  }, []);

  const selectCategory = (cat: "all" | ToolCategory) => {
    setCategory(cat);
    sessionStorage.setItem(CATEGORY_STORAGE_KEY, cat);
  };

  const compatibleTools = useMemo(() => {
    if (droppedFiles.length === 0) return [];
    const mime = droppedFiles[0].type || "application/pdf";
    return getCompatibleToolsForMime(mime);
  }, [droppedFiles]);

  useEffect(() => {
    if (compatibleTools.length > 0 && !compatibleTools.some((t) => t.slug === selectedSlug)) {
      setSelectedSlug(compatibleTools[0].slug);
    }
  }, [compatibleTools, selectedSlug]);

  const filteredTools = useMemo(() => {
    const q = search.trim().toLowerCase();
    return TOOL_CATALOG.filter((t) => {
      if (category !== "all" && t.category !== category) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.slug.includes(q)
      );
    });
  }, [category, search]);

  const handleFilesAdded = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setDroppedFiles((prev) => [...prev, ...Array.from(list)]);
  };

  const handleContinue = async (targetPath?: string) => {
    if (droppedFiles.length === 0 || navigating) return;
    setNavigating(true);
    try {
      const payloads: InputFilePayload[] = await Promise.all(
        droppedFiles.map(async (f) => ({
          name: f.name,
          mimeType: f.type || "application/pdf",
          bytes: new Uint8Array(await f.arrayBuffer()),
        }))
      );
      const chainId = await saveHandoffFiles(payloads);
      const dest = targetPath || `/tools/${selectedSlug}`;
      router.push(`${dest}?chain=${encodeURIComponent(chainId)}`);
    } finally {
      setNavigating(false);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    handleFilesAdded(e.dataTransfer.files);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      inputRef.current?.click();
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      {/* Hero */}
      <section className="mx-auto max-w-3xl space-y-3 text-center">
        <h1 className="text-3xl font-bold tracking-tight text-ink-1 sm:text-5xl">
          Every PDF &amp; Image tool you need,{" "}
          <span className="text-brand">privately in your browser</span>.
        </h1>
        <p className="mx-auto max-w-2xl text-sm leading-relaxed text-ink-2 sm:text-base">
          Merge, split, compress, convert, OCR, redact PDFs, plus convert,
          compress, resize, crop, watermark, and strip EXIF from images in seconds.
        </p>
      </section>

      {/* Universal Dropzone (180px) */}
      <section className="mx-auto max-w-3xl space-y-3">
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={onKeyDown}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex min-h-[180px] flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-all ${
            dragging
              ? "scale-[1.01] border-brand bg-brand-wash"
              : "border-line-2 bg-surface hover:border-brand/60"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.jpg,.jpeg,.png,.webp,.avif,.bmp,.gif,.svg,.docx,.pptx,.xlsx,.html"
            className="hidden"
            onChange={(e) => {
              handleFilesAdded(e.target.files);
              e.target.value = "";
            }}
          />
          <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-brand text-brand-ink">
            <FileUp className="h-5 w-5" />
          </span>
          <p className="text-sm font-semibold text-ink-1 sm:text-base">
            Drop PDF, images, or Office files here, or click to browse
          </p>
          <p className="mt-1 text-xs text-ink-3">
            Auto-detects file type · Preloads directly into your chosen tool or AI Assistant
          </p>
        </div>

        <div aria-live="polite">
          {droppedFiles.length > 0 && (
            <div className="anim-fade-up space-y-3 rounded-2xl border border-line-1 bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {droppedFiles.map((f, idx) => (
                    <span
                      key={`${f.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line-1 bg-subtle px-2.5 py-1 text-xs font-medium text-ink-1"
                    >
                      <span className="max-w-[160px] truncate">{f.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${f.name}`}
                        onClick={() =>
                          setDroppedFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-ink-3 hover:text-ink-1"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setDroppedFiles([])}
                  className="text-xs font-medium text-ink-3 underline hover:text-ink-1"
                >
                  Clear all
                </button>
              </div>

              {compatibleTools.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-ink-2">
                    Compatible tools ({compatibleTools.length}):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {compatibleTools.slice(0, 10).map((t) => {
                      const active = selectedSlug === t.slug;
                      return (
                        <button
                          key={t.slug}
                          type="button"
                          onClick={() => setSelectedSlug(t.slug)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                            active
                              ? "border-brand bg-brand text-brand-ink"
                              : "border-line-1 bg-subtle text-ink-2 hover:border-line-2"
                          }`}
                        >
                          {t.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={navigating}
                  onClick={() => void handleContinue("/ai")}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line-2 bg-surface px-4 py-2 text-xs font-semibold text-ink-1 hover:bg-subtle disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-brand" />
                  <span>Open in AI Assistant</span>
                </button>
                <button
                  type="button"
                  disabled={navigating}
                  onClick={() => void handleContinue()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-brand-ink hover:opacity-90 disabled:opacity-50"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Sticky Category Tabs + Search + Tool Grid */}
      <section className="space-y-6">
        <div className="sticky top-[54px] z-20 -mx-4 border-y border-line-1 bg-canvas/95 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className="mx-auto flex max-w-7xl flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => selectCategory(cat)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "border-brand bg-brand text-brand-ink"
                        : "border-line-1 bg-surface text-ink-2 hover:border-line-2 hover:text-ink-1"
                    }`}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>

            <div className="flex h-10 items-center gap-2 rounded-xl border border-line-1 bg-surface px-3 md:w-64">
              <Search className="h-4 w-4 text-ink-3" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter 29 tools..."
                aria-label="Filter PDF tools"
                className="w-full bg-transparent text-xs text-ink-1 placeholder:text-ink-3 outline-none"
              />
            </div>
          </div>
        </div>

        {filteredTools.length === 0 ? (
          <div className="rounded-2xl border border-line-1 bg-surface px-6 py-12 text-center">
            <p className="text-sm font-semibold text-ink-1">
              No tools match &ldquo;{search}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                selectCategory("all");
              }}
              className="mt-3 rounded-xl border border-line-2 px-4 py-2 text-xs font-semibold text-ink-2 hover:bg-subtle"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {filteredTools.map((tool) => (
              <ToolCard key={tool.slug} tool={tool} />
            ))}
          </div>
        )}
      </section>

      {/* In-feed Ad / BMC Fallback */}
      <AdSlot slotId="home-in-feed" variant="in-feed" />

      {/* Trust Strip */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-line-1 bg-surface p-5">
          <ShieldCheck className="h-5 w-5 text-ok" />
          <h2 className="mt-2.5 text-sm font-bold text-ink-1">
            Local Browser Processing
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">
            Core PDF tools run inside your browser via WebAssembly, with zero uploads
            for contracts, IDs, or bank statements.
          </p>
        </div>
        <div className="rounded-2xl border border-line-1 bg-surface p-5">
          <Lock className="h-5 w-5 text-brand" />
          <h2 className="mt-2.5 text-sm font-bold text-ink-1">
            Immutable v0 + Per-Step Revert
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">
            In AI Assistant mode, every edit is tracked from your untouched
            original and can be reverted individually.
          </p>
        </div>
        <div className="rounded-2xl border border-line-1 bg-surface p-5">
          <Clock className="h-5 w-5 text-warn" />
          <h2 className="mt-2.5 text-sm font-bold text-ink-1">
            Zero Paywalls, Instant Cache
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">
            Chain tools like Merge → Compress → Protect via local IndexedDB cache
            without re-uploading.
          </p>
        </div>
      </section>

      {/* How It Works */}
      <section className="rounded-2xl border border-line-1 bg-surface p-6">
        <h2 className="text-base font-bold text-ink-1">How I-Luv-PDF Works</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <span className="font-mono text-xs font-bold text-brand">01</span>
            <h3 className="mt-1 text-sm font-semibold text-ink-1">
              Drop Your Files
            </h3>
            <p className="mt-1 text-xs text-ink-2">
              Drag any PDF, image, or Office document onto the dropzone or pick a
              specific tool.
            </p>
          </div>
          <div>
            <span className="font-mono text-xs font-bold text-brand">02</span>
            <h3 className="mt-1 text-sm font-semibold text-ink-1">
              Customize Visually or with AI
            </h3>
            <p className="mt-1 text-xs text-ink-2">
              Adjust options in real-time page studios or let the AI Assistant
              plan multi-step edits.
            </p>
          </div>
          <div>
            <span className="font-mono text-xs font-bold text-brand">03</span>
            <h3 className="mt-1 text-sm font-semibold text-ink-1">
              Download &amp; Chain
            </h3>
            <p className="mt-1 text-xs text-ink-2">
              Download immediately or chain directly into another tool in one
              click.
            </p>
          </div>
        </div>
      </section>

      {/* Support Band */}
      <SupportBmcCard />
    </div>
  );
}
