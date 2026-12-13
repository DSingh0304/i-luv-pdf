"use client";

import { useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { FileUp, X } from "lucide-react";

interface UniversalDropzoneProps {
  accept?: string;
  multiple?: boolean;
  files: File[];
  onFilesChange: (files: File[]) => void;
  compact?: boolean;
  hint?: string;
}

export function UniversalDropzone({
  accept = ".pdf,application/pdf",
  multiple = true,
  files,
  onFilesChange,
  compact = false,
  hint = "Drop files here or click to browse",
}: UniversalDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const addFiles = (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    const list = Array.from(incoming);
    if (multiple) {
      onFilesChange([...files, ...list]);
    } else {
      onFilesChange([list[0]]);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      inputRef.current?.click();
    }
  };

  return (
    <div className="space-y-4">
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={onKeyDown}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 text-center transition-all ${
          compact ? "min-h-[180px] py-8" : "min-h-[260px] py-12"
        } ${dragging ? "scale-[1.01]" : ""}`}
        style={{
          backgroundColor: dragging ? "var(--brand-tint)" : "var(--bg-surface)",
          borderColor: dragging ? "var(--brand-primary)" : "var(--border-strong)",
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <span
          className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl text-white"
          style={{ backgroundColor: "var(--brand-primary)" }}
        >
          <FileUp className="h-6 w-6" />
        </span>
        <p className="text-base font-semibold">{hint}</p>
        <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
          {multiple ? "Select one or multiple files" : "Select a single file"} · Press Enter or Space to browse
        </p>
      </div>

      <div aria-live="polite">
        {files.length > 0 && (
          <ul className="space-y-2">
            {files.map((file, idx) => (
              <li
                key={`${file.name}-${idx}`}
                className="flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-default)",
                }}
              >
                <div className="min-w-0 flex-1 truncate font-medium">
                  {file.name}{" "}
                  <span
                    className="ml-2 font-mono text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {(file.size / 1024).toFixed(1)} KB
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onFilesChange(files.filter((_, i) => i !== idx))
                  }
                  aria-label={`Remove ${file.name}`}
                  className="ml-3 rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/5"
                  style={{ color: "var(--text-muted)" }}
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
