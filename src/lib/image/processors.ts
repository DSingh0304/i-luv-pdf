import JSZip from "jszip";
import {
  PdfToolError,
  type InputFilePayload,
  type PdfProcessOutput,
} from "../tools/types";

export type ImageOutputFormat = "png" | "jpeg" | "webp" | "avif" | "bmp";

const FORMAT_META: Record<ImageOutputFormat, { mime: string; ext: string }> = {
  png: { mime: "image/png", ext: "png" },
  jpeg: { mime: "image/jpeg", ext: "jpg" },
  webp: { mime: "image/webp", ext: "webp" },
  avif: { mime: "image/avif", ext: "avif" },
  bmp: { mime: "image/bmp", ext: "bmp" },
};

function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "") || "image";
}

function inferFormatFromMime(mimeType: string, fileName: string): ImageOutputFormat {
  const m = mimeType.toLowerCase();
  if (m.includes("jpeg") || m.includes("jpg")) return "jpeg";
  if (m.includes("webp")) return "webp";
  if (m.includes("avif")) return "avif";
  if (m.includes("bmp")) return "bmp";
  if (m.includes("png")) return "png";
  const ext = fileName.split(".").pop()?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "jpeg";
  if (ext === "webp") return "webp";
  if (ext === "avif") return "avif";
  if (ext === "bmp") return "bmp";
  return "png";
}

/**
 * Pure-TS 24-bit BMP encoder from RGBA pixel data (bottom-up BGR with 4-byte row padding).
 */
export function encodeBmpFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8Array {
  const rowSize = Math.floor((24 * width + 31) / 32) * 4;
  const pixelArraySize = rowSize * height;
  const fileSize = 54 + pixelArraySize;
  const buf = new Uint8Array(fileSize);
  const view = new DataView(buf.buffer);

  // BITMAPFILEHEADER (14 bytes)
  buf[0] = 0x42; // 'B'
  buf[1] = 0x4d; // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true);

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true); // planes
  view.setUint16(28, 24, true); // bpp
  view.setUint32(34, pixelArraySize, true);

  for (let y = 0; y < height; y++) {
    const srcRow = height - 1 - y;
    const dstOffset = 54 + y * rowSize;
    for (let x = 0; x < width; x++) {
      const i = (srcRow * width + x) * 4;
      const o = dstOffset + x * 3;
      buf[o] = rgba[i + 2]; // B
      buf[o + 1] = rgba[i + 1]; // G
      buf[o + 2] = rgba[i]; // R
    }
  }
  return buf;
}

/**
 * Losslessly strips JPEG APP1-APP15 (EXIF/XMP/IPTC) and COM segments while keeping
 * image scan data untouched. Keeps APP0 (JFIF) if present.
 */
export function stripJpegMetadataLossless(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new PdfToolError("IMAGE_ERROR", "Invalid JPEG file header.");
  }

  const chunks: Uint8Array[] = [bytes.slice(0, 2)];
  let pos = 2;

  while (pos < bytes.length - 1) {
    if (bytes[pos] !== 0xff) {
      // Unexpected byte; copy remainder safely
      chunks.push(bytes.slice(pos));
      break;
    }

    // Skip fill 0xFF bytes
    while (pos < bytes.length - 1 && bytes[pos + 1] === 0xff) {
      pos++;
    }
    if (pos >= bytes.length - 1) break;

    const marker = bytes[pos + 1];
    // SOS (0xDA) or EOI (0xD9): copy rest of entropy-coded stream verbatim
    if (marker === 0xda || marker === 0xd9) {
      chunks.push(bytes.slice(pos));
      break;
    }
    // Standalone markers without length (RST0..RST7, TEM)
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(bytes.slice(pos, pos + 2));
      pos += 2;
      continue;
    }

    if (pos + 4 > bytes.length) {
      chunks.push(bytes.slice(pos));
      break;
    }

    const segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
    const nextPos = pos + 2 + segLen;
    if (segLen < 2 || nextPos > bytes.length) {
      chunks.push(bytes.slice(pos));
      break;
    }

    // Strip APP1..APP15 (0xE1..0xEF) and COM (0xFE)
    const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadata) {
      chunks.push(bytes.slice(pos, nextPos));
    }
    pos = nextPos;
  }

  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

const PNG_META_CHUNKS = new Set(["eXIf", "tEXt", "iTXt", "zTXt", "tIME"]);
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Losslessly strips PNG metadata chunks (eXIf, tEXt, iTXt, zTXt, tIME).
 */
