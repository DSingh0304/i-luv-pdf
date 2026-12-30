import { degrees, rgb, StandardFonts } from "pdf-lib";
import { PdfToolError, type InputFilePayload, type PdfProcessOutput } from "../tools/types";
import { ensurePromiseTry, loadPdfSafe, parsePageSpec, stripExt } from "./utils";

export async function rotatePdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const rawAngle = Number(options.angle);
  if (!Number.isFinite(rawAngle)) {
    throw new PdfToolError("INVALID_ANGLE", `Invalid rotation angle "${String(options.angle)}". Use 90, 180, or 270.`);
  }
  const normalizations: string[] = [];
  const angle = ((rawAngle % 360) + 360) % 360;
  if (angle !== rawAngle) {
    normalizations.push(`angle normalized from ${rawAngle}° to ${angle}°`);
  }
  const pageSpec = String(options.pages ?? "all").trim() || "all";
  const targetPages = new Set(parsePageSpec(pageSpec, doc.getPageCount()));

  doc.getPages().forEach((page, idx) => {
    if (targetPages.has(idx + 1)) {
      const current = page.getRotation().angle;
      const nextAngle = (((current + angle) % 360) + 360) % 360;
      page.setRotation(degrees(nextAngle));
    }
  });

  const appliedParams = {
    angle,
    pages: pageSpec,
    rotatedPages: Array.from(targetPages).sort((a, b) => a - b),
  };

  return {
    bytes: await doc.save(),
    fileName: `${stripExt(file.name)}-rotated.pdf`,
    mimeType: "application/pdf",
    summary: `Rotated ${targetPages.size} page(s) by ${angle}°.`,
    appliedParams,
    normalizations,
  };
}

export async function addPageNumbers(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const normalizations: string[] = [];

  const allowedPositions = new Set([
    "bottom-center",
    "bottom-right",
    "bottom-left",
    "top-center",
    "top-right",
    "top-left",
  ]);
  const rawPos = String(options.position ?? "bottom-center");
  const position = allowedPositions.has(rawPos) ? rawPos : "bottom-center";
  if (position !== rawPos) {
    normalizations.push(`position "${rawPos}" normalized to "bottom-center"`);
  }

  const rawStart = Number(options.startAt ?? 1);
  const startAt = Number.isFinite(rawStart) ? Math.max(1, Math.round(rawStart)) : 1;
  if (startAt !== rawStart && options.startAt !== undefined) {
    normalizations.push(`startAt clamped from ${rawStart} to ${startAt}`);
  }

  const format = typeof options.format === "string" && options.format.trim()
    ? options.format.trim()
    : "{n}";
  const pages = doc.getPages();
  const pageSpec = String(options.pages ?? "all").trim() || "all";
  const targetPages = new Set(parsePageSpec(pageSpec, pages.length));

  let stamped = 0;
  pages.forEach((page, idx) => {
    if (!targetPages.has(idx + 1)) return;
    stamped++;
    const { width, height } = page.getSize();
    const num = startAt + idx;
    const label = format
      .replace(/\{n\}/g, String(num))
      .replace(/\{total\}/g, String(pages.length));
    const textWidth = font.widthOfTextAtSize(label, 11);

    let x = (width - textWidth) / 2;
    let y = 24;
    if (position.endsWith("right")) x = width - textWidth - 32;
    else if (position.endsWith("left")) x = 32;
    if (position.startsWith("top")) y = height - 32;

    page.drawText(label, {
      x,
      y,
      size: 11,
      font,
      color: rgb(0.25, 0.28, 0.35),
    });
  });

  return {
    bytes: await doc.save(),
    fileName: `${stripExt(file.name)}-numbered.pdf`,
    mimeType: "application/pdf",
    summary: `Added page numbers to ${stamped} page(s) (${position}, start=${startAt}).`,
    appliedParams: { position, startAt, format, pages: pageSpec },
    normalizations,
  };
}

function hexToRgbTuple(hex: unknown): { rgb: [number, number, number]; hex: string; normalized: boolean } {
  const raw = String(hex ?? "#D91E47").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(raw)) {
    return {
      rgb: [
        Number.parseInt(raw.slice(0, 2), 16) / 255,
        Number.parseInt(raw.slice(2, 4), 16) / 255,
        Number.parseInt(raw.slice(4, 6), 16) / 255,
      ],
      hex: `#${raw.toUpperCase()}`,
      normalized: false,
    };
  }
  return {
    rgb: [0.85, 0.12, 0.28],
    hex: "#D91E47",
    normalized: hex !== undefined && String(hex).trim() !== "",
  };
}

