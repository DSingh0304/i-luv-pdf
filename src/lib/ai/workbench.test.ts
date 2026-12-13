import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { planActionsLocally } from "./planner";
import {
  applyPlannedActions,
  resetToOriginal,
  toggleAuditEntry,
  type WorkbenchState,
} from "../pdf/audit-session";

async function makePdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) {
    doc.addPage([595, 842]).drawText(`Page ${i + 1}`, { x: 40, y: 760, size: 16 });
  }
  return doc.save();
}

describe("AI planner and immutable v0 audit trail", () => {
  it("plans multi-step actions from natural language", () => {
    const actions = planActionsLocally({
      prompt: 'Remove page 2, rotate 90 degrees, and add watermark "DRAFT"',
      pageCount: 4,
      fileCount: 1,
    });
    expect(actions.map((a) => a.toolSlug)).toEqual([
      "remove-pages",
      "rotate-pdf",
      "add-watermark",
    ]);
    expect(actions[0].options.pages).toBe("2");
    expect(actions[1].options.angle).toBe("90");
    expect(actions[2].options.text).toBe("DRAFT");
  });

  it("extracts last page accurately", () => {
    const actions = planActionsLocally({
      prompt: "I just want the last page of the document",
      pageCount: 7,
      fileCount: 1,
    });
    expect(actions).toHaveLength(1);
    expect(actions[0].toolSlug).toBe("extract-pages");
    expect(actions[0].options.pages).toBe("7");
  });

  it("supports selective per-change revert and deterministic replay from v0", async () => {
    const v0 = await makePdf(4);
    let state: WorkbenchState = {
      originalFiles: [{ name: "test.pdf", mimeType: "application/pdf", bytes: v0 }],
      originalPageCount: 4,
      currentOutput: {
        bytes: v0,
        fileName: "test.pdf",
        mimeType: "application/pdf",
        summary: "Original (v0)",
      },
      currentPageCount: 4,
      auditTrail: [],
    };

    const actions = planActionsLocally({
      prompt: "Remove page 1 and rotate 90 degrees",
      pageCount: 4,
      fileCount: 1,
    });

    state = await applyPlannedActions(state, actions);
    expect(state.auditTrail).toHaveLength(2);
    expect(state.currentPageCount).toBe(3);

    // Revert only step #1 (remove-pages); step #2 (rotate-pdf) must remain active on all 4 pages!
    state = await toggleAuditEntry(state, state.auditTrail[0].id);
    expect(state.auditTrail[0].reverted).toBe(true);
    expect(state.auditTrail[1].reverted).toBe(false);
    expect(state.currentPageCount).toBe(4);
    const docAfterRevert = await PDFDocument.load(state.currentOutput!.bytes);
    expect(docAfterRevert.getPage(0).getRotation().angle).toBe(90);

    // Reset to v0
    state = await resetToOriginal(state);
    expect(state.auditTrail).toHaveLength(0);
    expect(state.currentPageCount).toBe(4);
  });
});
