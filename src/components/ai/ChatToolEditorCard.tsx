"use client";

import { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, Sparkles, X } from "lucide-react";
import { buildEditorSeedOptions } from "@/lib/ai/editor-handoff";
import { getToolBySlug } from "@/lib/tools/registry";
import { VisualToolEditor } from "../manual/visual/VisualToolEditor";
import type { DropzoneFileItem } from "../ui/FileDropzone";

export interface EditablePlannedAction {
  id: string;
  toolSlug: string;
  label: string;
  options: Record<string, unknown>;
}

interface ChatToolEditorCardProps {
  mode: "clarification" | "confirmation";
  hintText: string;
  missingParam?: string;
  initialActions: EditablePlannedAction[];
  getFilesForTool: (toolSlug: string) => DropzoneFileItem[];
  busy: boolean;
  onExecute: (editedActions: EditablePlannedAction[]) => void;
  onCancel: () => void;
}

export function ChatToolEditorCard({
  mode,
  hintText,
  missingParam,
  initialActions,
  getFilesForTool,
  busy,
  onExecute,
  onCancel,
}: ChatToolEditorCardProps) {
  const [actions, setActions] = useState<EditablePlannedAction[]>(() =>
    initialActions.map((a, idx) => {
      const tool = getToolBySlug(a.toolSlug);
      if (!tool) return a;
      return {
        ...a,
        options: buildEditorSeedOptions(
          tool,
          a.options,
          idx === 0 ? missingParam : undefined
        ),
      };
    })
  );
  const [activeIdx, setActiveIdx] = useState(0);
  const [expanded, setExpanded] = useState(false);

  const currentAction = actions[activeIdx] ?? actions[0];
  const currentTool = currentAction ? getToolBySlug(currentAction.toolSlug) : undefined;
  const activeToolSlug = currentAction?.toolSlug ?? "";
  const activeActionId = currentAction?.id ?? "";
  const getFilesRef = useRef(getFilesForTool);
  getFilesRef.current = getFilesForTool;

  const [files, setFiles] = useState<DropzoneFileItem[]>(() =>
    activeToolSlug ? getFilesRef.current(activeToolSlug) : []
  );

  // Only regenerate File snapshots when switching action/tool tab — NEVER on
  // option edits, otherwise studios wipe user selections & re-render PDFs!
  useEffect(() => {
    if (!activeToolSlug) return;
    setFiles(getFilesRef.current(activeToolSlug));
  }, [activeActionId, activeToolSlug]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  if (!currentAction || !currentTool) {
    return null;
  }

  const missingRequiredValue = actions.some((a) => {
    if (a.toolSlug === "protect-pdf") {
      return !String(a.options.password ?? "").trim();
    }
    if (a.toolSlug === "add-watermark" || a.toolSlug === "watermark-image") {
      return !String(a.options.text ?? "").trim() && !a.options.imageDataUrl;
    }
    if (a.toolSlug === "remove-pages" || a.toolSlug === "extract-pages") {
      return !String(a.options.pages ?? "").trim();
    }
    if (a.toolSlug === "split-pdf" && a.options.mode === "ranges") {
      return !String(a.options.ranges ?? "").trim();
    }
    if (a.toolSlug === "sign-pdf") {
      return !String(a.options.signerName ?? "").trim();
    }
    if (missingParam && a.id === actions[0].id) {
      const val = a.options[missingParam];
      if (Array.isArray(val)) return val.length === 0;
      return !String(val ?? "").trim();
    }
    return false;
  });

  const updateCurrentOptions = (nextOptions: Record<string, unknown>) => {
    setActions((prev) =>
      prev.map((a, i) => (i === activeIdx ? { ...a, options: nextOptions } : a))
    );
  };

  const editorBody = (
    <div className="space-y-3">
      {/* Header bar with hint, step tabs, and fullscreen toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold"
            style={{
              backgroundColor: "var(--brand-soft)",
              color: "var(--brand-dot)",
            }}
          >
            <Sparkles className="h-3 w-3" />
            <span>{currentTool.name}</span>
          </span>
          {missingParam && (
            <span
              className="rounded-md border px-2 py-0.5 font-mono text-[10px]"
              style={{
                backgroundColor: "var(--status-warn-bg)",
                borderColor: "var(--status-warn-border)",
                color: "var(--status-warn)",
              }}
            >
              Needs: {missingParam}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-label={expanded ? "Exit fullscreen editor" : "Expand editor fullscreen"}
          className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors hover:opacity-80"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
        >
          {expanded ? (
            <>
              <Minimize2 className="h-3 w-3" />
              <span>Collapse</span>
            </>
          ) : (
            <>
              <Maximize2 className="h-3 w-3" />
              <span>Expand Studio</span>
            </>
          )}
        </button>
      </div>

      <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
        {hintText}
      </p>

      {/* Multi-step pipeline tab switcher */}
      {actions.length > 1 && (
        <div
          role="tablist"
          aria-label="Pipeline steps"
          className="flex flex-wrap gap-1.5 rounded-xl border p-1.5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {actions.map((step, idx) => {
            const active = idx === activeIdx;
            const stepTool = getToolBySlug(step.toolSlug);
            return (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveIdx(idx)}
                className="rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors"
                style={{
                  backgroundColor: active ? "var(--accent)" : "transparent",
                  color: active ? "var(--accent-fg)" : "var(--text-secondary)",
                }}
              >
                {idx + 1}. {stepTool?.name || step.toolSlug}
              </button>
            );
          })}
        </div>
      )}

      {/* Visual Tool Studio */}
      <div
        className={`overflow-auto rounded-xl border p-2.5 ${
          expanded ? "max-h-[68vh]" : "max-h-[460px]"
        }`}
        style={{
          backgroundColor: "var(--bg-app)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <VisualToolEditor
          key={`${currentAction.id}-${currentTool.slug}`}
          tool={currentTool}
          files={files}
          onFilesChange={setFiles}
          options={currentAction.options}
          onOptionsChange={updateCurrentOptions}
          compact={!expanded}
        />
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          {missingRequiredValue
            ? "Fill in the required highlighted field above before executing."
            : "Review or customize options visually, then run."}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setExpanded(false);
              onCancel();
            }}
            className="rounded-lg border px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{
              borderColor: "var(--border-strong)",
              color: "var(--text-secondary)",
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || missingRequiredValue}
            onClick={() => {
              setExpanded(false);
              onExecute(actions);
            }}
            className="rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-40"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
          >
            {mode === "clarification"
              ? "Apply & Run"
              : actions.length > 1
                ? `Confirm & Run (${actions.length} steps)`
                : "Confirm & Execute"}
          </button>
        </div>
      </div>
    </div>
  );

  if (expanded) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${currentTool.name} visual studio`}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-6"
        onClick={() => setExpanded(false)}
      >
        <div
          className="relative w-full max-w-6xl rounded-2xl border p-4 shadow-2xl sm:p-6"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setExpanded(false)}
            aria-label="Close expanded studio"
            className="absolute top-3 right-3 rounded-lg p-1.5 hover:opacity-75"
            style={{ color: "var(--text-muted)" }}
          >
            <X className="h-4 w-4" />
          </button>
          {editorBody}
        </div>
      </div>
    );
  }

  return (
    <div
      className="rounded-xl border p-3 text-xs"
      style={{
        backgroundColor: "var(--bg-elevated)",
        borderColor: "var(--border-strong)",
      }}
    >
      {editorBody}
    </div>
  );
}
