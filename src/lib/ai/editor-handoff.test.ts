import { describe, expect, it } from "vitest";
import { getToolBySlug } from "../tools/registry";
import {
  buildActiveEditorFiles,
  buildEditorSeedOptions,
  maskSensitiveOptions,
} from "./editor-handoff";

describe("AI-to-VisualToolEditor state handoff", () => {
  it("preserves AI-extracted watermark text verbatim without substituting CONFIDENTIAL", () => {
    const tool = getToolBySlug("add-watermark")!;
    const seeded = buildEditorSeedOptions(tool, { text: "24429", opacity: 0.4 });
    expect(seeded.text).toBe("24429");
    expect(seeded.opacity).toBe(0.4);
  });

  it("leaves missing clarification parameter empty instead of filling defaults", () => {
    const watermarkTool = getToolBySlug("add-watermark")!;
    const missingText = buildEditorSeedOptions(watermarkTool, {}, "text");
    expect(missingText.text).toBe("");

    const protectTool = getToolBySlug("protect-pdf")!;
    const missingPw = buildEditorSeedOptions(protectTool, {}, "password");
    expect(missingPw.password).toBe("");
  });

  it("preserves redact-pdf terms verbatim and masks passwords for display", () => {
    const redactTool = getToolBySlug("redact-pdf")!;
    const seeded = buildEditorSeedOptions(redactTool, {
      terms: ["recursion", "SSN"],
      autoDetectPii: false,
    });
    expect(seeded.terms).toEqual(["recursion", "SSN"]);
    expect(seeded.autoDetectPii).toBe(false);

    const masked = maskSensitiveOptions({ password: "super-secret-password", page: 1 });
    expect(masked.password).toBe("••••••••");
    expect(masked.page).toBe(1);
  });

  it("wraps active PDF artifact for single-doc tools and all PDFs for merge-pdf", () => {
    const f1 = new File([new Uint8Array([1, 2, 3])], "a.pdf", {
      type: "application/pdf",
    });
    const f2 = new File([new Uint8Array([4, 5, 6])], "b.pdf", {
      type: "application/pdf",
    });
    const sources = [
      {
        id: "1",
        file: f1,
        payload: { name: "a.pdf", mimeType: "application/pdf", bytes: new Uint8Array([1, 2, 3]) },
        pageCount: 2,
      },
      {
        id: "2",
        file: f2,
        payload: { name: "b.pdf", mimeType: "application/pdf", bytes: new Uint8Array([4, 5, 6]) },
        pageCount: 3,
      },
    ];
    const activeOutput = {
      bytes: new Uint8Array([9, 9, 9]),
      fileName: "a-watermarked.pdf",
      mimeType: "application/pdf",
      summary: "Watermarked",
    };

    const single = buildActiveEditorFiles(sources, activeOutput, "redact-pdf");
    expect(single).toHaveLength(1);
    expect(single[0].file.name).toBe("a-watermarked.pdf");

    const merged = buildActiveEditorFiles(sources, activeOutput, "merge-pdf");
    expect(merged).toHaveLength(2);
  });
});
