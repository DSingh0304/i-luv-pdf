"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  Search,
  Zap,
} from "lucide-react";
import {
  createDownloadUrl,
  formatBytes,
  readAndValidatePdf,
} from "@/lib/file-validation";
import { processTool } from "@/lib/pdf/processors";
import { CATEGORY_LABELS, TOOL_CATALOG } from "@/lib/tools/registry";
import type {
  InputFilePayload,
  PdfProcessOutput,
  PdfToolDefinition,
  ToolCategory,
} from "@/lib/tools/types";
import { FileDropzone, type DropzoneFileItem } from "../ui/FileDropzone";
import { ToolIcon } from "../ui/ToolIcon";
import { VisualToolEditor } from "./visual/VisualToolEditor";

type ManualStep = 1 | 2 | 3 | 4;

const CATEGORIES = Object.keys(CATEGORY_LABELS) as ("all" | ToolCategory)[];

function buildDefaults(tool: PdfToolDefinition): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of tool.optionFields) {
    out[field.key] = field.defaultValue;
  }
  return out;
}

export function ManualMode() {
  const [step, setStep] = useState<ManualStep>(1);
  const [category, setCategory] = useState<"all" | ToolCategory>("all");
  const [query, setQuery] = useState("");

  const [selectedTool, setSelectedTool] = useState<PdfToolDefinition | null>(
    null
  );
  const [files, setFiles] = useState<DropzoneFileItem[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [options, setOptions] = useState<Record<string, unknown>>({});

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ percent: 0, stage: "" });
  const [runError, setRunError] = useState<string | null>(null);
  const [result, setResult] = useState<PdfProcessOutput | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TOOL_CATALOG.filter((tool) => {
      if (category !== "all" && tool.category !== category) return false;
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.slug.includes(q)
      );
    });
  }, [category, query]);

  const clearDownload = () => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    setDownloadUrl(null);
    setResult(null);
  };

  const selectTool = (tool: PdfToolDefinition) => {
    clearDownload();
    setSelectedTool(tool);
    setFiles([]);
    setFileError(null);
    setRunError(null);
    setOptions(buildDefaults(tool));
    setStep(2);
  };

  const handleAddFiles = async (incoming: File[]) => {
    if (!selectedTool) return;
    setFileError(null);
    setRunError(null);

    const requiresPdfMagic =
      selectedTool.acceptedMimeTypes.length === 1 &&
      selectedTool.acceptedMimeTypes[0] === "application/pdf";

    const nextItems: DropzoneFileItem[] = [];
    for (const file of incoming) {
      if (requiresPdfMagic) {
        const check = await readAndValidatePdf(file);
        if (!check.ok) {
          setFileError(check.error);
          continue;
        }
      }
      if (file.size > selectedTool.maxFileSizeMB * 1024 * 1024) {
        setFileError(
          `"${file.name}" exceeds the ${selectedTool.maxFileSizeMB} MB limit.`
        );
        continue;
      }
      nextItems.push({
        id: `${file.name}_${Math.random().toString(36).slice(2, 8)}`,
        file,
      });
    }

    if (nextItems.length === 0) return;

    setFiles((prev) =>
      selectedTool.multiple ? [...prev, ...nextItems] : [nextItems[0]]
    );
  };

  const handleRemoveFile = (id: string) => {
    setFiles((prev) => prev.filter((item) => item.id !== id));
    setFileError(null);
  };

  const allowZeroFiles = selectedTool?.slug === "html-to-pdf";
  const minFiles = selectedTool?.minFiles ?? (allowZeroFiles ? 0 : 1);
  const canContinueToConfigure = files.length >= minFiles;

  const handleExecute = async () => {
    if (!selectedTool) return;
    clearDownload();
    setRunError(null);

    if (!allowZeroFiles && files.length === 0) {
      setRunError("Please upload at least one file.");
      return;
    }
    if (selectedTool.minFiles && files.length < selectedTool.minFiles) {
      setRunError(`This tool requires at least ${selectedTool.minFiles} files.`);
      return;
    }
    if (
      (selectedTool.slug === "remove-pages" ||
        selectedTool.slug === "extract-pages") &&
      !String(options.pages ?? "").trim()
    ) {
      setRunError("Please select at least one page on the preview grid.");
      return;
    }

    setRunning(true);
    setProgress({ percent: 10, stage: "Preparing file(s)..." });

    try {
      const payloads: InputFilePayload[] = await Promise.all(
        files.map(async (item) => ({
          name: item.file.name,
          mimeType:
            item.file.type ||
            selectedTool.acceptedMimeTypes[0] ||
            "application/pdf",
          bytes: new Uint8Array(await item.file.arrayBuffer()),
        }))
      );

      const output = await processTool(
        selectedTool.slug,
        payloads,
        options,
        (p) => setProgress(p)
      );

      const url = createDownloadUrl(output.bytes, output.mimeType);
      urlRef.current = url;
      setDownloadUrl(url);
      setResult(output);
      setStep(4);
    } catch (err) {
      setRunError(
        err instanceof Error ? err.message : "An unexpected error occurred."
      );
    } finally {
      setRunning(false);
    }
  };

  const runAnotherFile = () => {
    clearDownload();
    setFiles([]);
    setFileError(null);
    setRunError(null);
    setStep(2);
  };

  const switchTool = () => {
    clearDownload();
    setSelectedTool(null);
    setFiles([]);
    setFileError(null);
    setRunError(null);
    setStep(1);
  };

  const STEPS: { id: ManualStep; label: string }[] = [
    { id: 1, label: "Tool" },
    { id: 2, label: "Upload" },
    { id: 3, label: "Edit" },
    { id: 4, label: "Download" },
  ];

  const isFullStudio =
    selectedTool?.slug === "redact-pdf" || selectedTool?.slug === "add-watermark";

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      {/* Compact step progress bar */}
      <nav
        aria-label="Manual workflow steps"
        className="mb-3 flex shrink-0 items-center justify-center gap-2"
      >
        {STEPS.map((s, idx) => {
          const isCurrent = step === s.id;
          const isDone = step > s.id;
          const canJump =
            s.id === 1 ||
            (s.id === 2 && Boolean(selectedTool)) ||
            (s.id === 3 && Boolean(selectedTool) && canContinueToConfigure) ||
            (s.id === 4 && Boolean(result));

          return (
            <div key={s.id} className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                disabled={!canJump}
                onClick={() => canJump && setStep(s.id)}
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all disabled:cursor-default disabled:opacity-45"
                style={{
                  backgroundColor: isCurrent
                    ? "var(--accent)"
                    : isDone
                      ? "var(--bg-surface)"
                      : "transparent",
                  borderColor: isCurrent
                    ? "var(--accent)"
                    : isDone
                      ? "var(--border-strong)"
                      : "var(--border-subtle)",
                  color: isCurrent
                    ? "var(--accent-fg)"
                    : isDone
                      ? "var(--text-primary)"
                      : "var(--text-muted)",
                }}
              >
                <span className="font-mono text-[10px]">
                  {isDone ? <Check className="h-3 w-3" /> : s.id}
                </span>
                <span>{s.label}</span>
              </button>
              {idx < STEPS.length - 1 && (
                <span
                  className="h-px w-4 sm:w-6"
                  style={{ backgroundColor: "var(--border-strong)" }}
                />
              )}
            </div>
          );
        })}
      </nav>

      {/* ---------- STEP 1: Select Tool ---------- */}
      {step === 1 && (
        <div className="anim-fade-up flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-2">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className="rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors"
                    style={{
                      backgroundColor: active
                        ? "var(--accent)"
                        : "var(--bg-surface)",
                      borderColor: active
                        ? "var(--accent)"
                        : "var(--border-subtle)",
                      color: active
                        ? "var(--accent-fg)"
                        : "var(--text-secondary)",
                    }}
                  >
                    {CATEGORY_LABELS[cat].replace(" PDF", "")}
                  </button>
                );
              })}
            </div>

            <div
              className="flex items-center gap-2 rounded-xl border px-3.5 py-2 sm:w-64"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-strong)",
              }}
            >
              <Search
                className="h-4 w-4 shrink-0"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search 29 tools..."
                aria-label="Search PDF tools"
                className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
            {filteredTools.map((tool) => (
              <button
                key={tool.slug}
                type="button"
                onClick={() => selectTool(tool)}
                className="group flex flex-col items-start rounded-2xl border p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--text-primary)] active:scale-[0.99]"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div className="mb-3 flex w-full items-center justify-between">
                  <span
                    className="flex h-10 w-10 items-center justify-center rounded-xl border"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <ToolIcon
                      name={tool.iconName}
                      className="h-5 w-5"
                      color={tool.accentColor}
                    />
                  </span>
                  <span
                    className="inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-wider"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor:
                          tool.mode === "client"
                            ? "var(--status-ok)"
                            : "var(--status-warn)",
                      }}
                    />
                    {tool.mode === "client" ? "Local" : "Edge"}
                  </span>
                </div>
                <div className="text-sm font-semibold tracking-tight">
                  {tool.name}
                </div>
                <p
                  className="mt-1 line-clamp-2 text-xs leading-relaxed"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {tool.description}
                </p>
              </button>
            ))}
          </div>

          {filteredTools.length === 0 && (
            <p
              className="py-12 text-center text-xs"
              style={{ color: "var(--text-muted)" }}
            >
              No tools match &ldquo;{query}&rdquo;.
            </p>
          )}
        </div>
      )}

      {/* ---------- STEP 2: Upload File(s) ---------- */}
      {step === 2 && selectedTool && (
        <div
          className="anim-fade-up mx-auto w-full max-w-xl rounded-3xl border p-6 sm:p-7"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <ToolIcon
                  name={selectedTool.iconName}
                  className="h-4 w-4"
                  color={selectedTool.accentColor}
                />
              </span>
              <div>
                <h2 className="text-sm font-semibold tracking-tight">
                  {selectedTool.name}
                </h2>
                <p
                  className="text-[11px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {selectedTool.multiple
                    ? `Upload ${selectedTool.minFiles ? `${selectedTool.minFiles}+` : "1+"} compatible files`
                    : "Upload 1 compatible file"}
                  {allowZeroFiles ? " (optional — or write HTML next)" : ""}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={switchTool}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{ color: "var(--text-secondary)" }}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Tools</span>
            </button>
          </div>

          <FileDropzone
            accept={selectedTool.acceptAttr}
            multiple={selectedTool.multiple}
            files={files}
            onAddFiles={handleAddFiles}
            onRemoveFile={handleRemoveFile}
            title={`Drop ${selectedTool.multiple ? "files" : "file"} for ${selectedTool.name}`}
            subtitle={`Accepted: ${selectedTool.acceptAttr} · Max ${selectedTool.maxFileSizeMB} MB`}
            error={fileError}
            onError={setFileError}
          />

          <div className="mt-6 flex items-center justify-between">
            <button
              type="button"
              onClick={switchTool}
              className="text-xs font-medium"
              style={{ color: "var(--text-muted)" }}
            >
              Choose another tool
            </button>

            <button
              type="button"
              disabled={!canContinueToConfigure}
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-all hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-fg)",
              }}
            >
              <span>{allowZeroFiles && files.length === 0 ? "Open HTML Editor" : "Continue to Editor"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* ---------- STEP 3: Full-Viewport Visual Editor & Execute ---------- */}
      {step === 3 && selectedTool && (
        <div
          className={`anim-fade-up flex min-h-0 flex-1 flex-col gap-3 rounded-2xl border p-4 ${
            isFullStudio ? "overflow-hidden" : "overflow-y-auto"
          }`}
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {/* Slim studio header with pinned primary Run button */}
          <div
            className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b pb-3"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <ToolIcon
                  name={selectedTool.iconName}
                  className="h-4.5 w-4.5"
                  color={selectedTool.accentColor}
                />
              </span>
              <div>
                <h2 className="text-base font-semibold leading-tight tracking-tight">
                  {selectedTool.name}
                </h2>
                <p
                  className="font-mono text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  {files.length > 0
                    ? `${files.length} file${files.length === 1 ? "" : "s"} · ${formatBytes(files.reduce((s, f) => s + f.file.size, 0))}`
                    : "Inline HTML editor"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
                style={{
                  borderColor: "var(--border-strong)",
                  color: "var(--text-secondary)",
                }}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Change file</span>
              </button>

              <button
                type="button"
                onClick={switchTool}
                className="rounded-xl border px-3 py-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
                style={{
                  borderColor: "var(--border-strong)",
                  color: "var(--text-secondary)",
                }}
              >
                All tools
              </button>

              <button
                type="button"
                disabled={running}
                onClick={() => void handleExecute()}
                className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-55"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                {running ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Zap className="h-4 w-4" />
                )}
                <span>
                  {running ? "Processing..." : `Run ${selectedTool.name}`}
                </span>
              </button>
            </div>
          </div>

          {running && (
            <div className="shrink-0 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: "var(--text-secondary)" }}>
                  {progress.stage}
                </span>
                <span className="font-mono text-xs">{progress.percent}%</span>
              </div>
              <div
                className="h-1.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: "var(--bg-subtle)" }}
              >
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${progress.percent}%`,
                    backgroundColor: "var(--brand-dot)",
                  }}
                />
              </div>
            </div>
          )}

          {runError && (
            <div
              role="alert"
              className="anim-fade-in flex shrink-0 items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm"
              style={{
                backgroundColor: "var(--status-err-bg)",
                borderColor: "var(--status-err-border)",
                color: "var(--status-err)",
              }}
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{runError}</span>
            </div>
          )}

          <div
            className={
              isFullStudio
                ? "flex min-h-0 flex-1 flex-col"
                : "mx-auto w-full max-w-6xl flex-1 py-2"
            }
          >
            <VisualToolEditor
              tool={selectedTool}
              files={files}
              onFilesChange={setFiles}
              options={options}
              onOptionsChange={setOptions}
            />
          </div>
        </div>
      )}

      {/* ---------- STEP 4: Download Result ---------- */}
      {step === 4 && selectedTool && result && downloadUrl && (
        <div
          className="anim-scale-in mx-auto w-full max-w-lg rounded-3xl border p-7 text-center sm:p-8"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div
            className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border"
            style={{
              backgroundColor: "var(--status-ok-bg)",
              borderColor: "var(--status-ok-border)",
              color: "var(--status-ok)",
            }}
          >
            <CheckCircle2 className="h-6 w-6" />
          </div>

          <h2 className="text-lg font-semibold tracking-tight">
            {result.fileName}
          </h2>
          <p
            className="mt-1.5 text-xs leading-relaxed"
            style={{ color: "var(--text-secondary)" }}
          >
            {result.summary}
          </p>
          <p
            className="mt-1 font-mono text-[11px]"
            style={{ color: "var(--text-muted)" }}
          >
            {formatBytes(result.bytes.length)} ·{" "}
            {result.fromCache ? "Cache hit" : `${result.durationMs}ms`}
          </p>

          <a
            href={downloadUrl}
            download={result.fileName}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition-all hover:opacity-90 active:scale-[0.98]"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
          >
            <Download className="h-4 w-4" />
            <span>Download</span>
          </a>

          <div className="mt-4 flex items-center justify-center gap-4 text-xs">
            <button
              type="button"
              onClick={runAnotherFile}
              className="inline-flex items-center gap-1.5 font-medium transition-opacity hover:opacity-75"
              style={{ color: "var(--text-secondary)" }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Run another file</span>
            </button>
            <span style={{ color: "var(--border-strong)" }}>|</span>
            <button
              type="button"
              onClick={switchTool}
              className="font-medium transition-opacity hover:opacity-75"
              style={{ color: "var(--text-secondary)" }}
            >
              Switch tool
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
