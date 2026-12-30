"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  ArrowRight,
  ArrowUp,
  FileText,
  History,
  Loader2,
  Plus,
  X,
} from "lucide-react";
import type { PlannedToolAction } from "@/lib/ai/planner";
import {
  createDownloadUrl,
  formatBytes,
  formatTime,
  MAX_AI_PDFS,
  readAndValidatePdf,
} from "@/lib/file-validation";
import {
  countPdfPages,
  replayFromOriginal,
  type AuditEntry,
} from "@/lib/pdf/audit-session";
import { processTool } from "@/lib/pdf/processors";
import type { InputFilePayload, PdfProcessOutput } from "@/lib/tools/types";
import { FileDropzone, type DropzoneFileItem } from "../ui/FileDropzone";
import { AuditTrailPanel, type AuditLogItem } from "./AuditTrailPanel";
import { ChatMessageList, type ChatMessage } from "./ChatMessageList";

interface LoadedPdf {
  id: string;
  file: File;
  payload: InputFilePayload;
  pageCount: number;
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

const MAX_PROMPT_CHARS = 400;

function formatResetTimeDisplay(resetIso: string): string {
  const date = new Date(resetIso);
  if (Number.isNaN(date.getTime())) return resetIso;
  const localStr = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
  return `${localStr} (00:00 UTC)`;
}

export function AiMode() {
  const [pdfs, setPdfs] = useState<LoadedPdf[]>([]);
  const [sessionStarted, setSessionStarted] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [thinkingLabel, setThinkingLabel] = useState("");
  const [quotaResetAt, setQuotaResetAt] = useState<string | null>(null);

  // Immutable v0-compatible execution state + rich audit log for UI
  const [currentOutput, setCurrentOutput] = useState<PdfProcessOutput | null>(null);
  const [currentPageCount, setCurrentPageCount] = useState(0);
  const [revertEntries, setRevertEntries] = useState<AuditEntry[]>([]);
  const [auditLog, setAuditLog] = useState<AuditLogItem[]>([]);

  const [desktopAuditOpen, setDesktopAuditOpen] = useState(true);
  const [mobileAuditOpen, setMobileAuditOpen] = useState(false);

  const addInputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      for (const url of objectUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      objectUrlsRef.current = [];
    };
  }, []);

  // Close mobile audit drawer on Escape
  useEffect(() => {
    if (!mobileAuditOpen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setMobileAuditOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileAuditOpen]);

  // Automatically resume AI mode when the daily neuron reset time passes
  useEffect(() => {
    if (!quotaResetAt) return;
    const msLeft = Date.parse(quotaResetAt) - Date.now();
    if (!Number.isFinite(msLeft) || msLeft <= 0) {
      setQuotaResetAt(null);
      return;
    }
    const timer = window.setTimeout(() => setQuotaResetAt(null), Math.min(msLeft, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [quotaResetAt]);

  const isQuotaPaused = quotaResetAt !== null;

  const trackUrl = (bytes: Uint8Array, mimeType: string) => {
    const url = createDownloadUrl(bytes, mimeType);
    objectUrlsRef.current.push(url);
    return url;
  };

  const dropzoneItems: DropzoneFileItem[] = useMemo(
    () =>
      pdfs.map((p) => ({
        id: p.id,
        file: p.file,
        meta: p.pageCount > 0 ? `${p.pageCount}p` : undefined,
      })),
    [pdfs]
  );

  const suggestions = useMemo(() => {
    if (pdfs.length >= 2) {
      return [
        "Merge all PDFs and compress balanced",
        "Merge all PDFs and add page numbers",
        'Add watermark "DRAFT"',
        "Rotate 90 degrees",
      ];
    }
    return [
      "Remove page 1 and compress balanced",
      "Keep only the last page",
      "Rotate 90 degrees and add page numbers",
      'Add watermark "CONFIDENTIAL"',
    ];
  }, [pdfs.length]);

  const handleAddFiles = async (incoming: File[]) => {
    setUploadError(null);
    const remaining = MAX_AI_PDFS - pdfs.length;

    if (remaining <= 0) {
      setUploadError(
        `Maximum of ${MAX_AI_PDFS} PDFs allowed. Remove a file before adding another.`
      );
      return;
    }

    const errors: string[] = [];
    const candidateFiles = incoming.slice(0, remaining);
    if (incoming.length > remaining) {
      errors.push(
        `Only ${remaining} more PDF${remaining === 1 ? "" : "s"} allowed (max ${MAX_AI_PDFS} total). Extra file(s) were skipped.`
      );
    }

    setValidating(true);
    const accepted: LoadedPdf[] = [];

    for (const file of candidateFiles) {
      const check = await readAndValidatePdf(file);
      if (!check.ok) {
        errors.push(check.error);
        continue;
      }
      const pageCount = await countPdfPages(check.bytes);
      accepted.push({
        id: makeId("pdf"),
        file,
        payload: {
          name: file.name,
          mimeType: file.type || "application/pdf",
          bytes: check.bytes,
        },
        pageCount,
      });
    }

    setValidating(false);

    if (accepted.length > 0) {
      setPdfs((prev) => [...prev, ...accepted]);

      if (sessionStarted) {
        // Record addition in audit trail for full transparency
        setAuditLog((prev) => [
          ...prev,
          {
            id: makeId("log"),
            timestamp: formatTime(new Date()),
            toolSlug: "upload-pdf",
            label: `Added ${accepted.length} PDF${accepted.length === 1 ? "" : "s"}`,
            targets: accepted.map((a) => a.file.name),
            status: "done",
            summary: "Appended to active workspace context.",
            canRevert: false,
          },
        ]);
      }
    }

    if (errors.length > 0) {
      setUploadError(errors.join(" "));
    }
  };

  const handleRemovePdf = async (id: string) => {
    setUploadError(null);
    const target = pdfs.find((p) => p.id === id);
    const next = pdfs.filter((p) => p.id !== id);
    setPdfs(next);

    if (next.length === 0) {
      setSessionStarted(false);
      setMessages([]);
      setCurrentOutput(null);
      setCurrentPageCount(0);
      setRevertEntries([]);
      setAuditLog([]);
      return;
    }

    if (sessionStarted && target) {
      setAuditLog((prev) => [
        ...prev,
        {
          id: makeId("log"),
          timestamp: formatTime(new Date()),
          toolSlug: "remove-source",
          label: "Removed source PDF",
          targets: [target.file.name],
          status: "done",
          summary: `${next.length} PDF(s) remaining in workspace.`,
          canRevert: false,
        },
      ]);
    }

    // If no edits have been applied yet, sync currentOutput to the new first file
    if (revertEntries.length === 0) {
      setCurrentOutput({
        bytes: next[0].payload.bytes,
        fileName: next[0].payload.name,
        mimeType: next[0].payload.mimeType,
        summary: "Original document (v0)",
        durationMs: 0,
      });
      setCurrentPageCount(next[0].pageCount);
    }
  };

  const startWorkspace = () => {
    if (pdfs.length === 0) return;
    setUploadError(null);
    setSessionStarted(true);
    setCurrentOutput({
      bytes: pdfs[0].payload.bytes,
      fileName: pdfs[0].payload.name,
      mimeType: pdfs[0].payload.mimeType,
      summary: "Original document (v0)",
      durationMs: 0,
    });
    setCurrentPageCount(pdfs[0].pageCount);
    setRevertEntries([]);
    setAuditLog([]);
    setMessages([
      {
        id: makeId("msg"),
        role: "assistant",
        content:
          pdfs.length === 1
            ? `Loaded "${pdfs[0].file.name}" (${pdfs[0].pageCount} page${pdfs[0].pageCount === 1 ? "" : "s"}). Tell me what you want to do with it — edits run privately in your browser.`
            : `Loaded ${pdfs.length} PDFs (${pdfs.map((p) => p.file.name).join(", ")}). Tell me how you'd like to merge, edit, compress, or convert them.`,
        timestamp: formatTime(new Date()),
      },
    ]);
  };

  const handleSend = async (rawPrompt?: string) => {
    const text = (rawPrompt ?? prompt).trim().slice(0, MAX_PROMPT_CHARS);
    if (!text || busy || isQuotaPaused || pdfs.length === 0) return;

    setPrompt("");
    setUploadError(null);
    const now = formatTime(new Date());

    setMessages((prev) => [
      ...prev,
      { id: makeId("msg"), role: "user", content: text, timestamp: now },
    ]);

    setBusy(true);
    setThinkingLabel("Planning steps...");

    try {
      const res = await fetch("/api/ai/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: text,
          pageCount: currentPageCount,
          fileCount: pdfs.length,
        }),
      });

      const data = (await res.json()) as {
        actions?: PlannedToolAction[];
        source?: string;
        code?: string;
        resetAt?: string;
        error?: string;
      };

      if (!res.ok) {
        if (data.code === "AI_DAILY_QUOTA_EXCEEDED" && data.resetAt) {
          setQuotaResetAt(data.resetAt);
          throw new Error(
            `Out of free tier AI usage. Please check back at ${formatResetTimeDisplay(data.resetAt)} when daily neurons reset. Manual Tools still work unlimited in your browser.`
          );
        }
        throw new Error(data.error || "Planning request failed.");
      }

      const actions = data.actions ?? [];
      const source = data.source || "planner";

      if (actions.length === 0) {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId("msg"),
            role: "assistant",
            content:
              'I couldn\'t match that to a PDF operation. Try phrasing like "remove page 2", "merge all PDFs", "rotate 90 degrees", "compress balanced", or \'add watermark "DRAFT"\'.',
            timestamp: formatTime(new Date()),
            source,
          },
        ]);
        return;
      }

      // Execute each planned action sequentially while updating the live Audit Trail
      let workingInputs: InputFilePayload[] = currentOutput
        ? [
            {
              name: currentOutput.fileName,
              mimeType: currentOutput.mimeType,
              bytes: currentOutput.bytes,
            },
          ]
        : pdfs.map((p) => p.payload);

      let lastOut: PdfProcessOutput | null = currentOutput;
      let nextRevertEntries = [...revertEntries];
      const completedLabels: string[] = [];

      for (const action of actions) {
        const useAllOriginals =
          nextRevertEntries.length === 0 &&
          (action.toolSlug === "merge-pdf" || action.toolSlug === "compare-pdf") &&
          pdfs.length >= 2;

        const stepInputs = useAllOriginals
          ? pdfs.map((p) => p.payload)
          : workingInputs;
        const targets = stepInputs.map((f) => f.name);

        setThinkingLabel(`Running ${action.label}...`);
        setAuditLog((prev) => [
          ...prev,
          {
            id: action.id,
            timestamp: formatTime(new Date()),
            toolSlug: action.toolSlug,
            label: action.label,
            targets,
            status: "running",
            options: action.options,
            canRevert: false,
          },
        ]);

        try {
          const out = await processTool(
            action.toolSlug,
            stepInputs,
            action.options
          );
          lastOut = out;
          workingInputs = [
            { name: out.fileName, mimeType: out.mimeType, bytes: out.bytes },
          ];
          nextRevertEntries = [
            ...nextRevertEntries,
            {
              id: action.id,
              toolSlug: action.toolSlug,
              label: action.label,
              options: action.options,
              reverted: false,
              summary: out.summary,
              durationMs: out.durationMs ?? 0,
            },
          ];
          completedLabels.push(action.label);

          setAuditLog((prev) =>
            prev.map((item) =>
              item.id === action.id
                ? {
                    ...item,
                    status: "done",
                    summary: out.summary,
                    durationMs: out.durationMs ?? 0,
                    canRevert: true,
                  }
                : item
            )
          );
        } catch (stepErr) {
          const msg =
            stepErr instanceof Error ? stepErr.message : "Operation failed.";
          setAuditLog((prev) =>
            prev.map((item) =>
              item.id === action.id
                ? {
                    ...item,
                    status: "failed",
                    error: msg,
                    canRevert: false,
                  }
                : item
            )
          );
          throw new Error(`${action.label} failed: ${msg}`);
        }
      }

      setRevertEntries(nextRevertEntries);

      if (lastOut) {
        const nextPageCount =
          lastOut.mimeType === "application/pdf"
            ? await countPdfPages(lastOut.bytes)
            : 0;
        setCurrentOutput(lastOut);
        setCurrentPageCount(nextPageCount);

        const url = trackUrl(lastOut.bytes, lastOut.mimeType);
        setMessages((prev) => [
          ...prev,
          {
            id: makeId("msg"),
            role: "assistant",
            content: `Done — ran ${completedLabels.join(" → ")}. ${lastOut.summary}`,
            timestamp: formatTime(new Date()),
            source,
            attachments: [
              {
                fileName: lastOut.fileName,
                mimeType: lastOut.mimeType,
                sizeBytes: lastOut.bytes.length,
                pageCount: nextPageCount > 0 ? nextPageCount : undefined,
                summary: lastOut.summary,
                downloadUrl: url,
                durationMs: lastOut.durationMs,
              },
            ],
          },
        ]);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Something went wrong.";
      setMessages((prev) => [
        ...prev,
        {
          id: makeId("msg"),
          role: "assistant",
          content: msg,
          timestamp: formatTime(new Date()),
          isError: true,
        },
      ]);
    } finally {
      setBusy(false);
      setThinkingLabel("");
    }
  };

  const handleToggleRevert = async (entryId: string) => {
    if (busy || pdfs.length === 0) return;
    setBusy(true);
    try {
      const nextEntries = revertEntries.map((e) =>
        e.id === entryId ? { ...e, reverted: !e.reverted } : e
      );
      const { output, pageCount } = await replayFromOriginal(
        pdfs.map((p) => p.payload),
        nextEntries
      );
      setRevertEntries(nextEntries);
      setCurrentOutput(output);
      setCurrentPageCount(pageCount);
      setAuditLog((prev) =>
        prev.map((item) => {
          const match = nextEntries.find((e) => e.id === item.id);
          if (!match) return item;
          return { ...item, status: match.reverted ? "reverted" : "done" };
        })
      );

      if (output) {
        const url = trackUrl(output.bytes, output.mimeType);
        const toggled = nextEntries.find((e) => e.id === entryId);
        setMessages((prev) => [
          ...prev,
          {
            id: makeId("msg"),
            role: "assistant",
            content: toggled?.reverted
              ? `Reverted "${toggled.label}" and replayed remaining steps from v0.`
              : `Re-applied "${toggled?.label ?? "step"}" from v0.`,
            timestamp: formatTime(new Date()),
            source: "audit-replay",
            attachments: [
              {
                fileName: output.fileName,
                mimeType: output.mimeType,
                sizeBytes: output.bytes.length,
                pageCount: pageCount > 0 ? pageCount : undefined,
                summary: output.summary,
                downloadUrl: url,
              },
            ],
          },
        ]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to replay v0.";
      setMessages((prev) => [
        ...prev,
        {
          id: makeId("msg"),
          role: "assistant",
          content: msg,
          timestamp: formatTime(new Date()),
          isError: true,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleResetAll = async () => {
    if (busy || pdfs.length === 0) return;
    setBusy(true);
    try {
      const { output, pageCount } = await replayFromOriginal(
        pdfs.map((p) => p.payload),
        []
      );
      setRevertEntries([]);
      setAuditLog([]);
      setCurrentOutput(output);
      setCurrentPageCount(pageCount);
      setMessages((prev) => [
        ...prev,
        {
          id: makeId("msg"),
          role: "assistant",
          content: "Reset back to original uploaded PDF(s) (v0).",
          timestamp: formatTime(new Date()),
          source: "audit-replay",
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const onInputKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  // ---------- STEP 1: Upload Gate ----------
  if (!sessionStarted) {
    return (
      <div className="flex h-full w-full items-center justify-center px-4 py-8">
        <div
          className="anim-scale-in w-full max-w-lg rounded-3xl border p-6 shadow-xs sm:p-8"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="mb-6 space-y-1.5 text-center">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
              Upload up to 5 PDFs
            </h1>
            <p className="text-xs sm:text-sm" style={{ color: "var(--text-muted)" }}>
              Processed privately in your browser. Start as soon as one PDF is added.
            </p>
          </div>

          <FileDropzone
            accept=".pdf,application/pdf"
            multiple
            maxFiles={MAX_AI_PDFS}
            files={dropzoneItems}
            onAddFiles={handleAddFiles}
            onRemoveFile={handleRemovePdf}
            title="Drop PDFs here to begin"
            subtitle="Up to 5 .pdf files · Click or drag & drop"
            error={uploadError}
            onError={setUploadError}
            disabled={validating}
          />

          <div className="mt-6 flex items-center justify-between gap-3">
            <span
              className="font-mono text-[11px]"
              style={{ color: "var(--text-muted)" }}
            >
              {validating
                ? "Validating PDF..."
                : pdfs.length === 0
                  ? "No files selected"
                  : `${pdfs.length} ready · ${formatBytes(pdfs.reduce((sum, p) => sum + p.file.size, 0))}`}
            </span>

            <button
              type="button"
              disabled={pdfs.length === 0 || validating}
              onClick={startWorkspace}
              className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-all hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-fg)",
              }}
            >
              <span>Start Chat</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------- STEP 2: Single-Serving AI Workspace + Audit Trail ----------
  const runningCount = auditLog.filter((i) => i.status === "running").length;

  return (
    <div
      className="anim-fade-in flex h-full w-full overflow-hidden rounded-2xl border"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
      }}
    >
      {/* Primary Pane: AI Chat Window */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact top strip with loaded PDFs */}
        <div
          className="flex min-h-[48px] shrink-0 items-center justify-between gap-2 border-b px-3 py-2 sm:px-4"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
            {pdfs.map((p) => (
              <div
                key={p.id}
                className="anim-chip-in inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px]"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <FileText
                  className="h-3 w-3 shrink-0"
                  style={{ color: "var(--brand-dot)" }}
                />
                <span className="max-w-[130px] truncate font-medium">
                  {p.file.name}
                </span>
                <span
                  className="font-mono text-[10px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {formatBytes(p.file.size)}
                </span>
                <button
                  type="button"
                  onClick={() => handleRemovePdf(p.id)}
                  aria-label={`Remove ${p.file.name}`}
                  className="rounded p-0.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                  style={{ color: "var(--text-muted)" }}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}

            {pdfs.length < MAX_AI_PDFS && (
              <>
                <input
                  ref={addInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const list = e.target.files;
                    if (list && list.length > 0) {
                      void handleAddFiles(Array.from(list));
                    }
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  disabled={validating}
                  onClick={() => addInputRef.current?.click()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-dashed px-2 py-1 text-[11px] font-medium transition-colors hover:border-[var(--text-primary)]"
                  style={{
                    borderColor: "var(--border-strong)",
                    color: "var(--text-secondary)",
                  }}
                >
                  <Plus className="h-3 w-3" />
                  <span>Add</span>
                </button>
              </>
            )}

            <span
              className="ml-1 shrink-0 font-mono text-[10px]"
              style={{ color: "var(--text-muted)" }}
            >
              {pdfs.length}/{MAX_AI_PDFS}
            </span>
          </div>

          {/* Mobile / Tablet Audit Trail trigger */}
          <button
            type="button"
            onClick={() => setMobileAuditOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium lg:hidden"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            <History className="h-3.5 w-3.5" />
            <span>Audit</span>
            <span
              className="rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none"
              style={{
                backgroundColor:
                  runningCount > 0 ? "var(--status-run-bg)" : "var(--bg-subtle)",
                color:
                  runningCount > 0
                    ? "var(--status-run)"
                    : "var(--text-secondary)",
              }}
            >
              {auditLog.length}
            </span>
          </button>
        </div>

        {uploadError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 border-b px-4 py-2 text-xs"
            style={{
              backgroundColor: "var(--status-err-bg)",
              borderColor: "var(--status-err-border)",
              color: "var(--status-err)",
            }}
          >
            <span>{uploadError}</span>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Message Thread */}
        <ChatMessageList
          messages={messages}
          thinking={busy}
          thinkingLabel={thinkingLabel}
          suggestions={suggestions}
          onPickSuggestion={(q) => void handleSend(q)}
        />

        {/* Sticky Bottom Prompt Bar */}
        <div
          className="shrink-0 border-t px-4 py-3 sm:px-6"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {isQuotaPaused && quotaResetAt && (
            <div
              role="status"
              aria-live="polite"
              className="mx-auto mb-2.5 max-w-4xl rounded-xl border px-3.5 py-2.5 text-xs"
              style={{
                backgroundColor: "var(--status-err-bg)",
                borderColor: "var(--status-err-border)",
                color: "var(--status-err)",
              }}
            >
              Out of free tier AI usage. Please check back at{" "}
              <strong className="font-semibold">
                {formatResetTimeDisplay(quotaResetAt)}
              </strong>{" "}
              when daily neurons reset. Manual Tools remain available unlimited
              in your browser.
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="mx-auto flex max-w-4xl items-end gap-2 rounded-2xl border p-2 transition-colors focus-within:border-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-strong)",
              opacity: isQuotaPaused ? 0.6 : 1,
            }}
          >
            <textarea
              rows={1}
              maxLength={MAX_PROMPT_CHARS}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={onInputKeyDown}
              disabled={busy || isQuotaPaused}
              placeholder={
                isQuotaPaused
                  ? "AI paused until daily neurons reset..."
                  : "Ask to merge, remove pages, rotate, compress, watermark..."
              }
              aria-label="AI PDF prompt"
              className="max-h-28 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-[var(--text-muted)]"
            />
            {prompt.length >= MAX_PROMPT_CHARS - 100 && !isQuotaPaused && (
              <span
                className="shrink-0 self-center font-mono text-[10px]"
                style={{ color: "var(--text-muted)" }}
              >
                {prompt.length}/{MAX_PROMPT_CHARS}
              </span>
            )}
            <button
              type="submit"
              disabled={!prompt.trim() || busy || isQuotaPaused}
              aria-label="Send prompt"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all hover:opacity-90 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-fg)",
              }}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowUp className="h-4 w-4" />
              )}
            </button>
          </form>
        </div>
      </div>

      {/* Secondary Pane: Audit Trail */}
      <AuditTrailPanel
        items={auditLog}
        desktopOpen={desktopAuditOpen}
        onToggleDesktop={() => setDesktopAuditOpen((v) => !v)}
        mobileOpen={mobileAuditOpen}
        onCloseMobile={() => setMobileAuditOpen(false)}
        onToggleRevert={(id) => void handleToggleRevert(id)}
        onResetAll={() => void handleResetAll()}
        busy={busy}
      />
    </div>
  );
}
