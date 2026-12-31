import { AI_TOOL_SPECS, TOOL_SPEC_BY_NAME, type AiToolSpec } from "./tool-specs";

/**
 * Common English function words excluded from BM25 matching so prepositions
 * like "as" or "this" can never rank an unrelated tool (e.g. "mark this as
 * government" matching pdf-to-jpg solely on "as").
 */
const STOPWORDS = new Set([
  "a", "an", "the", "as", "at", "by", "for", "from", "in", "into", "is", "it",
  "of", "on", "or", "to", "up", "and", "but", "not", "no", "be", "am", "are",
  "was", "were", "been", "this", "that", "these", "those", "my", "me", "i",
  "we", "you", "your", "our", "all", "some", "any", "can", "could", "would",
  "should", "will", "just", "also", "then", "than", "with", "without", "do",
  "does", "did", "please", "hey", "hi", "hello", "want", "need", "help", "pdf",
  "pdfs", "file", "files", "doc", "docs", "document", "documents", "make",
  "get", "set", "put", "using", "use", "like", "very", "really", "please",
]);

function tokenize(text: string): string[] {
  const raw = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const filtered = raw.filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok));
  return filtered.length > 0 ? filtered : [];
}

function toolDocText(spec: AiToolSpec): string {
  return [
    spec.name.replace(/-/g, " "),
    spec.category,
    spec.rule,
    spec.keywords.join(" "),
    spec.aliases.map((a) => a.replace(/_/g, " ")).join(" "),
    spec.examples.join(" "),
  ].join(" ");
}

function splitNaturalSpans(prompt: string): string[] {
  const parts = prompt
    .split(/[.;,]|\b(?:and then|then|also|and)\b/i)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3);
  const spans = [prompt.trim()];
  if (parts.length > 1) {
    spans.push(...parts.slice(0, 6));
  }
  return spans;
}

/**
 * Lightweight BM25Okapi + Clause-Splitting RRF Tool Retriever
 * Ported from src-working/app/tool_registry.py for zero-dependency
 * Cloudflare Workers execution.
 */
export class Bm25ToolRetriever {
  private readonly catalog: AiToolSpec[];
  private readonly docTokens: string[][];
  private readonly docFreq: Map<string, number>;
  private readonly avgDocLen: number;
  private readonly k1 = 1.5;
  private readonly b = 0.75;

  constructor(catalog: AiToolSpec[] = AI_TOOL_SPECS) {
    this.catalog = catalog;
    this.docTokens = catalog.map((s) => tokenize(toolDocText(s)));
    this.docFreq = new Map<string, number>();

    let totalLen = 0;
    for (const tokens of this.docTokens) {
      totalLen += tokens.length;
      const seen = new Set(tokens);
      for (const tok of seen) {
        this.docFreq.set(tok, (this.docFreq.get(tok) ?? 0) + 1);
      }
    }
    this.avgDocLen = catalog.length > 0 ? totalLen / catalog.length : 1;
  }

  private scoreBm25(queryTokens: string[]): number[] {
    const n = this.catalog.length;
    const scores = new Array<number>(n).fill(0);
    if (queryTokens.length === 0) return scores;

    for (let i = 0; i < n; i++) {
      const tokens = this.docTokens[i];
      const dl = tokens.length;
      const tfMap = new Map<string, number>();
      for (const t of tokens) {
        tfMap.set(t, (tfMap.get(t) ?? 0) + 1);
      }
      let score = 0;
      for (const qt of queryTokens) {
        const tf = tfMap.get(qt) ?? 0;
        if (tf === 0) continue;
        const df = this.docFreq.get(qt) ?? 0;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        const denom = tf + this.k1 * (1 - this.b + this.b * (dl / this.avgDocLen));
        score += idf * ((tf * (this.k1 + 1)) / denom);
      }
      scores[i] = score;
    }
    return scores;
  }

