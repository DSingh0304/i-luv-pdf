import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { runPdfPipeline } from "./pipeline";
import { processTool } from "./processors";
import type { InputFilePayload } from "../tools/types";

async function makeSamplePdf(pageCount: number, name = "sample.pdf"): Promise<InputFilePayload> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`Page ${i + 1}`, { x: 50, y: 750, size: 18 });
  }
  return {
    name,
    mimeType: "application/pdf",
    bytes: await doc.save(),
  };
}

describe("PDF processors & pipeline", () => {
  it("merges two PDFs and hits cache on repeat call", async () => {
    const a = await makeSamplePdf(2, "a.pdf");
    const b = await makeSamplePdf(3, "b.pdf");

    const first = await processTool("merge-pdf", [a, b], {});
    expect(first.fromCache).toBe(false);
    const mergedDoc = await PDFDocument.load(first.bytes);
    expect(mergedDoc.getPageCount()).toBe(5);

    const second = await processTool("merge-pdf", [a, b], {});
    expect(second.fromCache).toBe(true);
    expect(second.bytes.length).toBe(first.bytes.length);
  });

  it("splits, removes, extracts, and organizes pages", async () => {
    const pdf = await makeSamplePdf(4);

    const splitZip = await processTool("split-pdf", [pdf], {
      mode: "every_n",
      everyN: 2,
    });
    expect(splitZip.mimeType).toBe("application/zip");

    const removed = await processTool("remove-pages", [pdf], { pages: "2,4" });
    expect((await PDFDocument.load(removed.bytes)).getPageCount()).toBe(2);

    const extracted = await processTool("extract-pages", [pdf], {
      pages: "1,3",
      asZip: false,
    });
    expect((await PDFDocument.load(extracted.bytes)).getPageCount()).toBe(2);

    const organized = await processTool("organize-pdf", [pdf], {
      order: "4,3,2,1",
    });
    expect((await PDFDocument.load(organized.bytes)).getPageCount()).toBe(4);
  });

  it("rotates, numbers, watermarks, crops, edits, signs, and redacts", async () => {
    const pdf = await makeSamplePdf(2);

    const rotated = await processTool("rotate-pdf", [pdf], {
      angle: 90,
      pages: "1",
    });
    const rotDoc = await PDFDocument.load(rotated.bytes);
    expect(rotDoc.getPage(0).getRotation().angle).toBe(90);
    expect(rotDoc.getPage(1).getRotation().angle).toBe(0);

    const numbered = await processTool("add-page-numbers", [pdf], {
      position: "bottom-center",
      startAt: 1,
    });
    expect(numbered.bytes.length).toBeGreaterThan(0);

    const watermarked = await processTool("add-watermark", [pdf], {
      text: "DRAFT",
      opacity: 0.3,
    });
    expect(watermarked.bytes.length).toBeGreaterThan(0);

    const cropped = await processTool("crop-pdf", [pdf], { marginPt: 20 });
    expect(cropped.bytes.length).toBeGreaterThan(0);

    const edited = await processTool("edit-pdf", [pdf], {
      text: "Reviewed",
      page: 1,
      x: 50,
      y: 700,
    });
    expect(edited.bytes.length).toBeGreaterThan(0);

    const signed = await processTool("sign-pdf", [pdf], {
      signerName: "Deep Singh",
      page: 1,
    });
    expect(signed.bytes.length).toBeGreaterThan(0);

    const redacted = await processTool("redact-pdf", [pdf], {
      page: 1,
      box: "10,10,50,15",
    });
    expect(redacted.bytes.length).toBeGreaterThan(0);
  });

  it("runs compress, repair, protect, unlock, compare, pdf/a, and html-to-pdf", async () => {
    const a = await makeSamplePdf(2, "doc1.pdf");
    const b = await makeSamplePdf(3, "doc2.pdf");

    const compressed = await processTool("compress-pdf", [a], { level: "balanced" });
    expect((await PDFDocument.load(compressed.bytes)).getPageCount()).toBe(2);

    const repaired = await processTool("repair-pdf", [a], {});
    expect((await PDFDocument.load(repaired.bytes)).getPageCount()).toBe(2);

    const protectedPdf = await processTool("protect-pdf", [a], { password: "secret" });
    expect(protectedPdf.fileName).toContain("-protected.pdf");

    const unlocked = await processTool("unlock-pdf", [a], {});
    expect((await PDFDocument.load(unlocked.bytes)).getPageCount()).toBe(2);

    const compared = await processTool("compare-pdf", [a, b], {});
    expect(compared.fileName).toBe("comparison-report.pdf");

    const pdfa = await processTool("pdf-to-pdfa", [a], { conformance: "2b" });
    expect(pdfa.fileName).toContain("-pdfa.pdf");

    const htmlPdf = await processTool("html-to-pdf", [], {
      html: "<h1>Invoice #42</h1><p>Total: $100</p>",
    });
    expect((await PDFDocument.load(htmlPdf.bytes)).getPageCount()).toBe(1);
  });

  it("chains multiple tools via runPdfPipeline", async () => {
    const a = await makeSamplePdf(1, "p1.pdf");
    const b = await makeSamplePdf(2, "p2.pdf");

    const out = await runPdfPipeline([a, b], [
      { toolSlug: "merge-pdf", options: {} },
      { toolSlug: "rotate-pdf", options: { angle: 180, pages: "all" } },
      { toolSlug: "add-watermark", options: { text: "FINAL", opacity: 0.25 } },
    ]);

    const doc = await PDFDocument.load(out.bytes);
    expect(doc.getPageCount()).toBe(3);
    expect(doc.getPage(0).getRotation().angle).toBe(180);
  });
});
