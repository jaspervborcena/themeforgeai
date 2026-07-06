# AI Text-to-Workflow Parser

Implements step 2 of the roadmap ("Draft Workflow Creation → AI parses text → JSON schema → saved in Firebase Storage") from the theme-website-generator spec.

## Files

| File | Purpose |
|---|---|
| `schema.ts` | Single source of truth: allowed themes, layouts, component types, Tailwind defaults per theme, and the Zod schema that validates every AI response. |
| `parser.ts` | Core logic. Builds a schema-constrained system prompt, calls Claude, validates the JSON with Zod, does one repair pass on failure, and backfills any missing Tailwind classes from theme defaults. |
| `index.ts` | Example Firebase Cloud Function (`createDraftWorkflow`) that calls the parser and writes the result to Storage at `drafts/{workflowId}/{workflowId}-v{version}-draft.json`, per the doc's storage rules. |
| `test-parser.ts` | Manual smoke test with the example commands from the spec. |
| `package.json` | Dependencies: `@anthropic-ai/sdk`, `zod`, `firebase-admin`, `firebase-functions`. |

## How it works

1. **Prompt is generated from the schema, not hand-written text.** `buildSystemPrompt()` pulls its enum lists directly from `schema.ts`'s `THEMES`, `LAYOUTS`, `COMPONENT_TYPES`, and `INPUT_TYPES` constants. If you add a new layout or component type to `schema.ts`, the model automatically learns about it — no prompt drift.

2. **Model output is untrusted until validated.** The model is instructed to return raw JSON only. `parser.ts` strips accidental markdown fences, parses it, and runs it through `DraftWorkflowSchema.safeParse()`. If validation fails, the specific Zod error messages are sent back to the model for one repair attempt before giving up with a `WorkflowParseError`.

3. **Tailwind classes are never left empty.** Even if the model forgets a `class` value (or the value is just whitespace), `backfillClasses()` fills it in from `THEME_DEFAULTS[theme]` based on the component's type — buttons get button styling, inputs get input styling, cards get card styling, etc.

4. **`workflowId` and `version` are never AI-generated.** They're passed in by your own workflow-management logic (matching the doc's schema example `wf-001`) and injected into the prompt so the model's output always carries the correct identifiers.

## Wiring it into the rest of the spec

- **Drag-and-drop editor**: feed it the `draft.components` array — each component already carries a `type` and Tailwind `class`, which is what a drag-drop UI needs to render editable blocks.
- **Approval workflow**: the returned object is exactly `DraftWorkflow` from `schema.ts`, so a reviewer step can re-validate it with the same schema before advancing `status` toward publish.
- **Publishing**: the publish Cloud Function can read the same JSON from Storage, compile it into an Angular dist build, and write the `hostingUrl`/`publishedAt` metadata described in the doc's Publish Schema.

## Setup

```bash
npm install
export ANTHROPIC_API_KEY=sk-ant-...
npx ts-node test-parser.ts
```

For the Cloud Function, set `ANTHROPIC_API_KEY` via `firebase functions:secrets:set ANTHROPIC_API_KEY` and deploy with `firebase deploy --only functions:createDraftWorkflow`.

## Notes / things to add before production

- Rate limit `createDraftWorkflow` per user (AI calls are not free and not instant).
- Add max length checks on `command` to control token spend.
- Add RBAC check (per the doc's "Roles & Auth" step) so only Creators can call this, not Visitors.
- Consider caching identical commands to skip redundant model calls.
