/**
 * index.ts
 * ---------------------------------------------------------------------------
 * Example Firebase Cloud Function: "Draft Workflow Creation" step from the
 * spec's roadmap (step 2). Wires parseCommandToWorkflow() into an HTTPS
 * endpoint that:
 *   1. Validates the caller is authenticated (Firebase Auth).
 *   2. Runs the AI parser on the submitted command.
 *   3. Writes the resulting draft JSON to Storage at
 *      drafts/{workflowId}/{workflowId}-v{version}-draft.json
 *   4. Logs lightweight metadata to Firestore (per the doc: "Metadata...
 *      can optionally be logged in Firestore").
 *
 * This is a reference wiring, not a full production function — add rate
 * limiting, RBAC checks, and input length limits before shipping.
 * ---------------------------------------------------------------------------
 */

import * as functions from "firebase-functions";
import * as admin from "firebase-admin";
import { parseCommandToWorkflow, WorkflowParseError } from "./parser";
import { publishWorkflow } from "./publish-pipeline/publish";
import { submitForm } from "./publish-pipeline/submit-form";

admin.initializeApp();
const db = admin.firestore();
const bucket = admin.storage().bucket();

interface CreateDraftRequestBody {
  command: string;
  workflowId: string; // e.g. "wf-001" — caller/DB generates this, not the AI
  version: number; // caller increments this on each edit
}

export const createDraftWorkflow = functions.https.onCall(
  async (data: CreateDraftRequestBody, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError(
        "unauthenticated",
        "You must be signed in to create a workflow draft."
      );
    }

    const { command, workflowId, version } = data;

    if (!command || !workflowId || !version) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "command, workflowId, and version are all required."
      );
    }

    let draft;
    try {
      draft = await parseCommandToWorkflow({ command, workflowId, version });
    } catch (err) {
      if (err instanceof WorkflowParseError) {
        functions.logger.error("Workflow parse failed", {
          workflowId,
          message: err.message,
          rawOutput: err.rawOutput,
        });
        throw new functions.https.HttpsError(
          "internal",
          "Could not turn that command into a valid workflow. Try rephrasing it."
        );
      }
      throw err;
    }

    const storagePath = `drafts/${workflowId}/${workflowId}-v${version}-draft.json`;
    const file = bucket.file(storagePath);
    await file.save(JSON.stringify(draft, null, 2), {
      contentType: "application/json",
      metadata: { cacheControl: "no-cache" },
    });

    // Optional lightweight metadata log, per the doc's storage rules.
    await db
      .collection("workflowMeta")
      .doc(`${workflowId}-v${version}`)
      .set({
        workflowId,
        version,
        status: "draft",
        theme: draft.theme,
        layout: draft.layout,
        storagePath,
        createdBy: context.auth.uid,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

    return { workflowId, version, storagePath, draft };
  }
);

// Re-export Cloud Functions from publish-pipeline
export { publishWorkflow, submitForm };
