"use client";

import { HtmlToPdfEditor, ImagesToPdfEditor } from "./ImageAndHtmlEditors";
import { ImageStudioEditor } from "./ImageStudioEditor";
import { MergeCompareEditor } from "./MergeCompareEditor";
import { PageCanvasEditor } from "./PageCanvasEditor";
import { PageGridEditor } from "./PageGridEditor";
import { PresetCardsEditor } from "./PresetCardsEditor";
import { RedactStudio } from "./RedactStudio";
import { WatermarkStudio } from "./WatermarkStudio";
import type { VisualToolEditorProps } from "./types";

const PAGE_GRID_TOOLS = new Set([
  "remove-pages",
  "extract-pages",
  "organize-pdf",
  "rotate-pdf",
  "split-pdf",
]);

const MERGE_COMPARE_TOOLS = new Set(["merge-pdf", "compare-pdf"]);

const PAGE_CANVAS_TOOLS = new Set([
  "crop-pdf",
  "add-page-numbers",
  "edit-pdf",
  "sign-pdf",
]);

const IMAGE_TOOLS = new Set(["jpg-to-pdf", "scan-to-pdf"]);

export function VisualToolEditor(props: VisualToolEditorProps) {
  const { slug } = props.tool;

  if (slug === "redact-pdf") {
    return <RedactStudio {...props} />;
  }
  if (slug === "add-watermark") {
    return <WatermarkStudio {...props} />;
  }
  if (PAGE_GRID_TOOLS.has(slug)) {
    return <PageGridEditor {...props} />;
  }
  if (MERGE_COMPARE_TOOLS.has(slug)) {
    return <MergeCompareEditor {...props} />;
  }
  if (PAGE_CANVAS_TOOLS.has(slug)) {
    return <PageCanvasEditor {...props} />;
  }
  if (props.tool.category === "image") {
    return <ImageStudioEditor {...props} />;
  }
  if (IMAGE_TOOLS.has(slug)) {
    return <ImagesToPdfEditor {...props} />;
  }
  if (slug === "html-to-pdf") {
    return <HtmlToPdfEditor {...props} />;
  }
  return <PresetCardsEditor {...props} />;
}
