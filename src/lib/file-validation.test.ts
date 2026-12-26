import { describe, expect, it } from "vitest";
import {
  formatBytes,
  isPdfFileMeta,
  matchesAccept,
  MAX_AI_PDFS,
  readAndValidatePdf,
} from "./file-validation";

describe("file-validation helpers", () => {
  it("enforces MAX_AI_PDFS = 5", () => {
    expect(MAX_AI_PDFS).toBe(5);
  });

  it("formats bytes cleanly", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(2 * 1024 * 1024)).toBe("2.00 MB");
  });

  it("matches accept filters by extension and MIME", () => {
    const pdf = new File(["%PDF-1.4"], "doc.pdf", { type: "application/pdf" });
    const png = new File(["png"], "img.png", { type: "image/png" });
    expect(matchesAccept(pdf, ".pdf,application/pdf")).toBe(true);
    expect(matchesAccept(png, ".pdf,application/pdf")).toBe(false);
    expect(matchesAccept(png, "image/jpeg,image/png")).toBe(true);
  });

  it("rejects non-PDF files and fake PDFs missing magic bytes", async () => {
    const txt = new File(["hello"], "notes.txt", { type: "text/plain" });
    expect(isPdfFileMeta(txt)).toBe(false);
    const txtRes = await readAndValidatePdf(txt);
    expect(txtRes.ok).toBe(false);

    const fakePdf = new File(["not a real pdf"], "fake.pdf", {
      type: "application/pdf",
    });
    const fakeRes = await readAndValidatePdf(fakePdf);
    expect(fakeRes.ok).toBe(false);

    const realPdf = new File(["%PDF-1.7\n"], "real.pdf", {
      type: "application/pdf",
    });
    const realRes = await readAndValidatePdf(realPdf);
    expect(realRes.ok).toBe(true);
  });
});
