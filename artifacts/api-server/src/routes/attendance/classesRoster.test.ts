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

const isolatedDataDir = mkdtempSync(join(tmpdir(), "rollcallgo-classes-roster-"));
const previousStorePath = process.env.ATTENDANCE_STORE_PATH;
process.env.ATTENDANCE_STORE_PATH = join(isolatedDataDir, "attendance-store.json");

const [
  { default: express },
  { default: attendanceRouter },
  { issueSessionToken, resolveRequestSession },
  { memoryStore },
] = await Promise.all([
  import("express"),
  import("./index"),
  import("../../lib/authUtils"),
  import("../../lib/attendanceStore"),
]);

test("class roster accepts hyphens and slashes in student index numbers", async () => {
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

  const lecturerId = randomUUID();
  const unrelatedLecturerId = randomUUID();
  const classId = randomUUID();
  const archivedClassId = randomUUID();
  const archivedSessionId = randomUUID();
  const academicTermId = randomUUID();
  const lecturer = {
    userId: lecturerId,
    staffId: "ROSTER-TEST-1",
    fullName: "Roster Test Lecturer",
    email: "roster-test-lecturer@school.edu.gh",
    phone: "+233 20 123 4567",
    departments: ["Computer Science"],
    reviewStatus: "kept" as const,
    emailVerified: true,
    lastActiveAt: new Date(),
  };
  memoryStore.lecturerProfiles.push(lecturer);
  memoryStore.lecturerProfiles.push({
    userId: unrelatedLecturerId,
    staffId: "ROSTER-TEST-2",
    fullName: "Unrelated Test Lecturer",
    email: "unrelated-lecturer@school.edu.gh",
    phone: "+233 20 123 0000",
    departments: ["Computer Science"],
    reviewStatus: "kept",
    emailVerified: true,
    lastActiveAt: new Date(),
  });
  const computerScienceDepartmentId = randomUUID();
  const mathematicsDepartmentId = randomUUID();
  const computerScienceProgrammeId = randomUUID();
  const mathematicsProgrammeId = randomUUID();
  const referenceCreatedAt = new Date();
  memoryStore.academicTerms.push({
    id: academicTermId,
    name: "Semester 1",
    academicYear: "2026/2027",
    startsOn: new Date().toISOString().slice(0, 10),
    endsOn: "2099-12-31",
    reopened: false,
    createdAt: referenceCreatedAt,
    updatedAt: referenceCreatedAt,
  });
  memoryStore.departmentRecords.push(
    {
      id: computerScienceDepartmentId,
      name: "Computer Science",
      code: `CS-${randomUUID().slice(0, 6)}`,
      active: true,
      createdAt: referenceCreatedAt,
      updatedAt: referenceCreatedAt,
    },
    {
      id: mathematicsDepartmentId,
      name: "Mathematics",
      code: `MTH-${randomUUID().slice(0, 6)}`,
      active: true,
      createdAt: referenceCreatedAt,
      updatedAt: referenceCreatedAt,
    },
  );
  memoryStore.programmeRecords.push(
    {
      id: computerScienceProgrammeId,
      name: "Computer Science Access Test",
      code: "CSAT",
      departmentId: computerScienceDepartmentId,
      departmentName: "Computer Science",
      active: true,
      createdAt: referenceCreatedAt,
      updatedAt: referenceCreatedAt,
    },
    {
      id: mathematicsProgrammeId,
      name: "Mathematics Access Test",
      code: "MAT",
      departmentId: mathematicsDepartmentId,
      departmentName: "Mathematics",
      active: true,
      createdAt: referenceCreatedAt,
      updatedAt: referenceCreatedAt,
    },
  );
  memoryStore.courseRecords.push(
    {
      id: randomUUID(),
      code: "CSAT101",
      title: "Computer Science Access Test Course",
      departmentId: computerScienceDepartmentId,
      departmentName: "Computer Science",
      programmeIds: [computerScienceProgrammeId],
      programmeNames: ["Computer Science Access Test"],
      level: 100,
      active: true,
      createdAt: referenceCreatedAt,
      updatedAt: referenceCreatedAt,
    },
    {
      id: randomUUID(),
      code: "MAT101",
      title: "Mathematics Access Test Course",
      departmentId: mathematicsDepartmentId,
      departmentName: "Mathematics",
      programmeIds: [mathematicsProgrammeId],
      programmeNames: ["Mathematics Access Test"],
      level: 100,
      active: true,
      createdAt: referenceCreatedAt,
      updatedAt: referenceCreatedAt,
    },
  );
  memoryStore.classes.push({
    id: classId,
    ownerUserId: lecturerId,
    department: "Computer Science",
    programme: "Computer Science",
    level: 100,
    courseCode: "CSC101",
    courseTitle: "Introduction to Computing",
    semester: "Semester 1",
    academicYear: "2026/2027",
    archived: false,
    createdAt: new Date(),
  });
  memoryStore.classes.push({
    id: archivedClassId,
    ownerUserId: lecturerId,
    department: "Computer Science",
    programme: "Computer Science",
    level: 100,
    courseCode: "CSC100",
    courseTitle: "Archived Computing",
    semester: "Semester 2",
    academicYear: "2025/2026",
    archived: true,
    createdAt: new Date(),
  });
  memoryStore.sessions.push({
    id: archivedSessionId,
    classId: archivedClassId,
    topic: "Archived lecture",
    startsAt: new Date("2026-01-15T10:00:00.000Z"),
    endsAt: new Date("2026-01-15T11:00:00.000Z"),
    lateAfterMinutes: null,
    venue: "Lecture Hall",
    expectedStudents: 0,
    codeMode: "rotating",
    radiusM: 100,
    locationLat: null,
    locationLng: null,
    locationAccuracyM: null,
    pinMoved: false,
    locationSkipped: false,
    status: "finalized",
    createdAt: new Date("2026-01-15T10:00:00.000Z"),
    finalizedAt: new Date("2026-01-15T11:00:00.000Z"),
  });

  const token = issueSessionToken({
    userId: lecturerId,
    email: lecturer.email,
    fullName: lecturer.fullName,
    role: "lecturer",
  });
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  try {
    const programmesResponse = await fetch(`${baseUrl}/api/lists/programmes`, { headers });
    assert.equal(programmesResponse.status, 200);
    const programmes = await programmesResponse.json() as {
      records: Array<{ name: string; departmentName: string }>;
    };
    assert.ok(programmes.records.some((programme) => programme.name === "Computer Science Access Test"));
    assert.ok(programmes.records.every((programme) => programme.departmentName === "Computer Science"));

    const coursesResponse = await fetch(`${baseUrl}/api/lists/courses`, { headers });
    assert.equal(coursesResponse.status, 200);
    const courses = await coursesResponse.json() as {
      items: Array<{ courseCode: string; department: string }>;
    };
    assert.ok(courses.items.some((course) => course.courseCode === "CSAT101"));
    assert.ok(courses.items.every((course) => course.department === "Computer Science"));

    const activeSessionsResponse = await fetch(`${baseUrl}/api/sessions`, { headers });
    assert.equal(activeSessionsResponse.status, 200);
    assert.deepEqual(await activeSessionsResponse.json(), []);

    const allSessionsResponse = await fetch(`${baseUrl}/api/sessions?includeArchived=true`, { headers });
    assert.equal(allSessionsResponse.status, 200);
    const allSessions = await allSessionsResponse.json() as Array<{
      id: string;
      classId: string;
      courseTitle: string;
    }>;
    assert.equal(allSessions.length, 1);
    assert.equal(allSessions[0]?.id, archivedSessionId);
    assert.equal(allSessions[0]?.classId, archivedClassId);
    assert.equal(allSessions[0]?.courseTitle, "Archived Computing");

    const addResponse = await fetch(`${baseUrl}/api/classes/${classId}/students`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        fullName: "Test Student",
        indexNumber: "CS/2026-001",
        email: "student@example.edu",
        phone: "+233 55 000 1111",
      }),
    });
    assert.equal(addResponse.status, 201);
    assert.ok(
      memoryStore.roster.some(
        (student) => student.classId === classId && student.indexNumber === "CS/2026-001",
      ),
    );
    const enrolledStudent = memoryStore.roster.find(
      (student) => student.classId === classId && student.indexNumber === "CS/2026-001",
    );
    assert.ok(enrolledStudent);
    enrolledStudent.faceEnrolled = true;
    enrolledStudent.photoReleaseBasis = "pending";
    enrolledStudent.portraitKey = "kofi-portrait";

    const identityResponse = await fetch(`${baseUrl}/api/classes/${classId}/identity`, { headers });
    assert.equal(identityResponse.status, 200);
    const identity = await identityResponse.json() as {
      rows: Array<{ indexNumber: string; phone: string | null; portraitKey: string | null }>;
    };
    const identityStudent = identity.rows.find((student) => student.indexNumber === "CS/2026-001");
    assert.equal(identityStudent?.portraitKey, "kofi-portrait");
    assert.equal(identityStudent?.phone, "+233550001111");

    const portraitUrl =
      `${baseUrl}/api/classes/${classId}/students/${encodeURIComponent("CS/2026-001")}/portrait`;
    const ownerPortraitResponse = await fetch(portraitUrl, { headers });
    assert.equal(ownerPortraitResponse.status, 404);
    const unrelatedToken = issueSessionToken({
      userId: unrelatedLecturerId,
      email: "unrelated-lecturer@school.edu.gh",
      fullName: "Unrelated Test Lecturer",
      role: "lecturer",
    });
    const unrelatedPortraitResponse = await fetch(portraitUrl, {
      headers: {
        Authorization: `Bearer ${unrelatedToken}`,
      },
    });
    assert.equal(unrelatedPortraitResponse.status, 404);

    const previewResponse = await fetch(
      `${baseUrl}/api/classes/${classId}/roster/preview`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          rows: [{
            fullName: "Another Student",
            indexNumber: "MTH-2026/002",
            email: "another.student@example.edu",
          }],
        }),
      },
    );
    assert.equal(previewResponse.status, 200);
    const preview = await previewResponse.json() as {
      rows: Array<{ status: string }>;
    };
    assert.equal(preview.rows[0]?.status, "ready");

    const invalidResponse = await fetch(`${baseUrl}/api/classes/${classId}/students`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        fullName: "Invalid Student",
        indexNumber: "CS//2026",
        email: "invalid.student@example.edu",
      }),
    });
    assert.equal(invalidResponse.status, 400);

    const createOutsideScopeResponse = await fetch(`${baseUrl}/api/classes`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        department: "Mathematics",
        programme: "Mathematics",
        level: 100,
        courseCode: "MTH101",
        courseTitle: "Introduction to Mathematics",
        academicTermId,
      }),
    });
    assert.equal(createOutsideScopeResponse.status, 403);

    lecturer.departments = ["Mathematics"];
    const mathematicsCoursesResponse = await fetch(`${baseUrl}/api/lists/courses`, { headers });
    assert.equal(mathematicsCoursesResponse.status, 200);
    const mathematicsCourses = await mathematicsCoursesResponse.json() as {
      items: Array<{ courseCode: string; department: string }>;
    };
    assert.ok(mathematicsCourses.items.some((course) => course.courseCode === "MAT101"));
    assert.ok(mathematicsCourses.items.every((course) => course.department === "Mathematics"));

    const restrictedClassesResponse = await fetch(
      `${baseUrl}/api/classes?includeArchived=true`,
      { headers },
    );
    assert.equal(restrictedClassesResponse.status, 200);
    assert.deepEqual(await restrictedClassesResponse.json(), []);

    const restrictedSessionsResponse = await fetch(
      `${baseUrl}/api/sessions?includeArchived=true`,
      { headers },
    );
    assert.equal(restrictedSessionsResponse.status, 200);
    assert.deepEqual(await restrictedSessionsResponse.json(), []);

    const inaccessibleClassResponse = await fetch(`${baseUrl}/api/classes/${classId}`, { headers });
    assert.equal(inaccessibleClassResponse.status, 404);

    const createInScopeResponse = await fetch(`${baseUrl}/api/classes`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        department: "Mathematics",
        programme: "Mathematics",
        level: 100,
        courseCode: "MTH101",
        courseTitle: "Introduction to Mathematics",
        academicTermId,
      }),
    });
    assert.equal(createInScopeResponse.status, 201);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    rmSync(isolatedDataDir, { recursive: true, force: true });
    if (previousStorePath === undefined) delete process.env.ATTENDANCE_STORE_PATH;
    else process.env.ATTENDANCE_STORE_PATH = previousStorePath;
  }
});
