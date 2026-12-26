"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Grid3X3,
  ImagePlus,
  Loader2,
  Type,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { renderPdfPage, type PdfPageRender } from "@/lib/pdf-preview";
import type { VisualToolEditorProps } from "./types";

const TEXT_PRESETS = [
  "CONFIDENTIAL",
  "DRAFT",
  "DO NOT DISTRIBUTE",
  "COPY",
  "APPROVED",
];

const COLOR_SWATCHES = [
  { hex: "#D91E47", label: "Rose" },
  { hex: "#181714", label: "Ink" },
  { hex: "#1D4ED8", label: "Blue" },
  { hex: "#15803D", label: "Green" },
  { hex: "#B45309", label: "Amber" },
  { hex: "#6B7280", label: "Gray" },
];

const ANCHORS = [
  "top-left",
  "top-center",
  "top-right",
  "center-left",
  "center",
  "center-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
] as const;

type AnchorId = (typeof ANCHORS)[number];

const ANCHOR_CSS: Record<AnchorId, string> = {
  "top-left": "items-start justify-start p-8",
  "top-center": "items-start justify-center pt-8",
  "top-right": "items-start justify-end p-8",
  "center-left": "items-center justify-start pl-8",
  center: "items-center justify-center",
  "center-right": "items-center justify-end pr-8",
  "bottom-left": "items-end justify-start p-8",
  "bottom-center": "items-end justify-center pb-8",
  "bottom-right": "items-end justify-end p-8",
};

