# ThemeForge AI - Architecture & Design

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                         VISITORS / CREATORS                      │
├─────────────────────────────────────────────────────────────────┤
│                      Angular Shell App                           │
│  (hosted at wf-XXX.themeforge-ai.tovrika.com)                   │
│  • Dynamic workflows rendered from JSON                          │
│  • Form submission via SubmissionService                         │
│  • Live clock, auth widget, drag-drop editor (future)           │
└─────────────────────────────────────────────────────────────────┘
                              ↕
┌─────────────────────────────────────────────────────────────────┐
│                 Firebase Cloud Functions                         │
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐    │
│  │ createDraft    │  │ publishWorkflow│  │ submitForm     │    │
│  │ (Node/Claude)  │  │ (Build + CDN)  │  │ (Firestore)    │    │
│  └────────────────┘  └────────────────┘  └────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
          ↕                    ↕                    ↕
┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐
│ Firebase Auth    │  │ Firestore        │  │ Cloud Storage    │
│                  │  │ (workflow meta)  │  │ (drafts + builds)│
│ • Custom Claims  │  │ • Submissions    │  │ • JSON drafts    │
│ • RBAC Roles     │  │ • Publish meta   │  │ • Angular dists  │
└──────────────────┘  └──────────────────┘  └──────────────────┘
```

## Three Core Pipelines

### Pipeline 1: Draft Creation
**User Command → JSON Workflow**

```
User Input: "3 columns with a form"
     ↓
Cloud Function: createDraftWorkflow()
     ↓
Claude API (parser.ts)
  • Converts to JSON
  • Validates schema
  • Backfills Tailwind
     ↓
Firebase Storage: drafts/wf-001/wf-001-v1-draft.json
Firestore: workflowMeta/wf-001-v1 (metadata)
     ↓
Response: { workflowId, version, storagePath, draft }
```

**Triggered by**: Angular UI or API call
**Auth**: Authenticated user (Firebase Auth)
**Output**: Stored in Storage + metadata in Firestore

### Pipeline 2: Publishing (Build & Deploy)
**JSON Workflow → Angular Dist → Public Site**

```
Reviewer clicks "Publish" on draft wf-001-v1
     ↓
Cloud Function: publishWorkflow()
  1. Load draft from Storage
  2. Re-validate schema
  3. Generate Angular component:
     • template-generator.ts: JSON → { html, ts }
     • component-renderer.ts: Renders each component
     • layout-templates.ts: Wraps in Tailwind grid
  4. Copy shell-project/ to temp directory
  5. Inject generated component + Firebase config
  6. Run: npm ci && ng build --configuration production
  7. Upload dist/ files to Storage: dist/wf-001-v1/
  8. Write publish metadata to Firestore
     ↓
Firebase Hosting / CDN serves files
Site live at: https://wf-001.themeforge-ai.tovrika.com/
```

**Triggered by**: Admin/Reviewer via Cloud Function call
**Auth**: Custom claim role: 'admin' or 'reviewer'
**Runtime**: 540s timeout, 2GB memory (2nd-gen function)
**Output**: Public site, Storage dist files, Firestore metadata

### Pipeline 3: Submission Handling
**Form Data → Firestore**

```
Visitor fills form + clicks Submit
     ↓
Angular: SubmissionService.submit(workflowId, formData)
     ↓
Cloud Function: submitForm()
  • Validate workflowId exists & is published
  • Sanitize data (max 50 fields, 5000 chars each)
  • Write to Firestore: /submissions/wf-001/entries/{submissionId}
     ↓
Firestore document:
{
  submissionId: "auto-id",
  workflowId: "wf-001",
  data: { name: "...", email: "..." },
  submittedAt: Timestamp
}
     ↓
