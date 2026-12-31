export type ToolCategory =
  | "organize"
  | "optimize"
  | "convert-to"
  | "convert-from"
  | "edit"
  | "security"
  | "image";

export type ToolExecutionMode = "client" | "edge";

export interface ToolOptionField {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "boolean" | "password" | "textarea";
  defaultValue: string | number | boolean;
  placeholder?: string;
  hint?: string;
  options?: { label: string; value: string }[];
  min?: number;
  max?: number;
}

export interface PdfToolDefinition {
  slug: string;
  name: string;
  description: string;
  category: ToolCategory;
  mode: ToolExecutionMode;
  acceptedMimeTypes: string[];
  acceptAttr: string;
  multiple: boolean;
  minFiles?: number;
  maxFileSizeMB: number;
  iconName: string;
  accentColor: string;
  optionFields: ToolOptionField[];
  howItWorks: string[];
  faq: { q: string; a: string }[];
}

export interface InputFilePayload {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface ProcessProgress {
  percent: number;
  stage: string;
}

export interface PdfProcessOutput {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  summary: string;
  fromCache?: boolean;
  durationMs?: number;
  // Source-of-truth verification & audit receipt fields
  toolSlug?: string;
  toolVersion?: string;
  inputArtifactIds?: string[];
  outputArtifactId?: string;
  inputSha256?: string;
  sha256?: string;
  appliedParams?: Record<string, unknown>;
  normalizations?: string[];
  pagesBefore?: number;
  pagesAfter?: number;
  sizeBefore?: number;
  sizeAfter?: number;
}

export interface ProcessExecutionContext {
  inputArtifactIds?: string[];
  outputArtifactId?: string;
  strictValidation?: boolean;
}

export class PdfToolError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PdfToolError";
    this.code = code;
  }
}
