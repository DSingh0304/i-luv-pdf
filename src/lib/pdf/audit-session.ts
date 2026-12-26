import { PDFDocument } from "pdf-lib";
import type { PlannedToolAction } from "../ai/planner";
import { processTool } from "../pdf/processors";
import type { InputFilePayload, PdfProcessOutput } from "../tools/types";

export interface AuditEntry {
  id: string;
  toolSlug: string;
  label: string;
  options: Record<string, unknown>;
  reverted: boolean;
  summary: string;
  durationMs: number;
}

export interface WorkbenchState {
  originalFiles: InputFilePayload[];
  originalPageCount: number;
  currentOutput: PdfProcessOutput | null;
  currentPageCount: number;
  auditTrail: AuditEntry[];
}

export async function countPdfPages(bytes: Uint8Array): Promise<number> {
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    return doc.getPageCount();
  } catch {
    return 0;
  }
}

/**
 * Replays all non-reverted audit entries deterministically from immutable v0.
 */
export async function replayFromOriginal(
  originalFiles: InputFilePayload[],
  auditTrail: AuditEntry[]
): Promise<{ output: PdfProcessOutput | null; pageCount: number }> {
  const active = auditTrail.filter((entry) => !entry.reverted);
  if (active.length === 0) {
    const first = originalFiles[0];
    if (!first) return { output: null, pageCount: 0 };
    const pages = await countPdfPages(first.bytes);
    return {
      output: {
        bytes: first.bytes,
        fileName: first.name,
        mimeType: first.mimeType,
        summary: "Original document (v0)",
        durationMs: 0,
      },
      pageCount: pages,
    };
  }

  let currentInputs = originalFiles;
  let lastOutput: PdfProcessOutput | null = null;

  for (const step of active) {
    lastOutput = await processTool(step.toolSlug, currentInputs, step.options);
    currentInputs = [
      {
        name: lastOutput.fileName,
        mimeType: lastOutput.mimeType,
        bytes: lastOutput.bytes,
      },
    ];
  }

  const pageCount =
    lastOutput && lastOutput.mimeType === "application/pdf"
      ? await countPdfPages(lastOutput.bytes)
      : 0;

  return { output: lastOutput, pageCount };
}

export async function applyPlannedActions(
  state: WorkbenchState,
  actions: PlannedToolAction[]
): Promise<WorkbenchState> {
  const nextTrail = [...state.auditTrail];

  let currentInputs: InputFilePayload[] = state.currentOutput
    ? [
        {
          name: state.currentOutput.fileName,
          mimeType: state.currentOutput.mimeType,
          bytes: state.currentOutput.bytes,
        },
      ]
    : state.originalFiles;

  let lastOutput = state.currentOutput;

  for (const action of actions) {
    const stepInputs =
      nextTrail.length === 0 &&
      (action.toolSlug === "merge-pdf" || action.toolSlug === "compare-pdf") &&
      state.originalFiles.length >= 2
        ? state.originalFiles
        : currentInputs;

    const out = await processTool(action.toolSlug, stepInputs, action.options);
    nextTrail.push({
      id: action.id,
      toolSlug: action.toolSlug,
      label: action.label,
      options: action.options,
      reverted: false,
      summary: out.summary,
      durationMs: out.durationMs ?? 0,
    });
    lastOutput = out;
    currentInputs = [
      {
        name: out.fileName,
        mimeType: out.mimeType,
        bytes: out.bytes,
      },
    ];
  }

  const currentPageCount =
    lastOutput && lastOutput.mimeType === "application/pdf"
      ? await countPdfPages(lastOutput.bytes)
      : 0;

  return {
    ...state,
    currentOutput: lastOutput,
    currentPageCount,
    auditTrail: nextTrail,
  };
}

export async function toggleAuditEntry(
  state: WorkbenchState,
  entryId: string
): Promise<WorkbenchState> {
  const nextTrail = state.auditTrail.map((entry) =>
    entry.id === entryId ? { ...entry, reverted: !entry.reverted } : entry
  );
  const { output, pageCount } = await replayFromOriginal(
    state.originalFiles,
    nextTrail
  );
  return {
    ...state,
    currentOutput: output,
    currentPageCount: pageCount,
    auditTrail: nextTrail,
  };
}

export async function resetToOriginal(
  state: WorkbenchState
): Promise<WorkbenchState> {
  const { output, pageCount } = await replayFromOriginal(
    state.originalFiles,
    []
  );
  return {
    ...state,
    currentOutput: output,
    currentPageCount: pageCount,
    auditTrail: [],
  };
}
