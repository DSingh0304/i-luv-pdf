import { PDFDocument } from "pdf-lib";
import type { PlannedToolAction } from "../ai/planner";
import { processTool } from "../pdf/processors";
import type { InputFilePayload, PdfProcessOutput } from "../tools/types";

export interface AuditEntry {
  id: string;
  toolSlug: string;
  toolVersion?: string;
  label: string;
  options: Record<string, unknown>;
  appliedParams?: Record<string, unknown>;
  normalizations?: string[];
  inputArtifactIds?: string[];
  outputArtifactId?: string;
  inputSha256?: string;
  sha256?: string;
  pagesBefore?: number;
  pagesAfter?: number;
  sizeBefore?: number;
  sizeAfter?: number;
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
 * Replays all non-reverted audit entries deterministically from immutable artifact_v0
 * assigning fresh immutable artifact IDs (artifact_v1, artifact_v2, ...).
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
        summary: "Original document (artifact_v0)",
        outputArtifactId: "artifact_v0",
        pagesAfter: pages,
        sizeAfter: first.bytes.length,
        durationMs: 0,
      },
      pageCount: pages,
    };
  }

  let currentInputs = originalFiles;
  let currentArtifactId = "artifact_v0";
  let lastOutput: PdfProcessOutput | null = null;

  for (let i = 0; i < active.length; i++) {
    const step = active[i];
    const nextArtifactId = `artifact_v${i + 1}`;
    const inputArtifactIds =
      i === 0 && originalFiles.length > 1 && (step.toolSlug === "merge-pdf" || step.toolSlug === "compare-pdf")
        ? originalFiles.map((_, idx) => `artifact_v0_${idx}`)
        : [currentArtifactId];

    lastOutput = await processTool(step.toolSlug, currentInputs, step.options, undefined, {
      inputArtifactIds,
      outputArtifactId: nextArtifactId,
    });
    // Advance the active document/image pointer when the step produced a PDF or image!
    if (
      lastOutput.mimeType === "application/pdf" ||
      lastOutput.mimeType.startsWith("image/")
    ) {
      currentArtifactId = nextArtifactId;
      currentInputs = [
        {
          name: lastOutput.fileName,
          mimeType: lastOutput.mimeType,
          bytes: lastOutput.bytes,
        },
      ];
    }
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

  let currentArtifactId =
    state.currentOutput?.outputArtifactId ??
    `artifact_v${state.auditTrail.filter((e) => !e.reverted).length}`;
  let lastOutput = state.currentOutput;

  for (const action of actions) {
    const useAllOriginals =
      nextTrail.length === 0 &&
      (action.toolSlug === "merge-pdf" || action.toolSlug === "compare-pdf") &&
      state.originalFiles.length >= 2;

    const stepInputs = useAllOriginals ? state.originalFiles : currentInputs;
    const inputArtifactIds = useAllOriginals
      ? state.originalFiles.map((_, idx) => `artifact_v0_${idx}`)
      : [currentArtifactId];
    const nextArtifactId = `artifact_v${nextTrail.length + 1}`;

    const out = await processTool(action.toolSlug, stepInputs, action.options, undefined, {
      inputArtifactIds,
      outputArtifactId: nextArtifactId,
      strictValidation: true,
    });

    nextTrail.push({
      id: action.id,
      toolSlug: action.toolSlug,
      toolVersion: out.toolVersion,
      label: action.label,
      options: action.options,
      appliedParams: out.appliedParams,
      normalizations: out.normalizations,
      inputArtifactIds: out.inputArtifactIds,
      outputArtifactId: out.outputArtifactId,
      inputSha256: out.inputSha256,
      sha256: out.sha256,
      pagesBefore: out.pagesBefore,
      pagesAfter: out.pagesAfter,
      sizeBefore: out.sizeBefore,
      sizeAfter: out.sizeAfter,
      reverted: false,
      summary: out.summary,
      durationMs: out.durationMs ?? 0,
    });
    lastOutput = out;
    // Fork side-output exports (.docx/.xlsx/.pptx/.zip) without overwriting the active PDF input!
    if (out.mimeType === "application/pdf") {
      currentArtifactId = nextArtifactId;
      currentInputs = [
        {
          name: out.fileName,
          mimeType: out.mimeType,
          bytes: out.bytes,
        },
      ];
    }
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