export function stripPngMetadataLossless(bytes: Uint8Array): Uint8Array {
  if (
    bytes.length < 8 ||
    !PNG_SIGNATURE.every((b, idx) => bytes[idx] === b)
  ) {
    throw new PdfToolError("IMAGE_ERROR", "Invalid PNG file signature.");
  }

  const chunks: Uint8Array[] = [bytes.slice(0, 8)];
  let pos = 8;

  while (pos + 12 <= bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + pos, 4);
    const length = view.getUint32(0, false);
    const type = String.fromCharCode(
      bytes[pos + 4],
      bytes[pos + 5],
      bytes[pos + 6],
      bytes[pos + 7]
    );
    const totalChunkLen = 12 + length;
    if (pos + totalChunkLen > bytes.length) {
      chunks.push(bytes.slice(pos));
      break;
    }

    if (!PNG_META_CHUNKS.has(type)) {
      chunks.push(bytes.slice(pos, pos + totalChunkLen));
    }
    pos += totalChunkLen;
    if (type === "IEND") break;
  }

  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

interface DecodedCanvasImage {
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, dx?: number, dy?: number, dw?: number, dh?: number) => void;
  cleanup: () => void;
}

function assertBrowserCanvas(): void {
  if (typeof document === "undefined") {
    throw new PdfToolError(
      "CANVAS_UNAVAILABLE",
      "This image operation requires a browser Canvas environment."
    );
  }
}

async function decodeImage(file: InputFilePayload): Promise<DecodedCanvasImage> {
  assertBrowserCanvas();
  const safeBytes = new Uint8Array(file.bytes);
  const blob = new Blob([safeBytes], {
    type: file.mimeType || "application/octet-stream",
  });

  if (typeof createImageBitmap === "function" && !file.mimeType.includes("svg")) {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, dx = 0, dy = 0, dw = bitmap.width, dh = bitmap.height) => {
          ctx.drawImage(bitmap, dx, dy, dw, dh);
        },
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to <img> element below
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new PdfToolError("IMAGE_ERROR", `Could not decode image "${file.name}".`));
      el.src = url;
    });
    const w = img.naturalWidth || img.width || 512;
    const h = img.naturalHeight || img.height || 512;
    return {
      width: w,
      height: h,
      draw: (ctx, dx = 0, dy = 0, dw = w, dh = h) => {
        ctx.drawImage(img, dx, dy, dw, dh);
      },
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

async function encodeCanvas(
  canvas: HTMLCanvasElement,
  format: ImageOutputFormat,
  qualityPct = 88
): Promise<{ bytes: Uint8Array; mimeType: string; ext: string }> {
  if (format === "bmp") {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new PdfToolError("IMAGE_ERROR", "2D Canvas context unavailable.");
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return {
      bytes: encodeBmpFromRgba(imageData.data, canvas.width, canvas.height),
      mimeType: FORMAT_META.bmp.mime,
      ext: FORMAT_META.bmp.ext,
    };
  }

  const meta = FORMAT_META[format];
  const q = Math.max(0.1, Math.min(1, qualityPct / 100));
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, meta.mime, format === "png" ? undefined : q)
  );
  if (!blob) {
    throw new PdfToolError("IMAGE_ERROR", `Browser failed to encode ${format.toUpperCase()}.`);
  }
  return {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    mimeType: blob.type || meta.mime,
    ext: meta.ext,
  };
}

async function packResults(
  items: { fileName: string; mimeType: string; bytes: Uint8Array }[],
  zipName: string,
  summary: string
): Promise<PdfProcessOutput> {
  if (items.length === 1) {
    return {
      bytes: items[0].bytes,
      fileName: items[0].fileName,
      mimeType: items[0].mimeType,
      summary,
    };
  }
  const zip = new JSZip();
  const used = new Set<string>();
  for (const item of items) {
    let candidate = item.fileName;
    let n = 2;
    while (used.has(candidate)) {
      const dot = item.fileName.lastIndexOf(".");
      candidate =
        dot > 0
          ? `${item.fileName.slice(0, dot)}-${n}${item.fileName.slice(dot)}`
          : `${item.fileName}-${n}`;
      n++;
    }
    used.add(candidate);
    zip.file(candidate, item.bytes);
  }
  const zipBytes = await zip.generateAsync({ type: "uint8array" });
  return {
    bytes: zipBytes,
    fileName: zipName,
    mimeType: "application/zip",
    summary,
  };
}

