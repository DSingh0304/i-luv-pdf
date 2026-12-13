import type { Metadata } from "next";
import { AiWorkbench } from "@/components/workbench/AiWorkbench";

export const metadata: Metadata = {
  title: "AI PDF Workbench",
  description:
    "Edit PDFs with natural language, preview planned steps, and selectively revert any change from v0.",
};

export default function WorkbenchPage() {
  return <AiWorkbench />;
}
