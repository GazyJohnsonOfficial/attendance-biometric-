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

const isolatedDataDir = mkdtempSync(join(tmpdir(), "rollcallgo-schedule-"));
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

test("lecturer can schedule, announce, and cancel a lecture session", async () => {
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
  const classId = randomUUID();

  try {
    memoryStore.lecturerProfiles.push({
      userId: lecturerId,
      staffId: "STF-777",
      fullName: "Dr. Mensah",
      email: "mensah@university.edu",
      phone: "0200000000",
      departments: ["Computer Science"],
      reviewStatus: "kept",
      emailVerified: true,
      lastActiveAt: new Date(),
    });
    memoryStore.academicTerms.push({
      id: "term-test-1",
      name: "Semester 1",
      academicYear: "2026/2027",
      startsOn: "2026-09-01",
      endsOn: "2027-02-28",
      reopened: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    memoryStore.classes.push({
      id: classId,
      ownerUserId: lecturerId,
      department: "Computer Science",
      programme: "BSc Computer Science",
      level: 300,
      courseCode: "CS 305",
      courseTitle: "Computer Networks",
      semester: "Semester 1",
      academicYear: "2026/2027",
      academicTermId: "term-test-1",
      archived: false,
      createdAt: new Date(),
    });

    const token = issueSessionToken({
      userId: lecturerId,
      email: "mensah@university.edu",
      fullName: "Dr. Mensah",
      role: "lecturer",
      departments: ["Computer Science"],
    });

    const startAt = new Date(Date.now() + 86_400_000).toISOString();
    const endAt = new Date(Date.now() + 86_400_000 + 5_400_000).toISOString();

    // 1. Schedule future lecture
    const createRes = await fetch(`${baseUrl}/api/classes/${classId}/sessions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        topic: "OSPF Routing",
        startsAt: startAt,
        endsAt: endAt,
        venue: "LT 2",
        expectedStudents: 45,
        codeMode: "rotating",
        radiusM: 100,
        location: {
          lat: 4.9016,
          lng: -1.7831,
          accuracyM: 15,
          pinMoved: false,
          locationSkipped: false,
        },
        openImmediately: false,
      }),
    });
    assert.equal(createRes.status, 201);
    const createdSession = (await createRes.json()) as {
      id: string;
      status: string;
      topic: string;
    };
    assert.equal(createdSession.status, "scheduled");
    assert.equal(createdSession.topic, "OSPF Routing");

    // 2. Send session-linked course announcement
    const annRes = await fetch(`${baseUrl}/api/classes/${classId}/announcements`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        title: "Bring lab worksheet",
        message: "Review RFC 2328 notes before class.",
        category: "schedule_update",
        sessionId: createdSession.id,
        sendEmail: false,
      }),
    });
    assert.equal(annRes.status, 201);
    const createdAnnouncement = (await annRes.json()) as {
      id: string;
      category: string;
      sessionId: string | null;
    };
    assert.equal(createdAnnouncement.category, "schedule_update");
    assert.equal(createdAnnouncement.sessionId, createdSession.id);

    // 3. Cancel the scheduled lecture
    const cancelRes = await fetch(
      `${baseUrl}/api/sessions/${createdSession.id}/cancel`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          reason: "Department seminar conflict",
          notifyStudents: true,
          sendEmail: false,
        }),
      },
    );
    assert.equal(cancelRes.status, 200);
    const cancelledSession = (await cancelRes.json()) as {
      status: string;
      cancelReason: string | null;
    };
    assert.equal(cancelledSession.status, "cancelled");
    assert.equal(cancelledSession.cancelReason, "Department seminar conflict");

    // 4. Verify announcement history contains automatic schedule, manual update, and cancellation
    const listRes = await fetch(`${baseUrl}/api/classes/${classId}/announcements`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as Array<{ category: string }>;
    const categories = listJson.map((a) => a.category);
    assert.ok(categories.includes("schedule_update"));
    assert.ok(categories.includes("cancelled"));
    assert.equal(listJson.length, 3);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(isolatedDataDir, { recursive: true, force: true });
    if (previousStorePath !== undefined) {
      process.env.ATTENDANCE_STORE_PATH = previousStorePath;
    } else {
      delete process.env.ATTENDANCE_STORE_PATH;
    }
  }
});