export async function convertImages(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  if (files.length === 0) throw new PdfToolError("IMAGE_ERROR", "Select at least one image.");
  const target = (String(options.targetFormat ?? "webp") as ImageOutputFormat);
  const quality = Number(options.quality ?? 88);
  const bg = String(options.background ?? "#ffffff").trim() || "#ffffff";

  const outputs: { fileName: string; mimeType: string; bytes: Uint8Array }[] = [];
  for (const file of files) {
    const img = await decodeImage(file);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PdfToolError("IMAGE_ERROR", "2D Canvas context unavailable.");
      if (target === "jpeg" || target === "bmp") {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      img.draw(ctx);
      const encoded = await encodeCanvas(canvas, target, quality);
      outputs.push({
        fileName: `${baseName(file.name)}.${encoded.ext}`,
        mimeType: encoded.mimeType,
        bytes: encoded.bytes,
      });
    } finally {
      img.cleanup();
    }
  }

  return packResults(
    outputs,
    `converted-${target}.zip`,
    `Converted ${outputs.length} image${outputs.length === 1 ? "" : "s"} to ${target.toUpperCase()}.`
  );
}

export async function compressImages(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  if (files.length === 0) throw new PdfToolError("IMAGE_ERROR", "Select at least one image.");
  const quality = Number(options.quality ?? 75);
  const maxWidth = Number(options.maxWidth ?? 0);
  const outputFormatOpt = String(options.outputFormat ?? "auto");

  let totalBefore = 0;
  let totalAfter = 0;
  const outputs: { fileName: string; mimeType: string; bytes: Uint8Array }[] = [];

  for (const file of files) {
    totalBefore += file.bytes.length;
    const img = await decodeImage(file);
    try {
      let targetW = img.width;
      let targetH = img.height;
      if (maxWidth > 0 && img.width > maxWidth) {
        const ratio = maxWidth / img.width;
        targetW = Math.round(maxWidth);
        targetH = Math.max(1, Math.round(img.height * ratio));
      }

      const origFmt = inferFormatFromMime(file.mimeType, file.name);
      const targetFmt: ImageOutputFormat =
        outputFormatOpt === "auto"
          ? origFmt === "png" || origFmt === "webp"
            ? "webp"
            : "jpeg"
          : (outputFormatOpt as ImageOutputFormat);

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PdfToolError("IMAGE_ERROR", "2D Canvas context unavailable.");
      if (targetFmt === "jpeg") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, targetW, targetH);
      }
      img.draw(ctx, 0, 0, targetW, targetH);

      const encoded = await encodeCanvas(canvas, targetFmt, quality);
      totalAfter += encoded.bytes.length;
      outputs.push({
        fileName: `${baseName(file.name)}-compressed.${encoded.ext}`,
        mimeType: encoded.mimeType,
        bytes: encoded.bytes,
      });
    } finally {
      img.cleanup();
    }
  }

  const savedPct =
    totalBefore > 0 ? Math.round(((totalBefore - totalAfter) / totalBefore) * 100) : 0;
  return packResults(
    outputs,
    "compressed-images.zip",
    `Compressed ${outputs.length} image${outputs.length === 1 ? "" : "s"} (${savedPct >= 0 ? `${savedPct}% smaller` : "re-encoded"}).`
  );
}

export async function resizeImages(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  if (files.length === 0) throw new PdfToolError("IMAGE_ERROR", "Select at least one image.");
  const mode = String(options.mode ?? "dimensions");
  const reqW = Number(options.width ?? 1200);
  const reqH = Number(options.height ?? 0);
  const scalePct = Number(options.scalePercent ?? 50);
  const maintainAspect = options.maintainAspect !== false;

  const outputs: { fileName: string; mimeType: string; bytes: Uint8Array }[] = [];

  for (const file of files) {
    const img = await decodeImage(file);
    try {
      let w = img.width;
      let h = img.height;

      if (mode === "percent") {
        const s = Math.max(0.05, Math.min(4, scalePct / 100));
        w = Math.max(1, Math.round(img.width * s));
        h = Math.max(1, Math.round(img.height * s));
      } else {
        if (reqW > 0 && reqH > 0) {
          w = reqW;
          h = maintainAspect ? Math.max(1, Math.round((reqW / img.width) * img.height)) : reqH;
        } else if (reqW > 0) {
          w = reqW;
          h = maintainAspect ? Math.max(1, Math.round((reqW / img.width) * img.height)) : img.height;
        } else if (reqH > 0) {
          h = reqH;
          w = maintainAspect ? Math.max(1, Math.round((reqH / img.height) * img.width)) : img.width;
        }
      }

      const fmt = inferFormatFromMime(file.mimeType, file.name);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PdfToolError("IMAGE_ERROR", "2D Canvas context unavailable.");
      img.draw(ctx, 0, 0, w, h);

      const encoded = await encodeCanvas(canvas, fmt, 92);
      outputs.push({
        fileName: `${baseName(file.name)}-${w}x${h}.${encoded.ext}`,
        mimeType: encoded.mimeType,
        bytes: encoded.bytes,
      });
    } finally {
      img.cleanup();
    }
  }

  return packResults(
    outputs,
    "resized-images.zip",
    `Resized ${outputs.length} image${outputs.length === 1 ? "" : "s"}.`
  );
}

