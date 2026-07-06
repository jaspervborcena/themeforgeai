/**
 * template-generator.ts
 * ---------------------------------------------------------------------------
 * The actual "compiler": DraftWorkflow (JSON) -> Angular component source.
 * This is the piece that turns the AI parser's output into real, buildable
 * frontend code.
 *
 * Output: { html, ts } strings meant to be written to
 *   src/app/generated/generated.component.html
 *   src/app/generated/generated.component.ts
 * inside the Angular shell project, then built with `ng build`.
 * ---------------------------------------------------------------------------
 */

import { DraftWorkflow } from "../schema";
import { renderLayout } from "./layout-templates";
import { renderComponent } from "./component-renderer";

export interface GeneratedComponent {
  html: string;
  ts: string;
}

function hasFormInputs(workflow: DraftWorkflow): boolean {
  const isFormish = new Set(["input", "textarea", "dropdown", "checkbox", "radio", "date-picker", "time-picker"]);
  return workflow.components.some((c) => isFormish.has(c.type));
}

export function generateAngularComponent(workflow: DraftWorkflow): GeneratedComponent {
  const childrenHtml = workflow.components
    .map((component, index) => renderComponent(component, index))
    .join("\n  ");

  const bodyHtml = renderLayout(workflow.layout, childrenHtml);

  const html = `<!-- AUTO-GENERATED from workflow ${workflow.workflowId} v${workflow.version}. Do not hand-edit; re-publish instead. -->
${bodyHtml}
`;

  const needsSubmit = hasFormInputs(workflow) || workflow.layout === "form-page";

  const ts = `// AUTO-GENERATED from workflow ${workflow.workflowId} v${workflow.version}. Do not hand-edit; re-publish instead.
import { Component } from "@angular/core";
import { SubmissionService } from "../submission.service";

@Component({
  selector: "app-generated",
  templateUrl: "./generated.component.html",
})
export class GeneratedComponent {
  workflowId = "${workflow.workflowId}";
  formData: Record<string, unknown> = {};
  submitted = false;
  submitError: string | null = null;

  constructor(private submissionService: SubmissionService) {}
${
  needsSubmit
    ? `
  onSubmit(): void {
    this.submitError = null;
    this.submissionService.submit(this.workflowId, this.formData).subscribe({
      next: () => {
        this.submitted = true;
        this.formData = {};
      },
      error: (err) => {
        this.submitError = "Something went wrong submitting your response. Please try again.";
        console.error(err);
      },
    });
  }
`
    : ""
}
}
`;

  return { html, ts };
}
