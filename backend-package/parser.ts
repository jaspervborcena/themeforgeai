/**
 * parser.ts
 * ---------------------------------------------------------------------------
 * Turns a free-text command ("3 columns with a form", "gallery with images")
 * into a validated Draft Workflow JSON object, ready to be written to
 * Firebase Storage as `wf-XXX-vN-draft.json`.
 *
 * Design goals:
 *  1. The model NEVER invents layout/component names — the prompt is built
 *     directly from schema.ts's enums, so drift is impossible.
 *  2. Output is strict JSON only (no prose, no markdown fences).
 *  3. Anything the model gets wrong is caught by Zod. On a validation
 *     failure we do one repair pass (send the errors back to the model)
 *     before giving up.
 *  4. Missing/weak Tailwind classes are backfilled from THEME_DEFAULTS so
 *     the renderer never receives an empty `class` field.
 *
 * Usage (inside a Cloud Function or any Node/TS backend):
 *
 *   import { parseCommandToWorkflow } from "./parser";
 *
 *   const draft = await parseCommandToWorkflow({
 *     command: "3 columns with a form and a submit button, corporate style",
 *     workflowId: "wf-001",
 *     version: 1,
 *   });
 *   // draft is a fully validated DraftWorkflow object
 * ---------------------------------------------------------------------------
 */

import Anthropic from "@anthropic-ai/sdk";
import {
  DraftWorkflowSchema,
  DraftWorkflow,
  Component,
  THEMES,
  LAYOUTS,
  COMPONENT_TYPES,
  INPUT_TYPES,
  THEME_DEFAULTS,
  enumList,
} from "./schema";

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY, // set via Cloud Function config/secret
});

const MODEL = "claude-sonnet-4-6";
const MAX_REPAIR_ATTEMPTS = 1;

// ---------------------------------------------------------------------------
// Prompt construction
// ---------------------------------------------------------------------------

function buildSystemPrompt(workflowId: string, version: number): string {
  return `You convert a user's plain-English website request into a single JSON object describing a draft workflow. You are not building an app, only structured data that a separate renderer will consume.

STRICT OUTPUT RULES:
- Respond with ONLY a raw JSON object. No markdown fences, no commentary, no leading or trailing text.
- The JSON MUST conform exactly to this shape:

{
  "workflowId": "${workflowId}",
  "version": ${version},
  "status": "draft",
  "theme": <one of: ${enumList(THEMES)}>,
  "layout": <one of: ${enumList(LAYOUTS)}>,
  "components": [ <Component>, ... ]
}

Each <Component> is:
{
  "type": <one of: ${enumList(COMPONENT_TYPES)}>,
  "label"?: string,
  "inputType"?: <one of: ${enumList(INPUT_TYPES)}>  // only when type is "input"
  "placeholder"?: string,
  "options"?: string[],       // for dropdown / radio / checkbox groups
  "required"?: boolean,
  "href"?: string,            // for link / navigation
  "src"?: string,             // for image / video (use a sensible placeholder URL if none given)
  "class": string,            // Tailwind utility classes — always include something reasonable
  // Optional POS / grid/card/table helpers for product-like UIs:
  "image"?: string,           // product/card image URL
  "price"?: string,           // display price string
  "button"?: string,          // button label for card/item
  "columns"?: number,         // grid columns
  "items"?: [ <CardItem> | <Component>, ... ],
  "headers"?: string[],       // table headers
  "rows"?: [["cell", ...], ...],
  "children"?: [ <Component>, ... ]  // only for card / panel / dashboard nesting
}

If the user describes product-like grids or cards, populate the optional grid/card fields above. Example POS workflow the model should be able to produce from a user's text:

{
  "workflowId": "pos-001",
  "version": 1,
  "status": "draft",
  "theme": "corporate",
  "layout": "dashboard",
  "components": [
    { "type": "input", "inputType": "search", "label": "Search Products", "class": "border rounded px-2 py-1 w-full" },
    { "type": "grid", "columns": 3, "items": [
      { "type": "card", "image": "https://placehold.co/300x200", "label": "Product A", "price": "₱100", "button": "Add to Cart" },
      { "type": "card", "image": "https://placehold.co/300x200", "label": "Product B", "price": "₱200", "button": "Add to Cart" }
    ]},
    { "type": "table", "headers": ["Item","Qty","Price","Subtotal"], "rows": [] },
    { "type": "button", "label": "Checkout", "class": "bg-green-500 text-white rounded px-4 py-2" }
  ]
}

RULES FOR INTERPRETING THE COMMAND:
- Pick exactly ONE layout that best matches the request. If the user says "3 columns" with no other structural cue, prefer "three-column". If they mention a form as the whole page, prefer "form-page" over a generic column layout.
- Pick a theme: default to "minimal" unless the user says something like "corporate", "professional", "business" — then use "corporate".
- Only include components the user asked for, plus the minimum components needed for the layout to make sense (e.g. a "form-page" needs at least one input and one button).
- Never invent a type, layout, or theme outside the allowed enums above.
- Always populate "class" with real Tailwind utility classes appropriate to the theme (light/neutral for minimal, blue/structured for corporate). Never leave "class" empty.
- Keep the component list flat unless nesting is clearly implied (e.g. "card grid" implies "card" components, each possibly with "children").
- Do not add explanations, apologies, or notes — JSON only.`;
}

