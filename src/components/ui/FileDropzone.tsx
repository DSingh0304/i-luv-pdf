"use client";

import { useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { AlertCircle, FileText, Upload, X } from "lucide-react";
import { formatBytes, matchesAccept } from "@/lib/file-validation";

export interface DropzoneFileItem {
  id: string;
  file: File;
  meta?: string;
}

interface FileDropzoneProps {
  accept?: string;
  multiple?: boolean;
  maxFiles?: number;
  files: DropzoneFileItem[];
  onAddFiles: (incoming: File[]) => void;
  onRemoveFile: (id: string) => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  minHeightClass?: string;
  error?: string | null;
  onError?: (msg: string | null) => void;
  disabled?: boolean;
}

export function FileDropzone({
  accept = ".pdf,application/pdf",
  multiple = true,
  maxFiles,
  files,
  onAddFiles,
  onRemoveFile,
  title = "Drop PDF files here",
  subtitle = "or click to browse",
  compact = false,
  minHeightClass,
  error = null,
  onError,
  disabled = false,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleIncoming = (list: FileList | null) => {
    if (!list || list.length === 0 || disabled) return;
    const incoming = Array.from(list);

    const invalid = incoming.filter((f) => !matchesAccept(f, accept));
    if (invalid.length > 0) {
      onError?.(
        `Unsupported file type: ${invalid.map((f) => `"${f.name}"`).join(", ")}.`
      );
      const validOnly = incoming.filter((f) => matchesAccept(f, accept));
      if (validOnly.length === 0) return;
      onAddFiles(multiple ? validOnly : [validOnly[0]]);
      return;
    }

    onError?.(null);
    onAddFiles(multiple ? incoming : [incoming[0]]);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    handleIncoming(e.dataTransfer.files);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      inputRef.current?.click();
    }
  };

  const atLimit = typeof maxFiles === "number" && files.length >= maxFiles;

  return (
    <div className="space-y-3">
      <div
        role="button"
        tabIndex={disabled || atLimit ? -1 : 0}
        aria-disabled={disabled || atLimit}
        onClick={() => !disabled && !atLimit && inputRef.current?.click()}
        onKeyDown={onKeyDown}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !atLimit) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`group relative flex flex-col items-center justify-center rounded-2xl border border-dashed text-center transition-all duration-200 ${
          minHeightClass ?? (compact ? "min-h-[140px]" : "min-h-[210px]")
        } ${compact ? "px-5 py-6" : "px-6 py-10"} ${
          disabled || atLimit
            ? "cursor-not-allowed opacity-60"
            : "cursor-pointer hover:border-[var(--text-primary)]"
        } ${dragging ? "scale-[1.01] border-solid shadow-sm" : ""}`}
        style={{
          backgroundColor: dragging ? "var(--brand-soft)" : "var(--bg-elevated)",
          borderColor: dragging ? "var(--brand-dot)" : "var(--border-strong)",
          borderWidth: dragging ? "1.5px" : "1px",
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled || atLimit}
          className="hidden"
          onChange={(e) => {
            handleIncoming(e.target.files);
            e.target.value = "";
          }}
        />

        <div
          className={`mb-3 flex h-11 w-11 items-center justify-center rounded-xl border transition-transform duration-200 ${
            dragging ? "-translate-y-1 scale-105" : "group-hover:-translate-y-0.5"
          }`}
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: dragging ? "var(--brand-border)" : "var(--border-subtle)",
            color: dragging ? "var(--brand-dot)" : "var(--text-primary)",
          }}
        >
          <Upload className="h-4 w-4" />
        </div>

        <p className="text-sm font-semibold tracking-tight">{title}</p>
        <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
          {atLimit ? `Maximum of ${maxFiles} files reached` : subtitle}
        </p>

        {typeof maxFiles === "number" && (
          <span
            className="mt-3 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              color: atLimit ? "var(--brand-dot)" : "var(--text-secondary)",
            }}
          >
            {files.length} / {maxFiles} {accept.includes("image") ? "files" : "PDFs"}
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="anim-fade-in flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
          style={{
            backgroundColor: "var(--status-err-bg)",
            borderColor: "var(--status-err-border)",
            color: "var(--status-err)",
          }}
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="leading-relaxed">{error}</span>
        </div>
      )}

      {files.length > 0 && (
        <div
          aria-live="polite"
          className="flex flex-wrap gap-2"
        >
          {files.map((item) => (
            <div
              key={item.id}
              className="anim-chip-in inline-flex max-w-full items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <FileText
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: "var(--brand-dot)" }}
              />
              <span className="max-w-[170px] truncate font-medium">
                {item.file.name}
              </span>
              <span
                className="shrink-0 font-mono text-[10px]"
                style={{ color: "var(--text-muted)" }}
              >
                {formatBytes(item.file.size)}
                {item.meta ? ` · ${item.meta}` : ""}
              </span>
              <button
                type="button"
                onClick={() => onRemoveFile(item.id)}
                aria-label={`Remove ${item.file.name}`}
                className="ml-0.5 rounded-md p-0.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                style={{ color: "var(--text-muted)" }}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
