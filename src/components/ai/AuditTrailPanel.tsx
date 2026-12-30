"use client";

import { useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  History,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Undo2,
  X,
} from "lucide-react";

export type AuditStatus = "running" | "done" | "failed" | "reverted";

export interface AuditLogItem {
  id: string;
  timestamp: string;
  toolSlug: string;
  toolVersion?: string;
  label: string;
  targets: string[];
  status: AuditStatus;
  summary?: string;
  durationMs?: number;
  options?: Record<string, unknown>;
  appliedParams?: Record<string, unknown>;
  normalizations?: string[];
  inputArtifactIds?: string[];
  outputArtifactId?: string;
  sha256?: string;
  pagesBefore?: number;
  pagesAfter?: number;
  sizeBefore?: number;
  sizeAfter?: number;
  error?: string;
  canRevert?: boolean;
}

interface AuditTrailPanelProps {
  items: AuditLogItem[];
  desktopOpen: boolean;
  onToggleDesktop: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onToggleRevert: (id: string) => void;
  onResetAll: () => void;
  busy: boolean;
}

const STATUS_META: Record<
  AuditStatus,
  { label: string; color: string; bg: string; border: string }
> = {
  running: {
    label: "Running",
    color: "var(--status-run)",
    bg: "var(--status-run-bg)",
    border: "var(--status-run-border)",
  },
  done: {
    label: "Done",
    color: "var(--status-ok)",
    bg: "var(--status-ok-bg)",
    border: "var(--status-ok-border)",
  },
  failed: {
    label: "Failed",
    color: "var(--status-err)",
    bg: "var(--status-err-bg)",
    border: "var(--status-err-border)",
  },
  reverted: {
    label: "Reverted",
    color: "var(--text-muted)",
    bg: "var(--bg-subtle)",
    border: "var(--border-subtle)",
  },
};

