"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Download,
  Loader2,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { processTool } from "@/lib/pdf/processors";
import type {
  InputFilePayload,
  PdfProcessOutput,
  PdfToolDefinition,
} from "@/lib/tools/types";
import { UniversalDropzone } from "../dropzone/UniversalDropzone";
import { AdSlot } from "../monetization/AdSlot";
import { SupportBmcCard } from "../monetization/SupportBmcCard";

function buildDefaultOptions(
  tool: PdfToolDefinition,
  initialOptions?: Record<string, unknown>
): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  for (const field of tool.optionFields) {
    obj[field.key] = field.defaultValue;
  }
  return { ...obj, ...initialOptions };
}

const NEXT_STEP_SUGGESTIONS: { slug: string; label: string }[] = [
  { slug: "compress-pdf", label: "Compress PDF" },
  { slug: "add-page-numbers", label: "Add Page Numbers" },
  { slug: "protect-pdf", label: "Protect PDF" },
  { slug: "redact-pdf", label: "Redact PII" },
];

export function ToolWorkspace({
  tool,
  initialOptions,
}: {
  tool: PdfToolDefinition;
  initialOptions?: Record<string, unknown>;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [options, setOptions] = useState<Record<string, unknown>>(() =>
    buildDefaultOptions(tool, initialOptions)
  );
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ percent: 0, stage: "" });
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PdfProcessOutput | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  const allowZeroFileRun = tool.slug === "html-to-pdf";

  const handleRun = async () => {
    setError(null);
    setResult(null);
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }

    if (!allowZeroFileRun && files.length === 0) {
      setError("Please add at least one file first.");
      return;
    }
    if (tool.minFiles && files.length < tool.minFiles) {
      setError(`This tool requires at least ${tool.minFiles} files.`);
      return;
    }

    setRunning(true);
    try {
      const payloads: InputFilePayload[] = await Promise.all(
        files.map(async (f) => ({
          name: f.name,
          mimeType: f.type || "application/pdf",
          bytes: new Uint8Array(await f.arrayBuffer()),
        }))
      );

      const output = await processTool(tool.slug, payloads, options, (p) =>
        setProgress(p)
      );
      const copy = new Uint8Array(output.bytes.byteLength);
      copy.set(output.bytes);
      const blob = new Blob([copy.buffer], { type: output.mimeType });
      const url = URL.createObjectURL(blob);
      setDownloadUrl(url);
      setResult(output);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "An unexpected error occurred."
      );
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
              color:
                tool.mode === "client"
                  ? "var(--status-success)"
                  : "var(--status-warning)",
            }}
          >
            {tool.mode === "client" ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Local Browser Processing (Zero Upload)</span>
              </>
            ) : (
              <>
                <Cloud className="h-3.5 w-3.5" />
                <span>Cloudflare Serverless Edge (Auto-Deleted in 15m)</span>
              </>
            )}
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight">{tool.name}</h1>
          <p className="text-sm sm:text-base" style={{ color: "var(--text-secondary)" }}>
            {tool.description}
          </p>
        </div>

        <UniversalDropzone
          accept={tool.acceptAttr}
          multiple={tool.multiple}
          files={files}
          onFilesChange={(next) => {
            setFiles(next);
            setResult(null);
            setError(null);
          }}
        />

        {tool.optionFields.length > 0 && (
          <div
            className="grid gap-4 rounded-2xl border p-5 sm:grid-cols-2"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
            }}
          >
            {tool.optionFields.map((field) => (
              <div
                key={field.key}
                className={field.type === "textarea" ? "sm:col-span-2" : ""}
              >
                <label className="mb-1.5 block text-xs font-semibold">
                  {field.label}
                </label>

                {field.type === "select" ? (
                  <select
                    value={String(options[field.key] ?? field.defaultValue)}
                    onChange={(e) =>
                      setOptions({ ...options, [field.key]: e.target.value })
                    }
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-strong)",
                    }}
                  >
                    {field.options?.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : field.type === "boolean" ? (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={Boolean(options[field.key])}
                      onChange={(e) =>
                        setOptions({ ...options, [field.key]: e.target.checked })
                      }
                    />
                    <span>Enable</span>
                  </label>
                ) : field.type === "textarea" ? (
                  <textarea
                    rows={4}
                    value={String(options[field.key] ?? "")}
                    placeholder={field.placeholder}
                    onChange={(e) =>
                      setOptions({ ...options, [field.key]: e.target.value })
                    }
                    className="w-full rounded-xl border px-3 py-2 font-mono text-xs outline-none"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-strong)",
                    }}
                  />
                ) : (
                  <input
                    type={field.type}
                    min={field.min}
                    max={field.max}
                    step={field.type === "number" ? "any" : undefined}
                    value={String(options[field.key] ?? "")}
                    placeholder={field.placeholder}
                    onChange={(e) =>
                      setOptions({
                        ...options,
                        [field.key]:
                          field.type === "number"
                            ? Number(e.target.value)
                            : e.target.value,
                      })
                    }
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-strong)",
                    }}
                  />
                )}
              </div>
            ))}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border p-4 text-sm"
            style={{
              backgroundColor: "var(--brand-tint)",
              borderColor: "var(--status-error)",
              color: "var(--status-error)",
            }}
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {running && (
          <div
            className="space-y-2 rounded-xl border p-4"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
            }}
          >
            <div className="flex items-center justify-between text-xs font-medium">
              <span>{progress.stage}</span>
              <span className="font-mono">{progress.percent}%</span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: "var(--bg-subtle)" }}
            >
              <div
                className="h-full transition-all"
                style={{
                  width: `${progress.percent}%`,
                  backgroundColor: "var(--brand-primary)",
                }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={running}
            onClick={handleRun}
            className="inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white shadow-sm transition-transform hover:-translate-y-0.5 disabled:opacity-60"
            style={{ backgroundColor: "var(--brand-primary)" }}
          >
            {running ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Zap className="h-4 w-4" />
            )}
            <span>{running ? "Processing..." : `Run ${tool.name}`}</span>
          </button>

          {result && downloadUrl && (
            <a
              href={downloadUrl}
              download={result.fileName}
              className="inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white shadow-sm transition-transform hover:-translate-y-0.5"
              style={{ backgroundColor: "var(--status-success)" }}
            >
              <Download className="h-4 w-4" />
              <span>Download {result.fileName}</span>
            </a>
          )}
        </div>

        {result && (
          <div className="space-y-6 pt-2">
            <div
              className="flex flex-col gap-3 rounded-2xl border p-5 sm:flex-row sm:items-center sm:justify-between"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--status-success)",
              }}
            >
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0"
                  style={{ color: "var(--status-success)" }}
                />
                <div>
                  <div className="text-sm font-bold">{result.summary}</div>
                  <div
                    className="mt-0.5 font-mono text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {(result.bytes.length / 1024).toFixed(1)} KB ·{" "}
                    {result.fromCache ? "Instant Cache Hit" : `${result.durationMs}ms`}
                  </div>
                </div>
              </div>

              <Link
                href="/pipeline"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold"
                style={{
                  borderColor: "var(--border-default)",
                  color: "var(--text-primary)",
                }}
              >
                <span>Chain in Pipeline</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <SupportBmcCard processingMs={result.durationMs} />

            <div
              className="rounded-2xl border p-4"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-default)",
              }}
            >
              <div
                className="mb-2.5 text-xs font-bold uppercase tracking-wider"
                style={{ color: "var(--text-muted)" }}
              >
                Next Recommended Step
              </div>
              <div className="flex flex-wrap gap-2">
                {NEXT_STEP_SUGGESTIONS.filter((s) => s.slug !== tool.slug).map((s) => (
                  <Link
                    key={s.slug}
                    href={`/tools/${s.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors hover:opacity-80"
                    style={{
                      backgroundColor: "var(--bg-subtle)",
                      borderColor: "var(--border-default)",
                    }}
                  >
                    <span>{s.label}</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-6">
        <div className="lg:sticky lg:top-24">
          <AdSlot variant="rectangle" slotId={`tool-${tool.slug}-sidebar`} />
        </div>
      </div>
    </div>
  );
}
