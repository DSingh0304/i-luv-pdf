import { NextResponse } from "next/server";
import { z } from "zod";
import { planActionsLocally, type PlannedToolAction } from "@/lib/ai/planner";
import { TOOL_CATALOG } from "@/lib/tools/registry";

const PlanRequestSchema = z.object({
  prompt: z.string().min(1).max(1000),
  pageCount: z.number().int().min(0).default(0),
  fileCount: z.number().int().min(0).default(1),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = PlanRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const { prompt, pageCount, fileCount } = parsed.data;
    const baseUrl = process.env.LLM_BASE_URL;
    const apiKey = process.env.LLM_API_KEY;
    const model = process.env.LLM_MODEL || "qwen3.5-2b";

    if (baseUrl && apiKey) {
      try {
        const toolList = TOOL_CATALOG.map((t) => `${t.slug}: ${t.description}`).join("\n");
        const res = await fetch(baseUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            messages: [
              {
                role: "system",
                content: `You are a PDF tool planner. Return ONLY a JSON array of objects: [{"toolSlug":"...","label":"...","reason":"...","options":{}}]. Available tools:\n${toolList}`,
              },
              {
                role: "user",
                content: `PDF pages: ${pageCount}, uploaded files: ${fileCount}. Request: ${prompt}`,
              },
            ],
          }),
          signal: AbortSignal.timeout(12000),
        });

        if (res.ok) {
          const data = (await res.json()) as {
            choices?: { message?: { content?: string } }[];
          };
          const raw = data.choices?.[0]?.message?.content ?? "";
          const match = raw.match(/\[[\s\S]*\]/);
          if (match) {
            const items = JSON.parse(match[0]) as Array<{
              toolSlug?: string;
              label?: string;
              reason?: string;
              options?: Record<string, unknown>;
            }>;
            const validSlugs = new Set(TOOL_CATALOG.map((t) => t.slug));
            const llmActions: PlannedToolAction[] = items
              .filter((x) => x.toolSlug && validSlugs.has(x.toolSlug))
              .map((x, idx) => ({
                id: `llm_${Date.now()}_${idx}`,
                toolSlug: x.toolSlug!,
                label: x.label || x.toolSlug!,
                reason: x.reason || "Planned by AI",
                options: x.options || {},
              }));

            if (llmActions.length > 0) {
              return NextResponse.json({
                source: "llm",
                actions: llmActions,
              });
            }
          }
        }
      } catch {
        // Fall through cleanly to local deterministic planner
      }
    }

    const localActions = planActionsLocally({ prompt, pageCount, fileCount });
    return NextResponse.json({
      source: "local-planner",
      actions: localActions,
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to parse request." },
      { status: 400 }
    );
  }
}
