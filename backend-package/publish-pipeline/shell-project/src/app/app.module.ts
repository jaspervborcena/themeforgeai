import { NgModule } from "@angular/core";
import { BrowserModule } from "@angular/platform-browser";
import { FormsModule } from "@angular/forms";
import { CommonModule } from "@angular/common";
import { RouterModule, Routes } from "@angular/router";
import { provideFirebaseApp, initializeApp } from "@angular/fire/app";
import { provideFunctions, getFunctions, connectFunctionsEmulator } from "@angular/fire/functions";

import { AppComponent } from "./app.component";
import { GeneratedComponent } from "./generated/generated.component";
import { LiveClockComponent } from "./live-clock.component";
import { AuthWidgetComponent } from "./auth-widget.component";
import { SuccessComponent } from "./success.component";
import { FailComponent } from "./fail.component";
// Overwritten by publish.ts before each build with the real Firebase project
// config. The version checked into source control is just a placeholder so
// the shell project still compiles standalone.
import { FIREBASE_CONFIG } from "./firebase-config";

const routes: Routes = [
  { path: "", component: GeneratedComponent },
  { path: "success", component: SuccessComponent },
  { path: "fail", component: FailComponent },
];

@NgModule({
  declarations: [AppComponent, GeneratedComponent, LiveClockComponent, AuthWidgetComponent, SuccessComponent, FailComponent],
  imports: [
    BrowserModule,
    CommonModule,
    FormsModule,
    RouterModule.forRoot(routes),
  ],
  providers: [
    provideFirebaseApp(() => initializeApp(FIREBASE_CONFIG)),
    provideFunctions(() => {
      const functions = getFunctions();
      // Connect to Firebase Emulator in development
      if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
        try {
          connectFunctionsEmulator(functions, 'localhost', 5001);
        } catch (e) {
          console.log('Emulator already connected or not available:', e);
        }
      }
      return functions;
    }),
  ],
  bootstrap: [AppComponent],
})
export class AppModule {}
