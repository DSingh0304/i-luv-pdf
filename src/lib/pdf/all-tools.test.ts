import { Document, Packer, Paragraph, TextRun } from "docx";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import PptxGenJS from "pptxgenjs";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../cache/result-cache";
import { TOOL_CATALOG } from "../tools/registry";
import { PdfToolError, type InputFilePayload } from "../tools/types";
import { applyPlannedActions, type WorkbenchState } from "./audit-session";
import { PROCESSOR_MAP, processTool } from "./processors";
import { extractTextByPage } from "./utils";

async function makePdf(
  pageCount: number,
  name = "doc.pdf",
  bodyPrefix = "Sample content"
): Promise<InputFilePayload> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const p = doc.addPage([595, 842]);
    p.drawText(`${bodyPrefix} Page ${i + 1}`, { x: 50, y: 760, size: 16 });
    p.drawText(`Contact: user${i + 1}@example.com`, { x: 50, y: 720, size: 11 });
  }
  return {
    name,
    mimeType: "application/pdf",
    bytes: await doc.save(),
  };
}

// 1x1 transparent PNG
const TINY_PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/j0EAAAAASUVORK5CYII=",
    "base64"
  )
);

async function makeDocx(): Promise<InputFilePayload> {
  const doc = new Document({
    sections: [
      {
        children: [new Paragraph({ children: [new TextRun("Hello from Word test")] })],
      },
    ],
  });
  return {
    name: "sample.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    bytes: new Uint8Array(await Packer.toBuffer(doc)),
  };
}

async function makeXlsx(): Promise<InputFilePayload> {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Item", "Price"],
    ["Widget", 42],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  return {
    name: "sample.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    bytes: new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })),
  };
}

async function makePptx(slideCount = 11): Promise<InputFilePayload> {
  const pptx = new PptxGenJS();
  for (let i = 1; i <= slideCount; i++) {
    const slide = pptx.addSlide();
    slide.addText(`Slide Marker ${i}`, { x: 1, y: 1, w: 5, h: 1 });
  }
  return {
    name: "deck.pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    bytes: (await pptx.write({ outputType: "uint8array" })) as Uint8Array,
  };
}

