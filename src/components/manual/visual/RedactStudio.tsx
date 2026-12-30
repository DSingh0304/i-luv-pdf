"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  ScanSearch,
  ShieldAlert,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  renderPdfPage,
  scanPdfPiiRegions,
  type DetectedPiiHit,
  type PdfPageRender,
} from "@/lib/pdf-preview";
import type { VisualToolEditorProps } from "./types";

interface RedactionBox {
  id: string;
  page: number; // 1-based
  x: number; // 0..100 %
  y: number; // 0..100 % from top
  w: number; // 0..100 %
  h: number; // 0..100 %
  label?: string;
}

type DragAction =
  | { kind: "draw"; startX: number; startY: number; boxId: string }
  | { kind: "move"; boxId: string; offsetX: number; offsetY: number; w: number; h: number }
  | { kind: "resize"; boxId: string; orig: RedactionBox };

const FILL_SWATCHES = [
  { hex: "#000000", label: "Blackout" },
  { hex: "#374151", label: "Charcoal" },
  { hex: "#FFFFFF", label: "Whiteout" },
  { hex: "#991B1B", label: "Crimson" },
];

const LABEL_PRESETS = ["", "REDACTED", "CONFIDENTIAL", "PII", "PRIVATE"];

function makeBoxId(): string {
  return `rb_${Math.random().toString(36).slice(2, 9)}`;
}

