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

const isolatedDataDir = mkdtempSync(join(tmpdir(), "rollcallgo-aggregate-reports-"));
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

test("aggregate reports calculate completed-session attendance and protect exports", async () => {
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
  const headers = { Authorization: `Bearer ${adminToken}` };

  const computerScienceClassId = randomUUID();
  const archivedClassId = randomUUID();
  const mathematicsClassId = randomUUID();
  const computerScienceSessionId = randomUUID();
  const scheduledSessionId = randomUUID();
  const mathematicsSessionId = randomUUID();
  const createdAt = new Date();

  memoryStore.departmentRecords.push(
    {
      id: randomUUID(),
      name: "Computer Science",
      code: "CS",
      active: true,
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: randomUUID(),
      name: "Mathematics",
      code: "MATH",
      active: true,
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: randomUUID(),
      name: "=1+1",
      code: "FORMULA",
      active: true,
      createdAt,
      updatedAt: createdAt,
    },
  );

  const activeLecturerId = randomUUID();
  const nonAdoptingLecturerId = randomUUID();
  const suspendedLecturerId = randomUUID();
  const mathematicsLecturerId = randomUUID();
  memoryStore.lecturerProfiles.push(
    {
      userId: activeLecturerId,
      staffId: "REPORT-CS-1",
      fullName: "Active Computer Science Lecturer",
      email: "report-cs-active@school.edu.gh",
      phone: "+233 20 000 0001",
      departments: ["Computer Science"],
      reviewStatus: "kept",
      emailVerified: true,
      lastActiveAt: createdAt,
    },
    {
      userId: nonAdoptingLecturerId,
      staffId: "REPORT-CS-2",
      fullName: "Non-adopting Computer Science Lecturer",
      email: "report-cs-new@school.edu.gh",
      phone: "+233 20 000 0002",
      departments: ["Computer Science"],
      reviewStatus: "not_yet_reviewed",
      emailVerified: true,
      lastActiveAt: createdAt,
    },
    {
      userId: suspendedLecturerId,
      staffId: "REPORT-CS-3",
      fullName: "Suspended Computer Science Lecturer",
      email: "report-cs-suspended@school.edu.gh",
      phone: "+233 20 000 0003",
      departments: ["Computer Science"],
      reviewStatus: "suspended",
      emailVerified: true,
      lastActiveAt: createdAt,
    },
    {
      userId: mathematicsLecturerId,
      staffId: "REPORT-MATH-1",
      fullName: "Mathematics Lecturer",
      email: "report-math@school.edu.gh",
      phone: "+233 20 000 0004",
      departments: ["Mathematics"],
      reviewStatus: "kept",
      emailVerified: true,
      lastActiveAt: createdAt,
    },
  );

  memoryStore.classes.push(
    {
      id: computerScienceClassId,
      ownerUserId: activeLecturerId,
      department: "Computer Science",
      programme: "Computer Science",
      level: 100,
      courseCode: "CSC 101",
      courseTitle: "Introduction to Computing",
      semester: "Semester 1",
      academicYear: "2026/2027",
      archived: false,
      createdAt,
    },
    {
      id: archivedClassId,
      ownerUserId: suspendedLecturerId,
      department: "Computer Science",
      programme: "Computer Science",
      level: 100,
      courseCode: "CSC 099",
      courseTitle: "Archived Course",
      semester: "Semester 1",
      academicYear: "2026/2027",
      archived: true,
      createdAt,
    },
    {
      id: mathematicsClassId,
      ownerUserId: mathematicsLecturerId,
      department: "Mathematics",
      programme: "Mathematics",
      level: 200,
      courseCode: "MTH 201",
      courseTitle: "Calculus",
      semester: "Semester 1",
      academicYear: "2026/2027",
      archived: false,
      createdAt,
    },
  );

  const makeSession = (
    id: string,
    classId: string,
    status: "scheduled" | "closed" | "finalized",
    expectedStudents: number,
  ) => ({
    id,
    classId,
    topic: "Report test session",
    startsAt: createdAt,
    endsAt: createdAt,
    lateAfterMinutes: null,
    venue: "Test Hall",
    expectedStudents,
    codeMode: "rotating" as const,
    radiusM: 100,
    locationLat: null,
    locationLng: null,
    locationAccuracyM: null,
    pinMoved: false,
    locationSkipped: true,
    status,
    createdAt,
    finalizedAt: status === "finalized" ? createdAt : null,
  });
  memoryStore.sessions.push(
    makeSession(computerScienceSessionId, computerScienceClassId, "finalized", 2),
    makeSession(scheduledSessionId, computerScienceClassId, "scheduled", 9),
    makeSession(mathematicsSessionId, mathematicsClassId, "closed", 8),
  );

  const makeRecord = (sessionId: string, status: "present" | "late" | "absent") => ({
    id: randomUUID(),
    sessionId,
    rosterStudentId: randomUUID(),
    status,
    markedAt: createdAt,
    flags: [],
    note: null,
    faceScore: null,
    distanceM: null,
    accuracyM: null,
    photoKey: null,
    markedManually: false,
    reviewedBy: null,
    reviewedAt: null,
    createdAt,
  });
  memoryStore.records.push(
    makeRecord(computerScienceSessionId, "present"),
    makeRecord(computerScienceSessionId, "present"),
    makeRecord(scheduledSessionId, "present"),
    makeRecord(mathematicsSessionId, "present"),
    makeRecord(mathematicsSessionId, "present"),
    makeRecord(mathematicsSessionId, "present"),
    makeRecord(mathematicsSessionId, "late"),
    makeRecord(mathematicsSessionId, "absent"),
    makeRecord(mathematicsSessionId, "absent"),
    makeRecord(mathematicsSessionId, "absent"),
    makeRecord(mathematicsSessionId, "absent"),
  );

  memoryStore.disputes.push(
    {
      id: randomUUID(),
      caseType: "student_claim",
      classId: computerScienceClassId,
      courseCode: "CSC 101",
      department: "Computer Science",
      studentIndex: "TEST-001",
      studentName: "Report Test Student",
      claimReason: "Test open dispute",
      status: "open",
      registrationPhotoKey: "",
      checkinPhotoKey: "",
      photoViewsCount: 0,
      accountLocked: false,
      createdAt,
    },
    {
      id: randomUUID(),
      caseType: "student_claim",
      classId: computerScienceClassId,
      courseCode: "CSC 101",
      department: "Computer Science",
      studentIndex: "TEST-002",
      studentName: "Another Report Test Student",
      claimReason: "Test resolved dispute",
      status: "resolved",
      registrationPhotoKey: "",
      checkinPhotoKey: "",
      photoViewsCount: 0,
      accountLocked: false,
      createdAt,
      resolvedAt: createdAt,
    },
    {
      id: randomUUID(),
      caseType: "student_claim",
      classId: mathematicsClassId,
      courseCode: "MTH 201",
      department: "Mathematics",
      studentIndex: "TEST-003",
      studentName: "Mathematics Report Test Student",
      claimReason: "Test open dispute",
      status: "open",
      registrationPhotoKey: "",
      checkinPhotoKey: "",
      photoViewsCount: 0,
      accountLocked: false,
      createdAt,
    },
  );

  try {
    const reportResponse = await fetch(`${baseUrl}/api/admin/reports`, { headers });
    assert.equal(reportResponse.status, 200);
    const report = await reportResponse.json() as {
      overallAvgAttendancePct: number;
      totalSessionsHeld: number;
      totalOpenDisputes: number;
      totalResolvedDisputes: number;
      byDepartment: Array<{
        department: string;
        classesCount: number;
        sessionsHeld: number;
        avgAttendancePct: number;
        adoptionPct: number;
        disputesOpen: number;
        disputesResolved: number;
      }>;
    };
    const computerScience = report.byDepartment.find((row) => row.department === "Computer Science");
    const mathematics = report.byDepartment.find((row) => row.department === "Mathematics");
    assert.equal(report.overallAvgAttendancePct, 60);
    assert.equal(report.totalSessionsHeld, 2);
    assert.equal(report.totalOpenDisputes, 2);
    assert.equal(report.totalResolvedDisputes, 1);
    assert.deepEqual(computerScience, {
      department: "Computer Science",
      classesCount: 1,
      sessionsHeld: 1,
      avgAttendancePct: 100,
      adoptionPct: 50,
      disputesOpen: 1,
      disputesResolved: 1,
    });
    assert.deepEqual(mathematics, {
      department: "Mathematics",
      classesCount: 1,
      sessionsHeld: 1,
      avgAttendancePct: 50,
      adoptionPct: 100,
      disputesOpen: 1,
      disputesResolved: 0,
    });

    const exportWithoutReauth = await fetch(
      `${baseUrl}/api/admin/reports/export?format=csv`,
      { headers },
    );
    assert.equal(exportWithoutReauth.status, 428);

    const csvResponse = await fetch(`${baseUrl}/api/admin/reports/export?format=csv`, {
      headers: {
        ...headers,
        "X-Admin-Reauth": issueReauthToken(adminId),
      },
    });
    assert.equal(csvResponse.status, 200);
    assert.match(csvResponse.headers.get("content-type") ?? "", /text\/csv/);
    const csv = await csvResponse.text();
    assert.match(csv, /Sessions Held/);
    assert.match(csv, /"'=1\+1"/);
    assert.doesNotMatch(csv, /Report Test Student/);

    const xlsxResponse = await fetch(`${baseUrl}/api/admin/reports/export?format=xlsx`, {
      headers: {
        ...headers,
        "X-Admin-Reauth": issueReauthToken(adminId),
      },
    });
    assert.equal(xlsxResponse.status, 200);
    assert.match(
      xlsxResponse.headers.get("content-type") ?? "",
      /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/,
    );
    const xlsxHeader = Buffer.from(await xlsxResponse.arrayBuffer()).subarray(0, 2).toString();
    assert.equal(xlsxHeader, "PK");
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    rmSync(isolatedDataDir, { recursive: true, force: true });
    if (previousStorePath === undefined) delete process.env.ATTENDANCE_STORE_PATH;
    else process.env.ATTENDANCE_STORE_PATH = previousStorePath;
  }
});