export async function cropImage(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  if (files.length === 0) throw new PdfToolError("IMAGE_ERROR", "Select an image to crop.");
  const file = files[0];
  const xPct = Math.max(0, Math.min(95, Number(options.xPct ?? 10)));
  const yPct = Math.max(0, Math.min(95, Number(options.yPct ?? 10)));
  const wPct = Math.max(5, Math.min(100 - xPct, Number(options.wPct ?? 80)));
  const hPct = Math.max(5, Math.min(100 - yPct, Number(options.hPct ?? 80)));

  const img = await decodeImage(file);
  try {
    const sx = Math.round((xPct / 100) * img.width);
    const sy = Math.round((yPct / 100) * img.height);
    const sw = Math.max(1, Math.round((wPct / 100) * img.width));
    const sh = Math.max(1, Math.round((hPct / 100) * img.height));

    const srcCanvas = document.createElement("canvas");
    srcCanvas.width = img.width;
    srcCanvas.height = img.height;
    const srcCtx = srcCanvas.getContext("2d");
    if (!srcCtx) throw new PdfToolError("IMAGE_ERROR", "2D Canvas context unavailable.");
    img.draw(srcCtx);

    const outCanvas = document.createElement("canvas");
    outCanvas.width = sw;
    outCanvas.height = sh;
    const outCtx = outCanvas.getContext("2d");
    if (!outCtx) throw new PdfToolError("IMAGE_ERROR", "2D Canvas context unavailable.");
    outCtx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

    const fmt = inferFormatFromMime(file.mimeType, file.name);
    const encoded = await encodeCanvas(outCanvas, fmt, 94);
    return {
      bytes: encoded.bytes,
      fileName: `${baseName(file.name)}-cropped.${encoded.ext}`,
      mimeType: encoded.mimeType,
      summary: `Cropped image to ${sw}×${sh}px.`,
    };
  } finally {
    img.cleanup();
  }
}

export async function rotateFlipImages(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  if (files.length === 0) throw new PdfToolError("IMAGE_ERROR", "Select at least one image.");
  const angle = Number(options.angle ?? 90);
  const flipH = Boolean(options.flipHorizontal);
  const flipV = Boolean(options.flipVertical);

  const outputs: { fileName: string; mimeType: string; bytes: Uint8Array }[] = [];

  for (const file of files) {
    const img = await decodeImage(file);
    try {
      const swap = angle === 90 || angle === 270;
      const canvas = document.createElement("canvas");
      canvas.width = swap ? img.height : img.width;
      canvas.height = swap ? img.width : img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PdfToolError("IMAGE_ERROR", "2D Canvas context unavailable.");

      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((angle * Math.PI) / 180);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      img.draw(ctx, -img.width / 2, -img.height / 2, img.width, img.height);

      const fmt = inferFormatFromMime(file.mimeType, file.name);
      const encoded = await encodeCanvas(canvas, fmt, 94);
      outputs.push({
        fileName: `${baseName(file.name)}-rotated.${encoded.ext}`,
        mimeType: encoded.mimeType,
        bytes: encoded.bytes,
      });
    } finally {
      img.cleanup();
    }
  }

  return packResults(
    outputs,
    "rotated-images.zip",
    `Transformed ${outputs.length} image${outputs.length === 1 ? "" : "s"} (${angle}°${flipH ? ", flip-H" : ""}${flipV ? ", flip-V" : ""}).`
  );
}

