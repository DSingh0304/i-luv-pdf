"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search, ShieldCheck, Sparkles, Workflow } from "lucide-react";
import {
  CATEGORY_LABELS,
  getCompatibleToolsForMime,
  TOOL_CATALOG,
} from "@/lib/tools/registry";
import type { ToolCategory } from "@/lib/tools/types";
import { UniversalDropzone } from "../dropzone/UniversalDropzone";
import { AdSlot } from "../monetization/AdSlot";
import { SupportBmcCard } from "../monetization/SupportBmcCard";
import { ToolIcon } from "./ToolIcon";

const CATEGORIES = Object.keys(CATEGORY_LABELS) as ("all" | ToolCategory)[];

export function HomeClient() {
  const [droppedFiles, setDroppedFiles] = useState<File[]>([]);
  const [category, setCategory] = useState<"all" | ToolCategory>("all");
  const [search, setSearch] = useState("");

  const compatibleTools = useMemo(() => {
    if (droppedFiles.length === 0) return null;
    const firstMime = droppedFiles[0].type || "application/pdf";
    return getCompatibleToolsForMime(firstMime);
  }, [droppedFiles]);

  const filteredTools = useMemo(() => {
    const base = compatibleTools ?? TOOL_CATALOG;
    return base.filter((t) => {
      if (category !== "all" && t.category !== category) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.slug.includes(q)
      );
    });
  }, [compatibleTools, category, search]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Hero */}
      <section className="mx-auto max-w-3xl text-center">
        <div
          className="mb-4 inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-semibold"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-default)",
            color: "var(--status-success)",
          }}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>29 Free PDF Tools · Browser-First Privacy · 100% Cloudflare Serverless</span>
        </div>

        <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">
          Every PDF tool you need,{" "}
          <span style={{ color: "var(--brand-primary)" }}>zero friction</span>.
        </h1>
        <p
          className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed sm:text-base"
          style={{ color: "var(--text-secondary)" }}
        >
          Merge, split, compress, convert, OCR, sign, and redact PDFs directly in
          your browser. No paywalls, no watermarks, and instant tool chaining.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/workbench"
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white transition-transform hover:-translate-y-0.5"
            style={{ backgroundColor: "var(--brand-primary)" }}
          >
            <Sparkles className="h-4 w-4" />
            <span>Try AI PDF Workbench</span>
          </Link>
          <Link
            href="/pipeline"
            className="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
            }}
          >
            <Workflow className="h-4 w-4" style={{ color: "var(--brand-primary)" }} />
            <span>Multi-Step Pipeline Builder</span>
          </Link>
        </div>
      </section>

      {/* Universal Dropzone */}
      <section className="mx-auto mt-8 max-w-3xl">
        <UniversalDropzone
          compact
          accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.pptx,.html"
          files={droppedFiles}
          onFilesChange={setDroppedFiles}
          hint="Drop any PDF, image, or Office file to see matching tools"
        />

        {compatibleTools && (
          <div
            className="mt-3 flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs"
            style={{
              backgroundColor: "var(--brand-tint)",
              borderColor: "var(--brand-primary)",
            }}
          >
            <span className="flex items-center gap-2 font-semibold">
              <Sparkles className="h-4 w-4" style={{ color: "var(--brand-primary)" }} />
              Showing {compatibleTools.length} compatible tools for{" "}
              {droppedFiles[0].name}
            </span>
            <button
              type="button"
              onClick={() => setDroppedFiles([])}
              className="font-semibold underline"
            >
              Show all
            </button>
          </div>
        )}
      </section>

      {/* Zero-CLS Leaderboard Ad / BMC Fallback */}
      <AdSlot variant="leaderboard" slotId="home-leaderboard" />

      {/* Category Filter & Search */}
      <section className="mt-6 space-y-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className="rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: active
                      ? "var(--brand-primary)"
                      : "var(--bg-surface)",
                    borderColor: active
                      ? "var(--brand-primary)"
                      : "var(--border-default)",
                    color: active ? "#FFFFFF" : "var(--text-secondary)",
                  }}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center gap-2 rounded-xl border px-3 py-2 md:w-64"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
            }}
          >
            <Search className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter tools..."
              className="w-full bg-transparent text-xs outline-none"
            />
          </div>
        </div>

        {/* Tool Grid */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTools.map((tool) => (
            <Link
              key={tool.slug}
              href={`/tools/${tool.slug}`}
              className="group flex flex-col justify-between rounded-2xl border p-5 transition-all hover:-translate-y-0.5 hover:shadow-sm"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-default)",
              }}
            >
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <span
                    className="flex h-10 w-10 items-center justify-center rounded-xl"
                    style={{ backgroundColor: "var(--bg-subtle)" }}
                  >
                    <ToolIcon name={tool.iconName} color={tool.accentColor} />
                  </span>
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase"
                    style={{
                      backgroundColor: "var(--bg-subtle)",
                      color:
                        tool.mode === "client"
                          ? "var(--status-success)"
                          : "var(--text-muted)",
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor:
                          tool.mode === "client"
                            ? "var(--status-success)"
                            : "var(--status-warning)",
                      }}
                    />
                    {tool.mode === "client" ? "Local" : "Edge"}
                  </span>
                </div>

                <h2 className="text-base font-bold">{tool.name}</h2>
                <p
                  className="mt-1 text-xs leading-relaxed"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {tool.description}
                </p>
              </div>

              <div
                className="mt-4 flex items-center gap-1 text-xs font-semibold opacity-80 transition-opacity group-hover:opacity-100"
                style={{ color: "var(--brand-primary)" }}
              >
                <span>Open tool</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Funding Section */}
      <section className="mt-12">
        <SupportBmcCard />
      </section>
    </div>
  );
}
