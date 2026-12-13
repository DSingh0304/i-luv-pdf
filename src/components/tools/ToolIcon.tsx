import {
  Archive,
  Code2,
  Crop,
  EyeOff,
  FileOutput,
  Files,
  FileText,
  FileType2,
  GitCompare,
  Hash,
  Image,
  Images,
  LayoutGrid,
  Lock,
  Minimize2,
  PenLine,
  Presentation,
  RotateCw,
  ScanLine,
  ScanText,
  Scissors,
  Sheet,
  Signature,
  Stamp,
  Table,
  Trash2,
  Unlock,
  Wrench,
  type LucideIcon,
} from "lucide-react";

const ICON_MAP: Record<string, LucideIcon> = {
  Archive,
  Code2,
  Crop,
  EyeOff,
  FileOutput,
  Files,
  FileText,
  FileType2,
  GitCompare,
  Hash,
  Image,
  Images,
  LayoutGrid,
  Lock,
  Minimize2,
  PenLine,
  Presentation,
  RotateCw,
  ScanLine,
  ScanText,
  Scissors,
  Sheet,
  Signature,
  Stamp,
  Table,
  Trash2,
  Unlock,
  Wrench,
};

export function ToolIcon({
  name,
  className = "h-5 w-5",
  color,
}: {
  name: string;
  className?: string;
  color?: string;
}) {
  const Icon = ICON_MAP[name] ?? FileText;
  return <Icon className={className} style={color ? { color } : undefined} />;
}