export async function watermarkImages(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  if (files.length === 0) throw new PdfToolError("IMAGE_ERROR", "Select at least one image.");
  const text = String(options.text ?? "© Deep Shekhar Singh").trim() || "WATERMARK";
  const position = String(options.position ?? "bottom-right");
  const opacity = Math.max(0.05, Math.min(1, Number(options.opacity ?? 0.45)));
  const fontSize = Math.max(10, Math.min(200, Number(options.fontSize ?? 32)));
  const color = String(options.color ?? "#ffffff").trim() || "#ffffff";

  const outputs: { fileName: string; mimeType: string; bytes: Uint8Array }[] = [];

  for (const file of files) {
    const img = await decodeImage(file);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PdfToolError("IMAGE_ERROR", "2D Canvas context unavailable.");

      img.draw(ctx);
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.font = `700 ${fontSize}px sans-serif`;
      ctx.fillStyle = color;
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 4;

      const pad = Math.max(16, Math.round(fontSize * 0.75));
      let x = canvas.width / 2;
      let y = canvas.height / 2;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      if (position === "top-left") {
        x = pad;
        y = pad;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
      } else if (position === "top-right") {
        x = canvas.width - pad;
        y = pad;
        ctx.textAlign = "right";
        ctx.textBaseline = "top";
      } else if (position === "bottom-left") {
        x = pad;
        y = canvas.height - pad;
        ctx.textAlign = "left";
        ctx.textBaseline = "bottom";
      } else if (position === "bottom-right") {
        x = canvas.width - pad;
        y = canvas.height - pad;
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
      }

      ctx.fillText(text, x, y);
      ctx.restore();

      const fmt = inferFormatFromMime(file.mimeType, file.name);
      const encoded = await encodeCanvas(canvas, fmt, 92);
      outputs.push({
        fileName: `${baseName(file.name)}-watermarked.${encoded.ext}`,
        mimeType: encoded.mimeType,
        bytes: encoded.bytes,
      });
    } finally {
      img.cleanup();
    }
  }

  return packResults(
    outputs,
    "watermarked-images.zip",
    `Added watermark to ${outputs.length} image${outputs.length === 1 ? "" : "s"}.`
  );
}

export async function blurRedactImage(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  if (files.length === 0) throw new PdfToolError("IMAGE_ERROR", "Select an image to redact.");
  const file = files[0];
  const mode = String(options.mode ?? "pixelate");
  const xPct = Math.max(0, Math.min(95, Number(options.xPct ?? 20)));
  const yPct = Math.max(0, Math.min(95, Number(options.yPct ?? 20)));
  const wPct = Math.max(2, Math.min(100 - xPct, Number(options.wPct ?? 40)));
  const hPct = Math.max(2, Math.min(100 - yPct, Number(options.hPct ?? 25)));
  const intensity = Math.max(4, Math.min(48, Number(options.intensity ?? 16)));

  const img = await decodeImage(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new PdfToolError("IMAGE_ERROR", "2D Canvas context unavailable.");
    img.draw(ctx);

    const rx = Math.round((xPct / 100) * img.width);
    const ry = Math.round((yPct / 100) * img.height);
    const rw = Math.max(2, Math.round((wPct / 100) * img.width));
    const rh = Math.max(2, Math.round((hPct / 100) * img.height));

    if (mode === "blackout") {
      ctx.fillStyle = "#000000";
      ctx.fillRect(rx, ry, rw, rh);
    } else if (mode === "blur") {
      ctx.save();
      ctx.beginPath();
      ctx.rect(rx, ry, rw, rh);
      ctx.clip();
      ctx.filter = `blur(${intensity}px)`;
      img.draw(ctx);
      ctx.restore();
    } else {
      // Pixelate region via tiny offscreen canvas
      const tiny = document.createElement("canvas");
      tiny.width = Math.max(1, Math.floor(rw / intensity));
      tiny.height = Math.max(1, Math.floor(rh / intensity));
      const tCtx = tiny.getContext("2d");
      if (!tCtx) throw new PdfToolError("IMAGE_ERROR", "2D Canvas context unavailable.");
      tCtx.drawImage(canvas, rx, ry, rw, rh, 0, 0, tiny.width, tiny.height);

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tiny, 0, 0, tiny.width, tiny.height, rx, ry, rw, rh);
      ctx.restore();
    }

    const fmt = inferFormatFromMime(file.mimeType, file.name);
    const encoded = await encodeCanvas(canvas, fmt, 94);
    return {
      bytes: encoded.bytes,
      fileName: `${baseName(file.name)}-redacted.${encoded.ext}`,
      mimeType: encoded.mimeType,
      summary: `Applied ${mode} mask to ${rw}×${rh}px region.`,
    };
  } finally {
    img.cleanup();
  }
}