describe("Comprehensive wiring test for all 29 PDF tools", () => {
  it("has 1:1 parity between TOOL_CATALOG and PROCESSOR_MAP", () => {
    const catalogSlugs = TOOL_CATALOG.map((t) => t.slug).sort();
    const mapSlugs = Object.keys(PROCESSOR_MAP).sort();
    expect(mapSlugs).toEqual(catalogSlugs);
  });

  it("watermarks PDF with exact text 24429 (verified inside extracted PDF text, never CONFIDENTIAL)", async () => {
    const pdf = await makePdf(2, "invoice.pdf");
    const out = await processTool(
      "add-watermark",
      [pdf],
      { text: "24429", opacity: 0.35 },
      undefined,
      { inputArtifactIds: ["artifact_v0"], outputArtifactId: "artifact_v1", strictValidation: true }
    );

    // Verification receipt
    expect(out.toolSlug).toBe("add-watermark");
    expect(out.toolVersion).toBe("1.0.0");
    expect(out.inputArtifactIds).toEqual(["artifact_v0"]);
    expect(out.outputArtifactId).toBe("artifact_v1");
    expect(out.sha256).toBe(await sha256Hex(out.bytes));
    expect(out.appliedParams?.text).toBe("24429");
    expect(out.appliedParams?.opacity).toBe(0.35);
    expect(out.pagesBefore).toBe(2);
    expect(out.pagesAfter).toBe(2);
    expect(out.sizeBefore).toBe(pdf.bytes.length);
    expect(out.sizeAfter).toBe(out.bytes.length);

    // Verify actual rendered text inside the PDF content!
    const pagesText = await extractTextByPage(out.bytes);
    expect(pagesText[0]).toContain("24429");
    expect(pagesText[1]).toContain("24429");
    expect(pagesText.join(" ")).not.toContain("CONFIDENTIAL");
  });

  it("rejects missing watermark text and wrong option keys instead of silently substituting CONFIDENTIAL", async () => {
    const pdf = await makePdf(1);
    await expect(
      processTool("add-watermark", [pdf], {}, undefined, { strictValidation: true })
    ).rejects.toThrow(/Validation failed/);

    await expect(
      processTool("add-watermark", [pdf], { watermarkText: "24429" }, undefined, {
        strictValidation: true,
      })
    ).rejects.toThrow(/Unrecognized key/);

    await expect(
      processTool("add-watermark", [pdf], { text: "" })
    ).rejects.toThrow(PdfToolError);
  });

  it("flags clamping and normalization accurately in receipts", async () => {
    const pdf = await makePdf(2);
    const wm = await processTool("add-watermark", [pdf], {
      text: "STAMP-99",
      opacity: 2.5,
      tileGap: 20,
      color: "not-a-hex",
    });
    expect(wm.appliedParams?.opacity).toBe(1);
    expect(wm.appliedParams?.tileGap).toBe(80);
    expect(wm.normalizations?.length).toBeGreaterThanOrEqual(3);

    const signed = await processTool("sign-pdf", [pdf], {
      signerName: "Tester",
      page: 99,
    });
    expect(signed.appliedParams?.page).toBe(2);
    expect(signed.normalizations?.[0]).toContain("clamped");

    const prot = await processTool("protect-pdf", [pdf], { password: "secret" });
    expect(prot.appliedParams?.passwordProvided).toBe(true);
    expect(prot.appliedParams).not.toHaveProperty("password");
    expect(prot.normalizations?.length).toBeGreaterThan(0);
  });

  it("preserves full verification metadata on IndexedDB/memory cache hits", async () => {
    const pdf = await makePdf(1, "cache-test.pdf", "UniqueCache");
    const first = await processTool("add-watermark", [pdf], { text: "CACHE-777" });
    expect(first.fromCache).toBe(false);
    const second = await processTool("add-watermark", [pdf], { text: "CACHE-777" });
    expect(second.fromCache).toBe(true);
    expect(second.appliedParams?.text).toBe("CACHE-777");
    expect(second.sha256).toBe(first.sha256);
    expect(second.pagesAfter).toBe(1);
  });

  it("executes all 29 tools end-to-end (with honest Node boundary checks)", async () => {
    const pdfA = await makePdf(4, "a.pdf", "Draft Alpha");
    const pdfB = await makePdf(2, "b.pdf", "Beta");
    const pngFile: InputFilePayload = { name: "img.png", mimeType: "image/png", bytes: TINY_PNG };
    const docxFile = await makeDocx();
    const xlsxFile = await makeXlsx();
    const pptxFile = await makePptx(11);

    const checks: Array<{ slug: string; files: InputFilePayload[]; options: Record<string, unknown> }> = [
      { slug: "merge-pdf", files: [pdfA, pdfB], options: {} },
      { slug: "split-pdf", files: [pdfA], options: { mode: "every_n", everyN: 2 } },
      { slug: "remove-pages", files: [pdfA], options: { pages: "2" } },
      { slug: "extract-pages", files: [pdfA], options: { pages: "1,3", asZip: false } },
      { slug: "organize-pdf", files: [pdfA], options: { order: "4,3,2,1" } },
      { slug: "scan-to-pdf", files: [pngFile], options: { pageSize: "A4", margin: 20 } },
      { slug: "compress-pdf", files: [pdfA], options: { level: "balanced" } },
      { slug: "repair-pdf", files: [pdfA], options: {} },
      { slug: "ocr-pdf", files: [pdfA], options: { language: "eng" } },
      { slug: "jpg-to-pdf", files: [pngFile], options: { pageSize: "Letter", margin: 12 } },
      { slug: "word-to-pdf", files: [docxFile], options: {} },
      { slug: "powerpoint-to-pdf", files: [pptxFile], options: {} },
      { slug: "excel-to-pdf", files: [xlsxFile], options: {} },
      { slug: "html-to-pdf", files: [], options: { html: "<h1>Hello</h1><p>Test</p>" } },
      { slug: "pdf-to-word", files: [pdfA], options: {} },
      { slug: "pdf-to-powerpoint", files: [pdfA], options: {} },
      { slug: "pdf-to-excel", files: [pdfA], options: {} },
      { slug: "pdf-to-pdfa", files: [pdfA], options: { conformance: "2b" } },
      { slug: "rotate-pdf", files: [pdfA], options: { angle: "90", pages: "1" } },
      { slug: "add-page-numbers", files: [pdfA], options: { position: "bottom-right", startAt: 1, format: "Page {n}/{total}" } },
      { slug: "add-watermark", files: [pdfA], options: { text: "24429", opacity: 0.3 } },
      { slug: "crop-pdf", files: [pdfA], options: { marginPt: 20 } },
      { slug: "edit-pdf", files: [pdfA], options: { findText: "Draft", replaceText: "Final" } },
      { slug: "unlock-pdf", files: [pdfA], options: { password: "pw" } },
      { slug: "protect-pdf", files: [pdfA], options: { password: "pw" } },
      { slug: "sign-pdf", files: [pdfA], options: { signerName: "Jane Doe", page: -1 } },
      { slug: "redact-pdf", files: [pdfA], options: { page: 1, box: "10,10,50,15", autoDetectPii: true } },
      { slug: "compare-pdf", files: [pdfA, pdfB], options: {} },
    ];

    for (const c of checks) {
      const out = await processTool(c.slug, c.files, c.options, undefined, {
        strictValidation: true,
        inputArtifactIds: ["artifact_v0"],
        outputArtifactId: `artifact_${c.slug}`,
      });
      expect(out.bytes.length, `${c.slug} bytes`).toBeGreaterThan(0);
      expect(out.sha256, `${c.slug} sha256`).toMatch(/^[0-9a-f]{64}$/);
      expect(out.toolSlug).toBe(c.slug);
      expect(out.toolVersion).toBe("1.0.0");
      expect(out.appliedParams).toBeDefined();

      // Verify powerpoint-to-pdf preserves numeric slide order (slide 2 before slide 10!)
      if (c.slug === "powerpoint-to-pdf") {
        const text = (await extractTextByPage(out.bytes)).join(" ");
        expect(text.indexOf("Slide Marker 2")).toBeLessThan(text.indexOf("Slide Marker 10"));
      }

      // Verify edit-pdf findText/replaceText actually replaced text!
      if (c.slug === "edit-pdf") {
        const text = (await extractTextByPage(out.bytes)).join(" ");
        expect(text).toContain("Final");
      }

      // Verify unlock-pdf actually received password option!
      if (c.slug === "unlock-pdf") {
        expect(out.appliedParams?.passwordProvided).toBe(true);
      }

      // Verify split-pdf ZIP contains expected parts
      if (c.slug === "split-pdf") {
        const zip = await JSZip.loadAsync(out.bytes);
        expect(Object.keys(zip.files).length).toBe(2);
      }
    }

    // pdf-to-jpg requires browser canvas in Node
    await expect(
      processTool("pdf-to-jpg", [pdfA], { dpi: "150", format: "jpeg" }, undefined, {
        strictValidation: true,
      })
    ).rejects.toThrow(/browser canvas/i);
  });

  it("chains immutable artifact IDs through applyPlannedActions with full audit receipts", async () => {
    const v0 = await makePdf(3, "chain.pdf");
    let state: WorkbenchState = {
      originalFiles: [v0],
      originalPageCount: 3,
      currentOutput: {
        bytes: v0.bytes,
        fileName: v0.name,
        mimeType: v0.mimeType,
        summary: "Original (artifact_v0)",
        outputArtifactId: "artifact_v0",
      },
      currentPageCount: 3,
      auditTrail: [],
    };

    state = await applyPlannedActions(state, [
      {
        id: "step1",
        toolSlug: "remove-pages",
        label: "Remove page 2",
        reason: "test",
        options: { pages: "2" },
      },
      {
        id: "step2",
        toolSlug: "add-watermark",
        label: 'Watermark "24429"',
        reason: "test",
        options: { text: "24429", opacity: 0.35 },
      },
    ]);

    expect(state.auditTrail).toHaveLength(2);
    expect(state.auditTrail[0].inputArtifactIds).toEqual(["artifact_v0"]);
    expect(state.auditTrail[0].outputArtifactId).toBe("artifact_v1");
    expect(state.auditTrail[1].inputArtifactIds).toEqual(["artifact_v1"]);
    expect(state.auditTrail[1].outputArtifactId).toBe("artifact_v2");
    expect(state.auditTrail[1].appliedParams?.text).toBe("24429");
    expect(state.auditTrail[1].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(state.currentPageCount).toBe(2);

    const finalText = (await extractTextByPage(state.currentOutput!.bytes)).join(" ");
    expect(finalText).toContain("24429");
    expect(finalText).not.toContain("CONFIDENTIAL");
  });

  it("forks pdf-to-word side-output without breaking subsequent PDF steps like protect-pdf", async () => {
    const v0 = await makePdf(3, "multi.pdf", "Understanding recursion in algorithms");
    let state: WorkbenchState = {
      originalFiles: [v0],
      originalPageCount: 3,
      currentOutput: {
        bytes: v0.bytes,
        fileName: v0.name,
        mimeType: v0.mimeType,
        summary: "Original (artifact_v0)",
        outputArtifactId: "artifact_v0",
      },
      currentPageCount: 3,
      auditTrail: [],
    };

    state = await applyPlannedActions(state, [
      {
        id: "w1",
        toolSlug: "add-watermark",
        label: 'Watermark "24429"',
        reason: "test",
        options: { text: "24429" },
      },
      {
        id: "r1",
        toolSlug: "redact-pdf",
        label: 'Redact "recursion"',
        reason: "test",
        options: { terms: ["recursion"] },
      },
      {
        id: "e1",
        toolSlug: "pdf-to-word",
        label: "Convert to Word (.docx)",
        reason: "test",
        options: {},
      },
      {
        id: "p1",
        toolSlug: "protect-pdf",
        label: "Protect PDF",
        reason: "test",
        options: { password: "valid-password" },
      },
    ]);

    expect(state.auditTrail).toHaveLength(4);
    expect(state.auditTrail[1].appliedParams?.termMatches).toBe(3);
    // pdf-to-word ran on artifact_v2 (PDF), producing artifact_v3 (.docx)
    expect(state.auditTrail[2].inputArtifactIds).toEqual(["artifact_v2"]);
    expect(state.auditTrail[2].outputArtifactId).toBe("artifact_v3");
    // protect-pdf MUST still receive artifact_v2 (PDF), NOT artifact_v3 (.docx)!
    expect(state.auditTrail[3].inputArtifactIds).toEqual(["artifact_v2"]);
    expect(state.auditTrail[3].outputArtifactId).toBe("artifact_v4");
    expect(state.currentOutput?.mimeType).toBe("application/pdf");
  });

  it("rejects malformed inputs instead of silently dropping or defaulting", async () => {
    const pdf = await makePdf(3);
    await expect(processTool("organize-pdf", [pdf], { order: "1,99" })).rejects.toThrow(
      /out-of-range/
    );
    await expect(processTool("html-to-pdf", [], {})).rejects.toThrow(PdfToolError);
    await expect(processTool("redact-pdf", [pdf], { box: "bad,box" })).rejects.toThrow(
      PdfToolError
    );
    await expect(processTool("remove-pages", [pdf], {})).rejects.toThrow(PdfToolError);
    await expect(processTool("extract-pages", [pdf], {})).rejects.toThrow(PdfToolError);
    await expect(processTool("split-pdf", [pdf], { mode: "ranges" })).rejects.toThrow(
      PdfToolError
    );
  });
});
