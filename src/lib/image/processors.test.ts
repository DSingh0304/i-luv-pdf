import { describe, expect, it } from "vitest";
import { reflexionValidateActions } from "../ai/orchestrator";
import { planActionsLocallyDetailed } from "../ai/planner";
import { validateToolOptions } from "../ai/tool-specs";
import { PROCESSOR_MAP, processTool } from "../pdf/processors";
import { TOOL_CATALOG } from "../tools/registry";
import { PdfToolError } from "../tools/types";
import {
  encodeBmpFromRgba,
  stripJpegMetadataLossless,
  stripPngMetadataLossless,
} from "./processors";

const TINY_PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/j0EAAAAASUVORK5CYII=",
    "base64"
  )
);

function buildPngWithTextChunk(): Uint8Array {
  // Insert a valid tEXt chunk right after IHDR (byte 8 + 25 = 33)
  const keyVal = Buffer.from("Author\0SecretCamera");
  const chunk = Buffer.alloc(12 + keyVal.length);
  chunk.writeUInt32BE(keyVal.length, 0);
  chunk.write("tEXt", 4, 4, "ascii");
  keyVal.copy(chunk, 8);
  // CRC left zeroed (chunk parser checks length and type)
  return Uint8Array.from(
    Buffer.concat([
      Buffer.from(TINY_PNG.slice(0, 33)),
      chunk,
      Buffer.from(TINY_PNG.slice(33)),
    ])
  );
}

function buildMinimalJpegWithExif(): Uint8Array {
  // SOI + APP0 (length 6) + APP1 EXIF (length 10) + COM (length 6) + SOS + EOI
  return Uint8Array.from([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x06, 0x4a, 0x46, 0x49, 0x46,
    0xff, 0xe1, 0x00, 0x0a, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x11, 0x22,
    0xff, 0xfe, 0x00, 0x06, 0x48, 0x69, 0x21, 0x21,
    0xff, 0xda, 0x00, 0x02, 0xab, 0xcd,
    0xff, 0xd9,
  ]);
}

describe("Image tools suite", () => {
  const imageTools = TOOL_CATALOG.filter((t) => t.category === "image");

  it("registers all 10 image tools in TOOL_CATALOG, PROCESSOR_MAP, and option schemas", () => {
    expect(imageTools.length).toBe(10);
    for (const tool of imageTools) {
      expect(PROCESSOR_MAP[tool.slug]).toBeTypeOf("function");
      const valid = validateToolOptions(tool.slug, {});
      expect(valid.ok).toBe(true);
    }
  });

  it("encodes a valid 24-bit BMP buffer from RGBA pixels", () => {
    const rgba = new Uint8ClampedArray([
      255, 0, 0, 255,
      0, 255, 0, 255,
    ]);
    const bmp = encodeBmpFromRgba(rgba, 2, 1);
    expect(bmp[0]).toBe(0x42); // 'B'
    expect(bmp[1]).toBe(0x4d); // 'M'
    // 2px * 3 bytes = 6 -> padded to 8 bytes + 54 header = 62
    expect(bmp.length).toBe(62);
  });

  it("losslessly strips EXIF/APP1 and COM segments from JPEG while preserving APP0 and SOS", () => {
    const dirty = buildMinimalJpegWithExif();
    const clean = stripJpegMetadataLossless(dirty);
    const hex = Buffer.from(clean).toString("hex");
    expect(hex).toContain("ffe0"); // APP0 kept
    expect(hex).not.toContain("ffe1"); // APP1 stripped
    expect(hex).not.toContain("fffe"); // COM stripped
    expect(hex).toContain("ffda"); // SOS kept
    expect(hex.endsWith("ffd9")).toBe(true);
  });

  it("losslessly strips tEXt/eXIf metadata chunks from PNG", () => {
    const dirty = buildPngWithTextChunk();
    expect(Buffer.from(dirty).includes(Buffer.from("SecretCamera"))).toBe(true);

    const clean = stripPngMetadataLossless(dirty);
    expect(Buffer.from(clean).includes(Buffer.from("SecretCamera"))).toBe(false);
    expect(clean.length).toBe(TINY_PNG.length);
  });

  it("executes strip-image-metadata end-to-end via processTool", async () => {
    const dirty = buildPngWithTextChunk();
    const out = await processTool(
      "strip-image-metadata",
      [{ name: "photo.png", mimeType: "image/png", bytes: dirty }],
      { mode: "lossless" }
    );
    expect(out.mimeType).toBe("image/png");
    expect(out.fileName).toBe("photo-clean.png");
    expect(out.bytes.length).toBe(TINY_PNG.length);
  });

  it("throws a clear PdfToolError when browser Canvas tools run in Node", async () => {
    await expect(
      processTool(
        "image-converter",
        [{ name: "pic.png", mimeType: "image/png", bytes: TINY_PNG }],
        { targetFormat: "webp", quality: 85 }
      )
    ).rejects.toThrow(PdfToolError);
  });

  it("plans multi-step image workflows and asks clarification for missing image watermark text", () => {
    const plan = planActionsLocallyDetailed({
      prompt: "Resize width 800px, make grayscale, and convert to webp",
      pageCount: 0,
      fileCount: 1,
      hasImages: true,
    });
    expect(plan.actions.map((a) => a.toolSlug)).toEqual([
      "image-converter",
      "resize-image",
      "image-filters",
    ]);
    for (const action of plan.actions) {
      expect(validateToolOptions(action.toolSlug, action.options).ok).toBe(true);
    }

    const ask = planActionsLocallyDetailed({
      prompt: "watermark image",
      pageCount: 0,
      fileCount: 1,
      hasImages: true,
    });
    expect(ask.actions).toHaveLength(0);
    expect(ask.clarificationTool).toBe("watermark-image");
    expect(ask.clarificationParam).toBe("text");

    const grounded = reflexionValidateActions(
      plan.actions.map((a) => ({
        toolSlug: a.toolSlug,
        label: a.label,
        reason: a.reason,
        options: a.options,
      })),
      {
        pageCount: 0,
        fileCount: 1,
        hasImages: true,
        userPrompt: "Resize width 800px, make grayscale, and convert to webp",
      },
      "cfai"
    );
    expect(grounded.ok).toBe(true);
    expect(grounded.clarification).toBeUndefined();
    expect(grounded.validatedActions).toHaveLength(3);
  });
});
