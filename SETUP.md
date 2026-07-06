# ThemeForge AI - Development Setup Guide

## Project Overview

ThemeForge AI is an AI-powered dynamic theme website generator that converts natural language commands into production-ready Angular websites styled with Tailwind CSS.

### Architecture
- **Backend**: Node.js/TypeScript Cloud Functions (Firebase)
- **Frontend**: Angular 18 + Tailwind CSS shell project
- **AI Engine**: Claude API for natural language parsing
- **Database**: Firestore for metadata, Firebase Storage for built assets
- **Hosting**: Firebase Hosting + Storage

## Prerequisites

- Node.js 20+ ([install](https://nodejs.org/))
- npm 9+ (comes with Node)
- Firebase CLI (`npm install -g firebase-tools`)
- Git
- Google Cloud/Firebase project with billing enabled

## Quick Start

### 1. Clone and Install Dependencies

```bash
git clone <repo>
cd themeforge-ai
npm run setup
```

This will install all dependencies across the monorepo:
- Root dependencies
- Backend functions in `backend-package/`
- Angular shell project in `backend-package/publish-pipeline/shell-project/`

### 2. Configure Firebase

```bash
firebase login
firebase init
```

Or link to existing project:
```bash
firebase use <project-id>
```

### 3. Set Up Environment Variables

```bash
cp .env.example .env.local
```

Then edit `.env.local` with:
- `ANTHROPIC_API_KEY` - Get from [console.anthropic.com](https://console.anthropic.com)
- Firebase project credentials (found in Firebase Console > Project Settings)

### 4. Build Backend

```bash
npm run backend:build
```

Output: TypeScript → JavaScript in `backend-package/lib/`

### 5. Test Parser (Optional)

Test the AI parser with example commands:

```bash
export ANTHROPIC_API_KEY=sk-ant-...
npm run backend:test
```

Expected output: JSON workflow schemas for each example command.

### 6. Deploy Cloud Functions

```bash
npm run backend:deploy
```

This deploys all three Cloud Functions:
- `createDraftWorkflow` - Parse natural language → Draft JSON
- `publishWorkflow` - Compile Draft → Angular dist build → Storage
- `submitForm` - Handle form submissions from published apps

### 7. Build Angular Shell (for local testing)

```bash
npm run shell:build
```

Output: Angular dist in `backend-package/publish-pipeline/shell-project/dist/`

## Development Workflow

### Watch Mode (Backend)

For active development, run TypeScript in watch mode:

```bash
npm run backend:watch
```

### Local Emulator (Optional)

Test Cloud Functions locally before deploying:

```bash
npm run backend:serve
```

This starts the Firebase Emulator Suite (Functions, Firestore, Storage).

### Angular Development Server

For testing the shell project:

```bash
npm run shell:dev
```

Then navigate to `http://localhost:4200`

## Project Structure

```
themeforge-ai/
├── package.json                      # Root monorepo config
├── firebase.json                     # Firebase project config
├── firestore.rules                   # Firestore security rules
├── storage.rules                     # Storage security rules
├── .env.example                      # Environment template
│
├── backend-package/                  # Cloud Functions source
│   ├── package.json                  # Function dependencies
│   ├── tsconfig.json                 # TypeScript config
│   ├── index.ts                      # Main entry, exports all functions
│   ├── schema.ts                     # Zod schemas (themes, layouts, components)
│   ├── parser.ts                     # Claude API → JSON parsing
│   ├── test-parser.ts                # Parser smoke test
│   │
│   └── publish-pipeline/             # Build/publish pipeline
│       ├── template-generator.ts     # JSON → Angular component
│       ├── component-renderer.ts     # Component → HTML template
│       ├── layout-templates.ts       # Layout → Tailwind wrapper
│       ├── publish.ts                # Build & deploy function
│       ├── submit-form.ts            # Submission handler function
│       ├── README.md                 # Pipeline documentation
│       │
│       └── shell-project/            # Angular app template
│           ├── package.json
│           ├── angular.json
│           ├── tailwind.config.js
│           ├── tsconfig.json
│           └── src/
│               ├── index.html
│               ├── main.ts
│               ├── styles.css
│               └── app/
│                   ├── app.module.ts
│                   ├── app.component.ts
│                   ├── firebase-config.ts     # Injected at build time
│                   ├── submission.service.ts  # Form submission
│                   ├── live-clock.component.ts
│                   ├── auth-widget.component.ts
│                   └── generated/             # Overwritten on publish
│                       ├── generated.component.html  # Injected workflow HTML
│                       └── generated.component.ts    # Injected workflow logic
```

## Common Tasks

### Parse a New Workflow

```typescript
// In Cloud Function or Node script:
import { parseCommandToWorkflow } from './backend-package/parser';

const draft = await parseCommandToWorkflow({
  command: "3 columns with a form and a submit button",
  workflowId: "wf-test-001",
  version: 1,
});
console.log(JSON.stringify(draft, null, 2));
```

### Publish a Workflow

```typescript
// Call via Firebase SDK or direct HTTP:
const publishWorkflow = firebase.functions().httpsCallable('publishWorkflow');
const result = await publishWorkflow({
  workflowId: 'wf-test-001',
  version: 1,
});
console.log(result.data.hostingUrl); // https://wf-test-001.themeforge-ai.tovrika.com
```

### View Submissions

```typescript
import * as admin from 'firebase-admin';
const db = admin.firestore();

const submissions = await db
  .collection('submissions')
  .doc('wf-test-001')
  .collection('entries')
  .get();

submissions.forEach(doc => console.log(doc.data()));
```

## Troubleshooting

### Cloud Functions won't deploy
- Check Node version: `node --version` (should be 20+)
- Check `backend-package/package.json` dependencies
- Verify Firebase project has billing enabled
- Run `npm run backend:build` to catch compile errors

### Parser timeouts
- Ensure `ANTHROPIC_API_KEY` is set and valid
- Check Cloud Function logs: `firebase functions:log`
- Parser has MAX_REPAIR_ATTEMPTS=1; complex commands may fail validation

### Published site shows 404
- Verify the dist build uploaded to Storage: `gs://project-bucket/dist/wf-XXX-vN/`
- Check Hosting config in `firebase.json`
- May need manual Firebase Hosting deploy or Cloud Run rewrite

### Angular module import errors
- Run `npm install` in `shell-project/`
- Check `@angular/fire` compatibility with Angular 18
- Verify `formsModule` is imported in `app.module.ts`

## Security Notes

- **Firestore Rules**: Only authenticated users can create drafts; admins publish
- **Storage Rules**: Drafts require auth; published builds are public (read-only)
- **Custom Claims**: Admin setup must set `role` claim to 'admin', 'reviewer', or 'creator'
- **Submission Validation**: Submissions sanitized (50 fields max, 5000 chars per field)

## Next Steps

1. Set up custom user roles (see [Firebase Auth Custom Claims](https://firebase.google.com/docs/auth/admin-setup-user-roles))
2. Build drag-and-drop editor UI for draft editing
3. Add analytics/export tools
4. Extend themes beyond Minimal & Corporate
5. Implement backup & recovery strategy

## References

- [Firebase Cloud Functions Docs](https://firebase.google.com/docs/functions)
- [Zod Validation Library](https://zod.dev/)
- [Angular 18 Docs](https://angular.io/docs)
- [Tailwind CSS](https://tailwindcss.com/)
- [Anthropic Claude API](https://docs.anthropic.com/claude/reference)

## Support

For issues, check:
- Cloud Function logs: `firebase functions:log`
- Firestore rules violations: Browser Console
- Parser validation errors: Check `WorkflowParseError` messages