function buildRepairPrompt(rawOutput: string, errors: string): string {
  return `Your previous JSON response failed schema validation.

Previous response:
${rawOutput}

Validation errors:
${errors}

Return a corrected JSON object only, following the exact same rules and shape as before. No commentary, no markdown fences.`;
}

// ---------------------------------------------------------------------------
// Model call
// ---------------------------------------------------------------------------

async function callModel(system: string, userMessage: string): Promise<string> {
  const response = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 2000,
    system,
    messages: [{ role: "user", content: userMessage }],
  });

  const textBlock = response.content.find((block) => block.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    throw new Error("Model returned no text content");
  }
  return textBlock.text.trim();
}

// Strip accidental markdown fences even though the prompt forbids them —
// models occasionally add them anyway, and this is cheap insurance.
function stripFences(raw: string): string {
  return raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

// ---------------------------------------------------------------------------
// Post-processing: backfill missing/weak Tailwind classes from theme defaults
// ---------------------------------------------------------------------------

function backfillClasses(component: Component, theme: DraftWorkflow["theme"]): Component {
  const defaults = THEME_DEFAULTS[theme];
  let fallback = defaults.text;

  switch (component.type) {
    case "button":
      fallback = defaults.button;
      break;
    case "input":
    case "textarea":
    case "dropdown":
    case "date-picker":
    case "time-picker":
      fallback = defaults.input;
      break;
    case "card":
    case "panel":
      fallback = defaults.card;
      break;
    default:
      fallback = defaults.text;
  }

  const resolvedClass = component.class && component.class.trim().length > 0 ? component.class : fallback;

  return {
    ...component,
    class: resolvedClass,
    children: component.children?.map((child) => backfillClasses(child, theme)),
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface ParseCommandInput {
  command: string;
  workflowId: string;
  version: number;
}

export class WorkflowParseError extends Error {
  constructor(message: string, public readonly rawOutput?: string) {
    super(message);
    this.name = "WorkflowParseError";
  }
}

/**
 * Parses a free-text command into a validated DraftWorkflow.
 * Throws WorkflowParseError if the model can't produce valid output
 * within MAX_REPAIR_ATTEMPTS retries.
 */
export async function parseCommandToWorkflow(
  input: ParseCommandInput
): Promise<DraftWorkflow> {
  const { command, workflowId, version } = input;

  if (!command || command.trim().length === 0) {
    throw new WorkflowParseError("Command text cannot be empty");
  }

  const system = buildSystemPrompt(workflowId, version);
  let rawOutput = await callModel(system, command);
  rawOutput = stripFences(rawOutput);

  let parsedJson: unknown;
  let lastErrorText = "";

  for (let attempt = 0; attempt <= MAX_REPAIR_ATTEMPTS; attempt++) {
    try {
      parsedJson = JSON.parse(rawOutput);
    } catch (err) {
      lastErrorText = `Output was not valid JSON: ${(err as Error).message}`;
      if (attempt === MAX_REPAIR_ATTEMPTS) {
        throw new WorkflowParseError(lastErrorText, rawOutput);
      }
      rawOutput = stripFences(await callModel(system, buildRepairPrompt(rawOutput, lastErrorText)));
      continue;
    }

    const result = DraftWorkflowSchema.safeParse(parsedJson);
    if (result.success) {
      const withClasses: DraftWorkflow = {
        ...result.data,
        components: result.data.components.map((c) => backfillClasses(c, result.data.theme)),
      };
      return withClasses;
    }

    lastErrorText = result.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");

    if (attempt === MAX_REPAIR_ATTEMPTS) {
      throw new WorkflowParseError(`Schema validation failed: ${lastErrorText}`, rawOutput);
    }

    rawOutput = stripFences(await callModel(system, buildRepairPrompt(rawOutput, lastErrorText)));
  }

  // Unreachable, but keeps TS happy
  throw new WorkflowParseError("Unknown parsing failure", rawOutput);
}
