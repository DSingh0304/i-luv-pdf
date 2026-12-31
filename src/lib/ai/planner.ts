import { TOOL_CATALOG } from "../tools/registry";
import { DESTRUCTIVE_TOOLS, orderActionsByDependencies } from "./tool-specs";

export interface PlannedToolAction {
  id: string;
  toolSlug: string;
  label: string;
  reason: string;
  options: Record<string, unknown>;
  destructive?: boolean;
}

export interface PlanContext {
  prompt: string;
  pageCount: number;
  fileCount: number;
  hasImages?: boolean;
}

export interface LocalPlanOutcome {
  actions: PlannedToolAction[];
  clarification?: string;
  clarificationTool?: string;
  clarificationParam?: string;
}

function makeActionId(): string {
  return `act_${Math.random().toString(36).slice(2, 9)}`;
}

function stripTrailingPunct(value: string): string {
  return value.trim().replace(/[.,;:!?]+$/, "").trim();
}

function isPrimeNumber(n: number): boolean {
  if (n < 2) return false;
  if (n === 2) return true;
  if (n % 2 === 0) return false;
  for (let i = 3; i * i <= n; i += 2) {
    if (n % i === 0) return false;
  }
  return true;
}

function extractPageExpression(prompt: string, pageCount: number): string | null {
  const lower = prompt.toLowerCase();
  if (/\bprime\b/.test(lower) && pageCount >= 2) {
    const primes: number[] = [];
    for (let p = 2; p <= pageCount; p++) {
      if (isPrimeNumber(p)) primes.push(p);
    }
    if (primes.length > 0) return primes.join(",");
  }
  if (lower.includes("last page") && pageCount > 0) return String(pageCount);
  if (lower.includes("first page")) return "1";
  if (/\bodd\b/.test(lower)) return "odd";
  if (/\beven\b/.test(lower)) return "even";

  const pageClause = lower.match(
    /\bpages?\s+(\d+(?:\s*-\s*\d+)?(?:\s*(?:,|and)\s*\d+(?:\s*-\s*\d+)?)*)/
  );
  if (pageClause?.[1]) {
    return pageClause[1].replace(/\s+and\s+/g, ",").replace(/\s+/g, "");
  }

  const lastN = lower.match(/\blast\s+(\d+)\s+pages?\b/);
  if (lastN?.[1] && pageCount > 0) {
    const n = Math.min(pageCount, Number.parseInt(lastN[1], 10));
    return `${pageCount - n + 1}-${pageCount}`;
  }

  const firstN = lower.match(/\bfirst\s+(\d+)\s+pages?\b/);
  if (firstN?.[1]) {
    const n = pageCount > 0
      ? Math.min(pageCount, Number.parseInt(firstN[1], 10))
      : Number.parseInt(firstN[1], 10);
    return `1-${n}`;
  }

  const matches = lower.match(/\b\d+(?:\s*-\s*\d+)?\b/g);
  if (matches && matches.length > 0) {
    return matches.map((m) => m.replace(/\s+/g, "")).join(",");
  }
  return null;
}

/**
 * Extracts explicit watermark text VERBATIM from a prompt without ever
 * substituting preset labels like "CONFIDENTIAL" when the user didn't ask.
 */
