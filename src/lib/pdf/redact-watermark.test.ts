import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { addWatermark } from "./edit";
import { redactPdf } from "./optimize-security";

async function makeMultiPagePdf(pages = 3): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) {
    doc.addPage([595, 842]).drawText(`Page ${i + 1}`, { x: 48, y: 760, size: 18 });
  }
  return doc.save();
}

describe("enhanced redactPdf and addWatermark", () => {
  it("supports multiple redaction boxes across multiple pages with custom color", async () => {
    const bytes = await makeMultiPagePdf(3);
    const out = await redactPdf(
      [{ name: "secret.pdf", mimeType: "application/pdf", bytes }],
      {
        boxes: [
          { page: 1, x: 10, y: 10, w: 30, h: 8, label: "EMAIL" },
          { page: 3, x: 20, y: 40, w: 40, h: 10, label: "SSN" },
        ],
        fillColor: "#111827",
        autoDetectPii: false,
      }
    );
    expect(out.fileName).toBe("secret-redacted.pdf");
    expect(out.summary).toContain("2 region(s)");
    const parsed = await PDFDocument.load(out.bytes);
    expect(parsed.getPageCount()).toBe(3);
  });

  it("supports tiled, colored, rotated, and page-scoped text watermarks", async () => {
    const bytes = await makeMultiPagePdf(4);
    const out = await addWatermark(
      [{ name: "report.pdf", mimeType: "application/pdf", bytes }],
      {
        text: "INTERNAL",
        fontSize: 42,
        opacity: 0.3,
        angle: -45,
        color: "#1D4ED8",
        tiled: true,
        tileGap: 180,
        pages: "odd",
      }
    );
    expect(out.fileName).toBe("report-watermarked.pdf");
    expect(out.summary).toContain("(tiled)");
    expect(out.summary).toContain("2 of 4 page(s)");
  });

  it("supports 3x3 anchor positioning on a specific page subset", async () => {
    const bytes = await makeMultiPagePdf(2);
    const out = await addWatermark(
      [{ name: "memo.pdf", mimeType: "application/pdf", bytes }],
      {
        text: "DRAFT",
        position: "bottom-right",
        color: "#181714",
        pages: "1",
      }
    );
    expect(out.summary).toContain("1 of 2 page(s)");
  });
});
