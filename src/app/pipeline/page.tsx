"use client";

import { useState } from "react";
import {
  AlertCircle,
  Download,
  Loader2,
  Plus,
  Trash2,
  Workflow,
  Zap,
} from "lucide-react";
import { UniversalDropzone } from "@/components/dropzone/UniversalDropzone";
import { SupportBmcCard } from "@/components/monetization/SupportBmcCard";
import { runPdfPipeline, type PipelineStep } from "@/lib/pdf/pipeline";
import { TOOL_CATALOG } from "@/lib/tools/registry";
import type { InputFilePayload, PdfProcessOutput } from "@/lib/tools/types";

const PIPELINE_TOOLS = TOOL_CATALOG.filter((t) =>
  [
    "merge-pdf",
    "compress-pdf",
    "rotate-pdf",
    "add-page-numbers",
    "add-watermark",
    "crop-pdf",
    "protect-pdf",
    "pdf-to-pdfa",
  ].includes(t.slug)
);

export default function PipelinePage() {
  const [files, setFiles] = useState<File[]>([]);
  const [steps, setSteps] = useState<PipelineStep[]>([
    { toolSlug: "compress-pdf", options: { level: "balanced" } },
    { toolSlug: "add-watermark", options: { text: "CONFIDENTIAL", opacity: 0.25 } },
  ]);
  const [running, setRunning] = useState(false);
  const [stage, setStage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PdfProcessOutput | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  const addStep = () => {
    setSteps([...steps, { toolSlug: "rotate-pdf", options: { angle: 90, pages: "all" } }]);
  };

  const run = async () => {
    setError(null);
    setResult(null);
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    if (files.length === 0) {
      setError("Upload at least one PDF to run the pipeline.");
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
      const out = await runPdfPipeline(payloads, steps, (p) => setStage(p.stage));
      const copy = new Uint8Array(out.bytes.byteLength);
      copy.set(out.bytes);
      const url = URL.createObjectURL(new Blob([copy.buffer], { type: out.mimeType }));
      setDownloadUrl(url);
      setResult(out);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Pipeline failed.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <div
          className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-default)",
            color: "var(--brand-primary)",
          }}
        >
          <Workflow className="h-3.5 w-3.5" />
          <span>Clean-Room Multi-Step Pipeline</span>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight">
          PDF Workflow Pipeline
        </h1>
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Chain multiple PDF tools in a single local pass without downloading or
          re-uploading between steps.
        </p>
      </div>

      <UniversalDropzone
        compact
        accept=".pdf,application/pdf"
        multiple
        files={files}
        onFilesChange={setFiles}
        hint="Drop one or more PDFs to feed into Step 1"
      />

      <div
        className="space-y-3 rounded-2xl border p-5"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-default)",
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold">Pipeline Steps ({steps.length})</h2>
          <button
            type="button"
            onClick={addStep}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
            style={{ borderColor: "var(--border-default)" }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Step</span>
          </button>
        </div>

        {steps.map((step, idx) => (
          <div
            key={idx}
            className="flex flex-wrap items-center gap-3 rounded-xl border p-3"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-default)",
            }}
          >
            <span className="font-mono text-xs font-bold" style={{ color: "var(--text-muted)" }}>
              #{idx + 1}
            </span>
            <select
              value={step.toolSlug}
              onChange={(e) => {
                const next = [...steps];
                next[idx] = { toolSlug: e.target.value, options: {} };
                setSteps(next);
              }}
              className="flex-1 rounded-lg border px-3 py-1.5 text-sm"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-strong)",
              }}
            >
              {PIPELINE_TOOLS.map((t) => (
                <option key={t.slug} value={t.slug}>
                  {t.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setSteps(steps.filter((_, i) => i !== idx))}
              disabled={steps.length <= 1}
              aria-label="Remove step"
              className="rounded-lg p-1.5 disabled:opacity-40"
              style={{ color: "var(--text-muted)" }}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      {error && (
        <div
          className="flex items-center gap-2 rounded-xl border p-4 text-sm"
          style={{
            backgroundColor: "var(--brand-tint)",
            borderColor: "var(--status-error)",
            color: "var(--status-error)",
          }}
        >
          <AlertCircle className="h-4 w-4" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={running}
          onClick={run}
          className="inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white"
          style={{ backgroundColor: "var(--brand-primary)" }}
        >
          {running ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Zap className="h-4 w-4" />
          )}
          <span>{running ? stage || "Running..." : "Run Pipeline"}</span>
        </button>

        {result && downloadUrl && (
          <a
            href={downloadUrl}
            download={result.fileName}
            className="inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white"
            style={{ backgroundColor: "var(--status-success)" }}
          >
            <Download className="h-4 w-4" />
            <span>Download {result.fileName}</span>
          </a>
        )}
      </div>

      {result && <SupportBmcCard processingMs={result.durationMs} />}
    </div>
  );
}
