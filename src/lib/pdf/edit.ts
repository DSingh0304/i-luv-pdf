import { degrees, rgb, StandardFonts } from "pdf-lib";
import type { InputFilePayload, PdfProcessOutput } from "../tools/types";
import { loadPdfSafe, parsePageSpec, stripExt } from "./utils";

export async function rotatePdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const angle = Number(options.angle ?? 90);
  const targetPages = new Set(
    parsePageSpec(String(options.pages ?? "all"), doc.getPageCount())
  );

  doc.getPages().forEach((page, idx) => {
    if (targetPages.has(idx + 1)) {
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + angle) % 360));
    }
  });

  return {
    bytes: await doc.save(),
    fileName: `${stripExt(file.name)}-rotated.pdf`,
    mimeType: "application/pdf",
    summary: `Rotated ${targetPages.size} page(s) by ${angle}°.`,
  };
}

export async function addPageNumbers(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const position = String(options.position ?? "bottom-center");
  const startAt = Number(options.startAt ?? 1);
  const pages = doc.getPages();

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();
    const label = `${startAt + idx}`;
    const textWidth = font.widthOfTextAtSize(label, 11);
    let x = (width - textWidth) / 2;
    let y = 24;

    if (position === "bottom-right") {
      x = width - textWidth - 32;
    } else if (position === "top-right") {
      x = width - textWidth - 32;
      y = height - 32;
    }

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
    summary: `Added page numbers to ${pages.length} page(s).`,
  };
}

function hexToRgbTuple(hex: unknown): [number, number, number] {
  const raw = String(hex ?? "#D91E47").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(raw)) {
    return [
      Number.parseInt(raw.slice(0, 2), 16) / 255,
      Number.parseInt(raw.slice(2, 4), 16) / 255,
      Number.parseInt(raw.slice(4, 6), 16) / 255,
    ];
  }
  return [0.85, 0.12, 0.28];
}

export async function addWatermark(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const text = String(options.text ?? "CONFIDENTIAL");
  const opacity = Math.min(1, Math.max(0.05, Number(options.opacity ?? 0.25)));
  const angle = Number.isFinite(Number(options.angle)) ? Number(options.angle) : 35;
  const colorRgb = hexToRgbTuple(options.color);
  const color = rgb(colorRgb[0], colorRgb[1], colorRgb[2]);
  const position = String(options.position ?? "center");
  const tiled = Boolean(options.tiled);
  const tileGap = Math.max(80, Math.min(400, Number(options.tileGap ?? 180)));
  const fontSizeOverride = Number(options.fontSize ?? 0);
  const pageSpec = String(options.pages ?? "all");
  const imageDataUrl =
    typeof options.imageDataUrl === "string" && options.imageDataUrl.startsWith("data:image/")
      ? options.imageDataUrl
      : null;
  const imageScale = Math.max(0.05, Math.min(1.5, Number(options.imageScale ?? 0.35)));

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
  return {
    bytes: await doc.save(),
    fileName: `${stripExt(file.name)}-watermarked.pdf`,
    mimeType: "application/pdf",
    summary: `Applied ${label} watermark${tiled ? " (tiled)" : ""} to ${stampedCount} of ${allPages.length} page(s).`,
  };
}

export async function cropPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const margin = Math.max(0, Number(options.marginPt ?? 36));

  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const newW = Math.max(40, width - margin * 2);
    const newH = Math.max(40, height - margin * 2);
    page.setCropBox(margin, margin, newW, newH);
    page.setMediaBox(margin, margin, newW, newH);
  }

  return {
    bytes: await doc.save(),
    fileName: `${stripExt(file.name)}-cropped.pdf`,
    mimeType: "application/pdf",
    summary: `Cropped ${margin}pt from all margins across ${doc.getPageCount()} page(s).`,
  };
}

export async function editPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();
  const pageIdx = Math.min(
    pages.length - 1,
    Math.max(0, Number(options.page ?? 1) - 1)
  );
  const text = String(options.text ?? "Approved");
  const x = Number(options.x ?? 50);
  const y = Number(options.y ?? 740);

  pages[pageIdx].drawText(text, {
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
    summary: `Inserted text annotation on page ${pageIdx + 1}.`,
  };
}