export async function addWatermark(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const normalizations: string[] = [];

  const imageDataUrl =
    typeof options.imageDataUrl === "string" && options.imageDataUrl.startsWith("data:image/")
      ? options.imageDataUrl
      : null;

  const hasTextField = typeof options.text === "string" && options.text.trim().length > 0;
  if (!hasTextField && !imageDataUrl) {
    throw new PdfToolError(
      "MISSING_WATERMARK_TEXT",
      'Watermark text is required. Pass an explicit "text" value (or "imageDataUrl") — default preset substitution is disabled.'
    );
  }
  const text = hasTextField ? String(options.text).trim() : "";

  const rawOpacity = options.opacity !== undefined ? Number(options.opacity) : 0.25;
  const opacity = Number.isFinite(rawOpacity)
    ? Math.min(1, Math.max(0.05, rawOpacity))
    : 0.25;
  if (options.opacity !== undefined && (!Number.isFinite(rawOpacity) || opacity !== rawOpacity)) {
    normalizations.push(`opacity clamped from ${String(options.opacity)} to ${opacity}`);
  }

  const rawAngle = options.angle !== undefined ? Number(options.angle) : 35;
  const angle = Number.isFinite(rawAngle) ? Math.max(-180, Math.min(180, rawAngle)) : 35;
  if (options.angle !== undefined && (!Number.isFinite(rawAngle) || angle !== rawAngle)) {
    normalizations.push(`angle clamped from ${String(options.angle)} to ${angle}`);
  }

  const parsedColor = hexToRgbTuple(options.color);
  if (parsedColor.normalized) {
    normalizations.push(`invalid color "${String(options.color)}" normalized to ${parsedColor.hex}`);
  }
  const color = rgb(parsedColor.rgb[0], parsedColor.rgb[1], parsedColor.rgb[2]);

  const position = String(options.position ?? "center");
  const tiled = Boolean(options.tiled);
  const rawTileGap = options.tileGap !== undefined ? Number(options.tileGap) : 180;
  const tileGap = Number.isFinite(rawTileGap) ? Math.max(80, Math.min(400, rawTileGap)) : 180;
  if (options.tileGap !== undefined && tileGap !== rawTileGap) {
    normalizations.push(`tileGap clamped from ${String(options.tileGap)} to ${tileGap}`);
  }

  const fontSizeOverride = Number(options.fontSize ?? 0);
  const pageSpec = String(options.pages ?? "all").trim() || "all";

  const rawImageScale = options.imageScale !== undefined ? Number(options.imageScale) : 0.35;
  const imageScale = Number.isFinite(rawImageScale)
    ? Math.max(0.05, Math.min(1.5, rawImageScale))
    : 0.35;
  if (options.imageScale !== undefined && imageScale !== rawImageScale) {
    normalizations.push(`imageScale clamped from ${String(options.imageScale)} to ${imageScale}`);
  }

  const allPages = doc.getPages();
  const targetPages = new Set(parsePageSpec(pageSpec, allPages.length));

  let embeddedImage: Awaited<ReturnType<typeof doc.embedPng>> | null = null;
  if (imageDataUrl) {
    const base64 = imageDataUrl.split(",")[1];
    if (base64) {
      const bin = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      embeddedImage = imageDataUrl.includes("image/png")
        ? await doc.embedPng(bin)
        : await doc.embedJpg(bin);
    }
  }

  const getAnchor = (w: number, h: number, itemW: number, itemH: number): [number, number] => {
    const pad = 42;
    const cols: Record<string, number> = {
      left: pad,
      center: (w - itemW) / 2,
      right: Math.max(pad, w - itemW - pad),
    };
    const rows: Record<string, number> = {
      top: Math.max(pad, h - itemH - pad),
      center: (h - itemH) / 2,
      bottom: pad,
    };
    if (position === "center") return [cols.center, rows.center];
    const [rowKey, colKey] = position.split("-");
    return [cols[colKey] ?? cols.center, rows[rowKey] ?? rows.center];
  };

  let stampedCount = 0;
  let lastComputedFontSize = fontSizeOverride;

  allPages.forEach((page, idx) => {
    if (!targetPages.has(idx + 1)) return;
    stampedCount++;
    const { width, height } = page.getSize();

    if (embeddedImage) {
      const drawW = width * imageScale;
      const drawH = (embeddedImage.height / embeddedImage.width) * drawW;
      if (tiled) {
        const stepX = Math.max(drawW + 40, tileGap);
        const stepY = Math.max(drawH + 40, tileGap);
        for (let y = 20; y < height + drawH; y += stepY) {
          for (let x = 20; x < width + drawW; x += stepX) {
            page.drawImage(embeddedImage, {
              x,
              y,
              width: drawW,
              height: drawH,
              opacity,
              rotate: degrees(angle),
            });
          }
        }
      } else {
        const [x, y] = getAnchor(width, height, drawW, drawH);
        page.drawImage(embeddedImage, {
          x,
          y,
          width: drawW,
          height: drawH,
          opacity,
          rotate: degrees(angle),
        });
      }
      return;
    }

    const fontSize =
      fontSizeOverride >= 10 && fontSizeOverride <= 140
        ? fontSizeOverride
        : Math.max(24, Math.min(54, width / 10));
    lastComputedFontSize = Math.round(fontSize * 10) / 10;
    const textWidth = font.widthOfTextAtSize(text, fontSize);
    const textHeight = fontSize * 0.8;

    if (tiled) {
      const stepX = Math.max(textWidth + 48, tileGap);
      const stepY = Math.max(fontSize * 2.2, tileGap * 0.72);
      for (let y = 24; y < height + fontSize; y += stepY) {
        for (let x = -40; x < width + textWidth; x += stepX) {
          page.drawText(text, {
            x,
            y,
            size: fontSize,
            font,
            color,
            opacity,
            rotate: degrees(angle),
          });
        }
      }
    } else {
      const [x, y] = getAnchor(width, height, textWidth, textHeight);
      page.drawText(text, {
        x,
        y,
        size: fontSize,
        font,
        color,
        opacity,
        rotate: degrees(angle),
      });
    }
  });

  const label = embeddedImage ? "image logo" : `"${text}"`;
  const appliedParams: Record<string, unknown> = embeddedImage
    ? { mode: "image", imageScale, opacity, angle, position, tiled, tileGap, pages: pageSpec }
    : {
        text,
        opacity,
        angle,
        color: parsedColor.hex,
        position,
        tiled,
        tileGap,
        fontSize: lastComputedFontSize,
        pages: pageSpec,
      };

  return {
    bytes: await doc.save(),
    fileName: `${stripExt(file.name)}-watermarked.pdf`,
    mimeType: "application/pdf",
    summary: `Applied ${label} watermark${tiled ? " (tiled)" : ""} to ${stampedCount} of ${allPages.length} page(s).`,
    appliedParams,
    normalizations,
  };
}

