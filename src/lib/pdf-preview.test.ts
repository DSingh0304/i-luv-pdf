import { describe, expect, it } from "vitest";
import { compactPageNumbers } from "./pdf-preview";

describe("compactPageNumbers", () => {
  it("groups consecutive pages into compact ranges", () => {
    expect(compactPageNumbers([1, 2, 3, 5, 7, 8])).toBe("1-3,5,7-8");
  });

  it("deduplicates and sorts unsorted input", () => {
    expect(compactPageNumbers([4, 2, 3, 2, 9, 1])).toBe("1-4,9");
  });

  it("returns empty string for empty or invalid input", () => {
    expect(compactPageNumbers([])).toBe("");
    expect(compactPageNumbers([0, -2])).toBe("");
  });
});
