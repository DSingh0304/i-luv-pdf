"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  ArrowUp,
  FileText,
  History,
  Image as ImageIcon,
  MessageSquarePlus,
  Plus,
  Square,
  X,
} from "lucide-react";
import {
  buildActiveEditorFiles,
  maskSensitiveOptions,
} from "@/lib/ai/editor-handoff";
import { loadHandoffFiles } from "@/lib/cache/handoff-store";
import {
  buildClarificationSpec,
  buildVerifiedActionLabel,
  type ClarificationReply,
  type OrchestrationResponse,
} from "@/lib/ai/orchestrator";
import type { EditablePlannedAction } from "./ChatToolEditorCard";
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
import { extractTextByPage } from "@/lib/pdf/utils";
import type { InputFilePayload, PdfProcessOutput } from "@/lib/tools/types";
import { FileDropzone, type DropzoneFileItem } from "../ui/FileDropzone";
import { AuditTrailPanel, type AuditLogItem } from "./AuditTrailPanel";
import {
  ChatMessageList,
  type ChatMessage,
  type PendingClarification,
  type PendingConfirmation,
} from "./ChatMessageList";

interface LoadedPdf {
  id: string;
  file: File;
  payload: InputFilePayload;
  pageCount: number;
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

const MAX_PROMPT_CHARS = 800;
const AI_ACCEPT_ATTR =
  ".pdf,application/pdf,image/png,image/jpeg,image/webp,image/avif,image/bmp,image/gif,image/svg+xml,.png,.jpg,.jpeg,.webp,.avif,.bmp,.gif,.svg";

function isSupportedImageFile(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  return /\.(png|jpe?g|webp|avif|bmp|gif|svg)$/i.test(file.name);
}

function inferImageMime(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "avif") return "image/avif";
  if (ext === "bmp") return "image/bmp";
  if (ext === "gif") return "image/gif";
  if (ext === "svg") return "image/svg+xml";
  return "image/png";
}