Angular shows success message
```

**Triggered by**: Published form visitor
**Auth**: None required (unauthenticated public function)
**Validation**: Only publshed workflows accept submissions
**Output**: Firestore submission document

## Schema Hierarchy

### DraftWorkflow (Storage)
```typescript
{
  workflowId: "wf-001",
  version: 1,
  status: "draft",
  theme: "minimal" | "corporate",
  layout: "three-column" | ... (10 options),
  components: [
    {
      type: "text" | "input" | "button" | ... (20 types),
      label: "Name",
      inputType: "text" | ... (5 input types),
      placeholder: "Enter name",
      options: [...],  // for dropdown/radio/checkbox
      required: boolean,
      class: "text-sm font-medium..."  // Tailwind
      children: [...]  // for card/panel nesting
    }
  ]
}
```

Defined in `schema.ts` → Zod validation

### PublishMeta (Firestore)
```typescript
{
  workflowId: "wf-001",
  version: 1,
  status: "published",
  theme: "minimal",
  layout: "three-column",
  hostingUrl: "https://wf-001.themeforge-ai.tovrika.com",
  storagePath: "dist/wf-001-v1/",
  publishedAt: Timestamp
}
```

Stored in `workflowMeta/{workflowId}-v{version}`

### SubmissionEntry (Firestore)
```typescript
{
  submissionId: "auto-id",
  workflowId: "wf-001",
  data: {
    name: "John Doe",
    email: "john@example.com",
    message: "..."
  },
  submittedAt: Timestamp
}
```

Stored in `submissions/{workflowId}/entries/{submissionId}`

## Component Types (20 Total)

**Form Inputs**: text, password, email, number, search, textarea, dropdown, checkbox, radio, date-picker, time-picker

**Display**: text, button, link, image, video, list, table, notification

**Layout**: card, panel, navigation, auth, clock

Each renders to Angular template with:
- HTML escaping for security
- ngModel bindings for form data
- Safe key generation (camelCase from labels)
- Tailwind class application

## Layout Templates (10 Total)

- **single-column**: Blog-style
- **two-column**: Sidebar + main
- **three-column**: Grid
- **header-content-footer**: Classic website
- **card-grid**: Responsive card grid
- **gallery**: Image gallery
- **form-page**: Centered form
- **dashboard**: Sidebar nav + content
- **hero-section**: Large banner
- **split-screen**: Two equal halves

All use Tailwind responsive utilities (`md:`, `lg:` breakpoints)

## Themes (2 Expandable)

### Minimal
- **Colors**: White, gray
- **Button**: Black background, white text
- **Input**: Thin gray border, focused ring in black
- **Card**: White with subtle shadow
- **Font**: Normal weight, dark gray

### Corporate
- **Colors**: Slate, blue
- **Button**: Blue-600 background, white text
- **Input**: Slate border, blue focus ring
- **Card**: White with slate border
- **Font**: Medium weight, slate-800

Themes provide default `class` values when parser doesn't specify → prevents unstyled components

## Security Model

### Firestore Rules
- **Drafts**: Creator-only read/write, admins can read all
- **Submissions**: Public write (unauthenticated), creator/admin read
- **Metadata**: Creator/reviewer/admin read, controlled write

### Storage Rules
- **Drafts**: Authenticated creator read/write, admin read-all
- **Published**: Public read-only (visitors download dist files)

### Custom Claims (Firebase Auth)
Set custom `role` claim on users:
- `creator`: Can draft workflows
- `reviewer`: Can publish workflows (approve + build)
- `admin`: Full access

Example setup (backend):
```javascript
admin.auth().setCustomUserClaims(uid, { role: 'creator' });
```

## Deployment & Scaling

### Cloud Functions
- **Timeout**: 540 seconds (publish build is slow)
- **Memory**: 2GB (Angular build needs space)
- **Runtime**: Node.js 20
- **Cost**: Pay per invocation + compute time

For production, consider:
- Cloud Build for publish (CI/CD pipeline)
- Cloud Run for publish (containerized, scales horizontally)
- Cache node_modules (pre-built base image)

### Firebase Storage
- Drafts: ~50KB per workflow (JSON)
- Published: ~1-3MB per build (minified Angular + assets)
- Total cost: $0.02/GB/month (very cheap at this scale)

### Firestore
- Lightweight metadata only
- Submissions: ~1KB per form submission
- Cost: $0.06 per 100K read/write operations

### Hosting / CDN
- Firebase Hosting (auto SSL, CDN included)
- OR custom domain + Cloud CDN in front of Storage bucket

## Error Handling

### Parse Failures
- Claude returns malformed JSON → stripFences() cleans it
- Schema validation fails → repair prompt sent to Claude (1 attempt max)
- If still invalid → WorkflowParseError thrown

### Build Failures
- Missing dependencies → `npm ci` catches it
- TypeScript errors → `ng build` compilation fails
- Template errors → Component render throws

### Submission Failures
- Workflow not published → Firestore query returns empty
- Invalid data → Sanitization drops non-primitives
- Write fails → Error caught, returned to client

## Future Enhancements

1. **Drag-and-drop Editor** → UI for rearranging components, switching themes
2. **More Themes** → Extend beyond Minimal + Corporate
3. **Admin Dashboard** → View submissions, export data, analytics
4. **Backup & Recovery** → Scheduled snapshots, rollback support
5. **API Gateway** → Public API for programmatic workflow creation
6. **Analytics** → Track creator activity, visitor traffic, conversion rates
7. **Custom Code** → Allow JavaScript snippets in components
8. **A/B Testing** → Version workflows, track metrics
