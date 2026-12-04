import assert from "node:assert/strict";
import test from "node:test";
import { resolveStudentCheckinStatus } from "./studentCheckinStatus";

test("a real-class PAD prediction cannot clear lecturer review", () => {
  assert.equal(
    resolveStudentCheckinStatus(
      ["FACE_MATCH_PASSED", "LIVENESS_UNVERIFIED", "PAD_MODEL_UNVALIDATED"],
      false,
    ),
    "needs_review",
  );
});

test("a spoof-class PAD prediction remains a review signal, not a decision", () => {
  assert.equal(
    resolveStudentCheckinStatus(
      [
        "FACE_MATCH_PASSED",
        "LIVENESS_UNVERIFIED",
        "PAD_MODEL_UNVALIDATED",
        "PAD_MODEL_PREDICTED_SPOOF",
      ],
      false,
    ),
    "needs_review",
  );
});

test("late status is used only when no non-late review flags exist", () => {
  assert.equal(resolveStudentCheckinStatus(["LATE"], true), "late");
  assert.equal(
    resolveStudentCheckinStatus(["LATE", "LIVENESS_UNVERIFIED"], true),
    "needs_review",
  );
  assert.equal(resolveStudentCheckinStatus([], false), "present");
});
