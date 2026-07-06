import { Component } from "@angular/core";

// Minimal placeholder. Real sign-in/sign-up wiring against Firebase Auth
// (email link, Google provider, etc.) belongs here — kept out of scope for
// the publish pipeline itself, which only needs this to compile.
@Component({
  selector: "app-auth-widget",
  template: `
    <div class="flex flex-col gap-2">
      <button class="border rounded px-3 py-2" (click)="signIn()">Sign in</button>
    </div>
  `,
})
export class AuthWidgetComponent {
  signIn(): void {
    console.warn("Auth widget not yet wired to a Firebase Auth provider.");
  }
}
