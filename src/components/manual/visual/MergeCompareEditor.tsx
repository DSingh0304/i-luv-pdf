"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  FileText,
  GripVertical,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { formatBytes, readAndValidatePdf } from "@/lib/file-validation";
import { renderPdfThumbnails } from "@/lib/pdf-preview";
import type { VisualToolEditorProps } from "./types";

interface FileMeta {
  thumb?: string;
  pageCount: number;
  loading: boolean;
}

export function MergeCompareEditor({
  tool,
  files,
  onFilesChange,
}: VisualToolEditorProps) {
  const isCompare = tool.slug === "compare-pdf";
  const [metaMap, setMetaMap] = useState<Record<string, FileMeta>>({});
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    files.forEach((item) => {
      if (metaMap[item.id]) return;
      setMetaMap((prev) => ({
        ...prev,
        [item.id]: { pageCount: 0, loading: true },
      }));
      renderPdfThumbnails(item.file, { maxPages: 1, scale: 0.3 })
        .then((res) => {
          if (cancelled) return;
          setMetaMap((prev) => ({
            ...prev,
            [item.id]: {
              thumb: res.thumbs[0]?.dataUrl,
              pageCount: res.totalPages,
              loading: false,
            },
          }));
        })
        .catch(() => {
          if (cancelled) return;
          setMetaMap((prev) => ({
            ...prev,
            [item.id]: { pageCount: 0, loading: false },
          }));
        });
    });
    return () => {
      cancelled = true;
    };
  }, [files]);

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= files.length) return;
    const copy = [...files];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    onFilesChange(copy);
  };

  const handleAddMore = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setAddError(null);
    const additions = [];
    for (const file of Array.from(list)) {
      const check = await readAndValidatePdf(file);
      if (!check.ok) {
        setAddError(check.error);
        continue;
      }
      additions.push({
        id: `${file.name}_${Math.random().toString(36).slice(2, 8)}`,
        file,
      });
    }
    if (additions.length > 0) {
      onFilesChange([...files, ...additions]);
    }
  };

  // ---------- COMPARE (Side-by-side Document A vs B) ----------
  if (isCompare && files.length >= 2) {
    const a = files[0];
    const b = files[1];
    const metaA = metaMap[a.id];
    const metaB = metaMap[b.id];
    const pageDelta =
      metaA && metaB && !metaA.loading && !metaB.loading
        ? metaB.pageCount - metaA.pageCount
        : null;
    const sizeDelta = b.file.size - a.file.size;

    return (
      <div className="space-y-4">
        <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
          {[
            { label: "Document A", item: a, meta: metaA },
            { label: "Document B", item: b, meta: metaB },
          ].map(({ label, item, meta }, idx) => (
            <div key={item.id} className={idx === 1 ? "sm:col-start-3" : ""}>
              <div
                className="rounded-2xl border p-3.5"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div className="mb-2 flex items-center justify-between">
                  <span
                    className="rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {label}
                  </span>
                  <span
                    className="font-mono text-[10px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {meta?.pageCount ? `${meta.pageCount}p` : ""}
                  </span>
                </div>

                <div
                  className="mb-2.5 flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl border bg-white"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {meta?.thumb ? (
                    <img
                      src={meta.thumb}
                      alt={item.file.name}
                      className="h-full w-full object-contain"
                    />
                  ) : meta?.loading ? (
                    <Loader2
                      className="h-5 w-5 animate-spin opacity-40"
                      style={{ color: "var(--text-muted)" }}
                    />
                  ) : (
                    <FileText
                      className="h-8 w-8 opacity-30"
                      style={{ color: "var(--text-muted)" }}
                    />
                  )}
                </div>

                <p className="truncate text-xs font-semibold">
                  {item.file.name}
                </p>
                <p
                  className="font-mono text-[10px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {formatBytes(item.file.size)}
                </p>
              </div>
            </div>
          ))}

          <div className="flex justify-center sm:col-start-2 sm:row-start-1">
            <button
              type="button"
              onClick={() => onFilesChange([b, a, ...files.slice(2)])}
              title="Swap Document A and B"
              className="flex h-10 w-10 items-center justify-center rounded-full border transition-transform hover:scale-105 active:scale-95"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-strong)",
              }}
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center justify-center gap-4 rounded-xl border px-4 py-2.5 font-mono text-[11px]"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
        >
          {pageDelta !== null && (
            <span>
              Page delta:{" "}
              <strong>
                {pageDelta > 0 ? `+${pageDelta}` : pageDelta}
              </strong>
            </span>
          )}
          <span>
            Size delta:{" "}
            <strong>
              {sizeDelta > 0 ? `+${formatBytes(sizeDelta)}` : sizeDelta < 0 ? `-${formatBytes(Math.abs(sizeDelta))}` : "0 B"}
            </strong>
          </span>
        </div>
      </div>
    );
  }

  // ---------- MERGE (Visual draggable stack with first-page thumbnails) ----------
  const totalPages = files.reduce(
    (sum, item) => sum + (metaMap[item.id]?.pageCount ?? 0),
    0
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
          Drag PDFs to set the exact merge order.
        </p>

        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            void handleAddMore(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10"
          style={{ borderColor: "var(--border-strong)" }}
        >
          <Plus className="h-3 w-3" />
          <span>Add PDF</span>
        </button>
      </div>

      {addError && (
        <p className="text-xs" style={{ color: "var(--status-err)" }}>
          {addError}
        </p>
      )}

      <div className="space-y-2">
        {files.map((item, idx) => {
          const meta = metaMap[item.id];
          const isOver = overIdx === idx && dragIdx !== null && dragIdx !== idx;
          return (
            <div
              key={item.id}
              draggable
              onDragStart={() => setDragIdx(idx)}
              onDragOver={(e) => {
                e.preventDefault();
                setOverIdx(idx);
              }}
              onDragLeave={() => setOverIdx(null)}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIdx !== null) move(dragIdx, idx);
                setDragIdx(null);
                setOverIdx(null);
              }}
              onDragEnd={() => {
                setDragIdx(null);
                setOverIdx(null);
              }}
              className={`flex cursor-grab items-center gap-3 rounded-xl border p-2.5 transition-all active:cursor-grabbing ${
                dragIdx === idx ? "opacity-45" : ""
              } ${isOver ? "ring-2 ring-[var(--brand-dot)]" : ""}`}
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <GripVertical
                className="h-4 w-4 shrink-0 opacity-50"
                style={{ color: "var(--text-muted)" }}
              />

              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-semibold"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--text-secondary)",
                }}
              >
                {idx + 1}
              </span>

              <div
                className="flex h-12 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-white"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                {meta?.thumb ? (
                  <img
                    src={meta.thumb}
                    alt={item.file.name}
                    className="h-full w-full object-contain pointer-events-none"
                  />
                ) : (
                  <FileText
                    className="h-4 w-4 opacity-30"
                    style={{ color: "var(--text-muted)" }}
                  />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold">
                  {item.file.name}
                </div>
                <div
                  className="font-mono text-[10px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {formatBytes(item.file.size)}
                  {meta?.pageCount ? ` · ${meta.pageCount} page${meta.pageCount === 1 ? "" : "s"}` : ""}
                </div>
              </div>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => move(idx, idx - 1)}
                  aria-label={`Move ${item.file.name} up`}
                  className="rounded-md p-1 disabled:opacity-30 hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === files.length - 1}
                  onClick={() => move(idx, idx + 1)}
                  aria-label={`Move ${item.file.name} down`}
                  className="rounded-md p-1 disabled:opacity-30 hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={files.length <= 2}
                  onClick={() => onFilesChange(files.filter((f) => f.id !== item.id))}
                  aria-label={`Remove ${item.file.name}`}
                  className="rounded-md p-1 disabled:opacity-30 hover:bg-black/5 dark:hover:bg-white/10"
                  style={{ color: "var(--status-err)" }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <p className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
        {files.length} PDFs · {totalPages > 0 ? `${totalPages} total pages` : "calculating pages..."}
      </p>
    </div>
  );
}
