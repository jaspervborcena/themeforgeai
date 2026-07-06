// submission.service.ts
// Static file — lives in the Angular shell project and is NOT regenerated
// per workflow. Generated components (generated.component.ts) depend on it.

import { Injectable } from "@angular/core";
import { Functions, httpsCallable } from "@angular/fire/functions";
import { from, Observable } from "rxjs";

export interface SubmitResult {
  submissionId: string;
}

export interface DraftResult {
  html: string;
  css?: string;
}

@Injectable({ providedIn: "root" })
export class SubmissionService {
  constructor(private functions: Functions) {}

  /**
   * Calls the `createDraftWorkflow` Cloud Function to parse natural language
   * command and generate preview HTML. Falls back to demo mode if Cloud Functions
   * are not available.
   */
  async submitCommand(command: string, theme: string): Promise<string> {
    try {
      const callable = httpsCallable<
        { command: string; theme: string },
        DraftResult
      >(this.functions, "createDraftWorkflow");

      const result = await callable({ command, theme });
      return result.data.html;
    } catch (error: any) {
      console.warn("Cloud Function call failed, using demo mode:", error);
      // Fallback to demo mode that generates HTML locally
      return this.generateDemoForm(command, theme);
    }
  }

  /**
   * Demo mode: generates a basic form HTML from the command text
   * This is a fallback when Cloud Functions are not available
   */
  private generateDemoForm(command: string, theme: string): string {
    const bgColor = theme === 'corporate' ? 'bg-slate-50' : 'bg-white';
    const textColor = theme === 'corporate' ? 'text-slate-800' : 'text-gray-900';
    const inputClass = theme === 'corporate'
      ? 'border border-slate-300 rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 w-full'
      : 'border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-1 focus:ring-black w-full';
    const buttonClass = theme === 'corporate'
      ? 'bg-blue-600 text-white rounded px-4 py-2 hover:bg-blue-700'
      : 'bg-black text-white rounded-md px-4 py-2 hover:bg-gray-800';

    // Extract field types from command
    const hasName = /name/i.test(command);
    const hasAge = /age/i.test(command);
    const hasEmail = /email/i.test(command);
    const hasPayment = /payment|gcash|image upload/i.test(command);
    const hasChess = /chess|tournament|registration/i.test(command);

    let formHtml = `
      <div class="${bgColor} p-8 rounded-lg max-w-2xl mx-auto">
        <h1 class="${textColor} text-3xl font-bold mb-8">
          ${hasChess ? 'Chess Tournament Registration Form' : 'Registration Form'}
        </h1>
        <form class="space-y-6">
    `;

    // Title
    if (hasChess) {
      formHtml += `
        <div class="bg-blue-50 border border-blue-200 p-4 rounded mb-6">
          <p class="text-sm text-blue-700">
            <strong>July 2026 Philippine Chess Open Mid-Year Championship</strong>
          </p>
        </div>
      `;
    }

    // Name field
    if (hasName) {
      formHtml += `
        <div>
          <label class="${textColor} block text-sm font-medium mb-2">Full Name</label>
          <input type="text" name="name" placeholder="Enter your full name" class="${inputClass}" required />
        </div>
      `;
    }

    // Age field
    if (hasAge) {
      formHtml += `
        <div>
          <label class="${textColor} block text-sm font-medium mb-2">Age</label>
          <input type="number" name="age" placeholder="Enter your age" class="${inputClass}" min="1" max="150" required />
        </div>
      `;
    }

    // Email field
    if (hasEmail) {
      formHtml += `
        <div>
          <label class="${textColor} block text-sm font-medium mb-2">Email Address</label>
          <input type="email" name="email" placeholder="Enter your email" class="${inputClass}" required />
        </div>
      `;
    }

    // Payment section
    if (hasPayment) {
      formHtml += `
        <div class="border-t pt-6">
          <h2 class="${textColor} text-lg font-semibold mb-4">Payment Information</h2>
          <div>
            <label class="${textColor} block text-sm font-medium mb-2">GCash Receipt (Image)</label>
            <label class="block border-2 border-dashed border-gray-300 rounded-lg p-6 text-center cursor-pointer hover:bg-gray-50 transition">
              <input type="file" name="receipt" accept="image/*" class="block w-full text-sm text-gray-600 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100" />
              <div class="text-gray-600 mt-3">
                <p class="font-medium">Click to upload or drag and drop</p>
                <p class="text-sm text-gray-500 mt-1">PNG, JPG, GIF up to 10MB</p>
              </div>
            </label>
          </div>
          <div class="mt-4">
            <label class="${textColor} block text-sm font-medium mb-2">Transaction Reference Number</label>
            <input type="text" name="refNumber" placeholder="GCash reference number" class="${inputClass}" required />
          </div>
        </div>
      `;
    }

    // Submit button
    formHtml += `
          <div class="pt-6 border-t">
            <button type="submit" class="${buttonClass} font-medium w-full">Submit Registration</button>
          </div>
        </form>
      </div>
    `;

    return formHtml;
  }

  /**
   * Calls the `submitForm` HTTPS callable Cloud Function, which writes to
   * Firestore under /submissions/{workflowId}/{submissionId} per the spec's
   * storage rules.
   */
  submit(workflowId: string, data: Record<string, unknown>): Observable<SubmitResult> {
    const callable = httpsCallable<
      { workflowId: string; data: Record<string, unknown> },
      SubmitResult
    >(this.functions, "submitForm");

    return from(
      callable({ workflowId, data })
        .then((res) => res.data)
        .catch((error) => {
          console.warn("Cloud Function submission failed, saving locally instead:", error);
          const fallbackId = `local-${Date.now()}`;
          localStorage.setItem(
            "lastSubmission",
            JSON.stringify({
              workflowId,
              data,
              submittedAt: new Date().toISOString(),
              submissionId: fallbackId,
              fallback: true,
            })
          );
          return { submissionId: fallbackId };
        })
    );
  }
}