export function RedactStudio({
  files,
  options,
  onOptionsChange,
}: VisualToolEditorProps) {
  const file = files[0]?.file;
  const [pageNum, setPageNum] = useState(1);
  const [rendered, setRendered] = useState<PdfPageRender | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const [boxes, setBoxes] = useState<RedactionBox[]>(() => {
    if (!Array.isArray(options.boxes)) return [];
    return options.boxes
      .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === "object"))
      .map((b) => ({
        id: makeBoxId(),
        page: Number(b.page ?? 1),
        x: Number(b.x ?? 10),
        y: Number(b.y ?? 10),
        w: Number(b.w ?? 20),
        h: Number(b.h ?? 8),
        label: typeof b.label === "string" ? b.label : undefined,
      }));
  });
  const [terms, setTerms] = useState<string[]>(() =>
    Array.isArray(options.terms)
      ? options.terms.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
      : []
  );
  const [termInput, setTermInput] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fillColor, setFillColor] = useState<string>(
    String(options.fillColor ?? "#000000")
  );
  const [labelText, setLabelText] = useState<string>(
    String(options.labelText ?? "REDACTED")
  );
  const [rasterScale, setRasterScale] = useState<number>(
    Number(options.rasterScale ?? 1.75)
  );
  const [autoDetectPii, setAutoDetectPii] = useState<boolean>(
    Boolean(options.autoDetectPii ?? true)
  );

  const [scanning, setScanning] = useState(false);
  const [piiHits, setPiiHits] = useState<DetectedPiiHit[] | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragAction | null>(null);

  // Sync every edit straight into ManualMode options
  const syncOptions = (
    nextBoxes: RedactionBox[],
    overrides?: {
      fillColor?: string;
      labelText?: string;
      rasterScale?: number;
      autoDetectPii?: boolean;
    }
  ) => {
    const fc = overrides?.fillColor ?? fillColor;
    const lt = overrides?.labelText ?? labelText;
    const rs = overrides?.rasterScale ?? rasterScale;
    const ap = overrides?.autoDetectPii ?? autoDetectPii;

    const first = nextBoxes[0];
    onOptionsChange({
      ...options,
      page: first?.page ?? pageNum,
      box: first
        ? `${first.x.toFixed(1)},${first.y.toFixed(1)},${first.w.toFixed(1)},${first.h.toFixed(1)}`
        : "0,0,0,0",
      boxes: nextBoxes.map((b) => ({
        page: b.page,
        x: b.x,
        y: b.y,
        w: b.w,
        h: b.h,
        label: b.label ?? lt,
      })),
      fillColor: fc,
      labelText: lt,
      rasterScale: rs,
      autoDetectPii: ap,
    });
  };

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    renderPdfPage(file, pageNum, 1200)
      .then((res) => {
        if (!cancelled) setRendered(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to render page.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [file, pageNum]);

  // Keep options synced once component mounts
  useEffect(() => {
    syncOptions(boxes);
  }, []);

  const currentPageBoxes = useMemo(
    () => boxes.filter((b) => b.page === pageNum),
    [boxes, pageNum]
  );

  const isLightFill = useMemo(() => {
    const clean = fillColor.replace(/^#/, "");
    if (clean.length !== 6) return false;
    const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
    const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
    const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
    return r * 0.299 + g * 0.587 + b * 0.114 > 0.6;
  }, [fillColor]);

  const toPercent = (e: PointerEvent<HTMLElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)),
    };
  };

  const onStagePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.redactStage) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toPercent(e);
    const id = makeBoxId();
    const newBox: RedactionBox = {
      id,
      page: pageNum,
      x: p.x,
      y: p.y,
      w: 0.5,
      h: 0.5,
    };
    dragRef.current = { kind: "draw", startX: p.x, startY: p.y, boxId: id };
    setSelectedId(id);
    setBoxes((prev) => [...prev, newBox]);
  };

  const onBoxPointerDown = (e: PointerEvent<HTMLDivElement>, box: RedactionBox) => {
    e.stopPropagation();
    stageRef.current?.setPointerCapture(e.pointerId);
    const p = toPercent(e);
    setSelectedId(box.id);
    dragRef.current = {
      kind: "move",
      boxId: box.id,
      offsetX: p.x - box.x,
      offsetY: p.y - box.y,
      w: box.w,
      h: box.h,
    };
  };

  const onResizePointerDown = (e: PointerEvent<HTMLDivElement>, box: RedactionBox) => {
    e.stopPropagation();
    stageRef.current?.setPointerCapture(e.pointerId);
    setSelectedId(box.id);
    dragRef.current = { kind: "resize", boxId: box.id, orig: { ...box } };
  };

  const onStagePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const p = toPercent(e);

    if (drag.kind === "draw") {
      const x = Math.min(drag.startX, p.x);
      const y = Math.min(drag.startY, p.y);
      const w = Math.abs(p.x - drag.startX);
      const h = Math.abs(p.y - drag.startY);
      setBoxes((prev) =>
        prev.map((b) => (b.id === drag.boxId ? { ...b, x, y, w, h } : b))
      );
    } else if (drag.kind === "move") {
      const x = Math.max(0, Math.min(100 - drag.w, p.x - drag.offsetX));
      const y = Math.max(0, Math.min(100 - drag.h, p.y - drag.offsetY));
      setBoxes((prev) =>
        prev.map((b) => (b.id === drag.boxId ? { ...b, x, y } : b))
      );
    } else if (drag.kind === "resize") {
      const w = Math.max(2, Math.min(100 - drag.orig.x, p.x - drag.orig.x));
      const h = Math.max(2, Math.min(100 - drag.orig.y, p.y - drag.orig.y));
      setBoxes((prev) =>
        prev.map((b) => (b.id === drag.boxId ? { ...b, w, h } : b))
      );
    }
  };

  const onStagePointerUp = () => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setBoxes((prev) => {
      const cleaned = prev.filter((b) => b.w >= 1.2 && b.h >= 1.0);
      syncOptions(cleaned);
      return cleaned;
    });
  };

  const removeBox = (id: string) => {
    const next = boxes.filter((b) => b.id !== id);
    setBoxes(next);
    if (selectedId === id) setSelectedId(null);
    syncOptions(next);
  };

  const clearPageBoxes = () => {
    const next = boxes.filter((b) => b.page !== pageNum);
    setBoxes(next);
    setSelectedId(null);
    syncOptions(next);
  };

  const clearAllBoxes = () => {
    setBoxes([]);
    setSelectedId(null);
    syncOptions([]);
  };

  const handleScanPii = async () => {
    if (!file || scanning) return;
    setScanning(true);
    setScanError(null);
    try {
      const hits = await scanPdfPiiRegions(file);
      setPiiHits(hits);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Could not scan PII.");
    } finally {
      setScanning(false);
    }
  };

  const addPiiHitBox = (hit: DetectedPiiHit) => {
    const exists = boxes.some(
      (b) =>
        b.page === hit.page &&
        Math.abs(b.x - hit.x) < 1 &&
        Math.abs(b.y - hit.y) < 1
    );
    if (exists) {
      setPageNum(hit.page);
      return;
    }
    const next: RedactionBox[] = [
      ...boxes,
      {
        id: makeBoxId(),
        page: hit.page,
        x: hit.x,
        y: hit.y,
        w: hit.w,
        h: hit.h,
        label: hit.type.toUpperCase(),
      },
    ];
    setBoxes(next);
    setPageNum(hit.page);
    syncOptions(next);
  };

  const redactAllPiiHits = () => {
    if (!piiHits || piiHits.length === 0) return;
    const additions: RedactionBox[] = piiHits
      .filter(
        (hit) =>
          !boxes.some(
            (b) =>
              b.page === hit.page &&
              Math.abs(b.x - hit.x) < 1 &&
              Math.abs(b.y - hit.y) < 1
          )
      )
      .map((hit) => ({
        id: makeBoxId(),
        page: hit.page,
        x: hit.x,
        y: hit.y,
        w: hit.w,
        h: hit.h,
        label: hit.type.toUpperCase(),
      }));
    const next = [...boxes, ...additions];
    setBoxes(next);
    syncOptions(next);
  };

  return (
    <div className="grid h-full min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_390px]">
      {/* LEFT: Huge Interactive PDF Stage */}
      <div
        className="flex min-h-[460px] min-w-0 flex-col overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {/* AI / User Term-Based Redaction Bar */}
        <div
          className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2 text-xs"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <span className="font-semibold" style={{ color: "var(--text-secondary)" }}>
            Redact Terms:
          </span>
          {terms.map((t) => (
            <span
              key={t}
              className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px]"
              style={{
                backgroundColor: "var(--status-err-bg)",
                borderColor: "var(--status-err-border)",
                color: "var(--status-err)",
              }}
            >
              <span>{t}</span>
              <button
                type="button"
                aria-label={`Remove term ${t}`}
                onClick={() => {
                  const nextTerms = terms.filter((item) => item !== t);
                  setTerms(nextTerms);
                  onOptionsChange({ ...options, terms: nextTerms });
                }}
                className="hover:opacity-70"
              >
                ×
              </button>
            </span>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = termInput.trim();
              if (!clean || terms.includes(clean)) return;
              const nextTerms = [...terms, clean];
              setTerms(nextTerms);
              setTermInput("");
              onOptionsChange({ ...options, terms: nextTerms });
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={termInput}
              onChange={(e) => setTermInput(e.target.value)}
              placeholder="Add word/term..."
              className="w-32 rounded-lg border px-2 py-1 text-[11px] outline-none"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-strong)",
              }}
            />
            <button
              type="submit"
              disabled={!termInput.trim()}
              className="rounded-lg border px-2 py-1 text-[11px] font-semibold disabled:opacity-40"
              style={{ borderColor: "var(--border-strong)" }}
            >
              Add
            </button>
          </form>
        </div>

        {/* Stage Toolbar */}
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!rendered || pageNum <= 1}
              onClick={() => setPageNum((p) => Math.max(1, p - 1))}
              className="rounded-lg border p-1.5 disabled:opacity-35"
              style={{ borderColor: "var(--border-strong)" }}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[96px] text-center font-mono text-sm font-medium">
              Page {pageNum} / {rendered?.totalPages ?? "–"}
            </span>
            <button
              type="button"
              disabled={!rendered || pageNum >= (rendered?.totalPages ?? 1)}
              onClick={() =>
                setPageNum((p) => Math.min(rendered?.totalPages ?? 1, p + 1))
              }
              className="rounded-lg border p-1.5 disabled:opacity-35"
              style={{ borderColor: "var(--border-strong)" }}
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
            Click &amp; drag anywhere on the page to draw a redaction box
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
              className="rounded-lg border p-1.5"
              style={{ borderColor: "var(--border-strong)" }}
              aria-label="Zoom out"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="min-w-[56px] rounded-lg border px-2 py-1 font-mono text-xs font-medium"
              style={{ borderColor: "var(--border-strong)" }}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))}
              className="rounded-lg border p-1.5"
              style={{ borderColor: "var(--border-strong)" }}
              aria-label="Zoom in"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Canvas Area */}
        <div className="flex min-h-0 flex-1 items-start justify-center overflow-auto p-6">
          {loading ? (
            <div className="flex h-full min-h-[400px] items-center justify-center gap-2.5 text-sm" style={{ color: "var(--text-muted)" }}>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Rendering high-resolution page {pageNum}...</span>
            </div>
          ) : error ? (
            <div className="rounded-xl border p-4 text-sm" style={{ backgroundColor: "var(--status-err-bg)", borderColor: "var(--status-err-border)", color: "var(--status-err)" }}>
              {error}
            </div>
          ) : rendered ? (
            <div
              ref={stageRef}
              data-redact-stage="true"
              onPointerDown={onStagePointerDown}
              onPointerMove={onStagePointerMove}
              onPointerUp={onStagePointerUp}
              className="relative cursor-crosshair touch-none rounded-md border bg-white shadow-md select-none"
              style={{
                borderColor: "var(--border-strong)",
                width: `${Math.round(760 * zoom)}px`,
                maxWidth: zoom <= 1 ? "100%" : "none",
              }}
            >
              <img
                src={rendered.dataUrl}
                alt={`PDF page ${pageNum}`}
                draggable={false}
                className="pointer-events-none block w-full"
              />

              {currentPageBoxes.map((box, idx) => {
                const isSelected = box.id === selectedId;
                const displayLabel = (box.label ?? labelText).trim();
                return (
                  <div
                    key={box.id}
                    onPointerDown={(e) => onBoxPointerDown(e, box)}
                    className={`group absolute flex cursor-move items-center justify-center transition-shadow ${
                      isSelected ? "ring-2 ring-red-500 ring-offset-1" : "hover:ring-2 hover:ring-red-400"
                    }`}
                    style={{
                      left: `${box.x}%`,
                      top: `${box.y}%`,
                      width: `${box.w}%`,
                      height: `${box.h}%`,
                      backgroundColor: fillColor,
                      border: isLightFill ? "1px solid #64748B" : "1px solid rgba(255,255,255,0.2)",
                    }}
                  >
                    {displayLabel && (
                      <span
                        className="pointer-events-none truncate px-1 font-mono text-[11px] font-bold tracking-wide"
                        style={{ color: isLightFill ? "#181714" : "#FFFFFF" }}
                      >
                        {displayLabel}
                      </span>
                    )}

                    {/* Quick index tag & delete on hover/selection */}
                    <span
                      className={`pointer-events-none absolute -top-6 left-0 rounded bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white ${
                        isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      #{idx + 1}
                    </span>

                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeBox(box.id);
                      }}
                      aria-label="Remove redaction box"
                      className={`absolute -right-2.5 -top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white shadow ${
                        isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      ×
                    </button>

                    {/* Corner resize handle */}
                    <div
                      onPointerDown={(e) => onResizePointerDown(e, box)}
                      className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-red-600 shadow"
                    />
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>

      {/* RIGHT: Full-Height Inspector Panel */}
      <aside
        className="flex min-h-0 flex-col gap-5 overflow-y-auto rounded-2xl border p-5"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {/* PII Auto-Scan */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Auto-Detect PII</h3>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
              <input
                type="checkbox"
                checked={autoDetectPii}
                onChange={(e) => {
                  setAutoDetectPii(e.target.checked);
                  syncOptions(boxes, { autoDetectPii: e.target.checked });
                }}
              />
              <span>Rasterize PII pages</span>
            </label>
          </div>

          <button
            type="button"
            disabled={scanning}
            onClick={() => void handleScanPii()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors hover:border-[var(--text-primary)] disabled:opacity-50"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-strong)",
            }}
          >
            {scanning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ScanSearch className="h-4 w-4" style={{ color: "var(--brand-dot)" }} />
            )}
            <span>{scanning ? "Scanning text layer..." : "Scan Emails, Phones & SSNs"}</span>
          </button>

          {scanError && (
            <p className="text-xs" style={{ color: "var(--status-err)" }}>
              {scanError}
            </p>
          )}

          {piiHits !== null && (
            <div
              className="space-y-2.5 rounded-xl border p-3"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold">
                  <ShieldAlert
                    className="h-3.5 w-3.5"
                    style={{ color: piiHits.length > 0 ? "var(--status-err)" : "var(--status-ok)" }}
                  />
                  {piiHits.length === 0
                    ? "No PII text detected"
                    : `Found ${piiHits.length} item${piiHits.length === 1 ? "" : "s"}`}
                </span>
                {piiHits.length > 0 && (
                  <button
                    type="button"
                    onClick={redactAllPiiHits}
                    className="rounded-lg px-2.5 py-1 text-xs font-semibold text-white"
                    style={{ backgroundColor: "var(--status-err)" }}
                  >
                    Redact All
                  </button>
                )}
              </div>

              {piiHits.length > 0 && (
                <ul className="max-h-36 space-y-1.5 overflow-y-auto">
                  {piiHits.map((hit) => (
                    <li key={hit.id}>
                      <button
                        type="button"
                        onClick={() => addPiiHitBox(hit)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs hover:border-[var(--brand-dot)]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-subtle)",
                        }}
                      >
                        <span className="truncate font-mono">{hit.value}</span>
                        <span
                          className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                          style={{
                            backgroundColor: "var(--status-err-bg)",
                            color: "var(--status-err)",
                          }}
                        >
                          {hit.type} · p.{hit.page}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* Style Controls */}
        <section
          className="space-y-3 border-t pt-4"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <h3 className="text-sm font-semibold">Redaction Style</h3>

          <div className="grid grid-cols-4 gap-2">
            {FILL_SWATCHES.map((sw) => {
              const active = fillColor.toUpperCase() === sw.hex;
              return (
                <button
                  key={sw.hex}
                  type="button"
                  onClick={() => {
                    setFillColor(sw.hex);
                    syncOptions(boxes, { fillColor: sw.hex });
                  }}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] font-medium transition-all ${
                    active ? "ring-2 ring-[var(--brand-dot)]" : ""
                  }`}
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <span
                    className="h-5 w-full rounded border"
                    style={{
                      backgroundColor: sw.hex,
                      borderColor: "var(--border-strong)",
                    }}
                  />
                  <span>{sw.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium">Stamp Label</label>
            <input
              value={labelText}
              onChange={(e) => {
                setLabelText(e.target.value);
                syncOptions(boxes, { labelText: e.target.value });
              }}
              placeholder="Optional (e.g. REDACTED)"
              className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-[var(--text-primary)]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-strong)",
              }}
            />
            <div className="flex flex-wrap gap-1.5">
              {LABEL_PRESETS.map((preset) => (
                <button
                  key={preset || "none"}
                  type="button"
                  onClick={() => {
                    setLabelText(preset);
                    syncOptions(boxes, { labelText: preset });
                  }}
                  className="rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                  style={{
                    backgroundColor:
                      labelText === preset ? "var(--accent)" : "var(--bg-elevated)",
                    borderColor:
                      labelText === preset ? "var(--accent)" : "var(--border-subtle)",
                    color:
                      labelText === preset ? "var(--accent-fg)" : "var(--text-secondary)",
                  }}
                >
                  {preset || "Blank"}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium">Rasterization Quality</label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { scale: 1.5, label: "Standard (1.5×)" },
                { scale: 2.0, label: "Crisp (2.0×)" },
              ].map((q) => {
                const active = rasterScale === q.scale;
                return (
                  <button
                    key={q.scale}
                    type="button"
                    onClick={() => {
                      setRasterScale(q.scale);
                      syncOptions(boxes, { rasterScale: q.scale });
                    }}
                    className="rounded-xl border px-3 py-2 text-xs font-medium"
                    style={{
                      backgroundColor: active ? "var(--accent)" : "var(--bg-elevated)",
                      borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                      color: active ? "var(--accent-fg)" : "var(--text-primary)",
                    }}
                  >
                    {q.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Active Redaction Regions Queue */}
        <section
          className="flex min-h-0 flex-1 flex-col space-y-2.5 border-t pt-4"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              Regions{" "}
              <span
                className="ml-1 rounded-full px-2 py-0.5 font-mono text-xs"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  color: "var(--text-secondary)",
                }}
              >
                {boxes.length}
              </span>
            </h3>
            <div className="flex items-center gap-2 text-xs">
              {currentPageBoxes.length > 0 && (
                <button
                  type="button"
                  onClick={clearPageBoxes}
                  className="font-medium underline"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Clear page
                </button>
              )}
              {boxes.length > 0 && (
                <button
                  type="button"
                  onClick={clearAllBoxes}
                  className="font-medium underline"
                  style={{ color: "var(--status-err)" }}
                >
                  Clear all
                </button>
              )}
            </div>
          </div>

          {boxes.length === 0 ? (
            <p
              className="rounded-xl border border-dashed p-4 text-center text-xs leading-relaxed"
              style={{
                borderColor: "var(--border-strong)",
                color: "var(--text-muted)",
              }}
            >
              Draw one or more boxes on the left page, or click{" "}
              <strong>Scan Emails, Phones &amp; SSNs</strong> above.
            </p>
          ) : (
            <ul className="space-y-1.5 overflow-y-auto pr-1">
              {boxes.map((b, idx) => {
                const active = b.id === selectedId;
                return (
                  <li
                    key={b.id}
                    className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
                    style={{
                      backgroundColor: active ? "var(--brand-soft)" : "var(--bg-elevated)",
                      borderColor: active ? "var(--brand-dot)" : "var(--border-subtle)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setPageNum(b.page);
                        setSelectedId(b.id);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="font-semibold">
                        #{idx + 1} · Page {b.page}{" "}
                        {(b.label ?? labelText) ? `(${b.label ?? labelText})` : ""}
                      </div>
                      <div className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
                        x:{Math.round(b.x)}% y:{Math.round(b.y)}% · {Math.round(b.w)}×{Math.round(b.h)}%
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeBox(b.id)}
                      aria-label={`Delete region ${idx + 1}`}
                      className="rounded-lg p-1.5 hover:bg-black/5 dark:hover:bg-white/10"
                      style={{ color: "var(--status-err)" }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </aside>
    </div>
  );
}
