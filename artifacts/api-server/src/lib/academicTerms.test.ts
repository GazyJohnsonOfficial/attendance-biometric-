import assert from "node:assert/strict";
import test from "node:test";
import {
  isAcademicTermEnded,
  isAcademicTermLocked,
  photoEvidenceExpiresAt,
} from "./academicTerms";

test("academic terms remain open through their end date", () => {
  const term = {
    startsOn: "2026-01-01",
    endsOn: "2026-05-08",
    reopened: false,
  };

  assert.equal(isAcademicTermEnded(term, new Date("2026-05-08T23:59:59.000Z")), false);
  assert.equal(isAcademicTermLocked(term, new Date("2026-05-09T00:00:00.000Z")), true);
  assert.equal(
    isAcademicTermLocked({ ...term, reopened: true }, new Date("2026-05-09T00:00:00.000Z")),
    false,
  );
});

test("photo evidence is retained for one term-length after the term ends", () => {
  const expiry = photoEvidenceExpiresAt({
    startsOn: "2026-01-01",
    endsOn: "2026-05-08",
    reopened: false,
  });

  assert.equal(expiry.toISOString(), "2026-09-13T23:59:59.999Z");
});
