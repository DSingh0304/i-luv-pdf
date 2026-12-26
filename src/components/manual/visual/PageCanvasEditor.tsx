"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight, Loader2, ShieldAlert } from "lucide-react";
import { renderPdfPage, type PdfPageRender } from "@/lib/pdf-preview";
import type { VisualToolEditorProps } from "./types";

function parseBox(raw: unknown): [number, number, number, number] {
  const parts = String(raw ?? "10,10,80,15")
    .split(",")
    .map((n) => Math.max(0, Math.min(100, Number.parseFloat(n.trim()) || 0)));
  return [parts[0] ?? 10, parts[1] ?? 10, parts[2] ?? 80, parts[3] ?? 15];
}

export function PageCanvasEditor({
  tool,
  files,
  options,
  onOptionsChange,
}: VisualToolEditorProps) {
  const file = files[0]?.file;
  const [pageNum, setPageNum] = useState<number>(Math.max(1, Number(options.page ?? 1)));
  const [rendered, setRendered] = useState<PdfPageRender | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);

  // Local interactive copies for smooth 60fps feedback
  const [box, setBox] = useState<[number, number, number, number]>(() =>
    parseBox(options.box)
  );
  const [marginPt, setMarginPt] = useState<number>(Number(options.marginPt ?? 36));
  const [watermarkText, setWatermarkText] = useState<string>(
    String(options.text ?? "CONFIDENTIAL")
  );
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(
    Number(options.opacity ?? 0.25)
  );
  const [numberPos, setNumberPos] = useState<string>(
    String(options.position ?? "bottom-center")
  );
  const [startAt, setStartAt] = useState<number>(Number(options.startAt ?? 1));
  const [editText, setEditText] = useState<string>(String(options.text ?? "Approved"));
  const [editPos, setEditPos] = useState<{ x: number; y: number }>({
    x: Number(options.x ?? 50),
    y: Number(options.y ?? 740),
  });
  const [signerName, setSignerName] = useState<string>(
    String(options.signerName ?? "Signed Electronically")
  );
  const [autoDetectPii, setAutoDetectPii] = useState<boolean>(
    Boolean(options.autoDetectPii ?? true)
  );

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    renderPdfPage(file, pageNum, 680)
      .then((res) => {
        if (cancelled) return;
        setRendered(res);
        if (tool.slug === "edit-pdf") {
          setEditPos((prev) => ({
            x: Math.min(Math.max(12, prev.x), Math.max(40, res.pdfWidth - 40)),
            y: Math.min(Math.max(20, prev.y), Math.max(40, res.pdfHeight - 20)),
          }));
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not render PDF page.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [file, pageNum, tool.slug]);

  const changePage = (next: number) => {
    if (!rendered) return;
    const clamped = Math.min(rendered.totalPages, Math.max(1, next));
    setPageNum(clamped);
    if (
      tool.slug === "redact-pdf" ||
      tool.slug === "edit-pdf" ||
      tool.slug === "sign-pdf"
    ) {
      onOptionsChange({ ...options, page: clamped });
    }
  };

  const toPercent = (e: PointerEvent<HTMLDivElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)),
    };
  };

  // ---------- REDACT: drag-to-draw rectangle ----------
  const onRedactDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toPercent(e);
    dragOriginRef.current = p;
    setBox([p.x, p.y, 1, 1]);
  };

  const onRedactMove = (e: PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin) return;
    const p = toPercent(e);
    const x = Math.min(origin.x, p.x);
    const y = Math.min(origin.y, p.y);
    const w = Math.max(2, Math.abs(p.x - origin.x));
    const h = Math.max(2, Math.abs(p.y - origin.y));
    setBox([x, y, w, h]);
  };

  const onRedactUp = () => {
    if (!dragOriginRef.current) return;
    dragOriginRef.current = null;
    const rounded = box.map((v) => Math.round(v * 10) / 10).join(",");
    onOptionsChange({ ...options, page: pageNum, box: rounded, autoDetectPii });
  };

  // ---------- EDIT TEXT: click/drag text directly on page ----------
  const onEditPointer = (e: PointerEvent<HTMLDivElement>) => {
    if (!rendered) return;
    const p = toPercent(e);
    const pdfX = Math.round((p.x / 100) * rendered.pdfWidth);
    const pdfY = Math.round(rendered.pdfHeight - (p.y / 100) * rendered.pdfHeight);
    setEditPos({ x: pdfX, y: pdfY });
    onOptionsChange({
      ...options,
      page: pageNum,
      text: editText,
      x: pdfX,
      y: pdfY,
    });
  };

  const showPageSwitcher =
    rendered &&
    rendered.totalPages > 1 &&
    ["redact-pdf", "edit-pdf", "sign-pdf"].includes(tool.slug);

  const cropPctX = rendered ? (marginPt / rendered.pdfWidth) * 100 : 0;
  const cropPctY = rendered ? (marginPt / rendered.pdfHeight) * 100 : 0;

  return (
    <div className="space-y-4">
      {/* Contextual visual controls */}
      {tool.slug === "redact-pdf" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Click &amp; drag on the page to draw a blackout redaction box.
          </span>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={autoDetectPii}
              onChange={(e) => {
                const next = e.target.checked;
                setAutoDetectPii(next);
                onOptionsChange({ ...options, autoDetectPii: next });
              }}
            />
            <ShieldAlert className="h-3.5 w-3.5" style={{ color: "var(--status-err)" }} />
            <span>Auto-detect PII</span>
          </label>
        </div>
      )}

      {tool.slug === "crop-pdf" && (
        <div
          className="flex flex-col gap-2 rounded-xl border px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <label className="text-xs font-medium">
            Trim all margins:{" "}
            <span className="font-mono font-semibold">{marginPt} pt</span>
          </label>
          <div className="flex flex-1 items-center gap-3 sm:max-w-xs">
            <input
              type="range"
              min={0}
              max={160}
              step={2}
              value={marginPt}
              onChange={(e) => {
                const next = Number(e.target.value);
                setMarginPt(next);
                onOptionsChange({ ...options, marginPt: next });
              }}
              className="w-full accent-[var(--brand-dot)]"
            />
          </div>
          {rendered && (
            <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
              {Math.max(40, Math.round(rendered.pdfWidth - marginPt * 2))} ×{" "}
              {Math.max(40, Math.round(rendered.pdfHeight - marginPt * 2))} pt
            </span>
          )}
        </div>
      )}

      {tool.slug === "add-watermark" && (
        <div
          className="grid gap-3 rounded-xl border p-3.5 sm:grid-cols-[1.4fr_1fr]"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div>
            <label className="mb-1 block text-[11px] font-medium">
              Watermark Text
            </label>
            <input
              value={watermarkText}
              onChange={(e) => {
                setWatermarkText(e.target.value);
                onOptionsChange({
                  ...options,
                  text: e.target.value,
                  opacity: watermarkOpacity,
                });
              }}
              placeholder="CONFIDENTIAL"
              className="w-full rounded-lg border px-3 py-1.5 text-xs outline-none focus:border-[var(--text-primary)]"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-strong)",
              }}
            />
          </div>
          <div>
            <label className="mb-1 flex items-center justify-between text-[11px] font-medium">
              <span>Opacity</span>
              <span className="font-mono">
                {Math.round(watermarkOpacity * 100)}%
              </span>
            </label>
            <input
              type="range"
              min={0.08}
              max={0.95}
              step={0.02}
              value={watermarkOpacity}
              onChange={(e) => {
                const val = Number(e.target.value);
                setWatermarkOpacity(val);
                onOptionsChange({
                  ...options,
                  text: watermarkText,
                  opacity: val,
                });
              }}
              className="mt-2 w-full accent-[var(--brand-dot)]"
            />
          </div>
        </div>
      )}

      {tool.slug === "add-page-numbers" && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Click a position badge directly on the page preview.
          </span>
          <div className="flex items-center gap-2">
            <label className="text-[11px] font-medium">Start at</label>
            <input
              type="number"
              min={1}
              max={9999}
              value={startAt}
              onChange={(e) => {
                const val = Math.max(1, Number(e.target.value) || 1);
                setStartAt(val);
                onOptionsChange({
                  ...options,
                  position: numberPos,
                  startAt: val,
                });
              }}
              className="w-16 rounded-lg border px-2 py-1 font-mono text-xs outline-none"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-strong)",
              }}
            />
          </div>
        </div>
      )}

      {tool.slug === "edit-pdf" && (
        <div
          className="flex flex-col gap-2 rounded-xl border p-3.5 sm:flex-row sm:items-center"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <input
            value={editText}
            onChange={(e) => {
              setEditText(e.target.value);
              onOptionsChange({
                ...options,
                text: e.target.value,
                page: pageNum,
                x: editPos.x,
                y: editPos.y,
              });
            }}
            placeholder="Text to place on page..."
            className="flex-1 rounded-lg border px-3 py-1.5 text-xs outline-none focus:border-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-strong)",
            }}
          />
          <span
            className="shrink-0 font-mono text-[10px]"
            style={{ color: "var(--text-muted)" }}
          >
            Click page to place · ({editPos.x}, {editPos.y} pt)
          </span>
        </div>
      )}

      {tool.slug === "sign-pdf" && (
        <div
          className="flex flex-col gap-2 rounded-xl border p-3.5 sm:flex-row sm:items-center"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <label className="shrink-0 text-xs font-medium">Signature</label>
          <input
            value={signerName}
            onChange={(e) => {
              setSignerName(e.target.value);
              onOptionsChange({
                ...options,
                signerName: e.target.value,
                page: pageNum,
              });
            }}
            placeholder="Type your signature..."
            className="flex-1 rounded-lg border px-3 py-1.5 font-serif text-sm italic outline-none focus:border-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-strong)",
            }}
          />
        </div>
      )}

      {/* Interactive live page canvas */}
      <div className="flex flex-col items-center gap-3">
        {loading ? (
          <div
            className="flex aspect-[3/4] w-full max-w-[440px] flex-col items-center justify-center gap-2 rounded-2xl border"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-muted)",
            }}
          >
            <Loader2 className="h-5 w-5 animate-spin" />
            <span className="text-xs">Rendering page {pageNum}...</span>
          </div>
        ) : error ? (
          <div
            className="w-full rounded-xl border px-3.5 py-2.5 text-xs"
            style={{
              backgroundColor: "var(--status-err-bg)",
              borderColor: "var(--status-err-border)",
              color: "var(--status-err)",
            }}
          >
            {error}
          </div>
        ) : rendered ? (
          <div
            ref={stageRef}
            onPointerDown={
              tool.slug === "redact-pdf"
                ? onRedactDown
                : tool.slug === "edit-pdf"
                  ? onEditPointer
                  : undefined
            }
            onPointerMove={tool.slug === "redact-pdf" ? onRedactMove : undefined}
            onPointerUp={tool.slug === "redact-pdf" ? onRedactUp : undefined}
            className={`relative w-full max-w-[700px] overflow-hidden rounded-xl border bg-white shadow-md select-none ${
              tool.slug === "redact-pdf" || tool.slug === "edit-pdf"
                ? "cursor-crosshair touch-none"
                : ""
            }`}
            style={{ borderColor: "var(--border-strong)" }}
          >
            <img
              src={rendered.dataUrl}
              alt={`PDF page ${pageNum} preview`}
              draggable={false}
              className="block w-full pointer-events-none"
            />

            {/* Redact overlay */}
            {tool.slug === "redact-pdf" && (
              <div
                className="pointer-events-none absolute border-2 border-red-500 bg-black/90"
                style={{
                  left: `${box[0]}%`,
                  top: `${box[1]}%`,
                  width: `${box[2]}%`,
                  height: `${box[3]}%`,
                }}
              >
                <span className="absolute -top-5 left-0 rounded bg-red-600 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white">
                  REDACTED
                </span>
              </div>
            )}

            {/* Crop margin overlay */}
            {tool.slug === "crop-pdf" && marginPt > 0 && (
              <>
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 bg-black/35"
                  style={{ height: `${Math.min(45, cropPctY)}%` }}
                />
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/35"
                  style={{ height: `${Math.min(45, cropPctY)}%` }}
                />
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 bg-black/35"
                  style={{ width: `${Math.min(45, cropPctX)}%` }}
                />
                <div
                  className="pointer-events-none absolute inset-y-0 right-0 bg-black/35"
                  style={{ width: `${Math.min(45, cropPctX)}%` }}
                />
                <div
                  className="pointer-events-none absolute border-2 border-dashed border-[var(--brand-dot)]"
                  style={{
                    top: `${Math.min(45, cropPctY)}%`,
                    bottom: `${Math.min(45, cropPctY)}%`,
                    left: `${Math.min(45, cropPctX)}%`,
                    right: `${Math.min(45, cropPctX)}%`,
                  }}
                />
              </>
            )}

            {/* Watermark live overlay */}
            {tool.slug === "add-watermark" && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <span
                  className="absolute font-bold uppercase tracking-wider whitespace-nowrap"
                  style={{
                    left: "20%",
                    top: "46%",
                    transform: "rotate(-35deg)",
                    fontSize: "clamp(18px, 4vw, 34px)",
                    color: "rgb(217, 30, 71)",
                    opacity: watermarkOpacity,
                  }}
                >
                  {watermarkText || "WATERMARK"}
                </span>
              </div>
            )}

            {/* Clickable page number position hotspots */}
            {tool.slug === "add-page-numbers" && (
              <>
                {[
                  {
                    id: "bottom-center",
                    cls: "bottom-3 left-1/2 -translate-x-1/2",
                  },
                  { id: "bottom-right", cls: "bottom-3 right-4" },
                  { id: "top-right", cls: "top-3 right-4" },
                ].map((z) => {
                  const active = numberPos === z.id;
                  return (
                    <button
                      key={z.id}
                      type="button"
                      onClick={() => {
                        setNumberPos(z.id);
                        onOptionsChange({
                          ...options,
                          position: z.id,
                          startAt,
                        });
                      }}
                      className={`absolute ${z.cls} rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold transition-all ${
                        active
                          ? "scale-105 shadow-sm"
                          : "border-dashed opacity-70 hover:opacity-100"
                      }`}
                      style={{
                        backgroundColor: active
                          ? "var(--brand-dot)"
                          : "rgba(255,255,255,0.92)",
                        borderColor: active
                          ? "var(--brand-dot)"
                          : "var(--border-strong)",
                        color: active ? "#FFFFFF" : "#181714",
                      }}
                    >
                      {startAt}
                    </button>
                  );
                })}
              </>
            )}

            {/* Edit PDF text preview */}
            {tool.slug === "edit-pdf" && (
              <div
                className="pointer-events-none absolute -translate-y-full rounded border border-dashed border-[var(--brand-dot)] bg-white/80 px-1 font-sans text-xs font-bold text-[#141928]"
                style={{
                  left: `${(editPos.x / rendered.pdfWidth) * 100}%`,
                  top: `${((rendered.pdfHeight - editPos.y) / rendered.pdfHeight) * 100}%`,
                }}
              >
                {editText || "Text"}
              </div>
            )}

            {/* Sign PDF bottom-right live signature stamp */}
            {tool.slug === "sign-pdf" && (
              <div
                className="pointer-events-none absolute flex items-center rounded border px-2 font-serif text-xs italic text-[#0f172a]"
                style={{
                  right: `${(40 / rendered.pdfWidth) * 100}%`,
                  bottom: `${(44 / rendered.pdfHeight) * 100}%`,
                  width: `${(190 / rendered.pdfWidth) * 100}%`,
                  height: `${(44 / rendered.pdfHeight) * 100}%`,
                  borderColor: "rgb(225, 29, 72)",
                  backgroundColor: "rgba(255, 245, 247, 0.92)",
                }}
              >
                <span className="truncate">
                  {signerName || "Signed Electronically"}
                </span>
              </div>
            )}
          </div>
        ) : null}

        {showPageSwitcher && rendered && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pageNum <= 1}
              onClick={() => changePage(pageNum - 1)}
              className="rounded-lg border p-1.5 disabled:opacity-30"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono text-[11px]" style={{ color: "var(--text-secondary)" }}>
              Page {pageNum} / {rendered.totalPages}
            </span>
            <button
              type="button"
              disabled={pageNum >= rendered.totalPages}
              onClick={() => changePage(pageNum + 1)}
              className="rounded-lg border p-1.5 disabled:opacity-30"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {tool.slug === "redact-pdf" && (
          <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
            Region: x {Math.round(box[0])}% · y {Math.round(box[1])}% · w {Math.round(box[2])}% · h {Math.round(box[3])}%
          </span>
        )}
      </div>
    </div>
  );
}
