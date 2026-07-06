import { Component } from "@angular/core";

@Component({
  selector: "app-fail",
  template: `
    <div class="min-h-screen bg-red-50 flex items-center justify-center px-6">
      <div class="max-w-md w-full rounded-2xl bg-white p-8 shadow-lg text-center">
        <h1 class="text-2xl font-bold text-red-700">Submission failed</h1>
        <p class="mt-3 text-gray-600">The form could not be submitted. Please try again.</p>
        <a routerLink="/" class="mt-6 inline-block rounded-lg bg-red-600 px-4 py-2 text-white">Return to editor</a>
      </div>
    </div>
  `,
})
export class FailComponent {}
