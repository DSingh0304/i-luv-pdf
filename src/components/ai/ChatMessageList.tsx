"use client";

import { useEffect, useRef } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Sparkles,
} from "lucide-react";
import { formatBytes } from "@/lib/file-validation";

export interface ChatAttachment {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount?: number;
  summary: string;
  downloadUrl: string;
  durationMs?: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  source?: string;
  isError?: boolean;
  attachments?: ChatAttachment[];
}

interface ChatMessageListProps {
  messages: ChatMessage[];
  thinking: boolean;
  thinkingLabel?: string;
  suggestions: string[];
  onPickSuggestion: (prompt: string) => void;
}

export function ChatMessageList({
  messages,
  thinking,
  thinkingLabel,
  suggestions,
  onPickSuggestion,
}: ChatMessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, thinking]);

  return (
    <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8">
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
                className="max-w-[85%] rounded-2xl rounded-br-md px-4 py-2.5 text-sm leading-relaxed"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                <p className="whitespace-pre-wrap">{msg.content}</p>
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
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                    {msg.source && (
                      <span
                        className="inline-block font-mono text-[10px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        via {msg.source} · {msg.timestamp}
                      </span>
                    )}
                  </div>
                </div>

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
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
                            style={{
                              backgroundColor: "var(--status-ok-bg)",
                              borderColor: "var(--status-ok-border)",
                              color: "var(--status-ok)",
                            }}
                          >
                            <FileText className="h-4 w-4" />
                          </span>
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
                              {formatBytes(att.sizeBytes)}
                              {att.pageCount ? ` · ${att.pageCount}p` : ""}
                              {att.durationMs !== undefined
                                ? ` · ${att.durationMs}ms`
                                : ""}
                            </p>
                          </div>
                        </div>

                        <a
                          href={att.downloadUrl}
                          download={att.fileName}
                          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-transform hover:opacity-90 active:scale-[0.98]"
                          style={{
                            backgroundColor: "var(--accent)",
                            color: "var(--accent-fg)",
                          }}
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download PDF</span>
                        </a>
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

        {messages.length <= 1 && !thinking && suggestions.length > 0 && (
          <div className="anim-fade-up flex flex-wrap gap-1.5 pt-2">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onPickSuggestion(s)}
                className="rounded-full border px-3 py-1.5 text-xs transition-all hover:-translate-y-0.5 active:translate-y-0"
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
