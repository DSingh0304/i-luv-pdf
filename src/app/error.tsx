"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AlertTriangle, ArrowLeft, RotateCcw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Application error boundary:", error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[65vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-err/30 bg-err/10 text-err">
        <AlertTriangle className="h-7 w-7" />
      </div>
      <span className="font-mono text-xs font-semibold uppercase tracking-widest text-ink-3">
        Unexpected Error
      </span>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink-1">
        Something went wrong
      </h1>
      <p className="mt-2.5 max-w-md text-sm leading-relaxed text-ink-2">
        {error.message || "An unexpected error occurred while rendering this view."}
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-brand-ink transition-opacity hover:opacity-90"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Try Again</span>
        </button>
        <Link
          href="/"
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-line-1 bg-surface px-4 py-2 text-xs font-semibold text-ink-1 hover:border-line-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Home</span>
        </Link>
      </div>
    </div>
  );
}
