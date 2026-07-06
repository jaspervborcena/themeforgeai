/**
 * test-parser.ts
 * ---------------------------------------------------------------------------
 * Quick manual smoke test. Run with:
 *   ANTHROPIC_API_KEY=sk-ant-... npx ts-node test-parser.ts
 *
 * Not a unit test suite — just a fast way to eyeball what the parser
 * produces for the example commands from the spec doc.
 * ---------------------------------------------------------------------------
 */

import { parseCommandToWorkflow } from "./parser";

const EXAMPLE_COMMANDS = [
  { command: "3 columns with a form", workflowId: "wf-001", version: 1 },
  { command: "gallery with images", workflowId: "wf-002", version: 1 },
  {
    command: "corporate dashboard with a sidebar and a table of results",
    workflowId: "wf-003",
    version: 1,
  },
  {
    command: "hero section with a big heading and a call to action button",
    workflowId: "wf-004",
    version: 1,
  },
];

async function main() {
  for (const ex of EXAMPLE_COMMANDS) {
    console.log(`\n=== Command: "${ex.command}" ===`);
    try {
      const draft = await parseCommandToWorkflow(ex);
      console.log(JSON.stringify(draft, null, 2));
    } catch (err) {
      console.error("FAILED:", err);
    }
  }
}

main();
