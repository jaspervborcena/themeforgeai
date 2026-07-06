# Publish Pipeline

Implements roadmap steps 4–5 from the spec: **Approval Workflow** (lightweight role check) and **Publishing Workflow** — "Cloud Function compiles JSON + Tailwind → Angular dist build → Firebase Hosting." Also includes the **Submission Handling** step (7), since a published form is useless without somewhere to send its data.

## Files

| File | Purpose |
|---|---|
| `layout-templates.ts` | Maps each of the 10 layouts (single-column, three-column, dashboard, etc.) to its Tailwind wrapper markup. |
| `component-renderer.ts` | Maps each of the 20 component types to an Angular template fragment — inputs get `[(ngModel)]` bindings, buttons submit forms, cards/panels recurse into their `children`. |
| `template-generator.ts` | The compiler entry point: takes a validated `DraftWorkflow` and produces `{ html, ts }` for a real Angular component. |
| `publish.ts` | The Cloud Function (`publishWorkflow`). Loads the draft, re-validates it, generates the component, builds the shell project with `ng build`, uploads `dist/` to Storage, writes Publish Schema metadata to Firestore. |
| `submit-form.ts` | The Cloud Function (`submitForm`) that visitor-facing published apps call to save form data to Firestore, matching the doc's Submission Schema. |
| `shell-project/` | A minimal, always-buildable Angular + Tailwind + AngularFire app. `publish.ts` copies this into a scratch directory and overwrites `src/app/generated/*` and `src/app/firebase-config.ts` before each build. Never edit the generated files directly — they're overwritten on every publish. |

## How a publish actually happens

1. A reviewer/admin calls `publishWorkflow({ workflowId, version })`.
2. `loadAndValidateDraft` re-downloads the draft from Storage and re-runs it through `DraftWorkflowSchema` — never trusts a file just because it's sitting in the right path (a hand-edited or corrupted draft should fail loudly here, not produce a broken site).
3. `generateAngularComponent` (from part 1's schema + this pipeline's renderers) turns the JSON into real `.html`/`.ts` files.
4. Those files get written into a fresh copy of `shell-project/`, along with the real Firebase client config.
5. `npm ci && ng build --configuration production` compiles it — this is a real Angular build, so Tailwind purging, AOT compilation, and bundling all happen exactly as they would locally.
6. Every file under `dist/` is uploaded to `dist/{workflowId}-v{version}/` in Storage.
7. Firestore gets a metadata doc matching the doc's exact Publish Schema (`workflowId`, `version`, `status`, `theme`, `layout`, `hostingUrl`, `storagePath`, `publishedAt`).

## Where the actual site is served from

`publish.ts` uploads to Storage, not directly to Firebase Hosting. Two common ways to finish the last mile, neither of which changes anything above:

- **Multi-site Hosting**: run `firebase hosting:sites:create wf-001` once, then a small follow-up step deploys the uploaded Storage files to that Hosting site with a Hosting rewrite that serves `dist/{workflowId}-v{version}/index.html`.
- **Storage-as-static-site**: serve directly from the Storage bucket (with a Cloud Function or Cloud CDN in front) using signed/public URLs — no separate Hosting deploy step needed, but you lose some Hosting-specific features (custom redirects, cache headers presets).

Either way, `hostingUrl` in the metadata doc is what your DNS / reverse proxy uses to route `wf-001.themeforge-ai.tovrika.com` to the right build.

## Things to harden before production

- `ng build` inside a Cloud Function works but is heavy — consider moving it to Cloud Build or Cloud Run if publishes get slow or you hit memory limits (2nd-gen functions with `2GB`/540s already assumed here).
- `requireReviewerOrAdmin` reads a custom claim (`role`) — make sure your Firebase Auth setup actually sets this claim (steps 1/4 of the roadmap).
- Add a version-conflict check so two people can't publish the same `workflowId` simultaneously.
- Consider caching `node_modules` (e.g. a pre-warmed base image) instead of running `npm ci` from scratch on every publish — that's the slowest part of the build.