export async function cropPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const normalizations: string[] = [];

  const rawMargin = Number(options.marginPt ?? 36);
  if (!Number.isFinite(rawMargin) || rawMargin < 0) {
    throw new PdfToolError("INVALID_MARGIN", `Invalid crop margin "${String(options.marginPt)}".`);
  }
  const margin = Math.min(200, rawMargin);
  if (margin !== rawMargin) {
    normalizations.push(`marginPt clamped from ${rawMargin} to ${margin}`);
  }

  const pageSpec = String(options.pages ?? "all").trim() || "all";
  const allPages = doc.getPages();
  const targetPages = new Set(parsePageSpec(pageSpec, allPages.length));
  let clampedMinBox = false;

  allPages.forEach((page, idx) => {
    if (!targetPages.has(idx + 1)) return;
    const { width, height } = page.getSize();
    const rawNewW = width - margin * 2;
    const rawNewH = height - margin * 2;
    const newW = Math.max(40, rawNewW);
    const newH = Math.max(40, rawNewH);
    if (newW !== rawNewW || newH !== rawNewH) {
      clampedMinBox = true;
    }
    page.setCropBox(margin, margin, newW, newH);
    page.setMediaBox(margin, margin, newW, newH);
  });

  if (clampedMinBox) {
    normalizations.push("crop box clamped to minimum 40×40 pt");
  }

  return {
    bytes: await doc.save(),
    fileName: `${stripExt(file.name)}-cropped.pdf`,
    mimeType: "application/pdf",
    summary: `Cropped ${margin}pt from all margins across ${targetPages.size} page(s).`,
    appliedParams: { marginPt: margin, pages: pageSpec },
    normalizations,
  };
}

