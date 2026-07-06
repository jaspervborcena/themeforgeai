/**
 * publish.ts
 * ---------------------------------------------------------------------------
 * Implements roadmap step 5: "Publishing Workflow → Cloud Function compiles
 * JSON + Tailwind → Angular dist build → Firebase Hosting."
 *
 * Flow:
 *   1. Caller must be authenticated and have the "reviewer" or "admin" role
 *      (per step 4, "Approval Workflow"). Adjust the role check to match
 *      your actual custom-claims setup.
 *   2. Load `drafts/{workflowId}/{workflowId}-v{version}-draft.json` from
 *      Storage and re-validate it (never trust a file just because it's in
 *      the right path).
 *   3. Copy the bundled Angular shell project into a scratch directory in
 *      /tmp, overwrite the generated component + firebase config with the
 *      real values, and run `ng build --configuration production`.
 *   4. Upload every file under dist/ to
 *      `dist/{workflowId}-v{version}/` in Storage.
 *   5. Write Publish Schema metadata to Firestore, matching the doc's shape
 *      exactly (workflowId, version, status, theme, layout, hostingUrl,
 *      storagePath, publishedAt).
 *
 * IMPORTANT — Cloud Functions execution environment:
 * Running `ng build` inside a Cloud Function works but is resource-heavy
 * (a full node_modules install + Angular compiler). In production this is
 * usually a better fit for a 2nd-gen function with a larger memory/timeout
 * allocation, or offloaded entirely to Cloud Build / Cloud Run. The
 * orchestration logic below is identical either way — only the runtime
 * wrapper (onCall vs. a Cloud Build trigger) changes.
 * ---------------------------------------------------------------------------
 */

import * as functions from "firebase-functions";
import * as admin from "firebase-admin";
import { execFile } from "child_process";
import { promisify } from "util";
import * as fs from "fs/promises";
import * as path from "path";
import * as os from "os";

import { DraftWorkflowSchema, DraftWorkflow } from "../schema";
import { generateAngularComponent } from "./template-generator";

const execFileAsync = promisify(execFile);

if (admin.apps.length === 0) {
  admin.initializeApp();
}
const db = admin.firestore();
const bucket = admin.storage().bucket();

// Bundled alongside the Cloud Function's own source at deploy time.
const SHELL_PROJECT_SOURCE = path.join(__dirname, "shell-project");

const HOSTING_DOMAIN_SUFFIX = "themeforge-ai.tovrika.com";

interface PublishRequest {
  workflowId: string;
  version: number;
}

function requireReviewerOrAdmin(context: functions.https.CallableContext): void {
  if (!context.auth) {
    throw new functions.https.HttpsError("unauthenticated", "Sign in required.");
  }
  const role = (context.auth.token as { role?: string }).role;
  if (role !== "reviewer" && role !== "admin") {
    throw new functions.https.HttpsError(
      "permission-denied",
      "Only reviewers or admins can publish a workflow."
    );
  }
}

async function loadAndValidateDraft(workflowId: string, version: number): Promise<DraftWorkflow> {
  const storagePath = `drafts/${workflowId}/${workflowId}-v${version}-draft.json`;
  const [contents] = await bucket.file(storagePath).download();

  let parsed: unknown;
  try {
    parsed = JSON.parse(contents.toString("utf-8"));
  } catch {
    throw new functions.https.HttpsError("data-loss", `Draft at ${storagePath} is not valid JSON.`);
  }

  const result = DraftWorkflowSchema.safeParse(parsed);
  if (!result.success) {
    throw new functions.https.HttpsError(
      "failed-precondition",
      `Draft at ${storagePath} failed schema validation and cannot be published.`
    );
  }
  return result.data;
}

async function copyShellProject(destDir: string): Promise<void> {
  await fs.cp(SHELL_PROJECT_SOURCE, destDir, { recursive: true });
}

