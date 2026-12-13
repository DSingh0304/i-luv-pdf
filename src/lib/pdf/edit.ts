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

export async function addWatermark(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const text = String(options.text ?? "CONFIDENTIAL");
  const opacity = Math.min(1, Math.max(0.05, Number(options.opacity ?? 0.25)));

  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const fontSize = Math.max(24, Math.min(54, width / 10));
    page.drawText(text, {
      x: width * 0.2,
      y: height * 0.42,
      size: fontSize,
      font,
      color: rgb(0.85, 0.12, 0.28),
      opacity,
      rotate: degrees(35),
    });
  }

  return {
    bytes: await doc.save(),
    fileName: `${stripExt(file.name)}-watermarked.pdf`,
    mimeType: "application/pdf",
    summary: `Applied "${text}" watermark across ${doc.getPageCount()} page(s).`,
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
