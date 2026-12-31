"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { saveHandoffFiles } from "@/lib/cache/handoff-store";
import type { ClarificationSpec } from "@/lib/ai/orchestrator";
import { formatBytes } from "@/lib/file-validation";
import { getToolBySlug } from "@/lib/tools/registry";
import type { DropzoneFileItem } from "../ui/FileDropzone";
import {
  ChatToolEditorCard,
  type EditablePlannedAction,
} from "./ChatToolEditorCard";

export interface ChatAttachment {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount?: number;
  summary: string;
  downloadUrl: string;
  durationMs?: number;
  artifactId?: string;
  sha256?: string;
}

export interface PendingConfirmation {
  id: string;
  reason: string;
  prompt: string;
  actions: Array<{
    id: string;
    toolSlug: string;
    label: string;
    options: Record<string, unknown>;
  }>;
  resolved?: "confirmed" | "cancelled";
}

export interface PendingClarification {
  id: string;
  spec: ClarificationSpec;
  resolved?: "answered" | "cancelled";
  answerDisplay?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  source?: string;
  isError?: boolean;
  retryPrompt?: string;
  followUps?: string[];
  attachments?: ChatAttachment[];
  confirmation?: PendingConfirmation;
  clarification?: PendingClarification;
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      return (
        <code
          key={i}
          className="rounded px-1 py-0.5 font-mono text-[12px]"
          style={{
            backgroundColor: "var(--bg-subtle)",
            color: "var(--text-primary)",
          }}
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{tok}</span>;
  });
}

function RichMessageText({ content }: { content: string }) {
  const lines = content.split("\n");
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let orderedItems: string[] = [];

  const flushLists = (keyPrefix: string) => {
    if (listItems.length > 0) {
      blocks.push(
        <ul key={`${keyPrefix}-ul`} className="my-1 list-disc space-y-0.5 pl-5">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>
      );
      listItems = [];
    }
    if (orderedItems.length > 0) {
      blocks.push(
        <ol key={`${keyPrefix}-ol`} className="my-1 list-decimal space-y-0.5 pl-5">
          {orderedItems.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ol>
      );
      orderedItems = [];
    }
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    const bulletMatch = trimmed.match(/^(?:[-*•])\s+(.+)$/);
    const orderedMatch = trimmed.match(/^\d+\.\s+(.+)$/);

    if (bulletMatch) {
      if (orderedItems.length > 0) flushLists(`pre-${idx}`);
      listItems.push(bulletMatch[1]);
      return;
    }
    if (orderedMatch) {
      if (listItems.length > 0) flushLists(`pre-${idx}`);
      orderedItems.push(orderedMatch[1]);
      return;
    }

    flushLists(`ln-${idx}`);
    if (!trimmed) {
      blocks.push(<div key={`sp-${idx}`} className="h-1.5" />);
      return;
    }
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInlineMarkdown(rawLine)}
      </p>
    );
  });
  flushLists("end");

  return <div className="space-y-0.5 break-words">{blocks}</div>;
}

function CopyReplyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard blocked
    }
  };
  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label="Copy response"
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px] transition-colors hover:bg-black/5 dark:hover:bg-white/10"
      style={{ color: "var(--text-muted)" }}
    >
      {copied ? (
        <>
          <Check className="h-3 w-3" style={{ color: "var(--status-ok)" }} />
          <span>Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" />
          <span>Copy</span>
        </>
      )}
    </button>
  );
}

interface ChatMessageListProps {
  messages: ChatMessage[];
  thinking: boolean;
  thinkingLabel?: string;
  suggestions: string[];
  onPickSuggestion: (prompt: string) => void;
  getFilesForTool?: (toolSlug: string) => DropzoneFileItem[];
  onExecuteEditedActions?: (
    actions: EditablePlannedAction[],
    sourceId: string,
    kind: "clarification" | "confirmation"
  ) => void;
  onConfirmAction?: (confirmation: PendingConfirmation) => void;
  onCancelAction?: (confirmation: PendingConfirmation) => void;
  onSubmitClarification?: (clarification: PendingClarification, answer: string) => void;
  onCancelClarification?: (clarification: PendingClarification) => void;
}

