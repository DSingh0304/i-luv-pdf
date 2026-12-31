import Link from "next/link";
import { ArrowLeft, FileQuestion, Sparkles } from "lucide-react";

const POPULAR_LINKS = [
  { href: "/tools/merge-pdf", label: "Merge PDF" },
  { href: "/tools/compress-pdf", label: "Compress PDF" },
  { href: "/tools/split-pdf", label: "Split PDF" },
  { href: "/tools/remove-pages", label: "Remove Pages" },
];

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[65vh] max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-line-1 bg-surface text-brand shadow-xs">
        <FileQuestion className="h-7 w-7" />
      </div>
      <span className="font-mono text-xs font-semibold uppercase tracking-widest text-ink-3">
        404 · Page Not Found
      </span>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink-1 sm:text-3xl">
        This page does not exist
      </h1>
      <p className="mt-2.5 max-w-md text-sm leading-relaxed text-ink-2">
        The PDF tool or page you requested could not be found. Pick a tool from the
        workspace or describe what you need to the AI Assistant.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-brand-ink transition-opacity hover:opacity-90"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to All Tools</span>
        </Link>
        <Link
          href="/ai"
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-line-1 bg-surface px-4 py-2 text-xs font-semibold text-ink-1 hover:border-line-2"
        >
          <Sparkles className="h-3.5 w-3.5 text-brand" />
          <span>Open AI Assistant</span>
        </Link>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
        {POPULAR_LINKS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="rounded-lg border border-line-1 bg-subtle px-3 py-1.5 text-xs font-medium text-ink-2 hover:border-line-2 hover:text-ink-1"
          >
            {item.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