async function writeGeneratedFiles(scratchDir: string, workflow: DraftWorkflow): Promise<void> {
  const { html, ts } = generateAngularComponent(workflow);
  const generatedDir = path.join(scratchDir, "src", "app", "generated");
  await fs.writeFile(path.join(generatedDir, "generated.component.html"), html, "utf-8");
  await fs.writeFile(path.join(generatedDir, "generated.component.ts"), ts, "utf-8");

  const firebaseConfig = {
    apiKey: functions.config().firebase_client?.api_key ?? "",
    authDomain: functions.config().firebase_client?.auth_domain ?? "",
    projectId: process.env.GCLOUD_PROJECT ?? "",
    storageBucket: functions.config().firebase_client?.storage_bucket ?? "",
    messagingSenderId: functions.config().firebase_client?.sender_id ?? "",
    appId: functions.config().firebase_client?.app_id ?? "",
  };
  const configFileContents = `// AUTO-GENERATED at publish time. Do not hand-edit.
export const FIREBASE_CONFIG = ${JSON.stringify(firebaseConfig, null, 2)};
`;
  await fs.writeFile(path.join(scratchDir, "src", "app", "firebase-config.ts"), configFileContents, "utf-8");
}

async function runAngularBuild(scratchDir: string): Promise<void> {
  await execFileAsync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: scratchDir, maxBuffer: 1024 * 1024 * 50 });
  await execFileAsync("npx", ["ng", "build", "--configuration", "production"], {
    cwd: scratchDir,
    maxBuffer: 1024 * 1024 * 50,
  });
}

async function uploadDistFolder(scratchDir: string, storagePrefix: string): Promise<void> {
  const distDir = path.join(scratchDir, "dist");
  const entries = await fs.readdir(distDir, { withFileTypes: true, recursive: true } as never);

  // fs.readdir with recursive:true (Node 20+) returns Dirent entries relative
  // to distDir's tree; build absolute + relative path pairs for upload.
  const uploads: Promise<unknown>[] = [];
  for (const entry of entries as unknown as Array<{ name: string; parentPath?: string; path?: string }>) {
    const parent = entry.parentPath ?? entry.path ?? distDir;
    const absPath = path.join(parent, entry.name);
    const stat = await fs.stat(absPath);
    if (stat.isDirectory()) continue;

    const relPath = path.relative(distDir, absPath);
    const destination = `${storagePrefix}/${relPath.split(path.sep).join("/")}`;
    uploads.push(bucket.upload(absPath, { destination }));
  }
  await Promise.all(uploads);
}

export const publishWorkflow = functions
  .runWith({ timeoutSeconds: 540, memory: "2GB" })
  .https.onCall(async (data: PublishRequest, context) => {
    requireReviewerOrAdmin(context);

    const { workflowId, version } = data;
    if (!workflowId || !version) {
      throw new functions.https.HttpsError("invalid-argument", "workflowId and version are required.");
    }

    const workflow = await loadAndValidateDraft(workflowId, version);

    const scratchDir = await fs.mkdtemp(path.join(os.tmpdir(), `publish-${workflowId}-`));
    try {
      await copyShellProject(scratchDir);
      await writeGeneratedFiles(scratchDir, workflow);
      await runAngularBuild(scratchDir);

      const storagePrefix = `dist/${workflowId}-v${version}`;
      await uploadDistFolder(scratchDir, storagePrefix);

      const hostingUrl = `https://${workflowId}.${HOSTING_DOMAIN_SUFFIX}`;

      const publishMeta = {
        workflowId,
        version,
        status: "published" as const,
        theme: workflow.theme,
        layout: workflow.layout,
        hostingUrl,
        storagePath: `${storagePrefix}/`,
        publishedAt: admin.firestore.FieldValue.serverTimestamp(),
      };

      await db.collection("workflowMeta").doc(`${workflowId}-v${version}`).set(publishMeta, { merge: true });

      return { hostingUrl, storagePath: publishMeta.storagePath };
    } catch (err) {
      functions.logger.error("Publish failed", { workflowId, version, error: (err as Error).message });
      throw new functions.https.HttpsError("internal", "Build or publish failed. Check function logs.");
    } finally {
      await fs.rm(scratchDir, { recursive: true, force: true });
    }
  });
