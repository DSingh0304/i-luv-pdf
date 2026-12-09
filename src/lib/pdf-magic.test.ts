import { describe, expect, it } from "vitest";
import { isPdfMagicBytes } from "./pdf-magic";

describe("isPdfMagicBytes", () => {
  it("returns true for valid %PDF- header bytes", () => {
    const valid = new TextEncoder().encode("%PDF-1.7\n");
    expect(isPdfMagicBytes(valid)).toBe(true);
  });

  it("returns false for non-PDF or empty bytes", () => {
    expect(isPdfMagicBytes(new Uint8Array())).toBe(false);
    expect(isPdfMagicBytes(new TextEncoder().encode("PK\x03\x04"))).toBe(false);
  });
});
