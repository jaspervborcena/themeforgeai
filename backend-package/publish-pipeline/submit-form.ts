/**
 * submit-form.ts
 * ---------------------------------------------------------------------------
 * Public-facing Cloud Function called by every published app's generated
 * SubmissionService. Deliberately separate from createDraftWorkflow /
 * publishWorkflow because it has different auth requirements: visitors
 * submitting a form are usually NOT signed-in creators/admins.
 *
 * Writes to /submissions/{workflowId}/{submissionId} per the doc's
 * Submission Schema.
 * ---------------------------------------------------------------------------
 */

import * as functions from "firebase-functions";
import * as admin from "firebase-admin";

if (admin.apps.length === 0) {
  admin.initializeApp();
}
const db = admin.firestore();

interface SubmitFormRequest {
  workflowId: string;
  data: Record<string, unknown>;
}

const MAX_FIELD_COUNT = 50;
const MAX_STRING_LENGTH = 5000;

function sanitizeData(data: Record<string, unknown>): Record<string, unknown> {
  const keys = Object.keys(data).slice(0, MAX_FIELD_COUNT);
  const clean: Record<string, unknown> = {};
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "string") {
      clean[key] = value.slice(0, MAX_STRING_LENGTH);
    } else if (typeof value === "number" || typeof value === "boolean") {
      clean[key] = value;
    }
    // silently drop anything else (nested objects, functions, etc.) —
    // published forms should only ever produce primitives.
  }
  return clean;
}

export const submitForm = functions.https.onCall(async (request: SubmitFormRequest) => {
  const { workflowId, data } = request;

  if (!workflowId || typeof workflowId !== "string") {
    throw new functions.https.HttpsError("invalid-argument", "workflowId is required.");
  }
  if (!data || typeof data !== "object") {
    throw new functions.https.HttpsError("invalid-argument", "data is required.");
  }

  // Confirm the workflow exists and is actually published — prevents
  // submissions being logged against drafts or made-up workflow IDs.
  const metaSnapshot = await db
    .collection("workflowMeta")
    .where("workflowId", "==", workflowId)
    .where("status", "==", "published")
    .limit(1)
    .get();

  if (metaSnapshot.empty) {
    throw new functions.https.HttpsError(
      "failed-precondition",
      "This workflow is not accepting submissions."
    );
  }

  const cleanData = sanitizeData(data);

  const submissionRef = db.collection("submissions").doc(workflowId).collection("entries").doc();
  await submissionRef.set({
    submissionId: submissionRef.id,
    workflowId,
    data: cleanData,
    submittedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return { submissionId: submissionRef.id };
});