export async function filterImages(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  if (files.length === 0) throw new PdfToolError("IMAGE_ERROR", "Select at least one image.");
  const brightness = Number(options.brightness ?? 100);
  const contrast = Number(options.contrast ?? 100);
  const saturation = Number(options.saturation ?? 100);
  const grayscale = Boolean(options.grayscale);
  const sepia = Boolean(options.sepia);
  const invert = Boolean(options.invert);

  const filterParts = [
    `brightness(${brightness}%)`,
    `contrast(${contrast}%)`,
    `saturate(${saturation}%)`,
    grayscale ? "grayscale(100%)" : "",
    sepia ? "sepia(100%)" : "",
    invert ? "invert(100%)" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const outputs: { fileName: string; mimeType: string; bytes: Uint8Array }[] = [];

  for (const file of files) {
    const img = await decodeImage(file);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PdfToolError("IMAGE_ERROR", "2D Canvas context unavailable.");
      ctx.filter = filterParts;
      img.draw(ctx);

      const fmt = inferFormatFromMime(file.mimeType, file.name);
      const encoded = await encodeCanvas(canvas, fmt, 92);
      outputs.push({
        fileName: `${baseName(file.name)}-filtered.${encoded.ext}`,
        mimeType: encoded.mimeType,
        bytes: encoded.bytes,
      });
    } finally {
      img.cleanup();
    }
  }

  return packResults(
    outputs,
    "filtered-images.zip",
    `Applied tone filters to ${outputs.length} image${outputs.length === 1 ? "" : "s"}.`
  );
}

export async function stripImageMetadata(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  if (files.length === 0) throw new PdfToolError("IMAGE_ERROR", "Select at least one image.");
  const mode = String(options.mode ?? "lossless");
  const outputs: { fileName: string; mimeType: string; bytes: Uint8Array }[] = [];

  for (const file of files) {
    const fmt = inferFormatFromMime(file.mimeType, file.name);
    if (mode === "lossless" && (fmt === "jpeg" || fmt === "png")) {
      const stripped =
        fmt === "jpeg"
          ? stripJpegMetadataLossless(file.bytes)
          : stripPngMetadataLossless(file.bytes);
      outputs.push({
        fileName: `${baseName(file.name)}-clean.${FORMAT_META[fmt].ext}`,
        mimeType: FORMAT_META[fmt].mime,
        bytes: stripped,
      });
      continue;
    }

    const img = await decodeImage(file);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PdfToolError("IMAGE_ERROR", "2D Canvas context unavailable.");
      img.draw(ctx);
      const encoded = await encodeCanvas(canvas, fmt, 95);
      outputs.push({
        fileName: `${baseName(file.name)}-clean.${encoded.ext}`,
        mimeType: encoded.mimeType,
        bytes: encoded.bytes,
      });
    } finally {
      img.cleanup();
    }
  }

  return packResults(
    outputs,
    "clean-images.zip",
    `Stripped EXIF/metadata from ${outputs.length} image${outputs.length === 1 ? "" : "s"}.`
  );
}

export async function svgToImages(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  if (files.length === 0) throw new PdfToolError("IMAGE_ERROR", "Select at least one SVG file.");
  const format = (String(options.format ?? "png") as ImageOutputFormat);
  const scale = Math.max(1, Math.min(4, Number(options.scale ?? 2)));
  const bg = String(options.background ?? "#ffffff").trim() || "#ffffff";

  const outputs: { fileName: string; mimeType: string; bytes: Uint8Array }[] = [];

  for (const file of files) {
    const img = await decodeImage({
      ...file,
      mimeType: "image/svg+xml",
    });
    try {
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PdfToolError("IMAGE_ERROR", "2D Canvas context unavailable.");
      if (format === "jpeg") {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
      }
      img.draw(ctx, 0, 0, w, h);

      const encoded = await encodeCanvas(canvas, format, 94);
      outputs.push({
        fileName: `${baseName(file.name)}.${encoded.ext}`,
        mimeType: encoded.mimeType,
        bytes: encoded.bytes,
      });
    } finally {
      img.cleanup();
    }
  }

  return packResults(
    outputs,
    `svg-to-${format}.zip`,
    `Rasterized ${outputs.length} SVG file${outputs.length === 1 ? "" : "s"} to ${format.toUpperCase()} (${scale}x).`
  );
}
