"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { VisualToolEditorProps } from "./types";

const ASPECT_PRESETS = [
  { label: "Free", w: 80, h: 80 },
  { label: "1:1", w: 70, h: 70 },
  { label: "16:9", w: 90, h: 50 },
  { label: "4:3", w: 80, h: 60 },
  { label: "9:16", w: 45, h: 80 },
];

export function ImageStudioEditor({
  tool,
  files,
  options,
  onOptionsChange,
}: VisualToolEditorProps) {
  const firstFile = files[0]?.file ?? null;
  const previewUrl = useMemo(() => {
    if (!firstFile) return null;
    return URL.createObjectURL(firstFile);
  }, [firstFile]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(
    null
  );

  const isBoxTool =
    tool.slug === "crop-image" || tool.slug === "blur-redact-image";

  const setOption = (key: string, value: unknown) => {
    onOptionsChange({ ...options, [key]: value });
  };

  const toPct = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    return { x: Math.round(x), y: Math.round(y) };
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!isBoxTool) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragStart(toPct(e.clientX, e.clientY));
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isBoxTool || !dragStart) return;
    const cur = toPct(e.clientX, e.clientY);
    const xPct = Math.min(dragStart.x, cur.x);
    const yPct = Math.min(dragStart.y, cur.y);
    const wPct = Math.max(5, Math.abs(cur.x - dragStart.x));
    const hPct = Math.max(5, Math.abs(cur.y - dragStart.y));
    onOptionsChange({ ...options, xPct, yPct, wPct, hPct });
  };

  const onPointerUp = () => {
    setDragStart(null);
  };

  const previewStyle = useMemo(() => {
    if (tool.slug === "rotate-flip-image") {
      const angle = Number(options.angle ?? 90);
      const sx = options.flipHorizontal ? -1 : 1;
      const sy = options.flipVertical ? -1 : 1;
      return {
        transform: `rotate(${angle}deg) scale(${sx}, ${sy})`,
      };
    }
    if (tool.slug === "image-filters") {
      const b = Number(options.brightness ?? 100);
      const c = Number(options.contrast ?? 100);
      const s = Number(options.saturation ?? 100);
      const g = options.grayscale ? "grayscale(100%)" : "";
      const se = options.sepia ? "sepia(100%)" : "";
      const inv = options.invert ? "invert(100%)" : "";
      return {
        filter: `brightness(${b}%) contrast(${c}%) saturate(${s}%) ${g} ${se} ${inv}`.trim(),
      };
    }
    return undefined;
  }, [tool.slug, options]);

  const xPct = Number(options.xPct ?? 10);
  const yPct = Number(options.yPct ?? 10);
  const wPct = Number(options.wPct ?? 80);
  const hPct = Number(options.hPct ?? 80);

  return (
    <div className="space-y-5">
      {previewUrl && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-ink-3">
              {isBoxTool ? "Drag on image to select region" : "Live Preview"}
              {files.length > 1 ? ` · 1 of ${files.length} files` : ""}
            </span>

            {tool.slug === "crop-image" && (
              <div className="flex flex-wrap gap-1.5">
                {ASPECT_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() =>
                      onOptionsChange({
                        ...options,
                        xPct: Math.round((100 - p.w) / 2),
                        yPct: Math.round((100 - p.h) / 2),
                        wPct: p.w,
                        hPct: p.h,
                      })
                    }
                    className="rounded-lg border border-line-1 bg-subtle px-2 py-1 text-[11px] font-semibold text-ink-2 hover:border-line-2 hover:text-ink-1"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-center overflow-hidden rounded-xl border border-line-1 bg-subtle p-3">
            <div
              ref={containerRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              className={`relative inline-block max-h-[340px] select-none overflow-hidden rounded-lg ${
                isBoxTool ? "cursor-crosshair" : ""
              }`}
            >
              <img
                src={previewUrl}
                alt="Preview"
                draggable={false}
                style={previewStyle}
                className="block max-h-[340px] w-auto object-contain transition-transform duration-150"
              />

              {isBoxTool && (
                <div
                  className="pointer-events-none absolute border-2 border-brand bg-brand/15 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]"
                  style={{
                    left: `${xPct}%`,
                    top: `${yPct}%`,
                    width: `${wPct}%`,
                    height: `${hPct}%`,
                  }}
                />
              )}

              {tool.slug === "watermark-image" && (
                <div
                  className="pointer-events-none absolute inset-0 flex p-4 font-bold drop-shadow"
                  style={{
                    opacity: Number(options.opacity ?? 0.45),
                    color: String(options.color ?? "#ffffff"),
                    fontSize: `${Math.min(32, Math.max(12, Number(options.fontSize ?? 32) * 0.6))}px`,
                    alignItems: String(options.position ?? "bottom-right").startsWith("top")
                      ? "flex-start"
                      : String(options.position ?? "bottom-right").startsWith("bottom")
                        ? "flex-end"
                        : "center",
                    justifyContent: String(options.position ?? "bottom-right").endsWith("left")
                      ? "flex-start"
                      : String(options.position ?? "bottom-right").endsWith("right")
                        ? "flex-end"
                        : "center",
                  }}
                >
                  {String(options.text ?? "© Deep Shekhar Singh")}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tool.optionFields.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {tool.optionFields.map((field) => {
            const val = options[field.key] ?? field.defaultValue;

            if (field.type === "boolean") {
              return (
                <label
                  key={field.key}
                  className="flex cursor-pointer items-center justify-between rounded-xl border border-line-1 bg-subtle px-3.5 py-2.5 text-xs font-semibold text-ink-1"
                >
                  <span>{field.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={(e) => setOption(field.key, e.target.checked)}
                    className="h-4 w-4 accent-[var(--brand)]"
                  />
                </label>
              );
            }

            if (field.type === "select") {
              return (
                <label key={field.key} className="block space-y-1.5">
                  <span className="text-xs font-semibold text-ink-2">
                    {field.label}
                  </span>
                  <select
                    value={String(val)}
                    onChange={(e) => setOption(field.key, e.target.value)}
                    className="w-full rounded-xl border border-line-1 bg-subtle px-3 py-2 text-xs font-medium text-ink-1 focus:border-brand focus:outline-none"
                  >
                    {field.options?.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              );
            }

            if (field.type === "number") {
              return (
                <label key={field.key} className="block space-y-1.5">
                  <span className="text-xs font-semibold text-ink-2">
                    {field.label}
                  </span>
                  <input
                    type="number"
                    min={field.min}
                    max={field.max}
                    step={field.max !== undefined && field.max <= 1 ? 0.05 : 1}
                    value={Number(val)}
                    onChange={(e) => setOption(field.key, Number(e.target.value))}
                    className="w-full rounded-xl border border-line-1 bg-subtle px-3 py-2 font-mono text-xs text-ink-1 focus:border-brand focus:outline-none"
                  />
                </label>
              );
            }

            return (
              <label key={field.key} className="block space-y-1.5">
                <span className="text-xs font-semibold text-ink-2">
                  {field.label}
                </span>
                <input
                  type="text"
                  value={String(val)}
                  placeholder={field.placeholder}
                  onChange={(e) => setOption(field.key, e.target.value)}
                  className="w-full rounded-xl border border-line-1 bg-subtle px-3 py-2 text-xs text-ink-1 focus:border-brand focus:outline-none"
                />
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