export function extractWatermarkText(prompt: string): string | null {
  // 1. Explicit quoted text near watermark verb/noun
  const wmClause = prompt.match(
    /\bwatermark(?:\s+(?:this|the|my|a)?\s*(?:pdf|document|file|pages?))?(?:\s+(?:with|as|saying|text))?\s+["']([^"']+)["']/i
  );
  if (wmClause?.[1]?.trim()) return wmClause[1].trim();

  // 2. Quoted text anywhere when watermark is mentioned
  const quoted = prompt.match(/["']([^"']+)["']/);
  if (quoted?.[1]?.trim()) return quoted[1].trim();

  // 3. Explicit unquoted text after "with" / "as" / "saying" / "text"
  const unquotedWith = prompt.match(
    /\bwatermark(?:\s+(?:this|the|my|a|it)(?:\s+(?:pdf|document|file|pages?))?|\s+(?:pdf|document|file|pages?))?\s+(?:with|as|saying|text(?:\s+of)?)\s+([^,.;]+?)(?=\s+(?:and|then|also|at\s+opacity|opacity|in\s+(?:red|blue|green|gray|grey|black)|on\s+page|tiled|diagonal)\b|$)/i
  );
  if (unquotedWith?.[1]) {
    const candidate = stripTrailingPunct(unquotedWith[1]);
    if (candidate && !/^(?:it|this|that|the|a|an|my|pdf|document|file)$/i.test(candidate)) {
      return candidate;
    }
  }

  // 3b. "mark this as government" / "label pdf as internal" / "stamp as paid"
  const markClause = prompt.match(
    /\b(?:mark|label|tag|stamp)(?:\s+(?:this|the|my|a|it)(?:\s+(?:pdf|document|file|pages?))?|\s+(?:pdf|document|file|pages?))?\s+(?:as|with)\s+["']?([^"',.;]+?)["']?(?=\s+(?:and|then|also|at\s+opacity|opacity|on\s+page)\b|[.,;]|$)/i
  );
  if (markClause?.[1]) {
    const candidate = stripTrailingPunct(markClause[1]);
    if (candidate && !/^(?:it|this|that|the|a|an|my|pdf|document|file|jpg|jpeg|png|image|word|docx|excel|xlsx|pdf\/a)$/i.test(candidate)) {
      return candidate;
    }
  }

  // 4. Text right before "watermark", e.g., "add DRAFT watermark" or "24429 watermark"
  const beforeWm = prompt.match(
    /\b([A-Za-z0-9_-]{2,40})\s+watermark\b/i
  );
  if (beforeWm?.[1]) {
    const word = beforeWm[1].trim();
    const stopWords = new Set([
      "a", "an", "the", "add", "apply", "put", "stamp", "diagonal", "text",
      "custom", "subtle", "light", "dark", "semi", "transparent", "tiled",
      "centered", "red", "blue", "green", "gray", "grey", "black", "pdf", "my",
      "please", "want", "need", "with", "use", "new", "make", "set", "this",
      "image", "images", "photo", "photos", "picture",
    ]);
    if (!stopWords.has(word.toLowerCase())) {
      return word;
    }
  }

  // 5. Text directly after "watermark", e.g., "add watermark 24429"
  const afterWm = prompt.match(
    /\bwatermark\s+([^\s,.;"']+(?:\s+[^\s,.;"']+){0,4}?)(?=\s+(?:and|then|also|to|on|at|with|in|across)\b|[.,;]|$)/i
  );
  if (afterWm?.[1]) {
    const candidate = stripTrailingPunct(afterWm[1]);
    const nonValues = new Set([
      "it", "this", "that", "pdf", "a", "an", "the", "my", "document", "doc",
      "file", "pages", "page", "all", "text", "here", "please", "now", "logo",
      "image", "images", "photo", "photos", "picture",
    ]);
    if (candidate && !nonValues.has(candidate.toLowerCase())) {
      return candidate;
    }
  }

  // 6. Explicit keyword "confidential" or "draft" standalone ONLY when user wrote it
  if (/\bconfidential\b/i.test(prompt)) {
    const m = prompt.match(/\bconfidential\b/i);
    return m ? m[0] : "CONFIDENTIAL";
  }
  if (/\bdraft\b/i.test(prompt)) {
    const m = prompt.match(/\bdraft\b/i);
    return m ? m[0] : "DRAFT";
  }

  return null;
}

function extractPassword(prompt: string): string | null {
  const quoted = prompt.match(/\b(?:password|pass|with|using)\s+["']([^"']+)["']/i);
  if (quoted?.[1]) return quoted[1];

  const unquoted = prompt.match(
    /\b(?:password|using\s+password|with\s+password|protect(?:\s+(?:it|this|the|my|pdf|file|document))*?\s+(?:with|using)|encrypt(?:\s+(?:it|this|the|my|pdf|file|document))*?\s+(?:with|using)|unlock(?:\s+(?:it|this|the|my|pdf|file|document))*?\s+(?:with|using))\s+([^\s,.;"']+)/i
  );
  if (unquoted?.[1]) {
    const pw = stripTrailingPunct(unquoted[1]);
    if (pw && !/^(?:a|the|my|password|it|this|pdf)$/i.test(pw)) {
      return pw;
    }
  }
  return null;
}

function planImageActions(
  lower: string,
  prompt: string
): LocalPlanOutcome | null {
  const actions: PlannedToolAction[] = [];

  if (/\bsvg\b/.test(lower) && /\b(png|jpe?g|webp|raster)\b/.test(lower)) {
    const format = lower.includes("webp")
      ? "webp"
      : lower.includes("jpg") || lower.includes("jpeg")
        ? "jpeg"
        : "png";
    const scaleMatch = lower.match(/\b([1-4])x\b/);
    const scale = scaleMatch ? Number(scaleMatch[1]) : 2;
    actions.push({
      id: makeActionId(),
      toolSlug: "svg-to-image",
      label: `SVG to ${format.toUpperCase()} (${scale}x)`,
      reason: `Rasterize SVG to ${format.toUpperCase()} at ${scale}x resolution.`,
      options: { format, scale },
    });
  } else if (/\b(convert|export|save|turn|to)\b/.test(lower) && /\b(webp|png|jpe?g|avif|bmp)\b/.test(lower)) {
    const targetFormat = lower.includes("webp")
      ? "webp"
      : lower.includes("avif")
        ? "avif"
        : lower.includes("bmp")
          ? "bmp"
          : lower.includes("png")
            ? "png"
            : "jpeg";
    actions.push({
      id: makeActionId(),
      toolSlug: "image-converter",
      label: `Convert Image to ${targetFormat.toUpperCase()}`,
      reason: `Convert image format to ${targetFormat.toUpperCase()}.`,
      options: { targetFormat, quality: 88 },
    });
  }

  if (/\b(to pdf|make pdf|as pdf|pdf)\b/.test(lower) && !/\b(webp|png|jpe?g|avif|bmp)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "jpg-to-pdf",
      label: "Convert Images to PDF",
      reason: "Combine uploaded image(s) into a PDF document.",
      options: { pageSize: "a4", margin: "small" },
    });
  }

  if (/\b(compress|shrink|smaller|reduce size|optimize)\b/.test(lower)) {
    const qMatch = lower.match(/\bquality\s+(\d{2})\b/);
    const quality = qMatch
      ? Math.max(10, Math.min(95, Number(qMatch[1])))
      : 75;
    actions.push({
      id: makeActionId(),
      toolSlug: "compress-image",
      label: `Compress Image (quality ${quality})`,
      reason: "Reduce image file size while preserving sharpness.",
      options: { quality, maxWidth: 0, outputFormat: "auto" },
    });
  }

  if (/\b(resize|scale)\b/.test(lower)) {
    const pctMatch = lower.match(/\b(\d{1,3})\s*%/);
    const dimMatch = lower.match(/\b(\d{2,4})\s*[x×]\s*(\d{2,4})\b/);
    const widthMatch = lower.match(/\b(?:width|w|to)\s+(\d{2,4})\s*(?:px)?\b/);
    if (pctMatch) {
      const scalePercent = Math.max(5, Math.min(400, Number(pctMatch[1])));
      actions.push({
        id: makeActionId(),
        toolSlug: "resize-image",
        label: `Resize Image (${scalePercent}%)`,
        reason: `Scale image to ${scalePercent}%.`,
        options: { mode: "percent", scalePercent, maintainAspect: true },
      });
    } else if (dimMatch) {
      const width = Number(dimMatch[1]);
      const height = Number(dimMatch[2]);
      actions.push({
        id: makeActionId(),
        toolSlug: "resize-image",
        label: `Resize Image (${width}×${height})`,
        reason: `Resize image to ${width}×${height}px.`,
        options: { mode: "dimensions", width, height, maintainAspect: false },
      });
    } else {
      const width = widthMatch ? Number(widthMatch[1]) : 1200;
      actions.push({
        id: makeActionId(),
        toolSlug: "resize-image",
        label: `Resize Image (width ${width}px)`,
        reason: `Resize image width to ${width}px keeping aspect ratio.`,
        options: { mode: "dimensions", width, height: 0, maintainAspect: true },
      });
    }
  }

  if (/\bcrop\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "crop-image",
      label: "Crop Image",
      reason: "Crop image region.",
      options: { xPct: 10, yPct: 10, wPct: 80, hPct: 80 },
    });
  }

  if (/\b(rotate|flip)\b/.test(lower)) {
    const angle = lower.includes("180")
      ? "180"
      : lower.includes("270")
        ? "270"
        : lower.includes("90")
          ? "90"
          : "0";
    const flipHorizontal = /\b(flip horizontal|mirror|flip h)\b/.test(lower);
    const flipVertical = /\b(flip vertical|flip v|upside down)\b/.test(lower);
    actions.push({
      id: makeActionId(),
      toolSlug: "rotate-flip-image",
      label: `Rotate / Flip Image (${angle}°)`,
      reason: "Adjust image orientation.",
      options: { angle, flipHorizontal, flipVertical },
    });
  }

  if (/\b(watermark|stamp)\b/.test(lower)) {
    const text = extractWatermarkText(prompt);
    if (!text) {
      return {
        actions: [],
        clarification: "What exact text would you like to use for the image watermark?",
        clarificationTool: "watermark-image",
        clarificationParam: "text",
      };
    }
    actions.push({
      id: makeActionId(),
      toolSlug: "watermark-image",
      label: `Watermark Image ("${text}")`,
      reason: `Overlay text watermark "${text}" onto image.`,
      options: { text, position: "bottom-right", opacity: 0.45, fontSize: 32 },
    });
  }

  if (/\b(blur|pixelate|blackout|redact)\b/.test(lower)) {
    const mode = lower.includes("blur")
      ? "blur"
      : lower.includes("blackout")
        ? "blackout"
        : "pixelate";
    actions.push({
      id: makeActionId(),
      toolSlug: "blur-redact-image",
      label: `${mode[0].toUpperCase() + mode.slice(1)} Image Region`,
      reason: `Apply ${mode} mask to image.`,
      options: { mode, xPct: 20, yPct: 20, wPct: 40, hPct: 25, intensity: 16 },
    });
  }

  if (/\b(grayscale|greyscale|black and white|sepia|invert|brightness|contrast|saturation|filter)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "image-filters",
      label: "Apply Image Filters",
      reason: "Apply color & tone adjustments.",
      options: {
        brightness: lower.includes("bright") ? 120 : 100,
        contrast: lower.includes("contrast") ? 120 : 100,
        saturation: 100,
        grayscale: /\b(grayscale|greyscale|black and white)\b/.test(lower),
        sepia: lower.includes("sepia"),
        invert: lower.includes("invert"),
      },
    });
  }

  if (/\b(exif|metadata|strip|privacy)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "strip-image-metadata",
      label: "Strip EXIF Metadata",
      reason: "Remove GPS, camera, and hidden EXIF/XMP metadata.",
      options: { mode: "lossless" },
    });
  }

  return actions.length > 0 ? { actions } : null;
}

