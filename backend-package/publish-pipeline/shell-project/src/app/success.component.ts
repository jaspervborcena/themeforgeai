import { Component } from "@angular/core";

@Component({
  selector: "app-success",
  template: `
    <div class="min-h-screen bg-green-50 flex items-center justify-center px-6">
      <div class="max-w-md w-full rounded-2xl bg-white p-8 shadow-lg text-center">
        <h1 class="text-2xl font-bold text-green-700">Submission successful</h1>
        <p class="mt-3 text-gray-600">Your form was submitted and saved successfully.</p>
        <a routerLink="/" class="mt-6 inline-block rounded-lg bg-green-600 px-4 py-2 text-white">Create another draft</a>
      </div>
    </div>
  `,
})
export class SuccessComponent {}
