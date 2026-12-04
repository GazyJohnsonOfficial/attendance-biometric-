export type AttendanceReviewPriority = "high" | "medium" | "low";

const highPriorityFlags = new Set([
  "FACE_LOW",
  "LIVENESS_FAIL",
  "MOCK_LOCATION",
  "INTEGRITY_FAIL",
  "DUPLICATE_DEVICE",
]);

const mediumPriorityFlags = new Set([
  "FACE_MID",
  "NO_REFERENCE",
  "FACE_MATCH_MISMATCH",
  "FACE_MATCH_UNAVAILABLE",
  "FACE_EVIDENCE_INVALID",
  "FACE_EVIDENCE_MISSING",
  "LIVENESS_UNVERIFIED",
  "LIVENESS_MOTION_NOT_OBSERVED",
  "LIVENESS_MOTION_UNVERIFIED",
  "PAD_MODEL_UNVALIDATED",
  "PAD_MODEL_PREDICTED_SPOOF",
  "PAD_MODEL_UNCERTAIN",
  "PAD_MODEL_UNAVAILABLE",
  "CLIENT_LIVENESS_REJECTED",
]);

export function getAttendanceReviewPriority(
  flags: readonly string[],
): AttendanceReviewPriority {
  if (flags.some((flag) => highPriorityFlags.has(flag))) return "high";
  if (flags.some((flag) => mediumPriorityFlags.has(flag))) return "medium";
  return "low";
}
