import { processTool } from "./processors";
import type { InputFilePayload, PdfProcessOutput, ProcessProgress } from "../tools/types";

export interface PipelineStep {
  toolSlug: string;
  options: Record<string, unknown>;
}

/**
 * Clean-room multi-step pipeline engine: passes the output bytes of Step N
 * directly into Step N+1 in memory without intermediate uploads.
 */
export async function runPdfPipeline(
  initialFiles: InputFilePayload[],
  steps: PipelineStep[],
  onProgress?: (p: ProcessProgress) => void
): Promise<PdfProcessOutput> {
  if (steps.length === 0) {
    throw new Error("Pipeline requires at least one step.");
  }

  let currentFiles = initialFiles;
  let lastOutput: PdfProcessOutput | null = null;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const basePct = Math.round((i / steps.length) * 100);
    onProgress?.({
      percent: basePct,
      stage: `Step ${i + 1}/${steps.length}: ${step.toolSlug}`,
    });

    lastOutput = await processTool(step.toolSlug, currentFiles, step.options);
    currentFiles = [
      {
        name: lastOutput.fileName,
        mimeType: lastOutput.mimeType,
        bytes: lastOutput.bytes,
      },
    ];
  }

  onProgress?.({ percent: 100, stage: "Pipeline complete" });
  return lastOutput!;
}
