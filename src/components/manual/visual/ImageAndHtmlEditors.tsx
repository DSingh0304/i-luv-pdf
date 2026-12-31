"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, GripVertical, Trash2 } from "lucide-react";
import type { VisualToolEditorProps } from "./types";

const HTML_TEMPLATES: { label: string; code: string }[] = [
  {
    label: "Invoice",
    code: `<h1>Invoice #1042</h1>\n<p><strong>Client:</strong> Acme Corp</p>\n<p>Design & Engineering ($2,400)</p>\n<p><em>Thank you for your business.</em></p>`,
  },
  {
    label: "Resume",
    code: `<h1>Alex Morgan</h1>\n<p>Senior Frontend Engineer · San Francisco</p>\n<h2>Experience</h2>\n<ul><li>Built privacy-first browser PDF tooling</li><li>Improved Core Web Vitals to 99</li></ul>`,
  },
  {
    label: "Letter",
    code: `<h2>Dear Team,</h2>\n<p>Please find attached the quarterly summary report. Let me know if you have any questions before Friday.</p>\n<p>Best regards,<br/>Jordan</p>`,
  },
];

export function ImagesToPdfEditor({
  files,
  onFilesChange,
  options,
  onOptionsChange,
}: VisualToolEditorProps) {
  const [pageSize, setPageSize] = useState<string>(String(options.pageSize ?? "A4"));
  const [margin, setMargin] = useState<number>(Number(options.margin ?? 24));
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const previews = useMemo(
    () =>
      files.map((item) => ({
        id: item.id,
        name: item.file.name,
        url: URL.createObjectURL(item.file),
      })),
    [files]
  );

  useEffect(() => {
    return () => {
      for (const p of previews) URL.revokeObjectURL(p.url);
    };
  }, [previews]);

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= files.length) return;
    const copy = [...files];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    onFilesChange(copy);
  };

  const marginRatio = pageSize === "fit" ? 0 : Math.min(24, (margin / 100) * 24);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div
          className="space-y-2 rounded-xl border p-3.5"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <span className="text-[11px] font-medium">Page Size</span>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: "A4", label: "A4", ratio: "aspect-[210/297]" },
              { id: "Letter", label: "Letter", ratio: "aspect-[8.5/11]" },
              { id: "fit", label: "Fit", ratio: "aspect-square" },
            ].map((sz) => {
              const active = pageSize === sz.id;
              return (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => {
                    setPageSize(sz.id);
                    onOptionsChange({ ...options, pageSize: sz.id, margin });
                  }}
                  className="flex flex-col items-center gap-1.5 rounded-xl border p-2 transition-all"
                  style={{
                    backgroundColor: active
                      ? "var(--brand-soft)"
                      : "var(--bg-surface)",
                    borderColor: active
                      ? "var(--brand-dot)"
                      : "var(--border-subtle)",
                  }}
                >
                  <div
                    className={`w-6 rounded-[2px] border bg-white ${sz.ratio}`}
                    style={{
                      borderColor: active
                        ? "var(--brand-dot)"
                        : "var(--border-strong)",
                    }}
                  />
                  <span className="text-[11px] font-medium">{sz.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          className="flex flex-col justify-between rounded-xl border p-3.5"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex items-center justify-between text-[11px] font-medium">
            <span>Page Margin</span>
            <span className="font-mono">
              {pageSize === "fit" ? "0 pt (fit)" : `${margin} pt`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={96}
            step={4}
            disabled={pageSize === "fit"}
            value={pageSize === "fit" ? 0 : margin}
            onChange={(e) => {
              const val = Number(e.target.value);
              setMargin(val);
              onOptionsChange({ ...options, pageSize, margin: val });
            }}
            className="w-full accent-[var(--brand-dot)] disabled:opacity-35"
          />
          <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
            Drag image cards below to reorder pages
          </span>
        </div>
      </div>

      {/* Live miniature page previews */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {previews.map((p, idx) => (
          <div
            key={p.id}
            draggable
            onDragStart={() => setDragIdx(idx)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (dragIdx !== null) move(dragIdx, idx);
              setDragIdx(null);
            }}
            className="cursor-grab rounded-xl border p-2 active:cursor-grabbing"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div className="mb-1.5 flex items-center justify-between text-[10px]">
              <span className="inline-flex items-center gap-0.5 font-mono font-semibold">
                <GripVertical className="h-3 w-3 opacity-50" />
                #{idx + 1}
              </span>
              <button
                type="button"
                disabled={files.length <= 1}
                onClick={() => onFilesChange(files.filter((f) => f.id !== p.id))}
                aria-label={`Remove ${p.name}`}
                className="rounded p-0.5 disabled:opacity-30"
                style={{ color: "var(--status-err)" }}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>

            <div
              className={`flex items-center justify-center overflow-hidden rounded-md border bg-white ${
                pageSize === "Letter"
                  ? "aspect-[8.5/11]"
                  : pageSize === "fit"
                    ? "aspect-square"
                    : "aspect-[210/297]"
              }`}
              style={{
                borderColor: "var(--border-subtle)",
                padding: `${marginRatio}%`,
              }}
            >
              <img
                src={p.url}
                alt={p.name}
                className="h-full w-full object-contain pointer-events-none"
              />
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-1">
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => move(idx, idx - 1)}
                className="rounded border p-0.5 disabled:opacity-30"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <ArrowLeft className="h-3 w-3" />
              </button>
              <span className="truncate text-[10px]" style={{ color: "var(--text-muted)" }}>
                {p.name}
              </span>
              <button
                type="button"
                disabled={idx === files.length - 1}
                onClick={() => move(idx, idx + 1)}
                className="rounded border p-0.5 disabled:opacity-30"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HtmlToPdfEditor({
  files,
  options,
  onOptionsChange,
}: VisualToolEditorProps) {
  const [html, setHtml] = useState<string>(
    String(
      options.html ??
        "<h1>Hello from I-Luv-PDF</h1><p>Edit the HTML on the left and watch your PDF preview update live.</p>"
    )
  );
  const uploadedFile = files[0]?.file;

  useEffect(() => {
    if (!uploadedFile) return;
    uploadedFile
      .text()
      .then((content) => {
        setHtml(content);
        onOptionsChange({ ...options, html: content });
      })
      .catch(() => {});
  }, [uploadedFile]);

  const previewDoc = `<!doctype html><html><head><style>body{font-family:system-ui,sans-serif;padding:24px;color:#181714;line-height:1.5;font-size:13px;}h1,h2{margin-top:0}</style></head><body>${html}</body></html>`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>
          Templates:
        </span>
        {HTML_TEMPLATES.map((tpl) => (
          <button
            key={tpl.label}
            type="button"
            onClick={() => {
              setHtml(tpl.code);
              onOptionsChange({ ...options, html: tpl.code });
            }}
            className="rounded-full border px-2.5 py-0.5 text-[11px] font-medium hover:border-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            {tpl.label}
          </button>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <textarea
          rows={10}
          value={html}
          onChange={(e) => {
            setHtml(e.target.value);
            onOptionsChange({ ...options, html: e.target.value });
          }}
          aria-label="HTML source code"
          className="h-[260px] w-full resize-none rounded-xl border p-3 font-mono text-xs leading-relaxed outline-none focus:border-[var(--text-primary)]"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-strong)",
          }}
        />
        <div
          className="h-[260px] overflow-hidden rounded-xl border bg-white"
          style={{ borderColor: "var(--border-strong)" }}
        >
          <iframe
            title="Live HTML preview"
            sandbox=""
            srcDoc={previewDoc}
            className="h-full w-full border-0"
          />
        </div>
      </div>
    </div>
  );
}