export function WatermarkStudio({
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

  const [mode, setMode] = useState<"text" | "image">("text");
  const [text, setText] = useState<string>(String(options.text ?? "CONFIDENTIAL"));
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>("");
  const [imageScale, setImageScale] = useState<number>(Number(options.imageScale ?? 0.35));

  const [fontSize, setFontSize] = useState<number>(Number(options.fontSize ?? 48));
  const [opacity, setOpacity] = useState<number>(Number(options.opacity ?? 0.28));
  const [angle, setAngle] = useState<number>(Number(options.angle ?? 35));
  const [color, setColor] = useState<string>(String(options.color ?? "#D91E47"));
  const [position, setPosition] = useState<AnchorId>(
    (options.position as AnchorId) || "center"
  );
  const [tiled, setTiled] = useState<boolean>(Boolean(options.tiled));
  const [tileGap, setTileGap] = useState<number>(Number(options.tileGap ?? 180));
  const [pageScope, setPageScope] = useState<string>(String(options.pages ?? "all"));

  const imgInputRef = useRef<HTMLInputElement>(null);

  const sync = (patch: Partial<Record<string, unknown>>) => {
    const next = {
      ...options,
      text,
      fontSize,
      opacity,
      angle,
      color,
      position,
      tiled,
      tileGap,
      pages: pageScope,
      imageDataUrl: mode === "image" ? imageDataUrl : null,
      imageScale,
      ...patch,
    };
    onOptionsChange(next);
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

  useEffect(() => {
    sync({});
  }, []);

  const handleImageUpload = (picked: File | undefined) => {
    if (!picked) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      setImageDataUrl(dataUrl);
      setImageName(picked.name);
      setMode("image");
      sync({ imageDataUrl: dataUrl });
    };
    reader.readAsDataURL(picked);
  };

  const pageMatchesScope = (p: number): boolean => {
    const cleaned = pageScope.trim().toLowerCase();
    if (!cleaned || cleaned === "all") return true;
    if (cleaned === "odd") return p % 2 === 1;
    if (cleaned === "even") return p % 2 === 0;
    const parts = cleaned.split(",");
    for (const part of parts) {
      const tok = part.trim();
      if (tok.includes("-")) {
        const [a, b] = tok.split("-").map((x) => Number.parseInt(x, 10));
        if (!Number.isNaN(a) && !Number.isNaN(b) && p >= Math.min(a, b) && p <= Math.max(a, b)) {
          return true;
        }
      } else if (Number.parseInt(tok, 10) === p) {
        return true;
      }
    }
    return false;
  };

  const isVisibleOnPage = pageMatchesScope(pageNum);
  // Scale preview font relative to standard 595pt page width
  const cssFontSize = rendered
    ? Math.max(10, Math.round((fontSize / rendered.pdfWidth) * 760 * zoom))
    : fontSize;

  return (
    <div className="grid h-full min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_390px]">
      {/* LEFT: Huge Live Preview Stage */}
      <div
        className="flex min-h-[460px] min-w-0 flex-col overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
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

          <span
            className="rounded-full px-3 py-1 text-xs font-medium"
            style={{
              backgroundColor: isVisibleOnPage ? "var(--status-ok-bg)" : "var(--bg-subtle)",
              color: isVisibleOnPage ? "var(--status-ok)" : "var(--text-muted)",
            }}
          >
            {isVisibleOnPage ? "Watermark applied on this page" : "Skipped on this page"}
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

        <div className="flex min-h-0 flex-1 items-start justify-center overflow-auto p-6">
          {loading ? (
            <div className="flex h-full min-h-[400px] items-center justify-center gap-2.5 text-sm" style={{ color: "var(--text-muted)" }}>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Rendering page {pageNum}...</span>
            </div>
          ) : error ? (
            <div className="rounded-xl border p-4 text-sm" style={{ backgroundColor: "var(--status-err-bg)", borderColor: "var(--status-err-border)", color: "var(--status-err)" }}>
              {error}
            </div>
          ) : rendered ? (
            <div
              className="relative overflow-hidden rounded-md border bg-white shadow-md select-none"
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
                className="block w-full pointer-events-none"
              />

              {/* Live watermark layer */}
              {isVisibleOnPage && (
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                  {tiled ? (
                    <div
                      className="grid h-full w-full grid-cols-3 grid-rows-4 place-items-center"
                      style={{
                        gap: `${Math.round((tileGap / 4) * zoom)}px`,
                      }}
                    >
                      {Array.from({ length: 12 }).map((_, i) =>
                        mode === "image" && imageDataUrl ? (
                          <img
                            key={i}
                            src={imageDataUrl}
                            alt=""
                            style={{
                              width: `${Math.round(imageScale * 100)}%`,
                              opacity,
                              transform: `rotate(${-angle}deg)`,
                            }}
                          />
                        ) : (
                          <span
                            key={i}
                            className="font-bold whitespace-nowrap"
                            style={{
                              fontSize: `${Math.max(12, Math.round(cssFontSize * 0.72))}px`,
                              color,
                              opacity,
                              transform: `rotate(${-angle}deg)`,
                            }}
                          >
                            {text || "WATERMARK"}
                          </span>
                        )
                      )}
                    </div>
                  ) : (
                    <div className={`flex h-full w-full ${ANCHOR_CSS[position]}`}>
                      {mode === "image" && imageDataUrl ? (
                        <img
                          src={imageDataUrl}
                          alt="Watermark logo preview"
                          style={{
                            width: `${Math.round(imageScale * 100)}%`,
                            opacity,
                            transform: `rotate(${-angle}deg)`,
                          }}
                        />
                      ) : (
                        <span
                          className="font-bold whitespace-nowrap"
                          style={{
                            fontSize: `${cssFontSize}px`,
                            color,
                            opacity,
                            transform: `rotate(${-angle}deg)`,
                          }}
                        >
                          {text || "WATERMARK"}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {/* RIGHT: Complete Watermark Controls Inspector */}
      <aside
        className="flex min-h-0 flex-col gap-5 overflow-y-auto rounded-2xl border p-5"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {/* Type toggle */}
        <div
          className="grid grid-cols-2 rounded-xl border p-1"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <button
            type="button"
            onClick={() => {
              setMode("text");
              sync({ imageDataUrl: null });
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors"
            style={{
              backgroundColor: mode === "text" ? "var(--bg-surface)" : "transparent",
              color: mode === "text" ? "var(--text-primary)" : "var(--text-muted)",
            }}
          >
            <Type className="h-3.5 w-3.5" />
            <span>Text</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("image");
              sync({ imageDataUrl });
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors"
            style={{
              backgroundColor: mode === "image" ? "var(--bg-surface)" : "transparent",
              color: mode === "image" ? "var(--text-primary)" : "var(--text-muted)",
            }}
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>Image / Logo</span>
          </button>
        </div>

        {/* Content section */}
        {mode === "text" ? (
          <section className="space-y-2.5">
            <label className="block text-sm font-semibold">Watermark Text</label>
            <input
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                sync({ text: e.target.value });
              }}
              placeholder="CONFIDENTIAL"
              className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:border-[var(--text-primary)]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-strong)",
              }}
            />
            <div className="flex flex-wrap gap-1.5">
              {TEXT_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setText(p);
                    sync({ text: p });
                  }}
                  className="rounded-full border px-2.5 py-1 text-[11px] font-medium"
                  style={{
                    backgroundColor: text === p ? "var(--accent)" : "var(--bg-elevated)",
                    borderColor: text === p ? "var(--accent)" : "var(--border-subtle)",
                    color: text === p ? "var(--accent-fg)" : "var(--text-secondary)",
                  }}
                >
                  {p}
                </button>
              ))}
            </div>

            {/* Color picker */}
            <div className="pt-2">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold">Color</span>
                <input
                  type="color"
                  value={color}
                  onChange={(e) => {
                    setColor(e.target.value);
                    sync({ color: e.target.value });
                  }}
                  aria-label="Custom watermark color"
                  className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </div>
              <div className="grid grid-cols-6 gap-2">
                {COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.label}
                    onClick={() => {
                      setColor(sw.hex);
                      sync({ color: sw.hex });
                    }}
                    className={`h-8 rounded-lg border transition-transform hover:scale-105 ${
                      color.toLowerCase() === sw.hex.toLowerCase()
                        ? "ring-2 ring-[var(--brand-dot)] ring-offset-1"
                        : ""
                    }`}
                    style={{
                      backgroundColor: sw.hex,
                      borderColor: "var(--border-strong)",
                    }}
                  />
                ))}
              </div>
            </div>
          </section>
        ) : (
          <section className="space-y-3">
            <input
              ref={imgInputRef}
              type="file"
              accept="image/png,image/jpeg"
              className="hidden"
              onChange={(e) => {
                handleImageUpload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {imageDataUrl ? (
              <div
                className="flex items-center justify-between gap-3 rounded-xl border p-3"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <img
                  src={imageDataUrl}
                  alt="Uploaded logo"
                  className="h-12 w-12 rounded bg-white object-contain p-1"
                />
                <span className="min-w-0 flex-1 truncate text-xs font-medium">
                  {imageName}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setImageDataUrl(null);
                    setImageName("");
                    sync({ imageDataUrl: null });
                  }}
                  className="rounded-lg p-1.5"
                  style={{ color: "var(--status-err)" }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => imgInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-8 text-xs font-medium hover:border-[var(--text-primary)]"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-strong)",
                  color: "var(--text-secondary)",
                }}
              >
                <ImagePlus className="h-5 w-5" />
                <span>Upload PNG or JPG Logo</span>
              </button>
            )}

            <div className="space-y-1">
              <div className="flex justify-between text-xs font-medium">
                <span>Logo Width</span>
                <span className="font-mono">{Math.round(imageScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.9}
                step={0.05}
                value={imageScale}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setImageScale(val);
                  sync({ imageScale: val });
                }}
                className="w-full accent-[var(--brand-dot)]"
              />
            </div>
          </section>
        )}

        {/* Sliders */}
        <section
          className="space-y-4 border-t pt-4"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {mode === "text" && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold">
                <span>Font Size</span>
                <span className="font-mono">{fontSize} pt</span>
              </div>
              <input
                type="range"
                min={14}
                max={120}
                step={2}
                value={fontSize}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setFontSize(val);
                  sync({ fontSize: val });
                }}
                className="w-full accent-[var(--brand-dot)]"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-semibold">
              <span>Opacity</span>
              <span className="font-mono">{Math.round(opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={opacity}
              onChange={(e) => {
                const val = Number(e.target.value);
                setOpacity(val);
                sync({ opacity: val });
              }}
              className="w-full accent-[var(--brand-dot)]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-semibold">
              <span>Rotation</span>
              <span className="font-mono">{angle}°</span>
            </div>
            <input
              type="range"
              min={-90}
              max={90}
              step={5}
              value={angle}
              onChange={(e) => {
                const val = Number(e.target.value);
                setAngle(val);
                sync({ angle: val });
              }}
              className="w-full accent-[var(--brand-dot)]"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[-45, 0, 35, 45, 90].map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => {
                    setAngle(a);
                    sync({ angle: a });
                  }}
                  className="rounded-lg border px-2 py-0.5 font-mono text-[11px] font-medium"
                  style={{
                    backgroundColor: angle === a ? "var(--accent)" : "var(--bg-elevated)",
                    borderColor: angle === a ? "var(--accent)" : "var(--border-subtle)",
                    color: angle === a ? "var(--accent-fg)" : "var(--text-secondary)",
                  }}
                >
                  {a}°
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Position & Tile mode */}
        <section
          className="space-y-3 border-t pt-4"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Placement</h3>
            <button
              type="button"
              onClick={() => {
                const next = !tiled;
                setTiled(next);
                sync({ tiled: next });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold"
              style={{
                backgroundColor: tiled ? "var(--brand-soft)" : "var(--bg-elevated)",
                borderColor: tiled ? "var(--brand-dot)" : "var(--border-subtle)",
                color: tiled ? "var(--brand-dot)" : "var(--text-secondary)",
              }}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              <span>Tile Repeat</span>
            </button>
          </div>

          {tiled ? (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-medium">
                <span>Tile Spacing</span>
                <span className="font-mono">{tileGap} pt</span>
              </div>
              <input
                type="range"
                min={100}
                max={320}
                step={20}
                value={tileGap}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setTileGap(val);
                  sync({ tileGap: val });
                }}
                className="w-full accent-[var(--brand-dot)]"
              />
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {ANCHORS.map((id) => {
                const active = position === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setPosition(id);
                      sync({ position: id });
                    }}
                    aria-label={`Position ${id.replace("-", " ")}`}
                    className="flex h-9 items-center justify-center rounded-lg border transition-all"
                    style={{
                      backgroundColor: active ? "var(--accent)" : "var(--bg-elevated)",
                      borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                    }}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{
                        backgroundColor: active ? "var(--brand-dot)" : "var(--border-strong)",
                      }}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Page Scope */}
        <section
          className="space-y-2.5 border-t pt-4"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <label className="block text-sm font-semibold">Apply to Pages</label>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "all", label: "All Pages" },
              { id: "1", label: "First Only" },
              { id: "odd", label: "Odd" },
              { id: "even", label: "Even" },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setPageScope(s.id);
                  sync({ pages: s.id });
                }}
                className="rounded-lg border px-2.5 py-1 text-xs font-medium"
                style={{
                  backgroundColor: pageScope === s.id ? "var(--accent)" : "var(--bg-elevated)",
                  borderColor: pageScope === s.id ? "var(--accent)" : "var(--border-subtle)",
                  color: pageScope === s.id ? "var(--accent-fg)" : "var(--text-secondary)",
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
          <input
            value={pageScope}
            onChange={(e) => {
              setPageScope(e.target.value);
              sync({ pages: e.target.value });
            }}
            placeholder="all, odd, even, or e.g. 1,3-5"
            className="w-full rounded-xl border px-3 py-2 font-mono text-xs outline-none focus:border-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-strong)",
            }}
          />
        </section>
      </aside>
    </div>
  );
}
