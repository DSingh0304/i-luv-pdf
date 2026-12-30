import type { PdfToolDefinition } from "@/lib/tools/types";
import type { DropzoneFileItem } from "../../ui/FileDropzone";

export interface VisualToolEditorProps {
  tool: PdfToolDefinition;
  files: DropzoneFileItem[];
  onFilesChange: (next: DropzoneFileItem[]) => void;
  options: Record<string, unknown>;
  onOptionsChange: (next: Record<string, unknown>) => void;
  compact?: boolean;
}
