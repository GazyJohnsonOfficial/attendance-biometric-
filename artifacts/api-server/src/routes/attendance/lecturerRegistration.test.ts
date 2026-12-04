import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

process.env.NODE_ENV = "test";
delete process.env.DATABASE_URL;
delete process.env.SMTP_HOST;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;
const testDataDirectory = await mkdtemp(
  join(tmpdir(), "rollcallgo-lecturer-registration-"),
);
const originalAttendanceStorePath = process.env.ATTENDANCE_STORE_PATH;
process.env.ATTENDANCE_STORE_PATH = join(
  testDataDirectory,
  "attendance-store.json",
);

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

test("lecturer signup verifies email before issuing an authenticated session", async () => {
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
  const departmentSuffix = randomUUID().slice(0, 8).toUpperCase();
  const departmentName = `Registration Test ${departmentSuffix}`;
  const inactiveDepartmentName = `Inactive Test ${departmentSuffix}`;
  const adminToken = issueSessionToken({
    userId: "admin_super_1",
    email: "admin@school.edu.gh",
    fullName: "Super Administrator",
    role: "super_admin",
  });
  const adminHeaders = {
    Authorization: `Bearer ${adminToken}`,
    "Content-Type": "application/json",
  };
  const registration = {
    staffId: `RC-${randomUUID().slice(0, 8)}`,
    fullName: "Rollcallgo Registration Test",
    email: `registration-${randomUUID()}@gmail.com`,
    phone: "+233 20 123 4567",
    departments: [departmentName],
    password: "secure-password",
  };

  try {
    const createdDepartmentResponse = await fetch(`${baseUrl}/api/admin/reference/departments`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ name: departmentName, code: `RT${departmentSuffix}` }),
    });
    assert.equal(createdDepartmentResponse.status, 201);

    const inactiveDepartmentResponse = await fetch(`${baseUrl}/api/admin/reference/departments`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ name: inactiveDepartmentName, code: `IR${departmentSuffix}` }),
    });
    assert.equal(inactiveDepartmentResponse.status, 201);
    const inactiveDepartment = await inactiveDepartmentResponse.json() as { id: string };
    const deactivateResponse = await fetch(
      `${baseUrl}/api/admin/reference/departments/${inactiveDepartment.id}`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ active: false }),
      },
    );
    assert.equal(deactivateResponse.status, 200);

    const departmentsResponse = await fetch(`${baseUrl}/api/lecturer/register/departments`);
    assert.equal(departmentsResponse.status, 200);
    const registrationOptions = await departmentsResponse.json() as {
      items: string[];
      allowedDomains: string[];
      allowPersonalEmails: boolean;
    };
    assert.ok(registrationOptions.items.includes(departmentName));
    assert.ok(!registrationOptions.items.includes(inactiveDepartmentName));
    assert.ok(registrationOptions.allowedDomains.includes("school.edu.gh"));
    assert.equal(registrationOptions.allowPersonalEmails, true);

    memoryStore.adminSettings.allowPersonalStaffEmails = false;
    const rejectedDomainResponse = await fetch(`${baseUrl}/api/lecturer/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...registration,
        email: "lecturer.personal@gmail.com",
      }),
    });
    assert.equal(rejectedDomainResponse.status, 400);
    const rejectedDomain = await rejectedDomainResponse.json() as { error: string };
    assert.match(rejectedDomain.error, /school\.edu\.gh/);
    memoryStore.adminSettings.allowPersonalStaffEmails = true;

    const startResponse = await fetch(`${baseUrl}/api/lecturer/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(registration),
    });
    assert.equal(startResponse.status, 200);
    const started = await startResponse.json() as {
      challengeId: string;
      previewVerificationCode?: string;
    };
    assert.ok(started.challengeId);
    assert.match(started.previewVerificationCode ?? "", /^\d{6}$/);

    const wrongCode = started.previewVerificationCode === "000000" ? "000001" : "000000";
    const rejectedVerification = await fetch(`${baseUrl}/api/lecturer/register/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challengeId: started.challengeId, code: wrongCode }),
    });
    assert.equal(rejectedVerification.status, 400);

    const verificationResponse = await fetch(`${baseUrl}/api/lecturer/register/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        challengeId: started.challengeId,
        code: started.previewVerificationCode,
      }),
    });
    assert.equal(verificationResponse.status, 201);
    const verified = await verificationResponse.json() as {
      token: string;
      accountType: string;
      user: { id: string; email: string };
    };
    assert.equal(verified.accountType, "lecturer");
    assert.equal(verified.user.email, registration.email.toLowerCase());

    const profileResponse = await fetch(`${baseUrl}/api/lecturer/profile`, {
      headers: { Authorization: `Bearer ${verified.token}` },
    });
    assert.equal(profileResponse.status, 200);
    const profile = await profileResponse.json() as {
      staffId: string;
      emailVerified: boolean;
      reviewStatus: string;
    };
    assert.equal(profile.staffId, registration.staffId.toUpperCase());
    assert.equal(profile.emailVerified, true);
    assert.equal(profile.reviewStatus, "not_yet_reviewed");

    const duplicateResponse = await fetch(`${baseUrl}/api/lecturer/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(registration),
    });
    assert.equal(duplicateResponse.status, 409);
  } finally {
    try {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    } finally {
      if (originalAttendanceStorePath === undefined) {
        delete process.env.ATTENDANCE_STORE_PATH;
      } else {
        process.env.ATTENDANCE_STORE_PATH = originalAttendanceStorePath;
      }
      await rm(testDataDirectory, { recursive: true, force: true });
    }
  }
});
