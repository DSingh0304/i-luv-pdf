import type { DropzoneFileItem } from "@/components/ui/FileDropzone";
import type { InputFilePayload, PdfProcessOutput, PdfToolDefinition } from "../tools/types";

export interface EditorFileSource {
  id: string;
  file: File;
  payload: InputFilePayload;
  pageCount: number;
}

/**
 * Builds initial studio editor options from AI-extracted parameters without
 * silently substituting placeholder defaults like "CONFIDENTIAL" or "protected"
 * when a required parameter is missing or being clarified.
 */
export function buildEditorSeedOptions(
  tool: PdfToolDefinition,
  aiOptions: Record<string, unknown> = {},
  missingParam?: string
): Record<string, unknown> {
  const seeded: Record<string, unknown> = {};

  for (const field of tool.optionFields) {
    if (field.key === missingParam) {
      seeded[field.key] = field.type === "boolean" ? false : "";
      continue;
    }
    if (tool.slug === "add-watermark" && field.key === "text") {
      seeded[field.key] =
        typeof aiOptions.text === "string" ? aiOptions.text : "";
      continue;
    }
    if (
      (tool.slug === "protect-pdf" || tool.slug === "unlock-pdf") &&
      field.key === "password"
    ) {
      seeded[field.key] =
        typeof aiOptions.password === "string" ? aiOptions.password : "";
      continue;
    }
    seeded[field.key] = field.defaultValue;
  }

  for (const [k, v] of Object.entries(aiOptions)) {
    if (v !== undefined) {
      seeded[k] = v;
    }
  }

  return seeded;
}

/**
 * Wraps the active immutable PDF artifact (or all uploaded PDFs for merge/compare)
 * into DropzoneFileItem[] so VisualToolEditor previews the live document state.
 */
export function buildActiveEditorFiles(
  pdfs: EditorFileSource[],
  currentOutput: PdfProcessOutput | null,
  toolSlug: string
): DropzoneFileItem[] {
  if (pdfs.length === 0) return [];

  if (toolSlug === "merge-pdf" || toolSlug === "compare-pdf") {
    return pdfs.map((p) => ({
      id: p.id,
      file: p.file,
      meta: p.pageCount > 0 ? `${p.pageCount}p` : undefined,
    }));
  }

  if (currentOutput && currentOutput.mimeType === "application/pdf") {
    const copy = new Uint8Array(currentOutput.bytes.byteLength);
    copy.set(currentOutput.bytes);
    const activeFile = new File([copy.buffer], currentOutput.fileName, {
      type: "application/pdf",
    });
    return [
      {
        id: `active_${currentOutput.fileName}`,
        file: activeFile,
      },
    ];
  }

  const first = pdfs[0];
  return [
    {
      id: first.id,
      file: first.file,
      meta: first.pageCount > 0 ? `${first.pageCount}p` : undefined,
    },
  ];
}

/**
 * Masks sensitive fields (e.g. password) before displaying options in chat/audit UI.
 */
export function maskSensitiveOptions(
  options: Record<string, unknown>
): Record<string, unknown> {
  const masked: Record<string, unknown> = { ...options };
  if (typeof masked.password === "string" && masked.password.length > 0) {
    masked.password = "••••••••";
  }
  return masked;
}
