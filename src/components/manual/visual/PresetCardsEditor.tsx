"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Unlock,
} from "lucide-react";
import { formatBytes } from "@/lib/file-validation";
import { renderPdfThumbnails } from "@/lib/pdf-preview";
import { ToolIcon } from "../../ui/ToolIcon";
import type { VisualToolEditorProps } from "./types";

function useFirstPagePreview(file?: File) {
  const [thumb, setThumb] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    if (!file || (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf")) {
      setThumb(null);
      setPageCount(0);
      setDims(null);
      return;
    }
    let cancelled = false;
    renderPdfThumbnails(file, { maxPages: 1, scale: 0.35 })
      .then((res) => {
        if (cancelled) return;
        setPageCount(res.totalPages);
        setThumb(res.thumbs[0]?.dataUrl ?? null);
        if (res.thumbs[0]) {
          setDims({ w: res.thumbs[0].width, h: res.thumbs[0].height });
        }
      })
      .catch(() => {
        if (!cancelled) setThumb(null);
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  return { thumb, pageCount, dims };
}

function getPasswordStrength(pw: string): { label: string; score: number; color: string } {
  if (!pw) return { label: "Enter password", score: 0, color: "var(--border-strong)" };
  let score = 1;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw) && pw.length >= 10) score++;
  if (score <= 1) return { label: "Weak", score: 25, color: "var(--status-err)" };
  if (score === 2) return { label: "Fair", score: 55, color: "var(--status-warn)" };
  if (score === 3) return { label: "Good", score: 80, color: "var(--status-run)" };
  return { label: "Strong", score: 100, color: "var(--status-ok)" };
}

export function PresetCardsEditor({
  tool,
  files,
  options,
  onOptionsChange,
}: VisualToolEditorProps) {
  const file = files[0]?.file;
  const { thumb, pageCount, dims } = useFirstPagePreview(file);
  const [showPw, setShowPw] = useState(false);

  const originalKB = file ? Math.max(1, Math.round(file.size / 1024)) : 100;

  // ---------- COMPRESS PDF ----------
  if (tool.slug === "compress-pdf") {
    const level = String(options.level ?? "balanced");
    const targetKB = Number(options.targetKB ?? 0);
    const estRatio =
      level === "extreme" ? 0.35 : level === "high" ? 0.85 : 0.6;
    const estKB = targetKB > 0 ? Math.min(originalKB, targetKB) : Math.max(1, Math.round(originalKB * estRatio));
    const widthPct = Math.max(8, Math.min(100, Math.round((estKB / originalKB) * 100)));

    return (
      <div className="space-y-4">
        <div className="grid gap-2.5 sm:grid-cols-3">
          {[
            { id: "extreme", title: "Extreme", desc: "Smallest size, rasterized" },
            { id: "balanced", title: "Balanced", desc: "Best size-to-clarity ratio" },
            { id: "high", title: "High Quality", desc: "Lossless stream cleanup" },
          ].map((preset) => {
            const active = level === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onOptionsChange({ ...options, level: preset.id })
                }
                className="rounded-xl border p-3.5 text-left transition-all"
                style={{
                  backgroundColor: active
                    ? "var(--brand-soft)"
                    : "var(--bg-elevated)",
                  borderColor: active
                    ? "var(--brand-dot)"
                    : "var(--border-subtle)",
                }}
              >
                <div className="text-xs font-semibold">{preset.title}</div>
                <p
                  className="mt-1 text-[11px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {preset.desc}
                </p>
              </button>
            );
          })}
        </div>

        {/* Visual size gauge + optional Target KB slider */}
        <div
          className="space-y-3 rounded-xl border p-4"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">
              {targetKB > 0 ? `Target max: ${targetKB} KB` : "Target max size (optional)"}
            </span>
            <span className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
              Original: {originalKB} KB
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={originalKB}
            step={Math.max(1, Math.round(originalKB / 50))}
            value={Math.min(targetKB, originalKB)}
            onChange={(e) =>
              onOptionsChange({
                ...options,
                targetKB: Number(e.target.value),
              })
            }
            className="w-full accent-[var(--brand-dot)]"
          />

          <div className="space-y-1">
            <div
              className="h-2 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: "var(--bg-subtle)" }}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${widthPct}%`,
                  backgroundColor: "var(--brand-dot)",
                }}
              />
            </div>
            <div
              className="flex justify-between font-mono text-[10px]"
              style={{ color: "var(--text-muted)" }}
            >
              <span>Target ~{estKB} KB</span>
              <span>{100 - widthPct}% reduction target</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- OCR PDF ----------
  if (tool.slug === "ocr-pdf") {
    const lang = String(options.language ?? "eng");
    return (
      <div className="grid gap-4 sm:grid-cols-[120px_1fr] sm:items-center">
        <div
          className="mx-auto flex aspect-[3/4] w-[110px] items-center justify-center overflow-hidden rounded-xl border bg-white"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {thumb ? (
            <img src={thumb} alt="First page" className="h-full w-full object-contain" />
          ) : (
            <FileText className="h-6 w-6 opacity-30" />
          )}
        </div>
        <div className="space-y-2.5">
          <p className="text-xs font-medium">Choose document language</p>
          <div className="grid grid-cols-2 gap-2">
            {[
              { id: "eng", code: "EN", label: "English" },
              { id: "spa", code: "ES", label: "Spanish" },
              { id: "fra", code: "FR", label: "French" },
              { id: "deu", code: "DE", label: "German" },
            ].map((l) => {
              const active = lang === l.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onOptionsChange({ ...options, language: l.id })}
                  className="flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition-all"
                  style={{
                    backgroundColor: active
                      ? "var(--brand-soft)"
                      : "var(--bg-elevated)",
                    borderColor: active
                      ? "var(--brand-dot)"
                      : "var(--border-subtle)",
                  }}
                >
                  <span className="font-mono text-xs font-bold">{l.code}</span>
                  <span className="text-xs">{l.label}</span>
                </button>
              );
            })}
          </div>
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            Runs Tesseract WASM locally across {pageCount || "all"} page(s).
          </p>
        </div>
      </div>
    );
  }

  // ---------- PDF TO JPG / PNG ----------
  if (tool.slug === "pdf-to-jpg") {
    const format = String(options.format ?? "jpeg");
    const dpi = String(options.dpi ?? "150");
    const scale = Number(dpi) / 72;
    const estW = dims ? Math.round(dims.w * scale) : null;
    const estH = dims ? Math.round(dims.h * scale) : null;

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { id: "jpeg", title: "JPEG", desc: "Compact, best for photos" },
            { id: "png", title: "PNG", desc: "Lossless, razor-sharp text" },
          ].map((f) => {
            const active = format === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onOptionsChange({ ...options, format: f.id, dpi })}
                className="rounded-xl border p-3 text-left transition-all"
                style={{
                  backgroundColor: active
                    ? "var(--brand-soft)"
                    : "var(--bg-elevated)",
                  borderColor: active
                    ? "var(--brand-dot)"
                    : "var(--border-subtle)",
                }}
              >
                <div className="font-mono text-xs font-bold">{f.title}</div>
                <p className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                  {f.desc}
                </p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[
            { id: "72", label: "72 DPI", sub: "Web" },
            { id: "150", label: "150 DPI", sub: "Standard" },
            { id: "300", label: "300 DPI", sub: "Print" },
          ].map((d) => {
            const active = dpi === d.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => onOptionsChange({ ...options, format, dpi: d.id })}
                className="rounded-xl border p-2.5 text-center transition-all"
                style={{
                  backgroundColor: active
                    ? "var(--accent)"
                    : "var(--bg-elevated)",
                  borderColor: active
                    ? "var(--accent)"
                    : "var(--border-subtle)",
                  color: active ? "var(--accent-fg)" : "var(--text-primary)",
                }}
              >
                <div className="font-mono text-xs font-semibold">{d.label}</div>
                <div className="text-[10px] opacity-70">{d.sub}</div>
              </button>
            );
          })}
        </div>

        {estW && estH && (
          <p className="text-center font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
            Output size per page: ~{estW} × {estH} px · {pageCount} image(s) zipped
          </p>
        )}
      </div>
    );
  }

  // ---------- PDF TO PDF/A ----------
  if (tool.slug === "pdf-to-pdfa") {
    const conformance = String(options.conformance ?? "2b");
    return (
      <div className="grid gap-2.5 sm:grid-cols-2">
        {[
          {
            id: "1b",
            title: "PDF/A-1b",
            desc: "Classic ISO archival standard (broad legacy compatibility).",
          },
          {
            id: "2b",
            title: "PDF/A-2b (Recommended)",
            desc: "Modern archival standard supporting transparency & layers.",
          },
        ].map((c) => {
          const active = conformance === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onOptionsChange({ ...options, conformance: c.id })}
              className="rounded-xl border p-3.5 text-left transition-all"
              style={{
                backgroundColor: active
                  ? "var(--brand-soft)"
                  : "var(--bg-elevated)",
                borderColor: active
                  ? "var(--brand-dot)"
                  : "var(--border-subtle)",
              }}
            >
              <div className="text-xs font-semibold">{c.title}</div>
              <p className="mt-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
                {c.desc}
              </p>
            </button>
          );
        })}
      </div>
    );
  }

  // ---------- PROTECT / UNLOCK ----------
  if (tool.slug === "protect-pdf" || tool.slug === "unlock-pdf") {
    const isProtect = tool.slug === "protect-pdf";
    const password = String(options.password ?? "");
    const strength = getPasswordStrength(password);

    return (
      <div className="grid gap-4 sm:grid-cols-[120px_1fr] sm:items-center">
        <div
          className="relative mx-auto flex aspect-[3/4] w-[110px] items-center justify-center overflow-hidden rounded-xl border bg-white"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {thumb ? (
            <img src={thumb} alt="First page" className="h-full w-full object-contain opacity-85" />
          ) : (
            <FileText className="h-6 w-6 opacity-30" />
          )}
          <span
            className="flex h-8 w-8 items-center justify-center rounded-full shadow-sm"
            style={{
              position: "absolute",
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
          >
            {isProtect ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
          </span>
        </div>

        <div className="space-y-2.5">
          <label className="block text-xs font-medium">
            {isProtect ? "Set document password" : "Password (optional if owner-restricted)"}
          </label>
          <div className="relative">
            <input
              type={showPw ? "text" : "password"}
              value={password}
              onChange={(e) => onOptionsChange({ ...options, password: e.target.value })}
              placeholder={isProtect ? "Enter a strong password" : "Leave blank to remove restrictions"}
              className="w-full rounded-xl border py-2.5 pl-3 pr-10 text-xs outline-none focus:border-[var(--text-primary)]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-strong)",
              }}
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1"
              style={{ color: "var(--text-muted)" }}
            >
              {showPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>

          {isProtect && (
            <div className="space-y-1">
              <div
                className="h-1.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: "var(--bg-subtle)" }}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${strength.score}%`, backgroundColor: strength.color }}
                />
              </div>
              <span className="font-mono text-[10px]" style={{ color: strength.color }}>
                {strength.label}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------- CONVERSION / REPAIR visual before -> after card ----------
  return (
    <div
      className="flex flex-col items-center justify-center gap-4 rounded-2xl border p-5 sm:flex-row"
      style={{
        backgroundColor: "var(--bg-elevated)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="flex flex-col items-center gap-2 text-center">
        <div
          className="flex h-24 w-[72px] items-center justify-center overflow-hidden rounded-lg border bg-white shadow-xs"
          style={{ borderColor: "var(--border-strong)" }}
        >
          {thumb ? (
            <img src={thumb} alt="Source preview" className="h-full w-full object-contain" />
          ) : (
            <FileText className="h-6 w-6 opacity-35" style={{ color: "var(--text-muted)" }} />
          )}
        </div>
        <div className="max-w-[140px]">
          <p className="truncate text-[11px] font-medium">{file?.name ?? "Input"}</p>
          <p className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
            {file ? formatBytes(file.size) : ""}
            {pageCount ? ` · ${pageCount}p` : ""}
          </p>
        </div>
      </div>

      <span
        className="flex h-8 w-8 items-center justify-center rounded-full border"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
          color: "var(--brand-dot)",
        }}
      >
        <ArrowRight className="h-4 w-4" />
      </span>

      <div className="flex flex-col items-center gap-2 text-center">
        <div
          className="flex h-24 w-[72px] items-center justify-center rounded-lg border shadow-xs"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-strong)",
          }}
        >
          <ToolIcon name={tool.iconName} className="h-7 w-7" color={tool.accentColor} />
        </div>
        <p className="text-[11px] font-semibold">{tool.name}</p>
      </div>
    </div>
  );
}
