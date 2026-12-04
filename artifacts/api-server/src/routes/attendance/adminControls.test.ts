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
delete process.env.SMTP_HOST;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;

const isolatedDataDir = mkdtempSync(join(tmpdir(), "rollcallgo-admin-controls-"));
const previousStorePath = process.env.ATTENDANCE_STORE_PATH;
process.env.ATTENDANCE_STORE_PATH = join(isolatedDataDir, "attendance-store.json");

const [
  { default: express },
  { default: attendanceRouter },
  { hashPassword, issueReauthToken, issueSessionToken, resolveRequestSession },
  { memoryStore },
] = await Promise.all([
  import("express"),
  import("./index"),
  import("../../lib/authUtils"),
  import("../../lib/attendanceStore"),
]);

test("admin controls handle lecturer reset and dispute queues safely", async () => {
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
  const lecturerEmail = `controls-${randomUUID()}@school.edu.gh`;
  const disputeId = randomUUID();
  const rosterStudentId = randomUUID();
  const classId = randomUUID();
  const recaptureId = randomUUID();
  const deviceId = randomUUID();
  memoryStore.lecturerProfiles.push({
    userId: lecturerId,
    staffId: `CTRL-${randomUUID().slice(0, 8).toUpperCase()}`,
    fullName: "Controls Test Lecturer",
    email: lecturerEmail,
    phone: "+233 20 123 4567",
    departments: ["Computer Science"],
    reviewStatus: "kept",
    emailVerified: true,
    lastActiveAt: new Date(),
  });
  memoryStore.lecturerPasswordHashes.set(lecturerEmail, hashPassword("old-password"));
  const lecturerToken = issueSessionToken({
    userId: lecturerId,
    email: lecturerEmail,
    fullName: "Controls Test Lecturer",
    role: "lecturer",
    departments: ["Computer Science"],
  });

  try {
    const resetWithoutReauth = await fetch(
      `${baseUrl}/api/admin/lecturers/${lecturerId}/reset-signin`,
      { method: "POST", headers: adminHeaders },
    );
    assert.equal(resetWithoutReauth.status, 428);
    assert.ok(memoryStore.lecturerPasswordHashes.has(lecturerEmail));

    const resetResponse = await fetch(
      `${baseUrl}/api/admin/lecturers/${lecturerId}/reset-signin`,
      {
        method: "POST",
        headers: {
          ...adminHeaders,
          "X-Admin-Reauth": issueReauthToken(adminId),
        },
      },
    );
    assert.equal(resetResponse.status, 200);
    assert.equal(memoryStore.lecturerPasswordHashes.has(lecturerEmail), false);
    assert.equal(memoryStore.authSessions.has(lecturerToken.split(".")[0]!), false);

    const passwordlessLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: lecturerEmail,
        accountType: "lecturer",
        password: "anything",
      }),
    });
    assert.equal(passwordlessLogin.status, 401);

    const unknownLecturerLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: `unknown-${randomUUID()}@school.edu.gh`,
        accountType: "lecturer",
        password: "incorrect-password",
      }),
    });
    assert.equal(unknownLecturerLogin.status, 401);
    assert.deepEqual(await unknownLecturerLogin.json(), {
      error: "Invalid email or password.",
    });

    const demoLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: lecturerEmail,
        accountType: "lecturer",
        demo: true,
      }),
    });
    assert.equal(demoLogin.status, 401);

    const resetRequestResponse = await fetch(
      `${baseUrl}/api/auth/lecturer/password-reset/request`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: lecturerEmail }),
      },
    );
    assert.equal(resetRequestResponse.status, 200);
    const resetRequest = await resetRequestResponse.json() as { previewResetCode?: string };
    assert.match(resetRequest.previewResetCode ?? "", /^\d{6}$/);

    const passwordResetResponse = await fetch(
      `${baseUrl}/api/auth/lecturer/password-reset/confirm`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: lecturerEmail,
          code: resetRequest.previewResetCode,
          newPassword: "new-password",
        }),
      },
    );
    assert.equal(passwordResetResponse.status, 200);

    const updatedPasswordLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: lecturerEmail,
        accountType: "lecturer",
        password: "new-password",
      }),
    });
    assert.equal(updatedPasswordLogin.status, 503);
    assert.equal(
      memoryStore.authSessions.has(lecturerToken.split(".")[0]!),
      false,
    );

    memoryStore.roster.push({
      id: rosterStudentId,
      classId,
      fullName: "Test Student",
      indexNumber: "TEST-001",
      email: "test-student@school.edu.gh",
      phone: null,
      linkStatus: "matched",
      faceEnrolled: true,
      photoReleaseBasis: "approved",
      verificationStatus: "disputed",
      confirmedByCount: 0,
      portraitKey: null,
      disputeReason: "Identity needs review",
      disputedAt: new Date(),
      createdAt: new Date(),
    });
    memoryStore.disputes.push({
      id: disputeId,
      caseType: "student_claim",
      classId,
      courseCode: "TEST101",
      department: "Computer Science",
      studentIndex: "TEST-001",
      studentName: "Test Student",
      claimReason: "Identity needs review",
      status: "open",
      registrationPhotoKey: "registration-photo",
      checkinPhotoKey: "checkin-photo",
      photoViewsCount: 0,
      accountLocked: true,
      createdAt: new Date(),
    });
    const disputeResetResponse = await fetch(
      `${baseUrl}/api/admin/disputes/${disputeId}/resolve`,
      {
        method: "POST",
        headers: {
          ...adminHeaders,
          "X-Admin-Reauth": issueReauthToken(adminId),
        },
        body: JSON.stringify({
          resolution: "reset",
          reason: "In-person identity review completed.",
          unlockAccount: true,
        }),
      },
    );
    assert.equal(disputeResetResponse.status, 200);
    assert.equal(memoryStore.roster.find((row) => row.id === rosterStudentId)?.verificationStatus, "unconfirmed");

    const duplicateResolutionResponse = await fetch(
      `${baseUrl}/api/admin/disputes/${disputeId}/resolve`,
      {
        method: "POST",
        headers: {
          ...adminHeaders,
          "X-Admin-Reauth": issueReauthToken(adminId),
        },
        body: JSON.stringify({
          resolution: "keep",
          reason: "Duplicate decision should be rejected.",
        }),
      },
    );
    assert.equal(duplicateResolutionResponse.status, 409);

    memoryStore.photoRecaptureRequests.push({
      id: recaptureId,
      studentIndex: "TEST-002",
      courseCode: "TEST101",
      department: "Computer Science",
      reason: "Fresh photo requested.",
      status: "pending",
      requestedAt: new Date(),
    });
    const recaptureDecision = await fetch(
      `${baseUrl}/api/admin/recaptures/${recaptureId}/decide`,
      {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ decision: "approved" }),
      },
    );
    assert.equal(recaptureDecision.status, 200);
    assert.equal(memoryStore.photoRecaptureRequests.find((row) => row.id === recaptureId)?.status, "approved");

    memoryStore.deviceRequests.push({
      id: deviceId,
      studentIndex: "TEST-003",
      courseCode: "TEST101",
      department: "Computer Science",
      currentDevice: "Old phone",
      newDevice: "New phone",
      reason: "Phone replacement.",
      status: "pending",
      accountLocked: true,
      requestedAt: new Date(),
    });
    const deviceDecision = await fetch(
      `${baseUrl}/api/admin/devices/${deviceId}/decide`,
      {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ decision: "approved", unlockAccount: true }),
      },
    );
    assert.equal(deviceDecision.status, 200);
    const updatedDevice = memoryStore.deviceRequests.find((row) => row.id === deviceId);
    assert.equal(updatedDevice?.status, "approved");
    assert.equal(updatedDevice?.accountLocked, false);
  } finally {
    memoryStore.lecturerProfiles = memoryStore.lecturerProfiles.filter((profile) => profile.userId !== lecturerId);
    memoryStore.lecturerPasswordHashes.delete(lecturerEmail);
    memoryStore.roster = memoryStore.roster.filter((row) => row.id !== rosterStudentId);
    memoryStore.disputes = memoryStore.disputes.filter((dispute) => dispute.id !== disputeId);
    memoryStore.photoRecaptureRequests = memoryStore.photoRecaptureRequests.filter((request) => request.id !== recaptureId);
    memoryStore.deviceRequests = memoryStore.deviceRequests.filter((request) => request.id !== deviceId);
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    if (previousStorePath === undefined) {
      delete process.env.ATTENDANCE_STORE_PATH;
    } else {
      process.env.ATTENDANCE_STORE_PATH = previousStorePath;
    }
    rmSync(isolatedDataDir, { recursive: true, force: true });
  }
});
