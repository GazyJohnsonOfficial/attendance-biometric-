import assert from "node:assert/strict";
import test from "node:test";
import { averageAttendancePercentage } from "./attendance";

test("average attendance is unavailable without a finalized denominator", () => {
  assert.equal(averageAttendancePercentage(0, 0), null);
});

test("average attendance is rounded to one decimal place", () => {
  assert.equal(averageAttendancePercentage(2, 3), 66.7);
});