async function loadAcceptedFile(
  file: File
): Promise<{ ok: true; item: LoadedPdf } | { ok: false; error: string }> {
  if (isSupportedImageFile(file)) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length === 0) {
      return { ok: false, error: `Image "${file.name}" is empty.` };
    }
    return {
      ok: true,
      item: {
        id: makeId("img"),
        file,
        payload: {
          name: file.name,
          mimeType: inferImageMime(file),
          bytes,
        },
        pageCount: 0,
      },
    };
  }
  const check = await readAndValidatePdf(file);
  if (!check.ok) return { ok: false, error: check.error };
  const pageCount = await countPdfPages(check.bytes);
  return {
    ok: true,
    item: {
      id: makeId("pdf"),
      file,
      payload: {
        name: file.name,
        mimeType: file.type || "application/pdf",
        bytes: check.bytes,
      },
      pageCount,
    },
  };
}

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
  const searchParams = useSearchParams();
  const chainId = searchParams.get("chain");
  const chainLoadedRef = useRef<string | null>(null);

  const [pdfs, setPdfs] = useState<LoadedPdf[]>([]);
  const [sessionStarted, setSessionStarted] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [thinkingLabel, setThinkingLabel] = useState("");
  const [quotaResetAt, setQuotaResetAt] = useState<string | null>(null);
  const [pendingClarification, setPendingClarification] =
    useState<PendingClarification | null>(null);

  // Immutable v0-compatible execution state + rich audit log for UI
  const [currentOutput, setCurrentOutput] = useState<PdfProcessOutput | null>(null);
  const [currentPageCount, setCurrentPageCount] = useState(0);

  useEffect(() => {
    if (!chainId || chainLoadedRef.current === chainId) return;
    chainLoadedRef.current = chainId;
    let cancelled = false;
    void (async () => {
      const payloads = await loadHandoffFiles(chainId);
      if (cancelled || !payloads || payloads.length === 0) return;
      const incomingFiles = payloads.map(
        (p) =>
          new File([new Uint8Array(p.bytes)], p.name, {
            type: p.mimeType || "application/pdf",
          })
      );
      const accepted: LoadedPdf[] = [];
      for (const file of incomingFiles.slice(0, MAX_AI_PDFS)) {
        const res = await loadAcceptedFile(file);
        if (res.ok) accepted.push(res.item);
      }
      if (!cancelled && accepted.length > 0) {
        setPdfs(accepted);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chainId]);
  const [revertEntries, setRevertEntries] = useState<AuditEntry[]>([]);
  const [auditLog, setAuditLog] = useState<AuditLogItem[]>([]);

  const [desktopAuditOpen, setDesktopAuditOpen] = useState(true);
  const [mobileAuditOpen, setMobileAuditOpen] = useState(false);

  const addInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const [chatDragging, setChatDragging] = useState(false);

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

  const hasImages = useMemo(
    () => pdfs.some((p) => p.payload.mimeType.startsWith("image/")),
    [pdfs]
  );

  const suggestions = useMemo(() => {
    if (hasImages) {
      return [
        "Convert to WebP",
        "Compress quality 75",
        "Resize width 1200px",
        "Strip EXIF metadata",
        "Convert to PDF",
      ];
    }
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
  }, [hasImages, pdfs.length]);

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
      const res = await loadAcceptedFile(file);
      if (!res.ok) {
        errors.push(res.error);
        continue;
      }
      accepted.push(res.item);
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
      setPendingClarification(null);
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
    setPendingClarification(null);
    setMessages([
      {
        id: makeId("msg"),
        role: "assistant",
        content:
          pdfs.length === 1
            ? `Loaded "${pdfs[0].file.name}" (${
                pdfs[0].payload.mimeType.startsWith("image/")
                  ? formatBytes(pdfs[0].payload.bytes.length)
                  : `${pdfs[0].pageCount} page${pdfs[0].pageCount === 1 ? "" : "s"}`
              }). Tell me what you want to do with it; edits run privately in your browser.`
            : `Loaded ${pdfs.length} PDFs (${pdfs.map((p) => p.file.name).join(", ")}). Tell me how you'd like to merge, edit, compress, or convert them.`,
        timestamp: formatTime(new Date()),
      },
    ]);
  };

  const executeActions = async (actions: PlannedToolAction[], source: string) => {
    let workingInputs: InputFilePayload[] = currentOutput
      ? [
          {
            name: currentOutput.fileName,
            mimeType: currentOutput.mimeType,
            bytes: currentOutput.bytes,
          },
        ]
      : pdfs.map((p) => p.payload);

    let currentArtifactId =
      currentOutput?.outputArtifactId ??
      `artifact_v${revertEntries.filter((e) => !e.reverted).length}`;
    let lastPdfOut: PdfProcessOutput | null =
      currentOutput && currentOutput.mimeType === "application/pdf"
        ? currentOutput
        : null;
    let nextRevertEntries = [...revertEntries];
    const receiptLines: string[] = [];
    const attachments: NonNullable<ChatMessage["attachments"]> = [];
    let failedError: string | null = null;

    for (const action of actions) {
      const useAllOriginals =
        nextRevertEntries.length === 0 &&
        (action.toolSlug === "merge-pdf" || action.toolSlug === "compare-pdf") &&
        pdfs.length >= 2;

      const stepInputs = useAllOriginals
        ? pdfs.map((p) => p.payload)
        : workingInputs;
      const inputArtifactIds = useAllOriginals
        ? pdfs.map((_, idx) => `artifact_v0_${idx}`)
        : [currentArtifactId];
      const outputArtifactId = `artifact_v${nextRevertEntries.length + 1}`;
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
          inputArtifactIds,
          outputArtifactId,
          canRevert: false,
        },
      ]);

      try {
        const out = await processTool(
          action.toolSlug,
          stepInputs,
          action.options,
          undefined,
          {
            inputArtifactIds,
            outputArtifactId,
            strictValidation: true,
          }
        );

        // Keep side-output exports (.docx/.xlsx/.pptx/.zip) as downloadable attachments
        // without overwriting the active document/image bytes for subsequent steps!
        const isChainableOut =
          out.mimeType === "application/pdf" ||
          out.mimeType.startsWith("image/");
        if (isChainableOut) {
          lastPdfOut = out;
          currentArtifactId = outputArtifactId;
          workingInputs = [
            { name: out.fileName, mimeType: out.mimeType, bytes: out.bytes },
          ];
        }

        const outPages =
          out.mimeType === "application/pdf" ? await countPdfPages(out.bytes) : 0;
        const dlUrl = trackUrl(out.bytes, out.mimeType);
        attachments.push({
          fileName: out.fileName,
          mimeType: out.mimeType,
          sizeBytes: out.bytes.length,
          pageCount: outPages > 0 ? outPages : undefined,
          summary: out.summary,
          downloadUrl: dlUrl,
          durationMs: out.durationMs,
          artifactId: out.outputArtifactId,
          sha256: out.sha256,
        });

        nextRevertEntries = [
          ...nextRevertEntries,
          {
            id: action.id,
            toolSlug: action.toolSlug,
            toolVersion: out.toolVersion,
            label: action.label,
            options: action.options,
            appliedParams: out.appliedParams,
            normalizations: out.normalizations,
            inputArtifactIds: out.inputArtifactIds,
            outputArtifactId: out.outputArtifactId,
            inputSha256: out.inputSha256,
            sha256: out.sha256,
            pagesBefore: out.pagesBefore,
            pagesAfter: out.pagesAfter,
            sizeBefore: out.sizeBefore,
            sizeAfter: out.sizeAfter,
            reverted: false,
            summary: out.summary,
            durationMs: out.durationMs ?? 0,
          },
        ];

        const sizeDelta =
          out.sizeBefore !== undefined && out.sizeAfter !== undefined
            ? `${formatBytes(out.sizeBefore)} → ${formatBytes(out.sizeAfter)}`
            : formatBytes(out.bytes.length);
        const pageDelta =
          out.pagesBefore !== undefined && out.pagesAfter !== undefined && out.pagesAfter > 0
            ? `${out.pagesBefore}p → ${out.pagesAfter}p`
            : "";
        const normNote =
          out.normalizations && out.normalizations.length > 0
            ? ` | Normalized: ${out.normalizations.join("; ")}`
            : "";
        receiptLines.push(
          `• ${out.toolSlug}@${out.toolVersion ?? "1.0.0"} (${inputArtifactIds.join(", ")} → ${outputArtifactId}) · SHA-256: ${out.sha256?.slice(0, 12) ?? "n/a"} · ${sizeDelta}${pageDelta ? ` · ${pageDelta}` : ""}\n  Applied: ${JSON.stringify(out.appliedParams ?? action.options)}${normNote}`
        );

        setAuditLog((prev) =>
          prev.map((item) =>
            item.id === action.id
              ? {
                  ...item,
                  status: "done",
                  toolVersion: out.toolVersion,
                  summary: out.summary,
                  appliedParams: out.appliedParams,
                  normalizations: out.normalizations,
                  inputArtifactIds: out.inputArtifactIds,
                  outputArtifactId: out.outputArtifactId,
                  sha256: out.sha256,
                  pagesBefore: out.pagesBefore,
                  pagesAfter: out.pagesAfter,
                  sizeBefore: out.sizeBefore,
                  sizeAfter: out.sizeAfter,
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
        failedError = `${action.label} failed on ${inputArtifactIds.join(", ")}: ${msg}`;
        break;
      }
    }

    // Always commit completed steps so partial failures never lose progress or reset artifact IDs!
    setRevertEntries(nextRevertEntries);

    if (lastPdfOut) {
      const nextPageCount = await countPdfPages(lastPdfOut.bytes);
      setCurrentOutput(lastPdfOut);
      setCurrentPageCount(nextPageCount);
    }

    if (failedError) {
      const completedNote =
        receiptLines.length > 0
          ? `\n\nCompleted before failure:\n${receiptLines.join("\n")}`
          : "";
      setMessages((prev) => [
        ...prev,
        {
          id: makeId("msg"),
          role: "assistant",
          content: `${failedError}${completedNote}`,
          timestamp: formatTime(new Date()),
          source,
          isError: true,
          attachments: attachments.length > 0 ? attachments : undefined,
        },
      ]);
      return;
    }

    if (attachments.length > 0) {
      const lastSlug = actions[actions.length - 1]?.toolSlug ?? "";
      const followUps = lastPdfOut?.mimeType.startsWith("image/")
        ? ["Compress quality 75", "Resize width 800px", "Strip EXIF metadata", "Convert to PDF"]
            .filter((s) => !(lastSlug === "compress-image" && s.startsWith("Compress")))
        : ["Compress balanced", "Add page numbers", "Summarize this PDF", "Undo last step"]
            .filter((s) => !(lastSlug === "compress-pdf" && s.startsWith("Compress")));

      setMessages((prev) => [
        ...prev,
        {
          id: makeId("msg"),
          role: "assistant",
          content: `**Execution complete** (${receiptLines.length} step${receiptLines.length === 1 ? "" : "s"}):\n${receiptLines.join("\n")}`,
          timestamp: formatTime(new Date()),
          source,
          attachments,
          followUps,
        },
      ]);
    }
  };

  const runLocalInspection = async (
    reqs: NonNullable<OrchestrationResponse["inspectionRequests"]>
  ): Promise<Array<{ tool: string; result: string }>> => {
    const targetBytes = currentOutput?.bytes ?? pdfs[0]?.payload.bytes;
    if (!targetBytes) return [];
    const pagesText = await extractTextByPage(targetBytes).catch(() => [] as string[]);
    const observations: Array<{ tool: string; result: string }> = [];

    for (const req of reqs) {
      if (req.tool === "read_page") {
        const p = Math.max(1, Math.min(pagesText.length || 1, Number(req.params.page ?? 1)));
        const excerpt = (pagesText[p - 1] ?? "").trim().slice(0, 800);
        observations.push({
          tool: "read_page",
          result: `Page ${p}/${pagesText.length}: ${excerpt || "(blank or scanned page)"}`,
        });
      } else if (req.tool === "search_pdf") {
        const q = String(req.params.query ?? "").trim().toLowerCase();
        const hits: string[] = [];
        pagesText.forEach((txt, idx) => {
          if (q && txt.toLowerCase().includes(q) && hits.length < 5) {
            hits.push(`p${idx + 1}: ${txt.slice(0, 140)}`);
          }
        });
        observations.push({
          tool: "search_pdf",
          result: hits.length > 0 ? hits.join(" | ") : `No matches for "${q}".`,
        });
      }
    }
    return observations;
  };

  const requestPlan = async (
    text: string,
    options?: {
      confirmed?: boolean;
      observations?: Array<{ tool: string; result: string }>;
      clarificationReply?: ClarificationReply;
      depth?: number;
    }
  ): Promise<void> => {
    const depth = options?.depth ?? 0;
    // Send compact rolling conversation history (last 6 messages) so follow-ups
    // like "my bad keep it in pdf" or "use password 1234" remember context!
    const history = messages
      .slice(-6)
      .map((m) => ({
        role: m.role,
        content: m.content.trim().slice(0, 300),
      }))
      .filter((h) => h.content.length > 0);

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const res = await fetch("/api/ai/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        prompt: text,
        pageCount: currentPageCount,
        fileCount: pdfs.length,
        hasImages,
        confirmed: options?.confirmed ?? false,
        observations: options?.observations,
        clarificationReply: options?.clarificationReply,
        history,
      }),
    });

    const data = (await res.json()) as Partial<OrchestrationResponse> & {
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

    const source = data.source || "planner";
    const status = data.status ?? (data.actions?.length ? "ready" : "no_match");

    if (status === "needs_inspection" && data.inspectionRequests?.length && depth < 1) {
      setThinkingLabel("Inspecting PDF locally...");
      const localObs = await runLocalInspection(data.inspectionRequests);
      await requestPlan(text, {
        confirmed: options?.confirmed,
        observations: localObs,
        depth: depth + 1,
      });
      return;
    }

    if (status === "chat" && data.reply) {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId("msg"),
          role: "assistant",
          content: data.reply!,
          timestamp: formatTime(new Date()),
          source,
        },
      ]);
      return;
    }

    if (status === "needs_clarification" && data.question) {
      const spec =
        data.clarification ?? buildClarificationSpec(data.question, text);
      const pending: PendingClarification = {
        id: makeId("clarify"),
        spec,
      };
      setPendingClarification(pending);
      setMessages((prev) => [
        ...prev,
        {
          id: makeId("msg"),
          role: "assistant",
          content: data.question!,
          timestamp: formatTime(new Date()),
          source,
          clarification: pending,
        },
      ]);
      return;
    }

    if (status === "validation_error" && data.errors?.length) {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId("msg"),
          role: "assistant",
          content: `Parameter validation failed (no files were modified):\n• ${data.errors!.join("\n• ")}`,
          timestamp: formatTime(new Date()),
          source,
          isError: true,
        },
      ]);
      return;
    }

    const actions = data.actions ?? [];
    if (status === "no_match" || actions.length === 0) {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId("msg"),
          role: "assistant",
          content: hasImages
            ? 'I couldn\'t match that to an action. You can ask questions, or try **"convert to webp"**, **"compress quality 75"**, **"resize width 800px"**, **"strip EXIF"**, or **"watermark with SAMPLE"**.'
            : 'I couldn\'t match that to an action. You can ask me to summarize this PDF, or try **"remove prime numbered pages"**, **"merge all PDFs"**, **"rotate 90 degrees"**, **"compress balanced"**, or **"watermark with DRAFT"**.',
          timestamp: formatTime(new Date()),
          source,
          followUps: hasImages
            ? ["Convert to WebP", "Compress quality 75", "What can you do?"]
            : ["Summarize this PDF", "Compress balanced", "What can you do?"],
        },
      ]);
      return;
    }

    if (status === "needs_confirmation") {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId("msg"),
          role: "assistant",
          content: "Please review and confirm before I execute this plan:",
          timestamp: formatTime(new Date()),
          source,
          confirmation: {
            id: makeId("confirm"),
            reason:
              data.confirmationReason ||
              "This plan includes a destructive or security-sensitive action.",
            prompt: text,
            actions: actions.map((a) => ({
              id: a.id,
              toolSlug: a.toolSlug,
              label: a.label,
              options: a.options,
            })),
          },
        },
      ]);
      return;
    }

    await executeActions(actions, source);
  };

  const handleSubmitClarification = async (
    item: PendingClarification,
    rawAnswer: string
  ) => {
    const answer = rawAnswer.trim().slice(0, MAX_PROMPT_CHARS);
    if (!answer || busy || isQuotaPaused || pdfs.length === 0) return;

    const isSecret = item.spec.inputType === "password";
    const displayAnswer = isSecret ? "••••••••" : answer;

    setPendingClarification(null);
    setMessages((prev) => [
      ...prev.map((m) =>
        m.clarification?.id === item.id
          ? {
              ...m,
              clarification: {
                ...m.clarification,
                resolved: "answered" as const,
                answerDisplay: displayAnswer,
              },
            }
          : m
      ),
      {
        id: makeId("msg"),
        role: "user",
        content: displayAnswer,
        timestamp: formatTime(new Date()),
      },
    ]);

    setBusy(true);
    setThinkingLabel("Applying your answer...");
    try {
      await requestPlan(item.spec.originalPrompt || answer, {
        clarificationReply: {
          originalPrompt: item.spec.originalPrompt,
          toolSlug: item.spec.toolSlug,
          missingParam: item.spec.missingParam,
          answer,
        },
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not process your answer.";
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

  const handleCancelClarification = (item: PendingClarification) => {
    setPendingClarification((cur) => (cur?.id === item.id ? null : cur));
    setMessages((prev) => [
      ...prev.map((m) =>
        m.clarification?.id === item.id
          ? {
              ...m,
              clarification: {
                ...m.clarification,
                resolved: "cancelled" as const,
              },
            }
          : m
      ),
      {
        id: makeId("msg"),
        role: "assistant",
        content: "Cancelled. No files were modified.",
        timestamp: formatTime(new Date()),
        source: "clarification-gate",
      },
    ]);
  };

  const handleClearChat = () => {
    if (busy) return;
    setPendingClarification(null);
    setMessages([
      {
        id: makeId("msg"),
        role: "assistant",
        content: hasImages
          ? `Started a fresh chat with **${pdfs.length}** image${pdfs.length === 1 ? "" : "s"} ready. Ask me anything or describe an edit.`
          : `Started a fresh chat with **${pdfs.length}** PDF${pdfs.length === 1 ? "" : "s"} (${currentPageCount} pages) ready. Ask me to summarize or describe an edit.`,
        timestamp: formatTime(new Date()),
        source: "session",
      },
    ]);
  };

  const handleStopGenerating = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setBusy(false);
    setThinkingLabel("");
  };

  const handleSend = async (rawPrompt?: string) => {
    const text = (rawPrompt ?? prompt).trim().slice(0, MAX_PROMPT_CHARS);
    if (!text || busy || isQuotaPaused || pdfs.length === 0) return;

    const lower = text.toLowerCase();

    // Direct chat shortcuts for Undo / Revert / Reset
    if (/^(?:undo|undo\s+last(?:\s+step)?|revert|revert\s+last(?:\s+step)?)[!.?\s]*$/.test(lower)) {
      setPrompt("");
      const lastActive = [...revertEntries].reverse().find((e) => !e.reverted);
      if (!lastActive) {
        setMessages((prev) => [
          ...prev,
          { id: makeId("msg"), role: "user", content: text, timestamp: formatTime(new Date()) },
          {
            id: makeId("msg"),
            role: "assistant",
            content: "There are no completed edits to undo yet.",
            timestamp: formatTime(new Date()),
            source: "session",
          },
        ]);
        return;
      }
      setMessages((prev) => [
        ...prev,
        { id: makeId("msg"), role: "user", content: text, timestamp: formatTime(new Date()) },
      ]);
      await handleToggleRevert(lastActive.id);
      return;
    }

    if (/^(?:reset|reset\s+all|start\s+over)[!.?\s]*$/.test(lower)) {
      setPrompt("");
      await handleResetAll();
      return;
    }

    // Smart clarification escape hatch: don't force cancellation, greetings,
    // or pivot commands into the previously pending tool!
    if (!rawPrompt && pendingClarification) {
      const isCancel = /^(?:cancel|never\s*mind|forget\s+it|stop|skip|no)[!.?\s]*$/.test(lower);
      const isPivotOrChat =
        /^(?:hi|hello|hey|what\s+can\s+you\s+do|help|summarize|actually|instead|wait)\b/.test(lower) ||
        /\binstead\b/.test(lower);

      if (isCancel) {
        setPrompt("");
        handleCancelClarification(pendingClarification);
        return;
      }
      if (!isPivotOrChat) {
        setPrompt("");
        setUploadError(null);
        await handleSubmitClarification(pendingClarification, text);
        return;
      }
      setPendingClarification(null);
    }

    setPrompt("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    setUploadError(null);
    const now = formatTime(new Date());

    setMessages((prev) => [
      ...prev,
      { id: makeId("msg"), role: "user", content: text, timestamp: now },
    ]);

    setBusy(true);
    setThinkingLabel("Thinking...");

    try {
      await requestPlan(text);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId("msg"),
            role: "assistant",
            content: "Stopped generating. Your files were not modified.",
            timestamp: formatTime(new Date()),
            source: "session",
          },
        ]);
        return;
      }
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
          retryPrompt: text,
        },
      ]);
    } finally {
      abortControllerRef.current = null;
      setBusy(false);
      setThinkingLabel("");
    }
  };

  const handleExecuteEditedActions = async (
    editedActions: EditablePlannedAction[],
    sourceId: string,
    kind: "clarification" | "confirmation"
  ) => {
    if (busy || pdfs.length === 0 || editedActions.length === 0) return;

    if (kind === "clarification") {
      setPendingClarification(null);
      setMessages((prev) =>
        prev.map((m) =>
          m.clarification?.id === sourceId
            ? {
                ...m,
                clarification: {
                  ...m.clarification,
                  resolved: "answered",
                  answerDisplay: editedActions
                    .map((a) => `${a.toolSlug} ${JSON.stringify(maskSensitiveOptions(a.options))}`)
                    .join("; "),
                },
              }
            : m
        )
      );
    } else {
      setMessages((prev) =>
        prev.map((m) =>
          m.confirmation?.id === sourceId
            ? { ...m, confirmation: { ...m.confirmation, resolved: "confirmed" } }
            : m
        )
      );
    }

    setBusy(true);
    setThinkingLabel("Executing visual editor plan...");
    try {
      const planned: PlannedToolAction[] = editedActions.map((a) => ({
        id: a.id,
        toolSlug: a.toolSlug,
        label: buildVerifiedActionLabel(a.toolSlug, a.options, a.label),
        reason: "Customized in inline visual studio",
        options: a.options,
      }));
      await executeActions(planned, "visual-editor");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Visual editor execution failed.";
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

  const handleConfirmAction = async (confirmation: PendingConfirmation) => {
    if (busy) return;
    setMessages((prev) =>
      prev.map((m) =>
        m.confirmation?.id === confirmation.id
          ? { ...m, confirmation: { ...m.confirmation, resolved: "confirmed" } }
          : m
      )
    );
    setBusy(true);
    setThinkingLabel("Executing confirmed actions...");
    try {
      const planned: PlannedToolAction[] = confirmation.actions.map((a) => ({
        id: a.id,
        toolSlug: a.toolSlug,
        label: a.label,
        reason: "Confirmed by user",
        options: a.options,
      }));
      await executeActions(planned, "user-confirmed");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Confirmed execution failed.";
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

  const handleCancelAction = (confirmation: PendingConfirmation) => {
    setMessages((prev) => [
      ...prev,
      {
        id: makeId("msg"),
        role: "assistant",
        content: "Cancelled. No files were modified.",
        timestamp: formatTime(new Date()),
        source: "safety-gate",
      },
    ]);
    setMessages((prev) =>
      prev.map((m) =>
        m.confirmation?.id === confirmation.id
          ? { ...m, confirmation: { ...m.confirmation, resolved: "cancelled" } }
          : m
      )
    );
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

  const getFilesForTool = useCallback(
    (slug: string) => buildActiveEditorFiles(pdfs, currentOutput, slug),
    [pdfs, currentOutput]
  );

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
              Upload up to 5 PDFs or Images
            </h1>
            <p className="text-xs sm:text-sm" style={{ color: "var(--text-muted)" }}>
              Processed privately in your browser. Start as soon as one file is added.
            </p>
          </div>

          <FileDropzone
            accept={AI_ACCEPT_ATTR}
            multiple
            maxFiles={MAX_AI_PDFS}
            files={dropzoneItems}
            onAddFiles={handleAddFiles}
            onRemoveFile={handleRemovePdf}
            title="Drop PDFs or images here to begin"
            subtitle="Up to 5 .pdf, .png, .jpg, .webp, .avif, .bmp, .svg files"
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
      <div
        className="relative flex min-w-0 flex-1 flex-col"
        onDragOver={(e: DragEvent<HTMLDivElement>) => {
          e.preventDefault();
          if (pdfs.length < MAX_AI_PDFS) setChatDragging(true);
        }}
        onDragLeave={(e: DragEvent<HTMLDivElement>) => {
          if (e.currentTarget.contains(e.relatedTarget as Node)) return;
          setChatDragging(false);
        }}
        onDrop={(e: DragEvent<HTMLDivElement>) => {
          e.preventDefault();
          setChatDragging(false);
          if (e.dataTransfer.files?.length) {
            void handleAddFiles(Array.from(e.dataTransfer.files));
          }
        }}
      >
        {chatDragging && (
          <div
            className="pointer-events-none absolute inset-2 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed backdrop-blur-xs"
            style={{
              borderColor: "var(--brand-dot)",
              backgroundColor: "var(--brand-soft)",
              color: "var(--text-primary)",
            }}
          >
            <span className="text-sm font-semibold">
              Drop PDF or image files to add to chat
            </span>
          </div>
        )}

        {/* Compact top strip with loaded files */}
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
                {p.payload.mimeType.startsWith("image/") ? (
                  <ImageIcon
                    className="h-3 w-3 shrink-0"
                    style={{ color: "var(--brand-dot)" }}
                  />
                ) : (
                  <FileText
                    className="h-3 w-3 shrink-0"
                    style={{ color: "var(--brand-dot)" }}
                  />
                )}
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
                  accept={AI_ACCEPT_ATTR}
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

          <div className="flex shrink-0 items-center gap-1.5">
            {messages.length > 1 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleClearChat}
                title="Start a new chat keeping your uploaded files"
                aria-label="New chat"
                className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors hover:opacity-85 disabled:opacity-40"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-secondary)",
                }}
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">New Chat</span>
              </button>
            )}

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
          getFilesForTool={getFilesForTool}
          onExecuteEditedActions={(acts, sid, kind) =>
            void handleExecuteEditedActions(acts, sid, kind)
          }
          onConfirmAction={(c) => void handleConfirmAction(c)}
          onCancelAction={handleCancelAction}
          onSubmitClarification={(item, ans) =>
            void handleSubmitClarification(item, ans)
          }
          onCancelClarification={handleCancelClarification}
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
              ref={textareaRef}
              rows={1}
              maxLength={MAX_PROMPT_CHARS}
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
              }}
              onKeyDown={onInputKeyDown}
              disabled={busy || isQuotaPaused}
              placeholder={
                isQuotaPaused
                  ? "AI paused until daily neurons reset..."
                  : pendingClarification
                    ? pendingClarification.spec.placeholder || "Answer above, or type 'cancel'..."
                    : hasImages
                      ? "Chat or edit image (convert, compress, resize, crop, blur, strip EXIF)..."
                      : "Chat, ask to summarize, or edit (remove prime pages, compress, watermark)..."
              }
              aria-label="AI assistant prompt"
              className="max-h-36 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-[var(--text-muted)]"
            />
            {prompt.length >= MAX_PROMPT_CHARS - 120 && !isQuotaPaused && (
              <span
                className="shrink-0 self-center font-mono text-[10px]"
                style={{ color: "var(--text-muted)" }}
              >
                {prompt.length}/{MAX_PROMPT_CHARS}
              </span>
            )}
            {busy ? (
              <button
                type="button"
                onClick={handleStopGenerating}
                aria-label="Stop generating"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-opacity hover:opacity-85"
                style={{
                  borderColor: "var(--border-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--text-primary)",
                }}
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!prompt.trim() || isQuotaPaused}
                aria-label="Send prompt"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all hover:opacity-90 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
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
