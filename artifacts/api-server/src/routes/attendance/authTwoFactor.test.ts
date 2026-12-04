import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";

process.env.NODE_ENV = "test";
process.env.AUTH_SESSION_SECRET = "test-only-auth-session-secret-0123456789";
delete process.env.DATABASE_URL;
delete process.env.SMTP_HOST;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;
delete process.env.SMTP_FROM;

const testDataDirectory = await mkdtemp(join(tmpdir(), "rollcallgo-auth-2fa-"));
process.env.ATTENDANCE_STORE_PATH = join(
  testDataDirectory,
  "attendance-store.json",
);

const [
  { default: express },
  { default: attendanceRouter },
  { hashEmailVerificationCode, hashPassword, resolveRequestSession },
  { memoryStore },
  { createLecturerLoginChallenge, updateLecturerLoginChallengeForResend },
] = await Promise.all([
  import("express"),
  import("./index"),
  import("../../lib/authUtils"),
  import("../../lib/attendanceStore"),
  import("../../lib/lecturerLoginChallenges"),
]);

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
const lecturerEmail = `two-factor-${randomUUID()}@school.edu.gh`;
const lecturerName = "Two Factor Test Lecturer";
memoryStore.lecturerProfiles.push({
  userId: lecturerId,
  staffId: `2FA-${randomUUID().slice(0, 8).toUpperCase()}`,
  fullName: lecturerName,
  email: lecturerEmail,
  phone: "+233 20 123 4567",
  departments: ["Computer Science"],
  reviewStatus: "kept",
  emailVerified: true,
  lastActiveAt: new Date(),
});
memoryStore.lecturerPasswordHashes.set(
  lecturerEmail,
  hashPassword("test-password"),
);

after(async () => {
  server.close();
  await once(server, "close");
  await rm(testDataDirectory, { recursive: true, force: true });
});

test("lecturer sessions require a verified email OTP and the challenge is single-use", async () => {
  const sessionsBeforeLogin = memoryStore.authSessions.size;
  const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: lecturerEmail,
      password: "test-password",
      accountType: "lecturer",
    }),
  });
  assert.equal(loginResponse.status, 503);
  const loginResult = await loginResponse.json() as { token?: string; challengeId?: string };
  assert.equal(loginResult.token, undefined);
  assert.equal(loginResult.challengeId, undefined);
  assert.equal(memoryStore.authSessions.size, sessionsBeforeLogin);

  const challengeId = randomUUID();
  const now = new Date();
  const code = "123456";
  await createLecturerLoginChallenge({
    challengeId,
    userId: lecturerId,
    email: lecturerEmail,
    fullName: lecturerName,
    departments: ["Computer Science"],
    codeHash: hashEmailVerificationCode(challengeId, lecturerEmail, code),
    lastSentAt: now,
    expiresAt: new Date(now.getTime() + 5 * 60_000),
    createdAt: now,
  });

  const invalidResponse = await fetch(`${baseUrl}/api/auth/2fa/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ challengeId, code: "000000" }),
  });
  assert.equal(invalidResponse.status, 401);
  assert.equal(memoryStore.authSessions.size, sessionsBeforeLogin);

  const verifyResponse = await fetch(`${baseUrl}/api/auth/2fa/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ challengeId, code }),
  });
  assert.equal(verifyResponse.status, 200);
  const session = await verifyResponse.json() as {
    accountType: string;
    user: { id: string };
  };
  assert.equal(session.accountType, "lecturer");
  assert.equal(session.user.id, lecturerId);
  assert.equal(memoryStore.authSessions.size, sessionsBeforeLogin + 1);

  const replayResponse = await fetch(`${baseUrl}/api/auth/2fa/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ challengeId, code }),
  });
  assert.equal(replayResponse.status, 401);
  assert.equal(memoryStore.authSessions.size, sessionsBeforeLogin + 1);
});

test("lecturer sign-in challenge enforces expiry and the attempt cap", async () => {
  const expiredChallengeId = randomUUID();
  const expiredAt = new Date(Date.now() - 1_000);
  await createLecturerLoginChallenge({
    challengeId: expiredChallengeId,
    userId: lecturerId,
    email: lecturerEmail,
    fullName: lecturerName,
    departments: ["Computer Science"],
    codeHash: hashEmailVerificationCode(
      expiredChallengeId,
      lecturerEmail,
      "123456",
    ),
    lastSentAt: expiredAt,
    expiresAt: expiredAt,
    createdAt: expiredAt,
  });
  const expiredResponse = await fetch(`${baseUrl}/api/auth/2fa/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      challengeId: expiredChallengeId,
      code: "123456",
    }),
  });
  assert.equal(expiredResponse.status, 401);

  const challengeId = randomUUID();
  const now = new Date();
  await createLecturerLoginChallenge({
    challengeId,
    userId: lecturerId,
    email: lecturerEmail,
    fullName: lecturerName,
    departments: ["Computer Science"],
    codeHash: hashEmailVerificationCode(challengeId, lecturerEmail, "123456"),
    lastSentAt: now,
    expiresAt: new Date(now.getTime() + 5 * 60_000),
    createdAt: now,
  });
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/auth/2fa/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challengeId, code: "000000" }),
    });
    assert.equal(response.status, 401);
  }
  const cappedResponse = await fetch(`${baseUrl}/api/auth/2fa/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ challengeId, code: "000000" }),
  });
  assert.equal(cappedResponse.status, 429);

  const lockedChallengeResponse = await fetch(`${baseUrl}/api/auth/2fa/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ challengeId, code: "123456" }),
  });
  assert.equal(lockedChallengeResponse.status, 401);
});

test("lecturer sign-in code resend respects cooldown and replaces the challenge hash", async () => {
  const challengeId = randomUUID();
  const now = new Date();
  const oldLastSentAt = new Date(now.getTime() - 60_001);
  const originalHash = hashEmailVerificationCode(
    challengeId,
    lecturerEmail,
    "123456",
  );
  await createLecturerLoginChallenge({
    challengeId,
    userId: lecturerId,
    email: lecturerEmail,
    fullName: lecturerName,
    departments: ["Computer Science"],
    codeHash: originalHash,
    lastSentAt: oldLastSentAt,
    expiresAt: new Date(now.getTime() + 5 * 60_000),
    createdAt: oldLastSentAt,
  });

  const resent = await updateLecturerLoginChallengeForResend(
    challengeId,
    hashEmailVerificationCode(challengeId, lecturerEmail, "654321"),
    now,
    new Date(now.getTime() + 5 * 60_000),
    60_000,
    3,
  );
  assert.ok(resent);
  assert.equal(resent.resendCount, 1);
  assert.notEqual(resent.codeHash, originalHash);

  const tooSoon = await updateLecturerLoginChallengeForResend(
    challengeId,
    originalHash,
    new Date(now.getTime() + 30_000),
    new Date(now.getTime() + 5 * 60_000),
    60_000,
    3,
  );
  assert.equal(tooSoon, null);
});