/**
 * Rich deterministic planner with strict parameter fidelity and ambiguity checks.
 * Never invents preset labels like "CONFIDENTIAL" or dummy passwords like "protected".
 */
export function planActionsLocallyDetailed(ctx: PlanContext): LocalPlanOutcome {
  const lower = ctx.prompt.toLowerCase();
  const isExplicitImagePrompt =
    ctx.hasImages === true ||
    /\b(svg\s+to|strip\s+exif|exif|grayscale|greyscale|sepia|pixelate|resize\s+image|crop\s+image|compress\s+image|convert\s+(?:image\s+)?to\s+(?:webp|avif|bmp))\b/.test(
      lower
    );

  if (isExplicitImagePrompt) {
    const imgPlan = planImageActions(lower, ctx.prompt);
    if (imgPlan) return imgPlan;
  }

  const actions: PlannedToolAction[] = [];

  if (/\b(merge|combine|join|unite)\b/.test(lower) && ctx.fileCount >= 2) {
    actions.push({
      id: makeActionId(),
      toolSlug: "merge-pdf",
      label: "Merge PDFs",
      reason: "Combine uploaded PDFs into one document.",
      options: {},
    });
  }

  if (/\b(remove|delete|drop|omit)\b.*\bpage/.test(lower)) {
    const pages = extractPageExpression(ctx.prompt, ctx.pageCount);
    if (!pages) {
      return {
        actions: [],
        clarification:
          'Which page(s) would you like to remove (e.g., "2", "1,3-4", "odd", or "even")?',
        clarificationTool: "remove-pages",
        clarificationParam: "pages",
      };
    }
    actions.push({
      id: makeActionId(),
      toolSlug: "remove-pages",
      label: `Remove pages (${pages})`,
      reason: `Delete page(s) ${pages} from the document.`,
      options: { pages },
      destructive: DESTRUCTIVE_TOOLS.has("remove-pages"),
    });
  } else if (/\b(keep|extract|only want|just want)\b.*\bpage/.test(lower)) {
    const pages = extractPageExpression(ctx.prompt, ctx.pageCount);
    if (!pages) {
      return {
        actions: [],
        clarification:
          'Which page(s) would you like to extract/keep (e.g., "1-3", "odd", or "last page")?',
        clarificationTool: "extract-pages",
        clarificationParam: "pages",
      };
    }
    actions.push({
      id: makeActionId(),
      toolSlug: "extract-pages",
      label: `Extract pages (${pages})`,
      reason: `Keep only page(s) ${pages}.`,
      options: { pages, asZip: false },
    });
  }

  if (/\b(reverse|reorder|rearrange)\b/.test(lower)) {
    const customOrder = lower.match(/\b(?:order|as|to)\s+(\d+(?:\s*,\s*\d+)+)/);
    const order = customOrder?.[1]
      ? customOrder[1].replace(/\s+/g, "")
      : "reverse";
    actions.push({
      id: makeActionId(),
      toolSlug: "organize-pdf",
      label: order === "reverse" ? "Reverse pages" : `Reorder pages (${order})`,
      reason: "Reorganize document page order.",
      options: { order },
    });
  }

  if (/\b(rotate|turn|upside down)\b/.test(lower)) {
    const angle = lower.includes("180") || lower.includes("upside down")
      ? "180"
      : lower.includes("270") || lower.includes("counter")
        ? "270"
        : "90";
    const pageMatch = lower.match(/\bpages?\s+(\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*)/);
    const pages = pageMatch?.[1] ? pageMatch[1].replace(/\s+/g, "") : "all";
    actions.push({
      id: makeActionId(),
      toolSlug: "rotate-pdf",
      label: `Rotate ${angle}° (${pages})`,
      reason: `Rotate ${pages} page(s) by ${angle} degrees.`,
      options: { angle, pages },
    });
  }

  if (/\b(compress|shrink|smaller|reduce size|optimize)\b/.test(lower)) {
    const targetKbMatch = lower.match(/\b(\d+)\s*kb\b/);
    const level = lower.includes("extreme")
      ? "extreme"
      : lower.includes("high")
        ? "high"
        : "balanced";
    const options: Record<string, unknown> = { level };
    if (targetKbMatch?.[1]) {
      options.targetKB = Number.parseInt(targetKbMatch[1], 10);
    }
    actions.push({
      id: makeActionId(),
      toolSlug: "compress-pdf",
      label: targetKbMatch?.[1]
        ? `Compress (≤${targetKbMatch[1]} KB)`
        : `Compress (${level})`,
      reason: `Optimize PDF size with ${level} preset.`,
      options,
    });
  }

  if (/\b(page number|number pages|numbering)\b/.test(lower)) {
    const position = lower.includes("bottom right") || lower.includes("bottom-right")
      ? "bottom-right"
      : lower.includes("top right") || lower.includes("top-right")
        ? "top-right"
        : lower.includes("bottom left") || lower.includes("bottom-left")
          ? "bottom-left"
          : lower.includes("top left") || lower.includes("top-left")
            ? "top-left"
            : lower.includes("top center") || lower.includes("top-center")
              ? "top-center"
              : "bottom-center";
    const startMatch = lower.match(/\bstart(?:ing)?\s+(?:at|from)\s+(\d+)/);
    const startAt = startMatch?.[1] ? Number.parseInt(startMatch[1], 10) : 1;
    actions.push({
      id: makeActionId(),
      toolSlug: "add-page-numbers",
      label: "Add Page Numbers",
      reason: `Stamp page numbers at ${position}.`,
      options: { position, startAt },
    });
  }

  const hasExplicitWatermark = /\b(watermark|confidential|draft)\b/.test(lower);
  const hasMarkAsClause =
    /\b(?:mark|label|tag|stamp)(?:\s+(?:this|the|my|a|it)(?:\s+(?:pdf|document|file|pages?))?|\s+(?:pdf|document|file|pages?))?\s+(?:as|with)\s+(?!jpg|jpeg|png|image|word|docx|excel|xlsx|pptx|powerpoint|pdf\/a\b)/i.test(
      lower
    );
  if (
    (hasExplicitWatermark || hasMarkAsClause) &&
    !/\breplace\b.*\bwith\b/.test(lower)
  ) {
    const text = extractWatermarkText(ctx.prompt);
    if (!text) {
      return {
        actions: [],
        clarification: "What exact text would you like to use for the watermark?",
        clarificationTool: "add-watermark",
        clarificationParam: "text",
      };
    }
    const opacityMatch = lower.match(/\bopacity\s*(?:of|=|:)?\s*(0?\.\d+|1(?:\.0+)?|\d{1,3}%)/);
    let opacity = 0.25;
    if (opacityMatch?.[1]) {
      const raw = opacityMatch[1];
      opacity = raw.endsWith("%")
        ? Number.parseFloat(raw) / 100
        : Number.parseFloat(raw);
    }
    actions.push({
      id: makeActionId(),
      toolSlug: "add-watermark",
      label: `Watermark "${text}"`,
      reason: `Overlay "${text}" watermark verbatim across pages.`,
      options: { text, opacity },
    });
  }

  if (/\breplace\s+["']?([^"']+?)["']?\s+with\s+["']?([^"',.;]+)["']?/i.test(ctx.prompt)) {
    const m = ctx.prompt.match(
      /\breplace\s+["']?([^"']+?)["']?\s+with\s+["']?([^"',.;]+)["']?/i
    );
    if (m?.[1] && m?.[2]) {
      const findText = m[1].trim();
      const replaceText = m[2].trim();
      actions.push({
        id: makeActionId(),
        toolSlug: "edit-pdf",
        label: `Replace "${findText}" → "${replaceText}"`,
        reason: `Find and replace "${findText}" with "${replaceText}".`,
        options: { findText, replaceText },
      });
    }
  }

  if (/\b(redact|censor|black\s*out)\b/.test(lower)) {
    const wantsPii = /\b(pii|email|emails|phone|phones|ssn|credit card|sensitive)\b/.test(lower);
    const boxMatch = lower.match(/\b(\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*\d+)\b/);
    const pageMatch = lower.match(/\bpage\s+(\d+)\b/);
    const wordMatch = ctx.prompt.match(
      /\b(?:redact|censor|black\s*out)\s+(?:the\s+)?(?:word|term|phrase|text)?\s*["']?([^"',.;]+?)["']?(?=\s+(?:and|then|also|on\s+page|from\s+page)\b|[.,;]|$)/i
    );
    const rawTerm = wordMatch?.[1]?.trim();
    const isNonTerm =
      !rawTerm ||
      /^(?:(?:this|the|my|a|an|all)\s+)?(?:it|this|that|pdf|document|doc|file|pages?|pii|emails?|phones?|ssn|sensitive(?:\s+(?:info|data|content))?)$/i.test(
        rawTerm
      );
    const hasTerm = Boolean(!isNonTerm && !boxMatch);

    if (!wantsPii && !boxMatch && !hasTerm) {
      return {
        actions: [],
        clarification:
          'What should I redact: exact word(s) like "recursion", auto-detect PII (emails, phones, SSNs), or a page and box (x,y,width,height %)?',
        clarificationTool: "redact-pdf",
        clarificationParam: "box",
      };
    }
    const options: Record<string, unknown> = {};
    if (wantsPii) options.autoDetectPii = true;
    if (hasTerm && rawTerm) options.terms = [rawTerm];
    if (boxMatch?.[1]) options.box = boxMatch[1].replace(/\s+/g, "");
    if (pageMatch?.[1]) options.page = Number.parseInt(pageMatch[1], 10);
    actions.push({
      id: makeActionId(),
      toolSlug: "redact-pdf",
      label: hasTerm && rawTerm ? `Redact "${rawTerm}"` : wantsPii ? "Redact PII" : "Redact region",
      reason: "Irreversibly rasterize & black out sensitive content.",
      options,
      destructive: true,
    });
  }

  if (/\b(protect|encrypt|password\s*protect|lock)\b/.test(lower)) {
    const password = extractPassword(ctx.prompt);
    if (!password) {
      return {
        actions: [],
        clarification: "What exact password should I use to protect this PDF?",
        clarificationTool: "protect-pdf",
        clarificationParam: "password",
      };
    }
    actions.push({
      id: makeActionId(),
      toolSlug: "protect-pdf",
      label: "Protect PDF",
      reason: "Apply document protection using the supplied password.",
      options: { password },
    });
  }

  if (/\b(unlock|decrypt)\b/.test(lower)) {
    const password = extractPassword(ctx.prompt) ?? "";
    actions.push({
      id: makeActionId(),
      toolSlug: "unlock-pdf",
      label: "Unlock PDF",
      reason: "Remove owner restrictions or decrypt PDF.",
      options: password ? { password } : {},
      destructive: true,
    });
  }

  if (/\b(sign|signature)\b/.test(lower)) {
    const asMatch = ctx.prompt.match(/\bsign(?:\s+(?:the\s+)?(?:last|first|\d+(?:st|nd|rd|th)?)\s+page)?\s+(?:as|by|with)\s+["']?([^"',.;]+)["']?/i);
    if (!asMatch?.[1]?.trim()) {
      return {
        actions: [],
        clarification: "What name or signature text should I stamp onto the PDF?",
        clarificationTool: "sign-pdf",
        clarificationParam: "signerName",
      };
    }
    const page = lower.includes("last page")
      ? -1
      : (() => {
          const pm = lower.match(/\bpage\s+(\d+)\b/);
          return pm?.[1] ? Number.parseInt(pm[1], 10) : 1;
        })();
    const signerName = asMatch[1].trim();
    actions.push({
      id: makeActionId(),
      toolSlug: "sign-pdf",
      label: `Sign as "${signerName}"`,
      reason: `Stamp signature "${signerName}" onto page ${page === -1 ? "last" : page}.`,
      options: { signerName, page },
    });
  }

  if (/\b(ocr|searchable|scan text)\b/.test(lower)) {
    const language = lower.includes("spanish")
      ? "spa"
      : lower.includes("french")
        ? "fra"
        : lower.includes("german")
          ? "deu"
          : "eng";
    actions.push({
      id: makeActionId(),
      toolSlug: "ocr-pdf",
      label: "OCR PDF",
      reason: `Run OCR text recognition (${language}).`,
      options: { language },
    });
  }

  if (/\b(split)\b/.test(lower)) {
    const everyMatch = lower.match(/\bevery\s+(\d+)\s+page/);
    const eachPage = /\b(each|every)\s+page\b|\bindividual\b|\bseparate\s+pages?\b/.test(lower);
    const rangeMatch = lower.match(/\b(?:ranges?|pages?)\s+(\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*)/);
    if (everyMatch?.[1]) {
      const everyN = Number.parseInt(everyMatch[1], 10);
      actions.push({
        id: makeActionId(),
        toolSlug: "split-pdf",
        label: `Split every ${everyN} page(s)`,
        reason: `Split document into chunks of ${everyN} page(s) (ZIP).`,
        options: { mode: "every_n", everyN },
      });
    } else if (rangeMatch?.[1]) {
      const ranges = rangeMatch[1].replace(/\s+/g, "");
      actions.push({
        id: makeActionId(),
        toolSlug: "split-pdf",
        label: `Split range (${ranges})`,
        reason: `Split custom page range ${ranges}.`,
        options: { mode: "ranges", ranges },
      });
    } else if (eachPage) {
      actions.push({
        id: makeActionId(),
        toolSlug: "split-pdf",
        label: "Split each page (ZIP)",
        reason: "Split document into individual single-page PDFs (ZIP).",
        options: { mode: "each_page" },
      });
    } else {
      return {
        actions: [],
        clarification:
          'How would you like to split this PDF: each page separately, every N pages (e.g., "every 2 pages"), or a custom range (e.g., "1-3,5")?',
        clarificationTool: "split-pdf",
        clarificationParam: "mode",
      };
    }
  }

  if (/\b(repair|fix corrupt|recover)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "repair-pdf",
      label: "Repair PDF",
      reason: "Rebuild PDF cross-reference table.",
      options: {},
    });
  }

  if (/\b(crop|trim margins?)\b/.test(lower)) {
    const ptMatch = lower.match(/\b(\d+)\s*(?:pt|points?)\b/);
    if (!ptMatch?.[1]) {
      return {
        actions: [],
        clarification: "How many points should I trim from the margins (e.g., 24pt or 36pt)?",
        clarificationTool: "crop-pdf",
        clarificationParam: "marginPt",
      };
    }
    const marginPt = Number.parseInt(ptMatch[1], 10);
    actions.push({
      id: makeActionId(),
      toolSlug: "crop-pdf",
      label: `Crop ${marginPt}pt margins`,
      reason: `Trim ${marginPt}pt from page margins.`,
      options: { marginPt },
    });
  }

  if (/\b(pdf\/a|pdfa|archival)\b/.test(lower)) {
    const conformance = lower.includes("1b") ? "1b" : "2b";
    actions.push({
      id: makeActionId(),
      toolSlug: "pdf-to-pdfa",
      label: `Convert to PDF/A-${conformance}`,
      reason: `Embed PDF/A-${conformance} archival metadata.`,
      options: { conformance },
    });
  }

  if (/\b(word|docx)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "pdf-to-word",
      label: "Convert to Word (.docx)",
      reason: "Export PDF text into an editable Word document.",
      options: {},
    });
  }

  if (/\b(excel|xlsx|spreadsheet|table)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "pdf-to-excel",
      label: "Convert to Excel (.xlsx)",
      reason: "Extract tabular data into Excel.",
      options: {},
    });
  }

  if (/\b(powerpoint|pptx|slides?)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "pdf-to-powerpoint",
      label: "Convert to PowerPoint (.pptx)",
      reason: "Export PDF pages into slides.",
      options: {},
    });
  }

  if (/\b(jpg|jpeg|png|image)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "pdf-to-jpg",
      label: "Export to Images (ZIP)",
      reason: "Render PDF pages as high-resolution images.",
      options: { dpi: "150", format: lower.includes("png") ? "png" : "jpeg" },
    });
  }

  if (/\b(compare|diff)\b/.test(lower) && ctx.fileCount >= 2) {
    actions.push({
      id: makeActionId(),
      toolSlug: "compare-pdf",
      label: "Compare PDFs",
      reason: "Compare uploaded PDFs and generate a diff report.",
      options: {},
    });
  }

  // Fallback: match against tool catalog names only for non-parameterized tools
  if (actions.length === 0) {
    for (const tool of TOOL_CATALOG) {
      if (lower.includes(tool.name.toLowerCase())) {
        if (tool.slug === "add-watermark") {
          return {
            actions: [],
            clarification: "What exact text would you like to use for the watermark?",
            clarificationTool: "add-watermark",
            clarificationParam: "text",
          };
        }
        if (tool.slug === "protect-pdf") {
          return {
            actions: [],
            clarification: "What exact password should I use to protect this PDF?",
            clarificationTool: "protect-pdf",
            clarificationParam: "password",
          };
        }
        if (tool.slug === "split-pdf") {
          return {
            actions: [],
            clarification: "How should I split this PDF (each page, every N pages, or custom range)?",
            clarificationTool: "split-pdf",
            clarificationParam: "mode",
          };
        }
        actions.push({
          id: makeActionId(),
          toolSlug: tool.slug,
          label: tool.name,
          reason: tool.description,
          options: {},
          destructive: DESTRUCTIVE_TOOLS.has(tool.slug),
        });
        break;
      }
    }
  }

  const { ordered } = orderActionsByDependencies(actions);
  return { actions: ordered };
}

/**
 * Backwards-compatible wrapper returning planned actions array.
 */
export function planActionsLocally(ctx: PlanContext): PlannedToolAction[] {
  return planActionsLocallyDetailed(ctx).actions;
}
