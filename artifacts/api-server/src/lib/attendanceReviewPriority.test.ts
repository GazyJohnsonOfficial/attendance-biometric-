import assert from "node:assert/strict";
import test from "node:test";
import { getAttendanceReviewPriority } from "@workspace/api-zod";

test("keeps existing critical review flags high priority", () => {
  assert.equal(getAttendanceReviewPriority(["MOCK_LOCATION"]), "high");
});

test("surfaces new biometric signals as medium-priority human review", () => {
  assert.equal(
    getAttendanceReviewPriority([
      "LIVENESS_UNVERIFIED",
      "PAD_MODEL_UNVALIDATED",
      "PAD_MODEL_PREDICTED_SPOOF",
    ]),
    "medium",
  );
  assert.equal(
    getAttendanceReviewPriority(["FACE_MATCH_MISMATCH"]),
    "medium",
  );
});

test("leaves records with no recognized risk flags low priority", () => {
  assert.equal(getAttendanceReviewPriority(["LATE"]), "low");
});
