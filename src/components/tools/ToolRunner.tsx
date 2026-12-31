"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  Loader2,
  RotateCcw,
  Sparkles,
  Zap,
} from "lucide-react";
import { loadHandoffFiles, saveHandoffFiles } from "@/lib/cache/handoff-store";
import { createDownloadUrl, formatBytes } from "@/lib/file-validation";
import { processTool } from "@/lib/pdf/processors";
import { TOOL_CATALOG } from "@/lib/tools/registry";
import type {
  InputFilePayload,
  PdfProcessOutput,
  PdfToolDefinition,
} from "@/lib/tools/types";
import { VisualToolEditor } from "../manual/visual/VisualToolEditor";
import { AdSlot } from "../ui/AdSlot";
import { FileDropzone, type DropzoneFileItem } from "../ui/FileDropzone";
import { PrivacyBadge } from "../ui/PrivacyBadge";
import { SupportBmcCard } from "../ui/SupportBmcCard";
import { ToolCard } from "../ui/ToolCard";

function buildDefaultOptions(tool: PdfToolDefinition): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  for (const field of tool.optionFields) {
    obj[field.key] = field.defaultValue;
  }
  return obj;
}

const CHAIN_TARGETS = [
  { slug: "compress-pdf", label: "Compress PDF" },
  { slug: "add-page-numbers", label: "Add Page Numbers" },
  { slug: "add-watermark", label: "Add Watermark" },
  { slug: "protect-pdf", label: "Protect PDF" },
  { slug: "redact-pdf", label: "Redact PDF" },
];

const IMAGE_CHAIN_TARGETS = [
  { slug: "compress-image", label: "Compress Image" },
  { slug: "resize-image", label: "Resize Image" },
  { slug: "crop-image", label: "Crop Image" },
  { slug: "image-converter", label: "Convert Format" },
  { slug: "watermark-image", label: "Watermark" },
  { slug: "jpg-to-pdf", label: "Image to PDF" },
];

