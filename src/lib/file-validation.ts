import { isPdfMagicBytes } from "./pdf-magic";

export const MAX_AI_PDFS = 5;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function isPdfFileMeta(file: File): boolean {
  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return mime === "application/pdf" || name.endsWith(".pdf");
}

export async function readAndValidatePdf(
  file: File
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; error: string }> {
  if (!isPdfFileMeta(file)) {
    return {
      ok: false,
      error: `"${file.name}" is not a PDF file. Only .pdf files are supported.`,
    };
  }
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (!isPdfMagicBytes(bytes)) {
    return {
      ok: false,
      error: `"${file.name}" does not have a valid PDF header (%PDF-).`,
    };
  }
  return { ok: true, bytes };
}

export function matchesAccept(file: File, acceptAttr: string): boolean {
  const tokens = acceptAttr
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;

  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();

  return tokens.some((token) => {
    if (token.startsWith(".")) return name.endsWith(token);
    if (token.endsWith("/*")) return mime.startsWith(token.slice(0, -1));
    return mime === token;
  });
}

export function createDownloadUrl(bytes: Uint8Array, mimeType: string): string {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return URL.createObjectURL(new Blob([copy.buffer], { type: mimeType }));
}
