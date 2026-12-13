"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Bot,
  Check,
  Download,
  History,
  Loader2,
  RotateCcw,
  Sparkles,
  Undo2,
  Zap,
} from "lucide-react";
import type { PlannedToolAction } from "@/lib/ai/planner";
import {
  applyPlannedActions,
  countPdfPages,
  resetToOriginal,
  toggleAuditEntry,
  type WorkbenchState,
} from "@/lib/pdf/audit-session";
import type { InputFilePayload } from "@/lib/tools/types";
import { UniversalDropzone } from "../dropzone/UniversalDropzone";
import { SupportBmcCard } from "../monetization/SupportBmcCard";

const QUICK_PROMPTS = [
  "Keep only the last page",
  "Remove page 1 and compress balanced",
  "Rotate 90 degrees and add page numbers",
  'Add watermark "DRAFT" and protect',
];

export function AiWorkbench() {
  const [files, setFiles] = useState<File[]>([]);
  const [state, setState] = useState<WorkbenchState | null>(null);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [prompt, setPrompt] = useState("");
  const [planned, setPlanned] = useState<PlannedToolAction[]>([]);
  const [planSource, setPlanSource] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  useEffect(() => {
    const out = state?.currentOutput;
    if (!out) {
      setDownloadUrl(null);
      return;
    }
    const copy = new Uint8Array(out.bytes.byteLength);
    copy.set(out.bytes);
    const url = URL.createObjectURL(new Blob([copy.buffer], { type: out.mimeType }));
    setDownloadUrl(url);

    if (out.mimeType === "application/pdf") {
      renderThumbnails(out.bytes).then(setThumbs).catch(() => setThumbs([]));
    } else {
      setThumbs([]);
    }

    return () => URL.revokeObjectURL(url);
  }, [state?.currentOutput]);

  const handleFilesChange = async (next: File[]) => {
    setFiles(next);
    setError(null);
    setPlanned([]);
    if (next.length === 0) {
      setState(null);
      setThumbs([]);
      return;
    }
    const payloads: InputFilePayload[] = await Promise.all(
      next.map(async (f) => ({
        name: f.name,
        mimeType: f.type || "application/pdf",
        bytes: new Uint8Array(await f.arrayBuffer()),
      }))
    );
    const pages = await countPdfPages(payloads[0].bytes);
    setState({
      originalFiles: payloads,
      originalPageCount: pages,
      currentOutput: {
        bytes: payloads[0].bytes,
        fileName: payloads[0].name,
        mimeType: payloads[0].mimeType,
        summary: "Original document (v0)",
        durationMs: 0,
      },
      currentPageCount: pages,
      auditTrail: [],
    });
  };

  const handlePlan = async () => {
    if (!state || !prompt.trim()) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/ai/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          pageCount: state.currentPageCount,
          fileCount: state.originalFiles.length,
        }),
      });
      const data = (await res.json()) as {
        actions?: PlannedToolAction[];
        source?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Planning failed");
      if (!data.actions || data.actions.length === 0) {
        setError(
          "Could not map that request to a PDF tool. Try phrasing like 'remove page 2', 'compress extreme', or 'rotate 90'."
        );
        setPlanned([]);
      } else {
        setPlanned(data.actions);
        setPlanSource(data.source || "planner");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate plan.");
    } finally {
      setBusy(false);
    }
  };

  const handleExecute = async () => {
    if (!state || planned.length === 0) return;
    setError(null);
    setBusy(true);
    try {
      const nextState = await applyPlannedActions(state, planned);
      setState(nextState);
      setPlanned([]);
      setPrompt("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Execution failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (id: string) => {
    if (!state) return;
    setBusy(true);
    try {
      setState(await toggleAuditEntry(state, id));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!state) return;
    setBusy(true);
    try {
      setState(await resetToOriginal(state));
      setPlanned([]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <div
          className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-default)",
            color: "var(--brand-primary)",
          }}
        >
          <Bot className="h-3.5 w-3.5" />
          <span>AI PDF Workbench · Immutable v0 + Per-Change Revert</span>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight">
          Natural Language PDF Workbench
        </h1>
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Describe what you want in plain English, preview the planned steps,
          execute locally in your browser, and selectively revert any change from v0.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr]">
        {/* Left: Document Stage */}
        <div className="space-y-6">
          <UniversalDropzone
            compact
            accept=".pdf,application/pdf"
            multiple
            files={files}
            onFilesChange={handleFilesChange}
            hint="Drop a PDF (or multiple PDFs to merge) to start"
          />

          {state?.currentOutput && (
            <div
              className="space-y-4 rounded-2xl border p-5"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-default)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold">
                    {state.currentOutput.fileName}
                  </div>
                  <div
                    className="font-mono text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {state.currentPageCount} page(s) ·{" "}
                    {(state.currentOutput.bytes.length / 1024).toFixed(1)} KB ·{" "}
                    {state.currentOutput.summary}
                  </div>
                </div>

                {downloadUrl && (
                  <a
                    href={downloadUrl}
                    download={state.currentOutput.fileName}
                    className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white"
                    style={{ backgroundColor: "var(--status-success)" }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download</span>
                  </a>
                )}
              </div>

              {thumbs.length > 0 && (
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                  {thumbs.map((src, idx) => (
                    <div
                      key={idx}
                      className="overflow-hidden rounded-xl border p-1.5 text-center"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: "var(--border-default)",
                      }}
                    >
                      <img
                        src={src}
                        alt={`Page ${idx + 1}`}
                        className="h-28 w-full rounded-lg object-contain"
                      />
                      <span
                        className="mt-1 block font-mono text-[10px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Page {idx + 1}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {state && state.auditTrail.length > 0 && <SupportBmcCard compact />}
        </div>

        {/* Right: AI Operator & Audit Trail */}
        <div className="space-y-6">
          <div
            className="space-y-4 rounded-2xl border p-5"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
            }}
          >
            <div className="flex items-center gap-2 text-sm font-bold">
              <Sparkles className="h-4 w-4" style={{ color: "var(--brand-primary)" }} />
              <span>Describe Your Goal</span>
            </div>

            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Remove page 2, rotate 90 degrees, and compress balanced..."
              className="w-full rounded-xl border p-3 text-sm outline-none"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-strong)",
              }}
            />

            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setPrompt(q)}
                  className="rounded-full border px-2.5 py-1 text-[11px] transition-colors hover:opacity-80"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border-default)",
                    color: "var(--text-secondary)",
                  }}
                >
                  {q}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={!state || !prompt.trim() || busy}
              onClick={handlePlan}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
              style={{ backgroundColor: "var(--brand-primary)" }}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Bot className="h-4 w-4" />
              )}
              <span>Plan Actions</span>
            </button>

            {error && (
              <div
                className="flex items-start gap-2 rounded-xl border p-3 text-xs"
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

            {planned.length > 0 && (
              <div
                className="space-y-3 rounded-xl border p-4"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--brand-primary)",
                }}
              >
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>Planned Steps ({planned.length})</span>
                  <span className="font-mono opacity-70">{planSource}</span>
                </div>
                <ul className="space-y-2">
                  {planned.map((step, i) => (
                    <li key={step.id} className="text-xs">
                      <span className="font-bold">
                        {i + 1}. {step.label}
                      </span>{" "}
                      <span style={{ color: "var(--text-secondary)" }}>
                        — {step.reason}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleExecute}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-white"
                    style={{ backgroundColor: "var(--status-success)" }}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>Execute Plan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlanned([])}
                    className="rounded-xl border px-3 py-2 text-xs font-semibold"
                    style={{ borderColor: "var(--border-default)" }}
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Audit Trail */}
          <div
            className="space-y-3 rounded-2xl border p-5"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold">
                <History className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
                <span>Audit Trail (from v0)</span>
              </div>
              {state && state.auditTrail.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 text-xs font-semibold underline"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset to v0</span>
                </button>
              )}
            </div>

            {!state || state.auditTrail.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                No operations applied yet. Every executed step can be reverted
                individually without losing other edits.
              </p>
            ) : (
              <ul className="space-y-2">
                {state.auditTrail.map((entry, idx) => (
                  <li
                    key={entry.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-xs ${
                      entry.reverted ? "opacity-55" : ""
                    }`}
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-default)",
                    }}
                  >
                    <div className="min-w-0">
                      <div className={`font-bold ${entry.reverted ? "line-through" : ""}`}>
                        #{idx + 1} {entry.label}
                      </div>
                      <div
                        className="truncate"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {entry.summary}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggle(entry.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold"
                      style={{ borderColor: "var(--border-default)" }}
                    >
                      {entry.reverted ? (
                        <>
                          <Check className="h-3 w-3" />
                          <span>Re-apply</span>
                        </>
                      ) : (
                        <>
                          <Undo2 className="h-3 w-3" />
                          <span>Revert</span>
                        </>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

async function renderThumbnails(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/wasm/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  const maxPages = Math.min(doc.numPages, 8);
  const urls: string[] = [];

  for (let i = 1; i <= maxPages; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 0.45 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d")!;
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    urls.push(canvas.toDataURL("image/jpeg", 0.75));
  }
  return urls;
}