function ClarificationCard({
  item,
  busy,
  onSubmit,
  onCancel,
}: {
  item: PendingClarification;
  busy: boolean;
  onSubmit: (item: PendingClarification, answer: string) => void;
  onCancel: (item: PendingClarification) => void;
}) {
  const [value, setValue] = useState("");
  const { spec } = item;

  if (item.resolved === "answered") {
    return (
      <div
        className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[10px]"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-muted)",
        }}
      >
        <CheckCircle2 className="h-3 w-3" style={{ color: "var(--status-ok)" }} />
        <span>Answered: {item.answerDisplay ?? "submitted"}</span>
      </div>
    );
  }

  if (item.resolved === "cancelled") {
    return (
      <span
        className="inline-block font-mono text-[10px]"
        style={{ color: "var(--text-muted)" }}
      >
        Cancelled
      </span>
    );
  }

  return (
    <div
      className="space-y-2.5 rounded-xl border p-3 text-xs"
      style={{
        backgroundColor: "var(--bg-elevated)",
        borderColor: "var(--border-strong)",
      }}
    >
      {spec.toolSlug && (
        <span
          className="inline-block rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium"
          style={{
            backgroundColor: "var(--bg-subtle)",
            color: "var(--text-secondary)",
          }}
        >
          {spec.toolSlug}
          {spec.missingParam ? ` · missing "${spec.missingParam}"` : ""}
        </span>
      )}

      {spec.choices && spec.choices.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {spec.choices.map((choice) => (
            <button
              key={choice.value}
              type="button"
              disabled={busy}
              onClick={() => onSubmit(item, choice.value)}
              className="rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors hover:border-[var(--text-primary)] disabled:opacity-40"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            >
              {choice.label}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = value.trim();
          if (!trimmed || busy) return;
          onSubmit(item, trimmed);
          setValue("");
        }}
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        <input
          type={spec.inputType === "password" ? "password" : spec.inputType === "number" ? "number" : "text"}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={busy}
          placeholder={spec.placeholder || "Type your answer..."}
          aria-label={spec.question}
          className="min-w-0 flex-1 rounded-lg border px-3 py-1.5 text-xs outline-none focus:border-[var(--text-primary)]"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-strong)",
            color: "var(--text-primary)",
          }}
        />
        <div className="flex items-center gap-1.5">
          <button
            type="submit"
            disabled={!value.trim() || busy}
            className="rounded-lg px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-40"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
          >
            {spec.submitLabel || "Submit"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onCancel(item)}
            className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{
              borderColor: "var(--border-strong)",
              color: "var(--text-secondary)",
            }}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