function AuditList({
  items,
  onToggleRevert,
  busy,
}: {
  items: AuditLogItem[];
  onToggleRevert: (id: string) => void;
  busy: boolean;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (items.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
        <div
          className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-muted)",
          }}
        >
          <History className="h-4 w-4" />
        </div>
        <p className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
          No actions yet
        </p>
        <p
          className="mt-1 max-w-[200px] text-[11px] leading-relaxed"
          style={{ color: "var(--text-muted)" }}
        >
          Every tool call and PDF edit will appear here chronologically with
          live status and revert controls.
        </p>
      </div>
    );
  }

  return (
    <ol className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
      {items.map((item, idx) => {
        const meta = STATUS_META[item.status];
        const expanded = expandedId === item.id;
        return (
          <li
            key={item.id}
            className={`anim-fade-up rounded-xl border transition-colors ${
              item.status === "reverted" ? "opacity-65" : ""
            }`}
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <button
              type="button"
              onClick={() => setExpandedId(expanded ? null : item.id)}
              aria-expanded={expanded}
              className="flex w-full items-start gap-2.5 p-2.5 text-left"
            >
              <span
                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-semibold"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  color: "var(--text-secondary)",
                }}
              >
                {idx + 1}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`truncate text-xs font-semibold ${
                      item.status === "reverted" ? "line-through" : ""
                    }`}
                  >
                    {item.label}
                  </span>
                  <span
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wide"
                    style={{
                      color: meta.color,
                      backgroundColor: meta.bg,
                      borderColor: meta.border,
                    }}
                  >
                    {item.status === "running" && (
                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                    )}
                    {item.status === "done" && <Check className="h-2.5 w-2.5" />}
                    {item.status === "failed" && (
                      <AlertCircle className="h-2.5 w-2.5" />
                    )}
                    {meta.label}
                  </span>
                </div>

                <div
                  className="mt-1 flex items-center gap-1.5 font-mono text-[10px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  <span>{item.timestamp}</span>
                  <span>·</span>
                  <span className="truncate">{item.targets.join(", ")}</span>
                </div>
              </div>

              <span
                className="mt-0.5 shrink-0"
                style={{ color: "var(--text-muted)" }}
              >
                {expanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </span>
            </button>

            {expanded && (
              <div
                className="anim-fade-in space-y-2 border-t px-3 py-2.5 text-[11px]"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span style={{ color: "var(--text-muted)" }}>
                    {item.toolSlug}
                    {item.toolVersion ? `@${item.toolVersion}` : ""}
                  </span>
                  {item.durationMs !== undefined && item.durationMs > 0 && (
                    <span style={{ color: "var(--text-muted)" }}>
                      {item.durationMs}ms
                    </span>
                  )}
                </div>

                {item.outputArtifactId && (
                  <div
                    className="font-mono text-[10px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {item.inputArtifactIds?.join(", ") || "artifact_v0"} →{" "}
                    <strong>{item.outputArtifactId}</strong>
                  </div>
                )}

                {item.sha256 && (
                  <div
                    className="truncate font-mono text-[10px]"
                    title={item.sha256}
                    style={{ color: "var(--text-muted)" }}
                  >
                    SHA-256: {item.sha256.slice(0, 16)}…
                  </div>
                )}

                {item.summary && (
                  <p style={{ color: "var(--text-secondary)" }}>
                    {item.summary}
                  </p>
                )}

                {item.normalizations && item.normalizations.length > 0 && (
                  <div
                    className="rounded-lg border px-2 py-1.5 text-[10px]"
                    style={{
                      backgroundColor: "var(--status-run-bg)",
                      borderColor: "var(--status-run-border)",
                      color: "var(--status-run)",
                    }}
                  >
                    <strong>Normalized:</strong> {item.normalizations.join("; ")}
                  </div>
                )}

                {item.error && (
                  <p style={{ color: "var(--status-err)" }}>{item.error}</p>
                )}

                {(item.appliedParams ?? item.options) &&
                  Object.keys(item.appliedParams ?? item.options ?? {}).length > 0 && (
                    <pre
                      className="overflow-x-auto rounded-lg border px-2 py-1.5 font-mono text-[10px]"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {JSON.stringify(item.appliedParams ?? item.options, null, 2)}
                    </pre>
                  )}

                {item.canRevert && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onToggleRevert(item.id)}
                    className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors hover:opacity-80 disabled:opacity-50"
                    style={{
                      borderColor: "var(--border-strong)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {item.status === "reverted" ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Re-apply step</span>
                      </>
                    ) : (
                      <>
                        <Undo2 className="h-3 w-3" />
                        <span>Revert step</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function AuditTrailPanel({
  items,
  desktopOpen,
  onToggleDesktop,
  mobileOpen,
  onCloseMobile,
  onToggleRevert,
  onResetAll,
  busy,
}: AuditTrailPanelProps) {
  const hasRevertable = items.some((i) => i.canRevert);

  return (
    <>
      {/* Desktop collapsible side panel */}
      <aside
        aria-label="Audit trail"
        className={`hidden h-full shrink-0 flex-col border-l transition-[width] duration-250 lg:flex ${
          desktopOpen ? "w-[360px]" : "w-[48px]"
        }`}
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          transitionTimingFunction: "var(--ease-out-expo)",
        }}
      >
        {desktopOpen ? (
          <>
            <div
              className="flex h-11 shrink-0 items-center justify-between border-b px-3.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2">
                <History
                  className="h-3.5 w-3.5"
                  style={{ color: "var(--text-secondary)" }}
                />
                <span className="text-xs font-semibold tracking-tight">
                  Audit Trail
                </span>
                <span
                  className="rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    color: "var(--text-secondary)",
                  }}
                >
                  {items.length}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {hasRevertable && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onResetAll}
                    title="Reset document to original v0"
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onToggleDesktop}
                  aria-label="Collapse audit trail"
                  className="rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                  style={{ color: "var(--text-muted)" }}
                >
                  <PanelRightClose className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <AuditList
              items={items}
              onToggleRevert={onToggleRevert}
              busy={busy}
            />
          </>
        ) : (
          <div className="flex h-full flex-col items-center py-3">
            <button
              type="button"
              onClick={onToggleDesktop}
              aria-label="Expand audit trail"
              title="Expand Audit Trail"
              className="flex flex-col items-center gap-2 rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{ color: "var(--text-secondary)" }}
            >
              <PanelRightOpen className="h-4 w-4" />
              <span
                className="rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                style={{
                  backgroundColor:
                    items.length > 0 ? "var(--brand-soft)" : "var(--bg-subtle)",
                  color:
                    items.length > 0
                      ? "var(--brand-dot)"
                      : "var(--text-secondary)",
                }}
              >
                {items.length}
              </span>
            </button>
          </div>
        )}
      </aside>

      {/* Mobile / Tablet slide-over drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Audit trail"
        >
          <button
            type="button"
            aria-label="Close audit trail overlay"
            onClick={onCloseMobile}
            className="anim-fade-in fixed inset-0 bg-black/40 backdrop-blur-[2px]"
          />

          <div
            className="anim-slide-right relative flex h-full w-full max-w-[340px] flex-col border-l shadow-xl"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div
              className="flex h-12 shrink-0 items-center justify-between border-b px-4"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2">
                <History className="h-4 w-4" />
                <span className="text-sm font-semibold">Audit Trail</span>
                <span
                  className="rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    color: "var(--text-secondary)",
                  }}
                >
                  {items.length}
                </span>
              </div>
              <div className="flex items-center gap-1">
                {hasRevertable && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onResetAll}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCloseMobile}
                  aria-label="Close audit trail"
                  className="rounded-lg p-1.5"
                  style={{ color: "var(--text-muted)" }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <AuditList
              items={items}
              onToggleRevert={onToggleRevert}
              busy={busy}
            />
          </div>
        </div>
      )}
    </>
  );
}