  retrieve(
    prompt: string,
    options?: {
      topK?: number;
      fileCount?: number;
      hasImages?: boolean;
      officeExts?: string[];
    }
  ): AiToolSpec[] {
    const topK = options?.topK ?? 6;
    const spans = splitNaturalSpans(prompt);
    const rrfScores = new Map<string, number>();
    for (const s of this.catalog) {
      rrfScores.set(s.name, 0);
    }

    const spanTopHits: string[] = [];

    spans.forEach((span, idx) => {
      const weight = idx === 0 ? 1.4 : 1.0;
      const qTokens = tokenize(span);
      const bm25 = this.scoreBm25(qTokens);
      const ranked = bm25
        .map((score, toolIdx) => ({ score, toolIdx }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score);

      const spanScores = new Map<string, number>();
      ranked.slice(0, 10).forEach((entry, rankIdx) => {
        const name = this.catalog[entry.toolIdx].name;
        const delta = weight / (45 + rankIdx + 1);
        rrfScores.set(name, (rrfScores.get(name) ?? 0) + delta);
        spanScores.set(name, (spanScores.get(name) ?? 0) + delta);
      });

      // Exact alias / slug substring boost
      const lowerSpan = span.toLowerCase();
      for (const spec of this.catalog) {
        const phrases = [
          spec.name,
          spec.name.replace(/-/g, " "),
          ...spec.aliases.map((a) => a.replace(/_/g, " ")),
        ];
        if (phrases.some((p) => p.length >= 4 && lowerSpan.includes(p))) {
          const bonus = weight * 0.03;
          rrfScores.set(spec.name, (rrfScores.get(spec.name) ?? 0) + bonus);
          spanScores.set(spec.name, (spanScores.get(spec.name) ?? 0) + bonus);
        }
      }

      if (idx > 0 && spanScores.size > 0) {
        const best = Array.from(spanScores.entries()).sort((a, b) => b[1] - a[1])[0][0];
        if (!spanTopHits.includes(best)) {
          spanTopHits.push(best);
        }
      }
    });

    // Session-state availability priors (mirrors src-working)
    if ((options?.fileCount ?? 1) >= 2) {
      rrfScores.set("merge-pdf", (rrfScores.get("merge-pdf") ?? 0) + 0.015);
      rrfScores.set("compare-pdf", (rrfScores.get("compare-pdf") ?? 0) + 0.01);
    }
    if (options?.hasImages) {
      rrfScores.set("jpg-to-pdf", (rrfScores.get("jpg-to-pdf") ?? 0) + 0.02);
      rrfScores.set("scan-to-pdf", (rrfScores.get("scan-to-pdf") ?? 0) + 0.015);
    }
    const exts = new Set((options?.officeExts ?? []).map((e) => e.toLowerCase()));
    if (exts.has(".doc") || exts.has(".docx")) {
      rrfScores.set("word-to-pdf", (rrfScores.get("word-to-pdf") ?? 0) + 0.04);
    }
    if (exts.has(".xls") || exts.has(".xlsx")) {
      rrfScores.set("excel-to-pdf", (rrfScores.get("excel-to-pdf") ?? 0) + 0.04);
    }
    if (exts.has(".ppt") || exts.has(".pptx")) {
      rrfScores.set("powerpoint-to-pdf", (rrfScores.get("powerpoint-to-pdf") ?? 0) + 0.04);
    }
    if (exts.has(".html") || exts.has(".htm")) {
      rrfScores.set("html-to-pdf", (rrfScores.get("html-to-pdf") ?? 0) + 0.04);
    }

    const sorted = [...this.catalog].sort(
      (a, b) => (rrfScores.get(b.name) ?? 0) - (rrfScores.get(a.name) ?? 0)
    );

    const limit = Math.max(topK, Math.min(8, spans.length + 3));
    const selected: AiToolSpec[] = [];
    const seen = new Set<string>();

    if (sorted.length > 0) {
      selected.push(sorted[0]);
      seen.add(sorted[0].name);
    }

    for (const hit of spanTopHits) {
      if (selected.length >= limit) break;
      const spec = TOOL_SPEC_BY_NAME.get(hit);
      if (spec && !seen.has(spec.name)) {
        selected.push(spec);
        seen.add(spec.name);
      }
    }

    for (const spec of sorted) {
      if (selected.length >= limit) break;
      if (!seen.has(spec.name)) {
        selected.push(spec);
        seen.add(spec.name);
      }
    }

    return selected;
  }
}

export const TOOL_RETRIEVER = new Bm25ToolRetriever();

/**
 * Compact ReAct system prompt exposing ALL 29 PDF tools with exact schemas so
 * lexical retrieval misses can NEVER hide the right tool from the model.
 * Total prompt overhead is ~550 tokens (tiny vs Workers AI context limits).
 */
export function buildReactSystemPrompt(
  tools: AiToolSpec[],
  hasPdf: boolean
): string {
  const lines = [
    "PDF ReAct orchestration agent. Output ONLY a compact JSON array of tool calls (no markdown, no prose).",
    'Format: [{"toolSlug":"...","options":{...}}]',
    "RULES:",
    "1. Choose ONLY tools clearly requested by the user. If the request does not match any tool or is ambiguous, output: [{\"clarify\":\"Concise clarifying question\"}]",
    "2. Include ALL requested actions in the prompt. Pass exact user-supplied values verbatim (watermark text, passwords, page ranges, terms, findText/replaceText). NEVER substitute CONFIDENTIAL/DRAFT unless requested.",
    '3. NEVER invent values the user did not state (e.g. pages:"odd"/"1" for "remove some pages", dpi:300 when not requested, or password:"foo" from another clause).',
    "4. Use ONLY exact option keys from the schema below.",
    "5. Respect Conversation History for follow-ups like 'keep it in pdf', 'skip word', or 'use password X'.",
    '6. If the user is greeting, chatting, asking what you can do, or asking a question about the document (call read_page/search_pdf first if you need PDF text), reply with {"chat":"your helpful concise reply"} instead of forcing a tool edit.',
  ];

  if (hasPdf) {
    lines.push(
      "Inspect tools (call first if PDF text/pages unknown):",
      '- search_pdf:{"query":"str"}',
      '- read_page:{"page":1}'
    );
  }

  lines.push("Tools (exact slug:schema):");
  for (const t of tools) {
    lines.push(`- ${t.name}:${t.schemaHint} (${t.rule})`);
  }

  return lines.join("\n");
}

/**
 * Builds the full-catalog system prompt containing every tool in AI_TOOL_SPECS
 * (0% retrieval miss rate for the 29-tool suite).
 */
export function buildFullCatalogSystemPrompt(hasPdf: boolean): string {
  return buildReactSystemPrompt(AI_TOOL_SPECS, hasPdf);
}