export function ChatMessageList({
  messages,
  thinking,
  thinkingLabel,
  suggestions,
  onPickSuggestion,
  getFilesForTool,
  onExecuteEditedActions,
  onConfirmAction,
  onCancelAction,
  onSubmitClarification,
  onCancelClarification,
}: ChatMessageListProps) {
  const router = useRouter();
  const endRef = useRef<HTMLDivElement>(null);

  const handleOpenInManual = async (att: ChatAttachment) => {
    const destSlug = att.mimeType.startsWith("image/")
      ? "image-converter"
      : "organize-pdf";
    try {
      const res = await fetch(att.downloadUrl);
      const buf = await res.arrayBuffer();
      const id = await saveHandoffFiles([
        {
          name: att.fileName,
          mimeType: att.mimeType,
          bytes: new Uint8Array(buf),
        },
      ]);
      router.push(`/tools/${destSlug}?chain=${encodeURIComponent(id)}`);
    } catch {
      router.push(`/tools/${destSlug}`);
    }
  };

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, thinking]);

  const hasActivePending = messages.some(
    (m) =>
      (m.clarification && !m.clarification.resolved) ||
      (m.confirmation && !m.confirmation.resolved)
  );
  const lastAssistantMsg = [...messages]
    .reverse()
    .find((m) => m.role === "assistant");

  return (
    <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-4">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`anim-fade-up flex ${
              msg.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            {msg.role === "user" ? (
              <div
                className="max-w-[85%] rounded-2xl rounded-br-md px-4 py-2.5 text-sm leading-relaxed shadow-xs"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                <p className="whitespace-pre-wrap break-words">{msg.content}</p>
              </div>
            ) : (
              <div
                className="max-w-[92%] space-y-3 rounded-2xl rounded-bl-md border px-4 py-3 text-sm leading-relaxed"
                style={{
                  backgroundColor: msg.isError
                    ? "var(--status-err-bg)"
                    : "var(--bg-surface)",
                  borderColor: msg.isError
                    ? "var(--status-err-border)"
                    : "var(--border-subtle)",
                  color: msg.isError ? "var(--status-err)" : "var(--text-primary)",
                }}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
                    style={{
                      backgroundColor: msg.isError
                        ? "transparent"
                        : "var(--brand-soft)",
                      color: msg.isError
                        ? "var(--status-err)"
                        : "var(--brand-dot)",
                    }}
                  >
                    {msg.isError ? (
                      <AlertCircle className="h-3.5 w-3.5" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <RichMessageText content={msg.content} />
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {msg.source && (
                        <span
                          className="font-mono text-[10px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {msg.source} · {msg.timestamp}
                        </span>
                      )}
                      {!msg.isError && <CopyReplyButton text={msg.content} />}
                      {msg.isError && msg.retryPrompt && (
                        <button
                          type="button"
                          disabled={thinking}
                          onClick={() => onPickSuggestion(msg.retryPrompt!)}
                          className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold transition-opacity hover:opacity-85 disabled:opacity-40"
                          style={{
                            borderColor: "var(--status-err-border)",
                            color: "var(--status-err)",
                          }}
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {msg.clarification &&
                  (!msg.clarification.resolved &&
                  msg.clarification.spec.toolSlug &&
                  getToolBySlug(msg.clarification.spec.toolSlug) &&
                  getFilesForTool &&
                  onExecuteEditedActions ? (
                    <ChatToolEditorCard
                      mode="clarification"
                      hintText={msg.clarification.spec.question}
                      missingParam={msg.clarification.spec.missingParam}
                      initialActions={[
                        {
                          id: msg.clarification.id,
                          toolSlug: msg.clarification.spec.toolSlug,
                          label: msg.clarification.spec.toolSlug,
                          options: {},
                        },
                      ]}
                      getFilesForTool={getFilesForTool}
                      busy={thinking}
                      onExecute={(edited) =>
                        onExecuteEditedActions(
                          edited,
                          msg.clarification!.id,
                          "clarification"
                        )
                      }
                      onCancel={() => onCancelClarification?.(msg.clarification!)}
                    />
                  ) : (
                    <ClarificationCard
                      item={msg.clarification}
                      busy={thinking}
                      onSubmit={(item, ans) => onSubmitClarification?.(item, ans)}
                      onCancel={(item) => onCancelClarification?.(item)}
                    />
                  ))}

                {msg.confirmation &&
                  (msg.confirmation.resolved ? (
                    <div
                      className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[10px]"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-muted)",
                      }}
                    >
                      {msg.confirmation.resolved === "confirmed" ? (
                        <>
                          <CheckCircle2
                            className="h-3 w-3"
                            style={{ color: "var(--status-ok)" }}
                          />
                          <span>Confirmed & executed</span>
                        </>
                      ) : (
                        <span>Cancelled</span>
                      )}
                    </div>
                  ) : getFilesForTool && onExecuteEditedActions ? (
                    <ChatToolEditorCard
                      mode="confirmation"
                      hintText={msg.confirmation.reason}
                      initialActions={msg.confirmation.actions}
                      getFilesForTool={getFilesForTool}
                      busy={thinking}
                      onExecute={(edited) =>
                        onExecuteEditedActions(
                          edited,
                          msg.confirmation!.id,
                          "confirmation"
                        )
                      }
                      onCancel={() => onCancelAction?.(msg.confirmation!)}
                    />
                  ) : (
                    <div
                      className="space-y-2.5 rounded-xl border p-3 text-xs"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--status-run-border)",
                      }}
                    >
                      <p style={{ color: "var(--text-primary)" }}>
                        {msg.confirmation.reason}
                      </p>
                      <pre
                        className="overflow-x-auto rounded-lg border px-2 py-1.5 font-mono text-[10px]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {JSON.stringify(
                          msg.confirmation.actions.map((a) => ({
                            tool: a.toolSlug,
                            options: a.options,
                          })),
                          null,
                          2
                        )}
                      </pre>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={thinking}
                          onClick={() => onConfirmAction?.(msg.confirmation!)}
                          className="rounded-lg px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-40"
                          style={{
                            backgroundColor: "var(--accent)",
                            color: "var(--accent-fg)",
                          }}
                        >
                          Confirm & Execute
                        </button>
                        <button
                          type="button"
                          disabled={thinking}
                          onClick={() => onCancelAction?.(msg.confirmation!)}
                          className="rounded-lg border px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-80 disabled:opacity-40"
                          style={{
                            borderColor: "var(--border-strong)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ))}

                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {msg.attachments.map((att, i) => (
                      <div
                        key={`${msg.id}-att-${i}`}
                        className="anim-scale-in flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--border-subtle)",
                        }}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {att.mimeType.startsWith("image/") ? (
                            <img
                              src={att.downloadUrl}
                              alt={att.fileName}
                              className="h-11 w-11 shrink-0 rounded-lg border object-cover"
                              style={{ borderColor: "var(--border-subtle)" }}
                            />
                          ) : (
                            <span
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
                              style={{
                                backgroundColor: "var(--status-ok-bg)",
                                borderColor: "var(--status-ok-border)",
                                color: "var(--status-ok)",
                              }}
                            >
                              {att.mimeType.startsWith("image/") ? (
                                <ImageIcon className="h-4 w-4" />
                              ) : (
                                <FileText className="h-4 w-4" />
                              )}
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-semibold">
                                {att.fileName}
                              </span>
                              <CheckCircle2
                                className="h-3.5 w-3.5 shrink-0"
                                style={{ color: "var(--status-ok)" }}
                              />
                            </div>
                            <p
                              className="truncate font-mono text-[10px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {att.artifactId ? `${att.artifactId} · ` : ""}
                              {formatBytes(att.sizeBytes)}
                              {att.pageCount ? ` · ${att.pageCount}p` : ""}
                              {att.sha256 ? ` · sha256:${att.sha256.slice(0, 10)}` : ""}
                              {att.durationMs !== undefined
                                ? ` · ${att.durationMs}ms`
                                : ""}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {(att.mimeType === "application/pdf" ||
                            att.mimeType.startsWith("image/")) && (
                            <button
                              type="button"
                              onClick={() => void handleOpenInManual(att)}
                              className="inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors hover:opacity-90"
                              style={{
                                borderColor: "var(--border-strong)",
                                backgroundColor: "var(--bg-surface)",
                                color: "var(--text-primary)",
                              }}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>Open in Manual</span>
                            </button>
                          )}
                          <a
                            href={att.downloadUrl}
                            download={att.fileName}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-transform hover:opacity-90 active:scale-[0.98]"
                            style={{
                              backgroundColor: "var(--accent)",
                              color: "var(--accent-fg)",
                            }}
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>
                              {att.mimeType.startsWith("image/")
                                ? "Download Image"
                                : att.mimeType === "application/pdf"
                                  ? "Download PDF"
                                  : "Download File"}
                            </span>
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {thinking && (
          <div className="anim-fade-in flex justify-start">
            <div
              className="inline-flex items-center gap-2.5 rounded-2xl rounded-bl-md border px-4 py-2.5 text-xs"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
              }}
            >
              <span className="flex items-center gap-1">
                <span
                  className="typing-dot h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: "var(--brand-dot)" }}
                />
                <span
                  className="typing-dot h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: "var(--brand-dot)" }}
                />
                <span
                  className="typing-dot h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: "var(--brand-dot)" }}
                />
              </span>
              <span>{thinkingLabel || "Planning steps..."}</span>
            </div>
          </div>
        )}

        {!thinking &&
          !hasActivePending &&
          (messages.length <= 1
            ? suggestions
            : lastAssistantMsg?.followUps ?? []
          ).length > 0 && (
            <div className="anim-fade-up flex flex-wrap gap-1.5 pt-2">
              {(messages.length <= 1
                ? suggestions
                : lastAssistantMsg?.followUps ?? []
              ).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onPickSuggestion(s)}
                  className="rounded-full border px-3 py-1.5 text-xs font-medium transition-all hover:-translate-y-0.5 hover:border-[var(--text-primary)] active:translate-y-0"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-secondary)",
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          )}

        <div ref={endRef} />
      </div>
    </div>
  );
}