export async function editPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const normalizations: string[] = [];
  const pages = doc.getPages();

  const findText = typeof options.findText === "string" ? options.findText : undefined;
  const replaceText = typeof options.replaceText === "string" ? options.replaceText : undefined;

  // Mode 1: Find & Replace text using pdfjs-dist coordinates
  if (findText !== undefined && replaceText !== undefined) {
    if (!findText.trim()) {
      throw new PdfToolError("EMPTY_FIND_TEXT", "findText cannot be empty.");
    }
    const font = await doc.embedFont(StandardFonts.Helvetica);
    ensurePromiseTry();
    const pdfjs = await import("pdfjs-dist");
    if (typeof window !== "undefined" && pdfjs.GlobalWorkerOptions) {
      pdfjs.GlobalWorkerOptions.workerSrc = "/wasm/pdf.worker.min.mjs";
    }
    const pdfJsDoc = await pdfjs.getDocument({
      data: new Uint8Array(file.bytes),
      useWorkerFetch: false,
    }).promise;

    let replacements = 0;
    for (let i = 0; i < pdfJsDoc.numPages; i++) {
      const pdfPage = await pdfJsDoc.getPage(i + 1);
      const textContent = await pdfPage.getTextContent();
      const targetPage = pages[i];
      for (const item of textContent.items) {
        if (!("str" in item) || !item.str.includes(findText)) continue;
        const tx = item.transform[4];
        const ty = item.transform[5];
        const itemW = Math.max(item.width || 0, findText.length * 6);
        const itemH = Math.max(Math.abs(item.height || 0), Math.abs(item.transform[3] || 11), 10);
        const updated = item.str.split(findText).join(replaceText);

        targetPage.drawRectangle({
          x: tx - 1,
          y: ty - 2,
          width: itemW + 4,
          height: itemH + 4,
          color: rgb(1, 1, 1),
        });
        targetPage.drawText(updated, {
          x: tx,
          y: ty,
          size: itemH,
          font,
          color: rgb(0.08, 0.1, 0.16),
        });
        replacements++;
      }
    }

    if (replacements === 0) {
      throw new PdfToolError(
        "TEXT_NOT_FOUND",
        `Could not find "${findText}" in the PDF.`
      );
    }

    return {
      bytes: await doc.save(),
      fileName: `${stripExt(file.name)}-edited.pdf`,
      mimeType: "application/pdf",
      summary: `Replaced ${replacements} occurrence(s) of "${findText}" with "${replaceText}".`,
      appliedParams: { findText, replaceText, replacements },
      normalizations,
    };
  }

  // Mode 2: Insert text at explicit coordinates
  const rawText = typeof options.text === "string" ? options.text.trim() : "";
  if (!rawText) {
    throw new PdfToolError(
      "MISSING_EDIT_TEXT",
      'Provide either "text" to insert or both "findText" and "replaceText".'
    );
  }

  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const requestedPage = Number(options.page ?? 1);
  const pageIdx = Math.min(pages.length - 1, Math.max(0, Math.round(requestedPage) - 1));
  if (pageIdx + 1 !== requestedPage && options.page !== undefined) {
    normalizations.push(`page clamped from ${requestedPage} to ${pageIdx + 1}`);
  }
  const x = Number(options.x ?? 50);
  const y = Number(options.y ?? 740);

  pages[pageIdx].drawText(rawText, {
    x,
    y,
    size: 14,
    font,
    color: rgb(0.08, 0.1, 0.16),
  });

  return {
    bytes: await doc.save(),
    fileName: `${stripExt(file.name)}-edited.pdf`,
    mimeType: "application/pdf",
    summary: `Inserted text "${rawText}" on page ${pageIdx + 1}.`,
    appliedParams: { text: rawText, page: pageIdx + 1, x, y },
    normalizations,
  };
}
