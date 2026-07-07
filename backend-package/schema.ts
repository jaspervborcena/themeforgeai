/**
 * schema.ts
 * ---------------------------------------------------------------------------
 * Canonical, machine-checkable definitions of every theme, layout, and
 * content element the workflow generator supports, plus the Zod schema
 * used to validate whatever the AI parser returns before it ever touches
 * Firebase Storage or Firestore.
 *
 * Keep this file as the single source of truth. The AI prompt in parser.ts
 * is generated FROM these enums, so adding a new layout/component here
 * automatically teaches the model about it too.
 * ---------------------------------------------------------------------------
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Themes
// ---------------------------------------------------------------------------
export const THEMES = ["minimal", "corporate"] as const;
export type Theme = (typeof THEMES)[number];

// Base Tailwind tokens per theme — the parser injects these as defaults
// when the model doesn't specify a class override.
export const THEME_DEFAULTS: Record<
  Theme,
  { text: string; button: string; input: string; card: string; bg: string }
> = {
  minimal: {
    bg: "bg-white",
    text: "text-gray-900 font-normal",
    button: "bg-black text-white rounded-md px-4 py-2 hover:bg-gray-800",
    input: "border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-1 focus:ring-black",
    card: "bg-white border border-gray-200 rounded-lg p-4 shadow-sm",
  },
  corporate: {
    bg: "bg-slate-50",
    text: "text-slate-800 font-medium",
    button: "bg-blue-600 text-white rounded px-4 py-2 hover:bg-blue-700",
    input: "border border-slate-300 rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500",
    card: "bg-white border border-slate-200 rounded-md p-4 shadow",
  },
};

// ---------------------------------------------------------------------------
// Layouts
// ---------------------------------------------------------------------------
export const LAYOUTS = [
  "single-column",
  "two-column",
  "three-column",
  "header-content-footer",
  "card-grid",
  "gallery",
  "form-page",
  "dashboard",
  "hero-section",
  "split-screen",
] as const;
export type Layout = (typeof LAYOUTS)[number];

// ---------------------------------------------------------------------------
// Content element types
// ---------------------------------------------------------------------------
export const COMPONENT_TYPES = [
  "text",
  "button",
  "input",
  "dropdown",
  "list",
  "checkbox",
  "radio",
  "textarea",
  "date-picker",
  "time-picker",
  "clock",
  "table",
  "image",
  "video",
  "link",
  "card",
  "grid",
  "panel",
  "navigation",
  "notification",
  "auth",
] as const;
export type ComponentType = (typeof COMPONENT_TYPES)[number];

// input sub-types, only relevant when type === "input"
export const INPUT_TYPES = ["text", "password", "email", "number", "search"] as const;

// ---------------------------------------------------------------------------
// Component schema
// ---------------------------------------------------------------------------
export const ComponentSchema = z
  .object({
    type: z.enum(COMPONENT_TYPES),
    label: z.string().optional(),
    inputType: z.enum(INPUT_TYPES).optional(), // only for type: "input"
    placeholder: z.string().optional(),
    options: z.array(z.string()).optional(), // dropdown / radio / checkbox groups
    required: z.boolean().optional(),
    href: z.string().optional(), // link / navigation
    src: z.string().optional(), // image / video
    // POS/grid/card helpers
    image: z.string().optional(),
    price: z.string().optional(),
    button: z.string().optional(),
    columns: z.number().int().positive().optional(),
    headers: z.array(z.string()).optional(),
    rows: z.array(z.array(z.union([z.string(), z.number()]))).optional(),
    items: z
      .array(
        z.union([
          z.lazy((): z.ZodTypeAny => ComponentSchema),
          z.object({
            image: z.string().optional(),
            title: z.string().optional(),
            price: z.string().optional(),
            button: z.string().optional(),
          }),
        ])
      )
      .optional(),
    class: z.string().min(1, "Tailwind class string cannot be empty"),
    children: z.array(z.lazy((): z.ZodTypeAny => ComponentSchema)).optional(), // cards/panels/dashboard can nest
  })
  .strict();
export type Component = z.infer<typeof ComponentSchema>;

// ---------------------------------------------------------------------------
// Draft Workflow schema (matches the doc's "Workflow Schema (Draft Mode)")
// ---------------------------------------------------------------------------
export const DraftWorkflowSchema = z
  .object({
    workflowId: z.string().regex(/^wf-\d{3,}$/, "expected format wf-001"),
    version: z.number().int().positive(),
    status: z.literal("draft"),
    theme: z.enum(THEMES),
    layout: z.enum(LAYOUTS),
    components: z.array(ComponentSchema).min(1, "at least one component is required"),
  })
  .strict();
export type DraftWorkflow = z.infer<typeof DraftWorkflowSchema>;

// Helper used by parser.ts to build the enum list text for the system prompt
export function enumList(values: readonly string[]): string {
  return values.map((v) => `"${v}"`).join(", ");
}
