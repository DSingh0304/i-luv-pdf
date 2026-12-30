"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FileArchive,
  FileText,
  GripVertical,
  Loader2,
  RotateCcw,
  RotateCw,
  Scissors,
  Trash2,
} from "lucide-react";
import {
  compactPageNumbers,
  renderPdfThumbnails,
  type PdfThumb,
} from "@/lib/pdf-preview";
import type { VisualToolEditorProps } from "./types";

interface OrganizeItem {
  uid: string;
  pageNumber: number;
  dataUrl: string;
}

const SPLIT_COLORS = [
  "var(--brand-dot)",
  "#2563EB",
  "#15803D",
  "#7C3AED",
  "#B45309",
  "#0F766E",
];

function ThumbLoading({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="flex aspect-[3/4] items-center justify-center rounded-xl border animate-pulse"
          style={{
            backgroundColor: "var(--bg-subtle)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <Loader2
            className="h-4 w-4 animate-spin opacity-40"
            style={{ color: "var(--text-muted)" }}
          />
        </div>
      ))}
    </div>
  );
}

function parseInitialPages(raw: unknown, totalPages: number): number[] {
  if (typeof raw !== "string") return [];
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return [];
  if (cleaned === "all") return Array.from({ length: totalPages }, (_, i) => i + 1);
  if (cleaned === "odd") {
    return Array.from({ length: totalPages }, (_, i) => i + 1).filter((p) => p % 2 === 1);
  }
  if (cleaned === "even") {
    return Array.from({ length: totalPages }, (_, i) => i + 1).filter((p) => p % 2 === 0);
  }
  const set = new Set<number>();
  for (const part of cleaned.split(",")) {
    const token = part.trim();
    if (!token) continue;
    if (token.includes("-")) {
      const [aStr, bStr] = token.split("-", 2);
      const a = Number.parseInt(aStr, 10);
      const b = Number.parseInt(bStr, 10);
      if (Number.isNaN(a) || Number.isNaN(b)) continue;
      for (let p = Math.max(1, Math.min(a, b)); p <= Math.min(totalPages, Math.max(a, b)); p++) {
        set.add(p);
      }
    } else {
      const p = Number.parseInt(token, 10);
      if (!Number.isNaN(p) && p >= 1 && p <= totalPages) set.add(p);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function PageGridEditor({
  tool,
  files,
  options,
  onOptionsChange,
}: VisualToolEditorProps) {
  const file = files[0]?.file;
  const [loading, setLoading] = useState(true);
  const [totalPages, setTotalPages] = useState(0);
  const [thumbs, setThumbs] = useState<PdfThumb[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Interactive states
  const [selected, setSelected] = useState<number[]>([]);
  const [organizeItems, setOrganizeItems] = useState<OrganizeItem[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [rotateAngle, setRotateAngle] = useState<number>(
    Number(options.angle ?? 90)
  );
  const [splitMode, setSplitMode] = useState<"every_n" | "each_page" | "ranges">(
    (options.mode as "every_n" | "each_page" | "ranges") || "every_n"
  );
  const [everyN, setEveryN] = useState<number>(Math.max(1, Number(options.everyN ?? 1)));
  const [asZip, setAsZip] = useState<boolean>(Boolean(options.asZip));

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    renderPdfThumbnails(file, { maxPages: 30, scale: 0.34 })
      .then((res) => {
        if (cancelled) return;
        setTotalPages(res.totalPages);
        setThumbs(res.thumbs);

        if (tool.slug === "rotate-pdf") {
          const initialPages =
            options.pages !== undefined
              ? parseInitialPages(options.pages, res.totalPages)
              : Array.from({ length: res.totalPages }, (_, i) => i + 1);
          setSelected(initialPages);
          if (options.pages === undefined) {
            onOptionsChange({ ...options, angle: rotateAngle, pages: "all" });
          }
        } else if (tool.slug === "extract-pages") {
          if (options.pages !== undefined) {
            setSelected(parseInitialPages(options.pages, res.totalPages));
          } else {
            setSelected([1]);
            onOptionsChange({ ...options, pages: "1", asZip });
          }
        } else if (tool.slug === "remove-pages") {
          // Respect incoming AI options (including "" in clarification mode — NEVER auto-select page 1!)
          if (options.pages !== undefined) {
            setSelected(parseInitialPages(options.pages, res.totalPages));
          } else {
            setSelected([1]);
            onOptionsChange({ ...options, pages: "1" });
          }
        } else if (tool.slug === "organize-pdf") {
          const thumbByPage = new Map(res.thumbs.map((t) => [t.pageNumber, t]));
          const rawOrder = typeof options.order === "string" ? options.order.trim().toLowerCase() : "";
          let orderedThumbs = res.thumbs;
          if (rawOrder === "reverse") {
            orderedThumbs = [...res.thumbs].reverse();
          } else if (rawOrder) {
            const parsedOrder = rawOrder
              .split(",")
              .map((s) => Number.parseInt(s.trim(), 10))
              .filter((n) => !Number.isNaN(n) && thumbByPage.has(n));
            if (parsedOrder.length > 0) {
              orderedThumbs = parsedOrder.map((n) => thumbByPage.get(n)!);
            }
          }
          const list = orderedThumbs.map((t, idx) => ({
            uid: `p_${t.pageNumber}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            pageNumber: t.pageNumber,
            dataUrl: t.dataUrl,
          }));
          setOrganizeItems(list);
          if (!rawOrder) {
            onOptionsChange({
              ...options,
              order: list.map((x) => x.pageNumber).join(","),
            });
          }
        } else if (tool.slug === "split-pdf") {
          if (options.ranges !== undefined && typeof options.ranges === "string" && options.ranges.trim()) {
            setSelected(parseInitialPages(options.ranges, res.totalPages));
          } else if (options.mode === "ranges" && options.ranges === "") {
            setSelected([]);
          } else {
            setSelected([1]);
            onOptionsChange({
              ...options,
              mode: splitMode,
              everyN,
              ranges: "1",
            });
          }
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Could not render PDF pages."
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [file, tool.slug]);

  const truncated = totalPages > thumbs.length;

  const commitSelected = (next: number[], extra?: Record<string, unknown>) => {
    const clean = Array.from(new Set(next)).sort((a, b) => a - b);
    setSelected(clean);
    const expr =
      tool.slug === "rotate-pdf" && clean.length === totalPages
        ? "all"
        : compactPageNumbers(clean);
    if (tool.slug === "split-pdf") {
      onOptionsChange({
        ...options,
        mode: "ranges",
        ranges: expr || "1",
        ...extra,
      });
    } else {
      onOptionsChange({
        ...options,
        pages: expr,
        ...extra,
      });
    }
  };

  const togglePage = (pageNum: number) => {
    const exists = selected.includes(pageNum);
    const next = exists
      ? selected.filter((n) => n !== pageNum)
      : [...selected, pageNum];
    commitSelected(next);
  };

  const selectAllPages = () =>
    commitSelected(Array.from({ length: totalPages }, (_, i) => i + 1));

  const selectOdd = () =>
    commitSelected(
      Array.from({ length: totalPages }, (_, i) => i + 1).filter((p) => p % 2 === 1)
    );

  const selectEven = () =>
    commitSelected(
      Array.from({ length: totalPages }, (_, i) => i + 1).filter((p) => p % 2 === 0)
    );

  const clearSelection = () => commitSelected([]);

  const commitOrganize = (next: OrganizeItem[]) => {
    setOrganizeItems(next);
    onOptionsChange({
      ...options,
      order: next.map((x) => x.pageNumber).join(","),
    });
  };

  const moveOrganizeItem = (from: number, to: number) => {
    if (from === to || to < 0 || to >= organizeItems.length) return;
    const copy = [...organizeItems];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    commitOrganize(copy);
  };

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  if (loading) {
    return (
      <div className="space-y-3">
        <div
          className="flex items-center gap-2 text-xs"
          style={{ color: "var(--text-muted)" }}
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Rendering page previews...</span>
        </div>
        <ThumbLoading />
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="rounded-xl border px-3.5 py-2.5 text-xs"
        style={{
          backgroundColor: "var(--status-err-bg)",
          borderColor: "var(--status-err-border)",
          color: "var(--status-err)",
        }}
      >
        {error}
      </div>
    );
  }

  // ---------- ORGANIZE (Drag-and-drop reorder / duplicate / delete) ----------
  if (tool.slug === "organize-pdf") {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Drag pages to reorder, duplicate, or remove them.
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => commitOrganize([...organizeItems].reverse())}
              className="rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{ borderColor: "var(--border-strong)" }}
            >
              Reverse Order
            </button>
            <button
              type="button"
              onClick={() =>
                commitOrganize(
                  thumbs.map((t) => ({
                    uid: `p_${t.pageNumber}_${Math.random().toString(36).slice(2, 6)}`,
                    pageNumber: t.pageNumber,
                    dataUrl: t.dataUrl,
                  }))
                )
              }
              className="rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{ borderColor: "var(--border-strong)" }}
            >
              Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {organizeItems.map((item, idx) => {
            const isDragging = dragIndex === idx;
            const isOver = overIndex === idx && dragIndex !== null && dragIndex !== idx;
            return (
              <div
                key={item.uid}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOverIndex(idx);
                }}
                onDragLeave={() => setOverIndex(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex !== null) moveOrganizeItem(dragIndex, idx);
                  setDragIndex(null);
                  setOverIndex(null);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setOverIndex(null);
                }}
                className={`group relative cursor-grab rounded-xl border p-2 transition-all active:cursor-grabbing ${
                  isDragging ? "scale-95 opacity-45" : ""
                } ${isOver ? "ring-2 ring-[var(--brand-dot)]" : ""}`}
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div className="mb-1.5 flex items-center justify-between text-[10px]">
                  <span
                    className="inline-flex items-center gap-0.5 font-mono font-semibold"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <GripVertical className="h-3 w-3 opacity-60" />
                    #{idx + 1}
                    {item.pageNumber !== idx + 1 && (
                      <span style={{ color: "var(--text-muted)" }}>
                        {" "}
                        (p.{item.pageNumber})
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      title="Duplicate page"
                      aria-label={`Duplicate page ${item.pageNumber}`}
                      onClick={() => {
                        const copy = [...organizeItems];
                        copy.splice(idx + 1, 0, {
                          ...item,
                          uid: `dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                        });
                        commitOrganize(copy);
                      }}
                      className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/10"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Remove page"
                      aria-label={`Remove page ${item.pageNumber}`}
                      disabled={organizeItems.length <= 1}
                      onClick={() =>
                        commitOrganize(organizeItems.filter((_, i) => i !== idx))
                      }
                      className="rounded p-1 hover:bg-black/10 disabled:opacity-30 dark:hover:bg-white/10"
                      style={{ color: "var(--status-err)" }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div
                  className="overflow-hidden rounded-lg border bg-white"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <img
                    src={item.dataUrl}
                    alt={`Page ${item.pageNumber}`}
                    className="aspect-[3/4] w-full object-contain pointer-events-none"
                  />
                </div>

                <div className="mt-1.5 flex items-center justify-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveOrganizeItem(idx, idx - 1)}
                    aria-label="Move page left"
                    className="rounded border p-1 disabled:opacity-30"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <ArrowLeft className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === organizeItems.length - 1}
                    onClick={() => moveOrganizeItem(idx, idx + 1)}
                    aria-label="Move page right"
                    className="rounded border p-1 disabled:opacity-30"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <p className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
          Final order ({organizeItems.length} pages):{" "}
          {organizeItems.map((i) => i.pageNumber).join(", ")}
          {truncated ? ` · Previewing first ${thumbs.length} of ${totalPages} pages` : ""}
        </p>
      </div>
    );
  }

  // ---------- SPLIT (Visual mode cards + chunk preview / range clicks) ----------
  if (tool.slug === "split-pdf") {
    const updateSplitMode = (mode: "every_n" | "each_page" | "ranges") => {
      setSplitMode(mode);
      onOptionsChange({
        ...options,
        mode,
        everyN,
        ranges: compactPageNumbers(selected) || "1",
      });
    };

    const chunkCount =
      splitMode === "each_page"
        ? totalPages
        : splitMode === "every_n"
          ? Math.ceil(totalPages / Math.max(1, everyN))
          : 1;

    return (
      <div className="space-y-4">
        <div className="grid gap-2.5 sm:grid-cols-3">
          {[
            {
              id: "every_n" as const,
              title: "Every N pages",
              desc: "Group pages into equal PDFs",
            },
            {
              id: "each_page" as const,
              title: "Single pages",
              desc: "Burst every page into a ZIP",
            },
            {
              id: "ranges" as const,
              title: "Pick pages",
              desc: "Click thumbnails to extract",
            },
          ].map((m) => {
            const active = splitMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => updateSplitMode(m.id)}
                className="rounded-xl border p-3 text-left transition-all"
                style={{
                  backgroundColor: active ? "var(--brand-soft)" : "var(--bg-elevated)",
                  borderColor: active ? "var(--brand-dot)" : "var(--border-subtle)",
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">{m.title}</span>
                  <Scissors
                    className="h-3.5 w-3.5"
                    style={{
                      color: active ? "var(--brand-dot)" : "var(--text-muted)",
                    }}
                  />
                </div>
                <p
                  className="mt-1 text-[11px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {m.desc}
                </p>
              </button>
            );
          })}
        </div>

        {splitMode === "every_n" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <span className="text-xs font-medium">Pages per split file</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = Math.max(1, everyN - 1);
                  setEveryN(next);
                  onOptionsChange({ ...options, mode: "every_n", everyN: next });
                }}
                className="flex h-7 w-7 items-center justify-center rounded-lg border text-sm font-semibold"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-strong)",
                }}
              >
                −
              </button>
              <span className="w-8 text-center font-mono text-sm font-semibold">
                {everyN}
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = Math.min(Math.max(1, totalPages), everyN + 1);
                  setEveryN(next);
                  onOptionsChange({ ...options, mode: "every_n", everyN: next });
                }}
                className="flex h-7 w-7 items-center justify-center rounded-lg border text-sm font-semibold"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-strong)",
                }}
              >
                +
              </button>
              <span
                className="ml-2 font-mono text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                → {chunkCount} PDF{chunkCount === 1 ? "" : "s"} (ZIP)
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
          {thumbs.map((t) => {
            const chunkIdx =
              splitMode === "each_page"
                ? t.pageNumber - 1
                : splitMode === "every_n"
                  ? Math.floor((t.pageNumber - 1) / Math.max(1, everyN))
                  : 0;
            const accent = SPLIT_COLORS[chunkIdx % SPLIT_COLORS.length];
            const isPicked = selectedSet.has(t.pageNumber);
            const showCutAfter =
              splitMode === "each_page"
                ? t.pageNumber < thumbs.length
                : splitMode === "every_n" &&
                  t.pageNumber % Math.max(1, everyN) === 0 &&
                  t.pageNumber < thumbs.length;

            return (
              <div key={t.pageNumber} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (splitMode !== "ranges") {
                      // Jump directly into ranges mode clicking that page!
                      setSplitMode("ranges");
                      commitSelected([t.pageNumber], { mode: "ranges" });
                    } else {
                      togglePage(t.pageNumber);
                    }
                  }}
                  className="group relative w-full overflow-hidden rounded-xl border-2 p-1.5 text-center transition-all hover:-translate-y-0.5"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor:
                      splitMode === "ranges"
                        ? isPicked
                          ? "var(--brand-dot)"
                          : "var(--border-subtle)"
                        : accent,
                    opacity: splitMode === "ranges" && !isPicked ? 0.45 : 1,
                  }}
                >
                  <img
                    src={t.dataUrl}
                    alt={`Page ${t.pageNumber}`}
                    className="aspect-[3/4] w-full rounded-lg bg-white object-contain"
                  />
                  <div className="mt-1 flex items-center justify-between px-1 font-mono text-[10px]">
                    <span>p.{t.pageNumber}</span>
                    {splitMode === "ranges" ? (
                      isPicked && (
                        <Check
                          className="h-3 w-3"
                          style={{ color: "var(--brand-dot)" }}
                        />
                      )
                    ) : (
                      <span style={{ color: accent }}>#{chunkIdx + 1}</span>
                    )}
                  </div>
                </button>

                {showCutAfter && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-2.5 top-1/2 z-10 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-strong)",
                      color: "var(--brand-dot)",
                    }}
                  >
                    <Scissors className="h-2.5 w-2.5" />
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <p className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
          {splitMode === "ranges"
            ? `Extracting pages: ${compactPageNumbers(selected) || "none selected"}`
            : `Splitting ${totalPages} pages into ${chunkCount} file(s)`}
          {truncated ? ` · Showing first ${thumbs.length} previews` : ""}
        </p>
      </div>
    );
  }

  // ---------- REMOVE / EXTRACT / ROTATE ----------
  const isRemove = tool.slug === "remove-pages";
  const isExtract = tool.slug === "extract-pages";
  const isRotate = tool.slug === "rotate-pdf";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {!isRemove && (
            <button
              type="button"
              onClick={selectAllPages}
              className="rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10"
              style={{ borderColor: "var(--border-strong)" }}
            >
              All
            </button>
          )}
          <button
            type="button"
            onClick={selectOdd}
            className="rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10"
            style={{ borderColor: "var(--border-strong)" }}
          >
            Odd
          </button>
          <button
            type="button"
            onClick={selectEven}
            className="rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10"
            style={{ borderColor: "var(--border-strong)" }}
          >
            Even
          </button>
          <button
            type="button"
            onClick={clearSelection}
            className="rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10"
            style={{ borderColor: "var(--border-strong)" }}
          >
            Clear
          </button>
        </div>

        {isRotate && (
          <div className="flex items-center gap-1.5">
            {[
              { angle: 90, label: "90°", Icon: RotateCw },
              { angle: 180, label: "180°", Icon: RotateCw },
              { angle: 270, label: "270°", Icon: RotateCcw },
            ].map(({ angle, label, Icon }) => {
              const active = rotateAngle === angle;
              return (
                <button
                  key={angle}
                  type="button"
                  onClick={() => {
                    setRotateAngle(angle);
                    const expr =
                      selected.length === totalPages
                        ? "all"
                        : compactPageNumbers(selected);
                    onOptionsChange({
                      ...options,
                      angle: String(angle),
                      pages: expr || "all",
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors"
                  style={{
                    backgroundColor: active
                      ? "var(--accent)"
                      : "var(--bg-surface)",
                    borderColor: active
                      ? "var(--accent)"
                      : "var(--border-strong)",
                    color: active ? "var(--accent-fg)" : "var(--text-primary)",
                  }}
                >
                  <Icon className="h-3 w-3" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}

        {isExtract && (
          <div className="flex items-center gap-1.5">
            {[
              { val: false, label: "Single PDF", Icon: FileText },
              { val: true, label: "ZIP Archive", Icon: FileArchive },
            ].map(({ val, label, Icon }) => {
              const active = asZip === val;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setAsZip(val);
                    onOptionsChange({
                      ...options,
                      pages: compactPageNumbers(selected),
                      asZip: val,
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors"
                  style={{
                    backgroundColor: active
                      ? "var(--accent)"
                      : "var(--bg-surface)",
                    borderColor: active
                      ? "var(--accent)"
                      : "var(--border-strong)",
                    color: active ? "var(--accent-fg)" : "var(--text-primary)",
                  }}
                >
                  <Icon className="h-3 w-3" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3.5 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {thumbs.map((t) => {
          const active = selectedSet.has(t.pageNumber);
          const rotation = isRotate && active ? rotateAngle : 0;

          return (
            <button
              key={t.pageNumber}
              type="button"
              onClick={() => togglePage(t.pageNumber)}
              aria-pressed={active}
              className={`group relative overflow-hidden rounded-xl border-2 p-1.5 text-center transition-all hover:-translate-y-0.5 ${
                isRemove && active ? "opacity-75" : ""
              } ${isExtract && !active ? "opacity-50" : ""}`}
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: active
                  ? isRemove
                    ? "var(--status-err)"
                    : "var(--brand-dot)"
                  : "var(--border-subtle)",
              }}
            >
              <div className="relative overflow-hidden rounded-lg bg-white">
                <img
                  src={t.dataUrl}
                  alt={`Page ${t.pageNumber}`}
                  className="aspect-[3/4] w-full object-contain transition-transform duration-300"
                  style={{ transform: `rotate(${rotation}deg)` }}
                />

                {isRemove && active && (
                  <div className="absolute inset-0 flex items-center justify-center bg-red-600/20">
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-full text-white shadow-sm"
                      style={{ backgroundColor: "var(--status-err)" }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </span>
                  </div>
                )}

                {isExtract && active && (
                  <span
                    className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-white shadow-sm"
                    style={{ backgroundColor: "var(--brand-dot)" }}
                  >
                    <Check className="h-3 w-3" />
                  </span>
                )}

                {isRotate && active && (
                  <span
                    className="absolute right-1.5 top-1.5 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold text-white shadow-sm"
                    style={{ backgroundColor: "var(--brand-dot)" }}
                  >
                    {rotateAngle}°
                  </span>
                )}
              </div>

              <span
                className={`mt-1 block font-mono text-[10px] ${
                  isRemove && active ? "line-through" : ""
                }`}
                style={{
                  color: active
                    ? isRemove
                      ? "var(--status-err)"
                      : "var(--text-primary)"
                    : "var(--text-muted)",
                }}
              >
                Page {t.pageNumber}
              </span>
            </button>
          );
        })}
      </div>

      <p className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
        {isRemove &&
          `Removing ${selected.length} page(s) · Keeping ${Math.max(0, totalPages - selected.length)} of ${totalPages}`}
        {isExtract &&
          `Extracting ${selected.length} page(s): ${compactPageNumbers(selected) || "none"}`}
        {isRotate &&
          `Rotating ${selected.length} page(s) by ${rotateAngle}°`}
        {truncated ? ` · Previewing first ${thumbs.length} of ${totalPages} pages` : ""}
      </p>
    </div>
  );
}