export function ToolRunner({ tool }: { tool: PdfToolDefinition }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const chainId = searchParams.get("chain");

  const [files, setFiles] = useState<DropzoneFileItem[]>([]);
  const [options, setOptions] = useState<Record<string, unknown>>(() =>
    buildDefaultOptions(tool)
  );
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ percent: 0, stage: "" });
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PdfProcessOutput | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const cancelledRef = useRef(false);

  // Load preloaded files from / or chained tool via IndexedDB handoff
  useEffect(() => {
    if (!chainId) return;
    let active = true;
    loadHandoffFiles(chainId).then((loaded) => {
      if (!active || !loaded || loaded.length === 0) return;
      const items: DropzoneFileItem[] = loaded.map((p, i) => {
        const copy = new Uint8Array(p.bytes.byteLength);
        copy.set(p.bytes);
        return {
          id: `preload_${i}_${p.name}`,
          file: new File([copy.buffer], p.name, { type: p.mimeType }),
        };
      });
      setFiles(items);
    });
    return () => {
      active = false;
    };
  }, [chainId]);

  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  const totalSize = useMemo(
    () => files.reduce((acc, item) => acc + item.file.size, 0),
    [files]
  );

  const relatedTools = useMemo(
    () =>
      TOOL_CATALOG.filter(
        (t) => t.category === tool.category && t.slug !== tool.slug
      ).slice(0, 3),
    [tool.category, tool.slug]
  );

  const allowZeroFiles = tool.slug === "html-to-pdf";
  const canRun =
    !running &&
    (allowZeroFiles || files.length >= (tool.minFiles ?? 1));

  const handleReset = () => {
    setFiles([]);
    setOptions(buildDefaultOptions(tool));
    setError(null);
    setResult(null);
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }
  };

  const handleRun = async () => {
    setError(null);
    setResult(null);
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }
    cancelledRef.current = false;

    if (!allowZeroFiles && files.length === 0) {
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
          name: f.file.name,
          mimeType: f.file.type || "application/pdf",
          bytes: new Uint8Array(await f.file.arrayBuffer()),
        }))
      );
      const output = await processTool(tool.slug, payloads, options, (p) => {
        if (!cancelledRef.current) setProgress(p);
      });
      if (cancelledRef.current) return;
      const url = createDownloadUrl(output.bytes, output.mimeType);
      setDownloadUrl(url);
      setResult(output);
    } catch (err) {
      if (!cancelledRef.current) {
        setError(
          err instanceof Error ? err.message : "Processing failed."
        );
      }
    } finally {
      setRunning(false);
    }
  };

  const handleChainTo = async (targetPath: string) => {
    if (!result) return;
    const id = await saveHandoffFiles([
      {
        name: result.fileName,
        mimeType: result.mimeType,
        bytes: result.bytes,
      },
    ]);
    router.push(`${targetPath}?chain=${encodeURIComponent(id)}`);
  };

  return (
    <div className="space-y-8">
      {/* Main 2fr / 1fr Workspace */}
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-6">
          <FileDropzone
            accept={tool.acceptAttr}
            multiple={tool.multiple}
            title={
              tool.category === "image"
                ? "Drop image files here"
                : "Drop PDF files here"
            }
            files={files}
            onAddFiles={(incoming) => {
              const items: DropzoneFileItem[] = incoming.map((f) => ({
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
                file: f,
                meta: formatBytes(f.size),
              }));
              setFiles((prev) => (tool.multiple ? [...prev, ...items] : items));
              setResult(null);
              setError(null);
            }}
            onRemoveFile={(id) => {
              setFiles((prev) => prev.filter((item) => item.id !== id));
              setResult(null);
            }}
            onError={setError}
            minHeightClass="min-h-[260px]"
          />

          <div className="rounded-2xl border border-line-1 bg-surface p-4 sm:p-5">
            <VisualToolEditor
              tool={tool}
              files={files}
              onFilesChange={setFiles}
              options={options}
              onOptionsChange={setOptions}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-err/30 bg-err/10 p-4 text-sm text-err"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result && downloadUrl && (
            <div className="anim-scale-in space-y-5">
              <div className="flex flex-col gap-4 rounded-2xl border border-ok/35 bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ok" />
                  <div>
                    <h2 className="text-sm font-bold text-ink-1">
                      {result.summary}
                    </h2>
                    <p className="mt-0.5 font-mono text-xs text-ink-3">
                      {result.fileName} · {formatBytes(result.bytes.length)} ·{" "}
                      {result.fromCache
                        ? "Instant Cache Hit"
                        : `${result.durationMs ?? 0}ms`}
                    </p>
                  </div>
                </div>

                <a
                  href={downloadUrl}
                  download={result.fileName}
                  className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-xl bg-ok px-5 py-2.5 text-xs font-bold text-white transition-opacity hover:opacity-90"
                >
                  <Download className="h-4 w-4" />
                  <span>Download</span>
                </a>
              </div>

              {/* Image Output Preview */}
              {result.mimeType.startsWith("image/") && (
                <div className="flex justify-center rounded-2xl border border-line-1 bg-surface p-4">
                  <img
                    src={downloadUrl}
                    alt={result.fileName}
                    className="max-h-[300px] w-auto rounded-lg object-contain"
                  />
                </div>
              )}

              {/* Chain with another tool or Open in AI */}
              {(result.mimeType === "application/pdf" ||
                result.mimeType.startsWith("image/")) && (
                <div className="rounded-2xl border border-line-1 bg-surface p-4">
                  <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-ink-3">
                    Chain Output Without Re-Uploading
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(result.mimeType === "application/pdf"
                      ? CHAIN_TARGETS
                      : IMAGE_CHAIN_TARGETS
                    )
                      .filter((c) => c.slug !== tool.slug)
                      .map((c) => (
                        <button
                          key={c.slug}
                          type="button"
                          onClick={() => void handleChainTo(`/tools/${c.slug}`)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-line-1 bg-subtle px-3 py-1.5 text-xs font-semibold text-ink-1 hover:border-line-2"
                        >
                          <span>{c.label}</span>
                          <ArrowRight className="h-3 w-3 text-ink-3" />
                        </button>
                      ))}
                    {(result.mimeType === "application/pdf" ||
                      result.mimeType.startsWith("image/")) && (
                      <button
                        type="button"
                        onClick={() => void handleChainTo("/ai")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-brand/30 bg-brand-wash px-3 py-1.5 text-xs font-semibold text-brand"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Open in AI Assistant</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              <SupportBmcCard processingMs={result.durationMs} />
            </div>
          )}
        </div>

        {/* Right sticky info + Ad rail */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-line-1 bg-surface p-5 lg:sticky lg:top-20">
            <h2 className="text-sm font-bold text-ink-1">How {tool.name} Works</h2>
            <ol className="mt-3 list-inside list-decimal space-y-2 text-xs leading-relaxed text-ink-2">
              {tool.howItWorks.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
            <div className="mt-5 flex justify-center">
              <AdSlot slotId={`tool-${tool.slug}-rail`} variant="rail" />
            </div>
          </div>
        </div>
      </div>

      {/* StickyActionBar */}
      <div className="sticky bottom-3 z-30 rounded-2xl border border-line-1 bg-surface/95 p-3 shadow-lg backdrop-blur-md sm:px-5">
        {running && (
          <div className="mb-2.5 space-y-1">
            <div className="flex items-center justify-between text-xs font-medium text-ink-2">
              <span>{progress.stage || `Running ${tool.name}...`}</span>
              <span className="font-mono">{progress.percent}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
              <div
                className="h-full bg-brand transition-all"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3 text-xs text-ink-2">
            <span className="font-mono font-semibold text-ink-1">
              {files.length} file{files.length === 1 ? "" : "s"} ·{" "}
              {formatBytes(totalSize)}
            </span>
            <PrivacyBadge mode={tool.mode} />
          </div>

          <div className="flex items-center gap-2">
            {running ? (
              <button
                type="button"
                onClick={() => {
                  cancelledRef.current = true;
                  setRunning(false);
                }}
                className="min-h-[40px] rounded-xl border border-line-2 px-4 py-2 text-xs font-semibold text-ink-2 hover:bg-subtle"
              >
                Cancel
              </button>
            ) : (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line-2 px-4 py-2 text-xs font-semibold text-ink-2 hover:bg-subtle"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            )}

            <button
              type="button"
              disabled={!canRun}
              onClick={() => void handleRun()}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2 text-xs font-bold text-brand-ink transition-opacity hover:opacity-90 disabled:opacity-45 sm:flex-initial"
            >
              {running ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
              <span>{running ? "Processing..." : `Run ${tool.name}`}</span>
            </button>
          </div>
        </div>
      </div>

      {/* In-feed AdSlot */}
      <AdSlot slotId={`tool-${tool.slug}-infeed`} variant="in-feed" />

      {/* Tool FAQ */}
      {tool.faq.length > 0 && (
        <section className="rounded-2xl border border-line-1 bg-surface p-5">
          <h2 className="mb-3 text-base font-bold text-ink-1">
            Frequently Asked Questions
          </h2>
          <div className="divide-y divide-line-1">
            {tool.faq.map((item, idx) => (
              <details key={idx} className="py-3">
                <summary className="text-sm font-semibold text-ink-1">
                  {item.q}
                </summary>
                <p className="mt-2 text-xs leading-relaxed text-ink-2">{item.a}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      {/* Related Tools */}
      {relatedTools.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-base font-bold text-ink-1">Related Tools</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {relatedTools.map((rel) => (
              <ToolCard key={rel.slug} tool={rel} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
