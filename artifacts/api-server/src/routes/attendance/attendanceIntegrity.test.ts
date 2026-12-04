import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

process.env.NODE_ENV = "test";
delete process.env.DATABASE_URL;

const isolatedDataDir = mkdtempSync(join(tmpdir(), "rollcallgo-attendance-integrity-"));
const previousStorePath = process.env.ATTENDANCE_STORE_PATH;
process.env.ATTENDANCE_STORE_PATH = join(isolatedDataDir, "attendance-store.json");

const [
  { default: express },
  { default: attendanceRouter },
  { issueReauthToken, issueSessionToken, resolveRequestSession },
  { memoryStore },
] = await Promise.all([
  import("express"),
  import("./index"),
  import("../../lib/authUtils"),
  import("../../lib/attendanceStore"),
]);

test("attendance integrity reports current flags and safely merges compatible classes", async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    resolveRequestSession(req);
    next();
  });
  app.use("/api", attendanceRouter);

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const adminId = "admin_super_1";
  const adminToken = issueSessionToken({
    userId: adminId,
    email: "admin@school.edu.gh",
    fullName: "Super Administrator",
    role: "super_admin",
  });
  const adminHeaders = {
    Authorization: `Bearer ${adminToken}`,
    "Content-Type": "application/json",
  };
  const lecturerId = randomUUID();
  const lecturer = {
    userId: lecturerId,
    staffId: "INT-LECTURER-1",
    fullName: "Integrity Test Lecturer",
    email: "integrity-test-lecturer@school.edu.gh",
    phone: "+233 20 123 4567",
    departments: ["Computer Science", "Mathematics", "Business"],
    reviewStatus: "kept" as const,
    emailVerified: true,
    lastActiveAt: new Date(),
  };
  memoryStore.lecturerProfiles.push(lecturer);

  const integrityClassId = randomUUID();
  const integritySessionId = randomUUID();
  memoryStore.classes.push({
    id: integrityClassId,
    ownerUserId: lecturerId,
    department: "Computer Science",
    programme: "Computer Science",
    level: 100,
    courseCode: "CSC 101",
    courseTitle: "Introduction to Computing",
    semester: "Semester 1",
    academicYear: "2026/2027",
    archived: false,
    createdAt: new Date(),
  });
  memoryStore.sessions.push({
    id: integritySessionId,
    classId: integrityClassId,
    topic: "Test session",
    startsAt: new Date("2026-10-01T10:00:00.000Z"),
    endsAt: new Date("2026-10-01T12:00:00.000Z"),
    lateAfterMinutes: null,
    venue: "Test Hall",
    expectedStudents: 1,
    codeMode: "rotating",
    radiusM: 100,
    locationLat: null,
    locationLng: null,
    locationAccuracyM: null,
    pinMoved: false,
    locationSkipped: true,
    status: "finalized",
    createdAt: new Date("2026-10-01T10:00:00.000Z"),
    finalizedAt: new Date("2026-10-01T12:00:00.000Z"),
  });
  memoryStore.records.push({
    id: randomUUID(),
    sessionId: integritySessionId,
    rosterStudentId: randomUUID(),
    status: "needs_review",
    markedAt: new Date("2026-10-01T10:30:00.000Z"),
    flags: ["FACE_MATCH_MISMATCH", "DUPLICATE_DEVICE", "GEO_OUTSIDE"],
    note: null,
    faceScore: null,
    distanceM: 150,
    accuracyM: 10,
    photoKey: null,
    markedManually: true,
    reviewedBy: lecturerId,
    reviewedAt: new Date("2026-10-01T11:00:00.000Z"),
    createdAt: new Date("2026-10-01T10:30:00.000Z"),
  });
  memoryStore.audits.push({
    id: randomUUID(),
    actorUserId: lecturerId,
    entityType: "session",
    entityId: integritySessionId,
    action: "session_reopened",
    details: { reason: "Corrected attendance entries" },
    createdAt: new Date("2026-10-02T10:00:00.000Z"),
  });

  const sourceClassId = randomUUID();
  const targetClassId = randomUUID();
  const sourceSessionId = randomUUID();
  const targetRosterId = randomUUID();
  const duplicateRosterId = randomUUID();
  const uniqueRosterId = randomUUID();
  const mergeClassDetails = {
    ownerUserId: lecturerId,
    department: "Mathematics",
    programme: "Mathematics",
    level: 200,
    semester: "Semester 1",
    academicYear: "2026/2027",
    archived: false,
    createdAt: new Date(),
  };
  memoryStore.classes.push(
    {
      id: sourceClassId,
      ...mergeClassDetails,
      courseCode: "MTH201",
      courseTitle: "Calculus",
    },
    {
      id: targetClassId,
      ...mergeClassDetails,
      courseCode: "MTH 201",
      courseTitle: "Calculus",
    },
    {
      id: randomUUID(),
      ...mergeClassDetails,
      department: "Business",
      programme: "Accounting",
      level: 200,
      courseCode: "ACC101",
      courseTitle: "Accounting",
    },
    {
      id: randomUUID(),
      ...mergeClassDetails,
      department: "Business",
      programme: "Accounting",
      level: 200,
      courseCode: "CS101",
      courseTitle: "Computing",
    },
    {
      id: randomUUID(),
      ...mergeClassDetails,
      department: "Computer Science",
      programme: "Computer Science",
      level: 100,
      courseCode: "CS101",
      courseTitle: "Computing",
    },
  );
  memoryStore.sessions.push({
    id: sourceSessionId,
    classId: sourceClassId,
    topic: "Merge test",
    startsAt: new Date("2026-10-03T10:00:00.000Z"),
    endsAt: new Date("2026-10-03T12:00:00.000Z"),
    lateAfterMinutes: null,
    venue: "Test Hall",
    expectedStudents: 2,
    codeMode: "rotating",
    radiusM: 100,
    locationLat: null,
    locationLng: null,
    locationAccuracyM: null,
    pinMoved: false,
    locationSkipped: true,
    status: "closed",
    createdAt: new Date("2026-10-03T10:00:00.000Z"),
    finalizedAt: null,
  });
  memoryStore.roster.push(
    {
      id: targetRosterId,
      classId: targetClassId,
      fullName: "Target Roster Entry",
      indexNumber: "MTH-001",
      email: "target@example.edu",
      phone: null,
      linkStatus: "invited",
      faceEnrolled: false,
      photoReleaseBasis: "none",
      verificationStatus: "unconfirmed",
      confirmedByCount: 0,
      portraitKey: null,
      disputeReason: null,
      disputedAt: null,
      createdAt: new Date(),
    },
    {
      id: duplicateRosterId,
      classId: sourceClassId,
      fullName: "Duplicate Roster Entry",
      indexNumber: "mth-001",
      email: "duplicate@example.edu",
      phone: null,
      linkStatus: "invited",
      faceEnrolled: false,
      photoReleaseBasis: "none",
      verificationStatus: "unconfirmed",
      confirmedByCount: 0,
      portraitKey: null,
      disputeReason: null,
      disputedAt: null,
      createdAt: new Date(),
    },
    {
      id: uniqueRosterId,
      classId: sourceClassId,
      fullName: "Unique Roster Entry",
      indexNumber: "MTH-002",
      email: "unique@example.edu",
      phone: null,
      linkStatus: "invited",
      faceEnrolled: false,
      photoReleaseBasis: "none",
      verificationStatus: "unconfirmed",
      confirmedByCount: 0,
      portraitKey: null,
      disputeReason: null,
      disputedAt: null,
      createdAt: new Date(),
    },
  );

  try {
    const integrityResponse = await fetch(`${baseUrl}/api/admin/integrity`, {
      headers: adminHeaders,
    });
    assert.equal(integrityResponse.status, 200);
    const integrity = await integrityResponse.json() as {
      sessionAnomalies: Array<{
        sessionId: string;
        mockLocationCount: number;
        faceMismatchCount: number;
        sharedDeviceCount: number;
        manualOverridesCount: number;
      }>;
      overrideByLecturer: Array<{
        userId: string;
        manualOverrides: number;
        reviewOverrides: number;
        overrideRatePct: number;
      }>;
      reopenLog: Array<{ courseCode: string; reason: string }>;
    };
    const anomaly = integrity.sessionAnomalies.find((row) => row.sessionId === integritySessionId);
    assert.equal(anomaly?.mockLocationCount, 1);
    assert.equal(anomaly?.faceMismatchCount, 1);
    assert.equal(anomaly?.sharedDeviceCount, 1);
    assert.equal(anomaly?.manualOverridesCount, 1);
    assert.deepEqual(integrity.overrideByLecturer.find((row) => row.userId === lecturerId), {
      userId: lecturerId,
      fullName: lecturer.fullName,
      staffId: lecturer.staffId,
      totalMarks: 1,
      manualOverrides: 1,
      reviewOverrides: 1,
      overrideRatePct: 100,
    });
    assert.equal(integrity.reopenLog[0]?.courseCode, "CSC 101");
    assert.equal(integrity.reopenLog[0]?.reason, "Corrected attendance entries");

    const mergeBody = {
      sourceCourseCode: "MTH201",
      targetCourseCode: "MTH 201",
    };
    const missingReauth = await fetch(`${baseUrl}/api/admin/courses/merge`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify(mergeBody),
    });
    assert.equal(missingReauth.status, 428);
    assert.equal(memoryStore.classes.find((c) => c.id === sourceClassId)?.archived, false);

    const crossDepartmentMerge = await fetch(`${baseUrl}/api/admin/courses/merge`, {
      method: "POST",
      headers: {
        ...adminHeaders,
        "X-Admin-Reauth": issueReauthToken(adminId),
      },
      body: JSON.stringify({
        sourceCourseCode: "ACC101",
        targetCourseCode: "CS101",
      }),
    });
    assert.equal(crossDepartmentMerge.status, 409);

    const ambiguousTargetMerge = await fetch(`${baseUrl}/api/admin/courses/merge`, {
      method: "POST",
      headers: {
        ...adminHeaders,
        "X-Admin-Reauth": issueReauthToken(adminId),
      },
      body: JSON.stringify({
        sourceCourseCode: "ACC101",
        targetCourseCode: "CS101",
      }),
    });
    assert.equal(ambiguousTargetMerge.status, 409);

    const validMerge = await fetch(`${baseUrl}/api/admin/courses/merge`, {
      method: "POST",
      headers: {
        ...adminHeaders,
        "X-Admin-Reauth": issueReauthToken(adminId),
      },
      body: JSON.stringify(mergeBody),
    });
    assert.equal(validMerge.status, 200);
    const merge = await validMerge.json() as {
      sessionsMigrated: number;
      rosterRowsMoved: number;
      classesArchived: number;
    };
    assert.equal(merge.sessionsMigrated, 1);
    assert.equal(merge.rosterRowsMoved, 1);
    assert.equal(merge.classesArchived, 1);
    assert.equal(memoryStore.classes.find((c) => c.id === sourceClassId)?.archived, true);
    assert.equal(memoryStore.sessions.find((s) => s.id === sourceSessionId)?.classId, targetClassId);
    assert.equal(memoryStore.roster.find((r) => r.id === uniqueRosterId)?.classId, targetClassId);
    assert.equal(memoryStore.roster.find((r) => r.id === duplicateRosterId)?.classId, sourceClassId);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    rmSync(isolatedDataDir, { recursive: true, force: true });
    if (previousStorePath === undefined) delete process.env.ATTENDANCE_STORE_PATH;
    else process.env.ATTENDANCE_STORE_PATH = previousStorePath;
  }
});
