import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

process.env.NODE_ENV = "test";
delete process.env.DATABASE_URL;

const isolatedDataDir = mkdtempSync(join(tmpdir(), "rollcallgo-admin-policy-"));
const previousStorePath = process.env.ATTENDANCE_STORE_PATH;
process.env.ATTENDANCE_STORE_PATH = join(isolatedDataDir, "attendance-store.json");
const smtpEnvironmentKeys = [
  "ADMIN_NOTIFICATION_EMAIL",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_FROM",
  "SMTP_FROM_NAME",
] as const;
const previousSmtpEnvironment = new Map(
  smtpEnvironmentKeys.map((key) => [key, process.env[key]]),
);
for (const key of smtpEnvironmentKeys) delete process.env[key];

const [
  { default: express },
  { default: attendanceRouter },
  { issueReauthToken, issueSessionToken, resolveRequestSession },
  { memoryStore, MemoryAttendanceStore },
  { captureApiServerErrors, handleApiServerError },
] = await Promise.all([
  import("express"),
  import("./index"),
  import("../../lib/authUtils"),
  import("../../lib/attendanceStore"),
  import("../../lib/systemLogMiddleware"),
]);

test("policy changes that weaken security require re-authentication and second approval", async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    resolveRequestSession(req);
    next();
  });
  app.use("/api", captureApiServerErrors);
  app.get("/api/__test_server_error", (_req, _res, next) => {
    next(new Error("test server failure"));
  });
  app.use("/api", attendanceRouter);
  app.use("/api", handleApiServerError);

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
  const headers = {
    Authorization: `Bearer ${adminToken}`,
    "Content-Type": "application/json",
  };
  const originalSettings = { ...memoryStore.adminSettings };
  const originalReferenceRequests = [...memoryStore.referenceRequests];
  memoryStore.adminSettings = {
    ...originalSettings,
    allowStaticCodes: false,
    twoFactorRequiredForAdmins: true,
  };

  try {
    const disabledClaimResponse = await fetch(`${baseUrl}/api/auth/admin/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "secondary-admin@school.edu.gh",
        password: "another-password",
      }),
    });
    assert.equal(disabledClaimResponse.status, 410);

    const unrecognizedAdminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "secondary-admin@school.edu.gh",
        accountType: "admin",
        demo: true,
      }),
    });
    assert.equal(unrecognizedAdminLogin.status, 401);

    const requestedSettings = {
      ...memoryStore.adminSettings,
      defaultRadiusM: memoryStore.adminSettings.defaultRadiusM + 20,
      allowStaticCodes: true,
      twoFactorRequiredForAdmins: false,
      reason: "Test weakening security controls",
    };

    const missingReauth = await fetch(`${baseUrl}/api/admin/settings`, {
      method: "POST",
      headers,
      body: JSON.stringify(requestedSettings),
    });
    assert.equal(missingReauth.status, 428);

    const response = await fetch(`${baseUrl}/api/admin/settings`, {
      method: "POST",
      headers: {
        ...headers,
        "X-Admin-Reauth": issueReauthToken(adminId),
      },
      body: JSON.stringify(requestedSettings),
    });
    assert.equal(response.status, 202);
    const result = await response.json() as {
      pendingTwoPersonApproval: boolean;
      approval: { id: string };
    };
    assert.equal(result.pendingTwoPersonApproval, true);
    assert.equal(memoryStore.pendingApprovals[0]?.status, "pending");
    assert.equal(memoryStore.adminSettings.defaultRadiusM, originalSettings.defaultRadiusM);
    assert.equal(memoryStore.adminSettings.allowStaticCodes, false);
    assert.equal(memoryStore.adminSettings.twoFactorRequiredForAdmins, true);
    const snapshot = JSON.parse(
      readFileSync(join(isolatedDataDir, "attendance-store.json"), "utf8"),
    ) as {
      adminSettings: { twoFactorRequiredForAdmins: boolean };
      pendingApprovals: Array<{ status: string }>;
    };
    assert.equal(snapshot.adminSettings.twoFactorRequiredForAdmins, true);
    assert.equal(snapshot.pendingApprovals[0]?.status, "pending");

    const spoofedCoApproval = await fetch(
      `${baseUrl}/api/admin/approvals/${result.approval.id}/decide`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          decision: "approved",
          coApproverEmail: "claimed-second-admin@school.edu.gh",
        }),
      },
    );
    assert.equal(spoofedCoApproval.status, 403);
    assert.equal(memoryStore.pendingApprovals[0]?.status, "pending");

    const rejectOwnRequest = await fetch(
      `${baseUrl}/api/admin/approvals/${result.approval.id}/decide`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ decision: "rejected" }),
      },
    );
    assert.equal(rejectOwnRequest.status, 200);
    assert.equal(memoryStore.pendingApprovals[0]?.status, "rejected");

    const requestId = randomUUID();
    memoryStore.dataRequests.push({
      id: requestId,
      requestType: "deletion",
      requesterIndex: "POLICY-001",
      requesterEmail: "policy-student@school.edu.gh",
      department: "Computer Science",
      status: "pending",
      createdAt: new Date(),
    });
    const departmentAdminId = randomUUID();
    const departmentAdminToken = issueSessionToken({
      userId: departmentAdminId,
      email: "policy-dept-admin@school.edu.gh",
      fullName: "Department Admin",
      role: "department_admin",
      departments: ["Mathematics"],
    });
    const crossDepartmentDecision = await fetch(
      `${baseUrl}/api/admin/data-requests/${requestId}/decide`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${departmentAdminToken}`,
          "Content-Type": "application/json",
          "X-Admin-Reauth": issueReauthToken(departmentAdminId),
        },
        body: JSON.stringify({ decision: "fulfilled" }),
      },
    );
    assert.equal(crossDepartmentDecision.status, 403);
    assert.equal(memoryStore.dataRequests[0]?.status, "pending");

    const legacyAdminToken = issueSessionToken({
      userId: randomUUID(),
      email: "legacy-admin@school.edu.gh",
      fullName: "Legacy Administrator",
      role: "super_admin",
    });
    const legacyAdminAccess = await fetch(`${baseUrl}/api/admin/settings`, {
      headers: { Authorization: `Bearer ${legacyAdminToken}` },
    });
    assert.equal(legacyAdminAccess.status, 403);

    const requestDecisionWithoutReauth = await fetch(
      `${baseUrl}/api/admin/data-requests/${requestId}/decide`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ decision: "fulfilled" }),
      },
    );
    assert.equal(requestDecisionWithoutReauth.status, 428);
    assert.equal(memoryStore.dataRequests[0]?.status, "pending");

    const departmentAnnouncement = await fetch(`${baseUrl}/api/admin/announcements`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${departmentAdminToken}`,
        "Content-Type": "application/json",
        "X-Admin-Reauth": issueReauthToken(departmentAdminId),
      },
      body: JSON.stringify({
        audience: "all_students",
        title: "Test announcement",
        message: "This should not be saved.",
      }),
    });
    assert.equal(departmentAnnouncement.status, 403);
    assert.equal(memoryStore.announcements.length, 0);

    const adminAnnouncementWithoutReauth = await fetch(`${baseUrl}/api/admin/announcements`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        audience: "all_students",
        title: "Test announcement",
        message: "This should require re-authentication.",
      }),
    });
    assert.equal(adminAnnouncementWithoutReauth.status, 428);

    const adminAnnouncement = await fetch(`${baseUrl}/api/admin/announcements`, {
      method: "POST",
      headers: {
        ...headers,
        "X-Admin-Reauth": issueReauthToken(adminId),
      },
      body: JSON.stringify({
        audience: "all_students",
        title: "Test announcement",
        message: "Save this to the administrator log.",
      }),
    });
    assert.equal(adminAnnouncement.status, 201);
    assert.equal(memoryStore.announcements.length, 1);
    const savedStudentAnnouncement = await adminAnnouncement.json() as {
      id: string;
      emailDeliveryStatus: string;
    };
    assert.equal(savedStudentAnnouncement.emailDeliveryStatus, "unavailable");

    memoryStore.announcements.unshift({
      id: randomUUID(),
      audience: "all_lecturers",
      title: "Lecturer feed test",
      message: "This appears in the lecturer in-app notification feed.",
      sentByEmail: "admin@school.edu.gh",
      sentAt: new Date(),
    });
    const lecturerId = randomUUID();
    memoryStore.referenceRequests.unshift({
      id: randomUUID(),
      type: "location",
      lecturerUserId: lecturerId,
      lecturerName: "Feed Test Lecturer",
      lecturerEmail: "feed-test-lecturer@school.edu.gh",
      locationName: "North Hall",
      status: "pending",
      createdAt: new Date(),
    });
    const lecturerToken = issueSessionToken({
      userId: lecturerId,
      email: "feed-test-lecturer@school.edu.gh",
      fullName: "Feed Test Lecturer",
      role: "lecturer",
    });
    const lecturerNotificationsResponse = await fetch(
      `${baseUrl}/api/lecturer/notifications`,
      { headers: { Authorization: `Bearer ${lecturerToken}` } },
    );
    assert.equal(lecturerNotificationsResponse.status, 200);
    const lecturerNotifications = await lecturerNotificationsResponse.json() as Array<{
      title: string;
      type: string;
      detail: string;
    }>;
    assert.ok(lecturerNotifications.some(
      (notification) =>
        notification.title === "Lecturer feed test" &&
        notification.type === "announcement",
    ));
    assert.ok(lecturerNotifications.some(
      (notification) =>
        notification.title === "Location request submitted" &&
        notification.type === "reference_request" &&
        notification.detail.includes("awaiting Super Admin review"),
    ));

    const submittedRequestResponse = await fetch(`${baseUrl}/api/lists/requests`, {
      method: "POST",
      headers: { Authorization: `Bearer ${lecturerToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "location", locationName: "Library Annex" }),
    });
    assert.equal(submittedRequestResponse.status, 201);
    const submittedRequest = await submittedRequestResponse.json() as {
      emailDeliveryStatus: string;
      emailSentCount: number;
      emailFailedCount: number;
      emailDeliveryError: string;
    };
    assert.equal(submittedRequest.emailDeliveryStatus, "not_configured");
    assert.equal(submittedRequest.emailSentCount, 0);
    assert.equal(submittedRequest.emailFailedCount, 2);
    assert.equal(submittedRequest.emailDeliveryError, "SMTP email delivery is not configured.");
    assert.ok(memoryStore.referenceRequests.some(
      (request) => request.locationName === "Library Annex" && request.status === "pending",
    ));

    const purgeResponse = await fetch(`${baseUrl}/api/admin/purge/run`, {
      method: "POST",
      headers,
    });
    assert.equal(purgeResponse.status, 503);
    assert.equal(memoryStore.audits.some((audit) => audit.action === "photo_retention_purge_executed"), false);
    const unavailableLog = memoryStore.systemLogs.find(
      (log) =>
        log.message === "API request returned a server error." &&
        log.details.path === "/api/admin/purge/run",
    );
    assert.ok(unavailableLog);

    const serverErrorResponse = await fetch(
      `${baseUrl}/api/__test_server_error?token=must-not-be-recorded`,
    );
    assert.equal(serverErrorResponse.status, 500);
    const errorLog = memoryStore.systemLogs.find(
      (log) => log.message === "Unhandled API request error.",
    );
    assert.ok(errorLog);
    assert.equal(errorLog.details.path, "/api/__test_server_error");
    assert.equal(JSON.stringify(errorLog).includes("must-not-be-recorded"), false);
    const persistedLogs = JSON.parse(
      readFileSync(join(isolatedDataDir, "system-logs.json"), "utf8"),
    ) as typeof memoryStore.systemLogs;
    assert.ok(persistedLogs.some((log) => log.id === errorLog.id));
    assert.ok(persistedLogs.some((log) => log.id === unavailableLog.id));
    const restartedStore = new MemoryAttendanceStore();
    assert.ok(restartedStore.systemLogs.some((log) => log.id === errorLog.id));
    assert.ok(restartedStore.systemLogs.some((log) => log.id === unavailableLog.id));
  } finally {
    memoryStore.adminSettings = originalSettings;
    memoryStore.referenceRequests = originalReferenceRequests;
    for (const key of smtpEnvironmentKeys) {
      const value = previousSmtpEnvironment.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    rmSync(isolatedDataDir, { recursive: true, force: true });
    if (previousStorePath === undefined) delete process.env.ATTENDANCE_STORE_PATH;
    else process.env.ATTENDANCE_STORE_PATH = previousStorePath;
  }
});
