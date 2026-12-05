import { randomInt, randomUUID } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { z } from "zod";
import { memoryStore } from "../../lib/attendanceStore";
import {
  hasStudentEmailDeliverySettings,
  isEmailDeliveryConfigured,
  isStudentEmailDeliveryConfigured,
  sendLecturerLoginCodeEmail,
  sendLecturerPasswordResetEmail,
} from "../../lib/studentEmail";
import {
  extractBearerToken,
  clearAuthSessionCookie,
  hashEmailVerificationCode,
  hashPassword,
  issueReauthToken,
  issuePersistentSessionToken,
  requireAdmin,
  resolveRequestSession,
  revokeAllUserSessions,
  revokeSessionToken,
  setAuthSessionCookie,
  verifyPasscodeConstantTime,
  verifyEmailVerificationCode,
  verifyPassword,
} from "../../lib/authUtils";
import {
  consumeLecturerLoginChallenge,
  createLecturerLoginChallenge,
  deleteLecturerLoginChallenge,
  getLecturerLoginChallenge,
  incrementLecturerLoginChallengeAttempts,
  updateLecturerLoginChallengeForResend,
} from "../../lib/lecturerLoginChallenges";
import {
  findLecturerAccountByEmail,
  updateLecturerAccount,
  updateLecturerPassword,
} from "../../lib/lecturerAccounts";

const router: IRouter = Router();

const KNOWN_ADMINS: Record<string, { id: string; fullName: string; role: "super_admin" }> = {
  "admin@school.edu.gh": {
    id: "admin_super_1",
    fullName: "Super Administrator",
    role: "super_admin",
  },
};

function getEnvAdminPasscode(): string {
  return process.env.ADMIN_PASSCODE?.trim() || "";
}

function isAdminPasswordConfigured(): boolean {
  return Boolean(getEnvAdminPasscode() || memoryStore.adminCredentialHash);
}

function isPreviewDemoAvailable(): boolean {
  return process.env.NODE_ENV !== "production" && !isAdminPasswordConfigured();
}

function isRecognizedAdminEmail(emailLower: string): boolean {
  return Boolean(KNOWN_ADMINS[emailLower]);
}

function resolveAdminProfile(emailLower: string) {
  const known = KNOWN_ADMINS[emailLower];
  if (!known) {
    throw new Error("Cannot resolve an unrecognized administrator account.");
  }
  return {
    ...known,
    email: emailLower,
  };
}

function verifyAdminPassword(password: string): boolean {
  const envPasscode = getEnvAdminPasscode();
  if (envPasscode) {
    return verifyPasscodeConstantTime(password, envPasscode);
  }
  if (memoryStore.adminCredentialHash) {
    return verifyPassword(password, memoryStore.adminCredentialHash);
  }
  return false;
}

function checkLockout(emailLower: string): { locked: boolean; retryAfterSec: number } {
  const rec = memoryStore.loginAttempts.get(emailLower);
  if (rec?.lockedUntil && Date.now() < rec.lockedUntil) {
    return { locked: true, retryAfterSec: Math.ceil((rec.lockedUntil - Date.now()) / 1000) };
  }
  return { locked: false, retryAfterSec: 0 };
}

function recordFailedAttempt(emailLower: string, ip: string): boolean {
  const limit = memoryStore.adminSettings.failedLoginLockoutAttempts || 5;
  const rec = memoryStore.loginAttempts.get(emailLower) ?? {
    failedCount: 0,
    lockedUntil: null,
    knownIps: [],
  };
  rec.failedCount += 1;
  let justLocked = false;
  if (rec.failedCount >= limit) {
    rec.lockedUntil = Date.now() + 10 * 60 * 1000;
    justLocked = true;
    memoryStore.addSystemLog({
      level: "warn",
      category: "security",
      message: `Account temporarily locked after ${rec.failedCount} failed login attempts (${emailLower})`,
      details: { email: emailLower, ip, failedCount: rec.failedCount },
    });
  }
  memoryStore.loginAttempts.set(emailLower, rec);
  return justLocked;
}

function recordSuccessfulLoginTelemetry(emailLower: string, ip: string): void {
  const rec = memoryStore.loginAttempts.get(emailLower) ?? {
    failedCount: 0,
    lockedUntil: null,
    knownIps: [],
  };
  rec.failedCount = 0;
  rec.lockedUntil = null;
  if (ip && !rec.knownIps.includes(ip)) {
    if (rec.knownIps.length > 0) {
      memoryStore.addSystemLog({
        level: "auth",
        category: "login_alert",
        message: `New device/IP login alert for ${emailLower} from ${ip}`,
        details: { email: emailLower, newIp: ip, previousIps: rec.knownIps },
      });
    }
    rec.knownIps.push(ip);
  }
  memoryStore.loginAttempts.set(emailLower, rec);
}

const LoginBody = z.object({
  email: z.string().trim().email("Enter a valid institutional email.").max(254),
  password: z.string().max(128).optional(),
  accountType: z.enum(["auto", "lecturer", "admin"]).optional().default("auto"),
  demo: z.boolean().optional().default(false),
});

const VerifyTwoFactorBody = z.object({
  challengeId: z.string().min(1),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit verification code."),
});

const ResendTwoFactorBody = z.object({
  challengeId: z.string().min(1),
});

const ReauthBody = z.object({
  password: z.string().max(128).optional(),
  confirmDemo: z.boolean().optional().default(false),
});

const LecturerPasswordResetRequestBody = z.object({
  email: z.string().trim().email("Enter a valid institutional email.").max(254),
});

const LecturerPasswordResetConfirmBody = z.object({
  email: z.string().trim().email("Enter a valid institutional email.").max(254),
  code: z.string().trim().length(6, "Enter the 6-digit reset code."),
  newPassword: z.string().min(6, "New password must be at least 6 characters.").max(128),
});

const authRateWindows = new Map<string, { count: number; resetAt: number }>();
const lecturerResetCodes = new Map<string, { email: string; code: string; expiresAt: number }>();
const LECTURER_LOGIN_CODE_TTL_MS = 5 * 60_000;
const LECTURER_LOGIN_CODE_RESEND_COOLDOWN_MS = 60_000;
const LECTURER_LOGIN_CODE_MAX_ATTEMPTS = 5;
const LECTURER_LOGIN_CODE_MAX_RESENDS = 3;

function maskEmailAddress(email: string): string {
  const [localPart, domain] = email.split("@");
  if (!localPart || !domain) return email;
  return `${localPart[0]}${"*".repeat(Math.min(Math.max(localPart.length - 1, 3), 8))}@${domain}`;
}

function checkAuthRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const limit = Math.max(10, memoryStore.adminSettings.apiRateLimitPerMin || 120);
  const now = Date.now();
  const entry = authRateWindows.get(ip);
  if (!entry || now > entry.resetAt) {
    authRateWindows.set(ip, { count: 1, resetAt: now + 60_000 });
    return { allowed: true, retryAfterSec: 0 };
  }
  entry.count += 1;
  if (entry.count > limit) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function isLecturerLoginTwoFactorEnabled(): boolean {
  const raw = process.env.LECTURER_LOGIN_2FA_ENABLED?.trim().toLowerCase();
  return raw !== "false" && raw !== "0" && raw !== "no";
}

async function issueLecturerLoginSuccessResponse(
  req: Request,
  res: Response,
  lecturer: {
    userId: string;
    staffId: string;
    fullName: string;
    email: string;
    departments: string[];
    reviewStatus: string;
  },
  now = new Date(),
): Promise<void> {
  await updateLecturerAccount(lecturer.userId, { lastActiveAt: now });
  recordSuccessfulLoginTelemetry(lecturer.email.toLowerCase(), req.ip ?? "127.0.0.1");
  const sessionTtlMs = 8 * 60 * 60 * 1000;
  const token = await issuePersistentSessionToken(
    {
      userId: lecturer.userId,
      email: lecturer.email,
      fullName: lecturer.fullName,
      role: "lecturer",
      departments: lecturer.departments,
    },
    sessionTtlMs,
  );
  setAuthSessionCookie(res, token, sessionTtlMs);
  memoryStore.addSystemLog({
    level: "auth",
    category: "security",
    message: `Lecturer signed in (${lecturer.email})`,
    details: { email: lecturer.email, userId: lecturer.userId, ip: req.ip },
  });
  res.json({
    token,
    accountType: "lecturer",
    user: {
      id: lecturer.userId,
      staffId: lecturer.staffId,
      fullName: lecturer.fullName,
      email: lecturer.email,
      departments: lecturer.departments,
      reviewStatus: lecturer.reviewStatus,
    },
  });
}

router.get("/auth/status", (_req, res): void => {
  res.json({
    hasEnvAdminPasscode: Boolean(getEnvAdminPasscode()),
    adminPasswordConfigured: isAdminPasswordConfigured(),
    previewDemoAvailable: isPreviewDemoAvailable(),
    twoFactorRequiredForAdmins: memoryStore.adminSettings.twoFactorRequiredForAdmins,
    sessionTimeoutMinutes: memoryStore.adminSettings.sessionTimeoutMinutes,
  });
});

router.get("/auth/me", (req, res): void => {
  const session = resolveRequestSession(req);
  if (!session) {
    clearAuthSessionCookie(res);
    res.status(401).json({ error: "Not authenticated." });
    return;
  }
  res.json({
    user: {
      id: session.userId,
      fullName: session.fullName,
      email: session.email,
      role: session.role,
      departments: session.departments ?? [],
    },
  });
});

router.post("/auth/admin/claim", (_req, res): void => {
  res.status(410).json({
    error: "Creating a new administrator account is disabled. Contact the system owner.",
  });
});

router.post("/auth/login", async (req, res): Promise<void> => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  const emailLower = parsed.data.email.trim().toLowerCase();
  const password = parsed.data.password ?? "";
  const requestedType = parsed.data.accountType;
  const ip = req.ip ?? "127.0.0.1";

  const rate = checkAuthRateLimit(ip);
  if (!rate.allowed) {
    res.status(429).json({
      error: `Too many authentication requests. Try again in ${rate.retryAfterSec}s.`,
    });
    return;
  }

  const lockState = checkLockout(emailLower);
  if (lockState.locked) {
    res.status(423).json({
      error: `Account temporarily locked due to repeated failed login attempts. Try again in ${lockState.retryAfterSec}s.`,
    });
    return;
  }

  const resolvedType =
    requestedType === "auto"
      ? isRecognizedAdminEmail(emailLower)
        ? "admin"
        : "lecturer"
      : requestedType;

  if (resolvedType === "admin") {
    const allowList = memoryStore.adminSettings.ipAllowList;
    if (allowList.length > 0 && !allowList.includes(ip) && !allowList.includes("127.0.0.1")) {
      memoryStore.addSystemLog({
        level: "auth",
        category: "security",
        message: `Blocked admin sign-in from unlisted IP (${ip})`,
        details: { email: emailLower, ip },
      });
      res.status(403).json({ error: `IP ${ip} is not in the administrator IP allow-list.` });
      return;
    }

    if (!isRecognizedAdminEmail(emailLower) && requestedType === "admin") {
      recordFailedAttempt(emailLower, ip);
      memoryStore.addSystemLog({
        level: "auth",
        category: "security",
        message: "Failed admin login attempt with unrecognized administrator email",
        details: { email: emailLower, ip },
      });
      res.status(401).json({
        error: "Unrecognized administrator email. Only admin@school.edu.gh is authorized.",
      });
      return;
    }

    if (parsed.data.demo) {
      if (!isPreviewDemoAvailable()) {
        res.status(401).json({
          error: "Demo sign-in is disabled once an admin password is set. Enter your password.",
        });
        return;
      }
    } else {
      if (!isAdminPasswordConfigured()) {
        res.status(503).json({
          error: "Administrator credentials are not configured.",
        });
        return;
      }

      if (!password) {
        recordFailedAttempt(emailLower, ip);
        memoryStore.addSystemLog({
          level: "auth",
          category: "security",
          message: "Failed admin login attempt: missing password",
          details: { email: emailLower, ip },
        });
        res.status(401).json({ error: "Enter your administrator password." });
        return;
      }

      if (!verifyAdminPassword(password)) {
        const locked = recordFailedAttempt(emailLower, ip);
        memoryStore.addSystemLog({
          level: "auth",
          category: "security",
          message: "Failed admin login attempt: invalid password",
          details: { email: emailLower, ip, locked },
        });
        res.status(locked ? 423 : 401).json({
          error: locked
            ? "Too many failed login attempts. Account temporarily locked for 10 minutes."
            : "Invalid email or password.",
        });
        return;
      }
    }

    const adminProfile = resolveAdminProfile(emailLower);

    if (memoryStore.adminSettings.twoFactorRequiredForAdmins && !parsed.data.demo) {
      const challengeId = randomUUID();
      const code = String(randomInt(100000, 999999));
      memoryStore.twoFactorChallenges.set(challengeId, {
        challengeId,
        email: adminProfile.email,
        code,
        userId: adminProfile.id,
        fullName: adminProfile.fullName,
        role: adminProfile.role,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
      memoryStore.addSystemLog({
        level: "auth",
        category: "security",
        message: `2FA verification code issued for ${adminProfile.email}`,
        details: { email: adminProfile.email, ip },
      });
      res.status(200).json({
        requiresTwoFactor: true,
        challengeId,
        accountType: "admin",
        ...(process.env.NODE_ENV !== "production" ? { previewTwoFactorCode: code } : {}),
      });
      return;
    }

    const ttlMs = (memoryStore.adminSettings.sessionTimeoutMinutes || 30) * 60_000;
    const token = await issuePersistentSessionToken(
      {
        userId: adminProfile.id,
        email: adminProfile.email,
        fullName: adminProfile.fullName,
        role: adminProfile.role,
      },
      ttlMs,
    );
    setAuthSessionCookie(res, token, ttlMs);

    recordSuccessfulLoginTelemetry(emailLower, ip);

    memoryStore.addSystemLog({
      level: "auth",
      category: "security",
      message: `Administrator signed in (${adminProfile.email})`,
      details: { email: adminProfile.email, role: adminProfile.role, demo: parsed.data.demo, ip },
    });

    memoryStore.recordAdminAudit({
      actorUserId: adminProfile.id,
      actorEmail: adminProfile.email,
      actorRole: adminProfile.role,
      ip,
      entityType: "admin_auth",
      entityId: adminProfile.id,
      action: "admin_signed_in",
      details: { email: adminProfile.email, role: adminProfile.role, demo: parsed.data.demo },
    });

    res.json({
      token,
      accountType: "admin",
      user: adminProfile,
      sessionTimeoutMinutes: memoryStore.adminSettings.sessionTimeoutMinutes,
    });
    return;
  }

  // Lecturer sign-in
  const lecturerAccount = await findLecturerAccountByEmail(emailLower);
  const lecturer = lecturerAccount?.profile;

  if (!lecturer) {
    recordFailedAttempt(emailLower, ip);
    memoryStore.addSystemLog({
      level: "auth",
      category: "security",
      message: "Failed lecturer login attempt with unrecognized staff email",
      details: { email: emailLower, ip },
    });
    res.status(401).json({
      error: "Invalid email or password.",
    });
    return;
  }

  if (lecturer.reviewStatus === "removed" || lecturer.reviewStatus === "suspended") {
    memoryStore.addSystemLog({
      level: "auth",
      category: "security",
      message: `${lecturer.reviewStatus === "suspended" ? "Suspended" : "Removed"} lecturer attempted sign-in`,
      details: { email: lecturer.email, userId: lecturer.userId, ip },
    });
    res.status(403).json({
      error:
        lecturer.reviewStatus === "suspended"
          ? "This lecturer account has been temporarily suspended by an administrator."
          : "This lecturer account has been removed by an administrator.",
    });
    return;
  }

  const storedHash = lecturerAccount?.passwordHash;
  if (parsed.data.demo) {
    res.status(401).json({ error: "Demo sign-in is only available for administrator preview accounts." });
    return;
  }
  if (!storedHash) {
    memoryStore.addSystemLog({
      level: "auth",
      category: "security",
      message: "Lecturer sign-in blocked because no password is configured",
      details: { email: lecturer.email, userId: lecturer.userId, ip },
    });
    res.status(401).json({
      error: "No password is set for this account. Use Forgot Password to set a new password.",
    });
    return;
  }
  if (!password || !verifyPassword(password, storedHash)) {
    const locked = recordFailedAttempt(emailLower, ip);
    memoryStore.addSystemLog({
      level: "auth",
      category: "security",
      message: "Failed lecturer login attempt: invalid password",
      details: { email: lecturer.email, ip, locked },
    });
    res.status(locked ? 423 : 401).json({
      error: locked
        ? "Too many failed login attempts. Account temporarily locked."
        : "Invalid email or password.",
    });
    return;
  }

  if (!lecturer.emailVerified) {
    res.status(403).json({
      error: "Verify your lecturer email address before signing in.",
    });
    return;
  }
  if (!isLecturerLoginTwoFactorEnabled()) {
    await issueLecturerLoginSuccessResponse(req, res, lecturer);
    return;
  }
  if (!isEmailDeliveryConfigured()) {
    res.status(503).json({
      error: "Lecturer sign-in verification email is not configured. Contact the system administrator.",
    });
    return;
  }

  const now = new Date();
  const challengeId = randomUUID();
  const code = String(randomInt(100000, 1000000));
  const expiresAt = new Date(now.getTime() + LECTURER_LOGIN_CODE_TTL_MS);
  try {
    await createLecturerLoginChallenge({
      challengeId,
      userId: lecturer.userId,
      email: lecturer.email,
      fullName: lecturer.fullName,
      departments: lecturer.departments,
      codeHash: hashEmailVerificationCode(challengeId, lecturer.email, code),
      lastSentAt: now,
      expiresAt,
      createdAt: now,
    });
    await sendLecturerLoginCodeEmail({
      email: lecturer.email,
      fullName: lecturer.fullName,
      code,
      signInTime: now,
      expiresAt,
    });
  } catch (error) {
    try {
      await deleteLecturerLoginChallenge(challengeId);
    } catch (cleanupError) {
      memoryStore.addSystemLog({
        level: "error",
        category: "security",
        message: "Failed to clean up an undelivered lecturer sign-in challenge",
        details: {
          userId: lecturer.userId,
          errorType: cleanupError instanceof Error ? cleanupError.name : "Unknown",
        },
      });
    }
    memoryStore.addSystemLog({
      level: "error",
      category: "email",
      message: "Failed to issue lecturer sign-in verification",
      details: {
        email: lecturer.email,
        userId: lecturer.userId,
        errorType: error instanceof Error ? error.name : "Unknown",
      },
    });
    res.status(503).json({
      error: "We could not send your sign-in code. Please try again or contact the system administrator.",
    });
    return;
  }

  memoryStore.addSystemLog({
    level: "auth",
    category: "security",
    message: `Lecturer sign-in verification issued for ${lecturer.email}`,
    details: { email: lecturer.email, userId: lecturer.userId, ip },
  });

  res.json({
    requiresTwoFactor: true,
    challengeId,
    accountType: "lecturer",
    emailHint: maskEmailAddress(lecturer.email),
    expiresAt: expiresAt.toISOString(),
    resendAvailableAt: new Date(
      now.getTime() + LECTURER_LOGIN_CODE_RESEND_COOLDOWN_MS,
    ).toISOString(),
  });
});

router.post("/auth/2fa/verify", async (req, res): Promise<void> => {
  const parsed = VerifyTwoFactorBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  const lecturerChallenge = await getLecturerLoginChallenge(
    parsed.data.challengeId,
  );
  if (lecturerChallenge) {
    const now = new Date();
    if (lecturerChallenge.expiresAt <= now) {
      await deleteLecturerLoginChallenge(lecturerChallenge.challengeId);
      res.status(401).json({ error: "Sign-in code expired. Sign in again to request a new one." });
      return;
    }
    if (lecturerChallenge.attempts >= LECTURER_LOGIN_CODE_MAX_ATTEMPTS) {
      await deleteLecturerLoginChallenge(lecturerChallenge.challengeId);
      res.status(429).json({ error: "Too many incorrect codes. Sign in again to request a new one." });
      return;
    }

    if (
      !verifyEmailVerificationCode(
        lecturerChallenge.challengeId,
        lecturerChallenge.email,
        parsed.data.code,
        lecturerChallenge.codeHash,
      )
    ) {
      const attempts = await incrementLecturerLoginChallengeAttempts(
        lecturerChallenge.challengeId,
        now,
        LECTURER_LOGIN_CODE_MAX_ATTEMPTS,
      );
      if (attempts === null) {
        res.status(401).json({ error: "Sign-in code expired or was already used. Sign in again." });
        return;
      }
      if (attempts >= LECTURER_LOGIN_CODE_MAX_ATTEMPTS) {
        await deleteLecturerLoginChallenge(lecturerChallenge.challengeId);
        res.status(429).json({ error: "Too many incorrect codes. Sign in again to request a new one." });
        return;
      }
      memoryStore.addSystemLog({
        level: "auth",
        category: "security",
        message: `Failed lecturer sign-in code for ${lecturerChallenge.email}`,
        details: {
          email: lecturerChallenge.email,
          userId: lecturerChallenge.userId,
          attempts,
          ip: req.ip,
        },
      });
      res.status(401).json({ error: "Invalid 6-digit verification code." });
      return;
    }

    const consumed = await consumeLecturerLoginChallenge(
      lecturerChallenge.challengeId,
      now,
      LECTURER_LOGIN_CODE_MAX_ATTEMPTS,
    );
    if (!consumed) {
      res.status(401).json({ error: "Sign-in code expired or was already used. Sign in again." });
      return;
    }

    const lecturerAccount = await findLecturerAccountByEmail(
      lecturerChallenge.email,
    );
    const lecturer = lecturerAccount?.profile;
    if (
      !lecturer ||
      lecturer.userId !== lecturerChallenge.userId ||
      !lecturer.emailVerified ||
      lecturer.reviewStatus === "removed" ||
      lecturer.reviewStatus === "suspended"
    ) {
      res.status(403).json({ error: "This lecturer account can no longer sign in." });
      return;
    }

    await issueLecturerLoginSuccessResponse(req, res, lecturer, now);
    return;
  }

  const challenge = memoryStore.twoFactorChallenges.get(parsed.data.challengeId);
  if (!challenge || Date.now() > challenge.expiresAt) {
    memoryStore.twoFactorChallenges.delete(parsed.data.challengeId);
    res.status(401).json({ error: "2FA challenge expired. Sign in again." });
    return;
  }

  if (challenge.code !== parsed.data.code) {
    memoryStore.addSystemLog({
      level: "auth",
      category: "security",
      message: `Failed 2FA verification code for ${challenge.email}`,
      details: { email: challenge.email, ip: req.ip },
    });
    res.status(401).json({ error: "Invalid 6-digit verification code." });
    return;
  }

  memoryStore.twoFactorChallenges.delete(challenge.challengeId);
  const ttlMs = (memoryStore.adminSettings.sessionTimeoutMinutes || 30) * 60_000;
  const token = await issuePersistentSessionToken(
    {
      userId: challenge.userId,
      email: challenge.email,
      fullName: challenge.fullName,
      role: challenge.role,
      departments: challenge.departments,
    },
    ttlMs,
  );
  setAuthSessionCookie(res, token, ttlMs);

  recordSuccessfulLoginTelemetry(challenge.email, req.ip ?? "127.0.0.1");

  memoryStore.recordAdminAudit({
    actorUserId: challenge.userId,
    actorEmail: challenge.email,
    actorRole: challenge.role,
    ip: req.ip,
    entityType: "admin_auth",
    entityId: challenge.userId,
    action: "admin_2fa_verified",
    details: { email: challenge.email },
  });

  res.json({
    token,
    accountType: "admin",
    user: {
      id: challenge.userId,
      fullName: challenge.fullName,
      email: challenge.email,
      role: challenge.role,
      departments: challenge.departments,
    },
    sessionTimeoutMinutes: memoryStore.adminSettings.sessionTimeoutMinutes,
  });
});

router.post("/auth/2fa/resend", async (req, res): Promise<void> => {
  const rate = checkAuthRateLimit(req.ip ?? "127.0.0.1");
  if (!rate.allowed) {
    res.status(429).json({
      error: `Too many authentication requests. Try again in ${rate.retryAfterSec}s.`,
    });
    return;
  }

  const parsed = ResendTwoFactorBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  const challenge = await getLecturerLoginChallenge(parsed.data.challengeId);
  if (!challenge || challenge.expiresAt <= new Date()) {
    if (challenge) await deleteLecturerLoginChallenge(challenge.challengeId);
    res.status(401).json({ error: "Sign-in code expired. Sign in again to request a new one." });
    return;
  }
  if (challenge.resendCount >= LECTURER_LOGIN_CODE_MAX_RESENDS) {
    res.status(429).json({ error: "Resend limit reached. Sign in again to request a new code." });
    return;
  }
  const now = new Date();
  const nextResendAt = new Date(
    challenge.lastSentAt.getTime() + LECTURER_LOGIN_CODE_RESEND_COOLDOWN_MS,
  );
  if (now < nextResendAt) {
    res.status(429).json({
      error: `Please wait ${Math.ceil((nextResendAt.getTime() - now.getTime()) / 1000)} seconds before requesting another code.`,
    });
    return;
  }
  if (!isEmailDeliveryConfigured()) {
    res.status(503).json({
      error: "Lecturer sign-in verification email is not configured. Contact the system administrator.",
    });
    return;
  }

  const code = String(randomInt(100000, 1000000));
  const expiresAt = new Date(now.getTime() + LECTURER_LOGIN_CODE_TTL_MS);
  const updatedChallenge = await updateLecturerLoginChallengeForResend(
    challenge.challengeId,
    hashEmailVerificationCode(challenge.challengeId, challenge.email, code),
    now,
    expiresAt,
    LECTURER_LOGIN_CODE_RESEND_COOLDOWN_MS,
    LECTURER_LOGIN_CODE_MAX_RESENDS,
  );
  if (!updatedChallenge) {
    res.status(429).json({ error: "Please wait before requesting another code." });
    return;
  }

  try {
    await sendLecturerLoginCodeEmail({
      email: updatedChallenge.email,
      fullName: updatedChallenge.fullName,
      code,
      signInTime: updatedChallenge.createdAt,
      expiresAt,
    });
  } catch (error) {
    try {
      await deleteLecturerLoginChallenge(updatedChallenge.challengeId);
    } catch (cleanupError) {
      memoryStore.addSystemLog({
        level: "error",
        category: "security",
        message: "Failed to clean up an undelivered lecturer sign-in challenge",
        details: {
          userId: updatedChallenge.userId,
          errorType: cleanupError instanceof Error ? cleanupError.name : "Unknown",
        },
      });
    }
    memoryStore.addSystemLog({
      level: "error",
      category: "email",
      message: "Failed to resend lecturer sign-in verification",
      details: {
        email: updatedChallenge.email,
        userId: updatedChallenge.userId,
        errorType: error instanceof Error ? error.name : "Unknown",
      },
    });
    res.status(503).json({
      error: "We could not send your sign-in code. Sign in again or contact the system administrator.",
    });
    return;
  }

  res.json({
    challengeId: updatedChallenge.challengeId,
    emailHint: maskEmailAddress(updatedChallenge.email),
    expiresAt: expiresAt.toISOString(),
    resendAvailableAt: new Date(
      now.getTime() + LECTURER_LOGIN_CODE_RESEND_COOLDOWN_MS,
    ).toISOString(),
  });
});

router.post("/auth/reauth", requireAdmin, (req, res): void => {
  const parsed = ReauthBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  if (isAdminPasswordConfigured()) {
    if (!parsed.data.password || !verifyAdminPassword(parsed.data.password)) {
      memoryStore.addSystemLog({
        level: "auth",
        category: "security",
        message: `Failed sensitive-action re-authentication for ${req.authSession?.email}`,
        details: { email: req.authSession?.email, ip: req.ip },
      });
      res.status(401).json({ error: "Incorrect administrator password." });
      return;
    }
  } else if (!parsed.data.confirmDemo && !parsed.data.password) {
    res.status(400).json({ error: "Confirm re-authentication to proceed." });
    return;
  }

  const reauthToken = issueReauthToken(req.authSession!.userId);
  res.json({ reauthToken, expiresInSeconds: 300 });
});

router.post("/auth/lecturer/password-reset/request", async (req, res): Promise<void> => {
  const ip = req.ip ?? "127.0.0.1";
  const rate = checkAuthRateLimit(ip);
  if (!rate.allowed) {
    res.status(429).json({
      error: `Too many reset attempts. Try again in ${rate.retryAfterSec}s.`,
    });
    return;
  }

  const parsed = LecturerPasswordResetRequestBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  const emailLower = parsed.data.email.trim().toLowerCase();
  const emailConfigured = isStudentEmailDeliveryConfigured();
  if (
    (!emailConfigured && process.env.NODE_ENV === "production") ||
    (hasStudentEmailDeliverySettings() && !emailConfigured)
  ) {
    res.status(503).json({
      error: "Lecturer password reset email delivery is not configured. Contact the system administrator.",
    });
    return;
  }

  const lecturer = (await findLecturerAccountByEmail(emailLower))?.profile;

  if (!lecturer || lecturer.reviewStatus === "removed" || lecturer.reviewStatus === "suspended") {
    res.json({
      ok: true,
      message: "If a matching lecturer account exists, a 6-digit password reset code has been sent.",
    });
    return;
  }

  const code = String(randomInt(100000, 999999));
  if (emailConfigured) {
    try {
      await sendLecturerPasswordResetEmail({
        email: lecturer.email,
        fullName: lecturer.fullName,
        code,
      });
    } catch (error) {
      memoryStore.addSystemLog({
        level: "error",
        category: "email",
        message: "Failed to send lecturer password reset email",
        details: {
          email: lecturer.email,
          errorType: error instanceof Error ? error.name : "Unknown",
        },
      });
      res.status(502).json({ error: "Could not send the password reset email. Please try again." });
      return;
    }
  }

  lecturerResetCodes.set(emailLower, {
    email: emailLower,
    code,
    expiresAt: Date.now() + 10 * 60_000,
  });

  memoryStore.addSystemLog({
    level: "auth",
    category: "security",
    message: `Lecturer password reset code issued for ${lecturer.email}`,
    details: { email: lecturer.email, userId: lecturer.userId, ip },
  });

  res.json({
    ok: true,
    message: emailConfigured
      ? "A 6-digit password reset code has been sent to your institutional email."
      : "Use the preview password reset code to continue.",
    ...(!emailConfigured && process.env.NODE_ENV !== "production" ? { previewResetCode: code } : {}),
  });
});

router.post("/auth/lecturer/password-reset/confirm", async (req, res): Promise<void> => {
  const ip = req.ip ?? "127.0.0.1";
  const rate = checkAuthRateLimit(ip);
  if (!rate.allowed) {
    res.status(429).json({
      error: `Too many reset attempts. Try again in ${rate.retryAfterSec}s.`,
    });
    return;
  }

  const parsed = LecturerPasswordResetConfirmBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  const emailLower = parsed.data.email.trim().toLowerCase();
  const entry = lecturerResetCodes.get(emailLower);
  if (!entry || Date.now() > entry.expiresAt) {
    lecturerResetCodes.delete(emailLower);
    res.status(400).json({ error: "Password reset code expired. Request a new code." });
    return;
  }
  if (entry.code !== parsed.data.code.trim()) {
    res.status(400).json({ error: "Invalid 6-digit password reset code." });
    return;
  }

  const lecturer = (await findLecturerAccountByEmail(emailLower))?.profile;

  if (!lecturer) {
    res.status(404).json({ error: "Lecturer account not found." });
    return;
  }
  if (lecturer.reviewStatus === "removed" || lecturer.reviewStatus === "suspended") {
    lecturerResetCodes.delete(emailLower);
    res.status(403).json({ error: "This lecturer account cannot reset its password while suspended or removed." });
    return;
  }

  const revokedCount = await revokeAllUserSessions(lecturer.userId);
  const passwordUpdated = await updateLecturerPassword(
    emailLower,
    hashPassword(parsed.data.newPassword),
  );
  if (!passwordUpdated) {
    res.status(404).json({ error: "Lecturer account not found." });
    return;
  }
  lecturerResetCodes.delete(emailLower);
  memoryStore.loginAttempts.delete(emailLower);
  clearAuthSessionCookie(res);
  memoryStore.persistSnapshot();

  memoryStore.addSystemLog({
    level: "auth",
    category: "security",
    message: `Lecturer password reset completed for ${lecturer.email}`,
    details: { email: lecturer.email, userId: lecturer.userId, revokedSessions: revokedCount, ip },
  });

  res.json({ ok: true, revokedSessions: revokedCount });
});

router.post("/auth/logout", async (req, res): Promise<void> => {
  const token = extractBearerToken(req);
  if (token) {
    await revokeSessionToken(token);
  }
  clearAuthSessionCookie(res);
  res.json({ success: true });
});

router.post("/auth/logout-all", async (req, res): Promise<void> => {
  const session = resolveRequestSession(req);
  const targetUserId = session?.userId ?? req.userId;
  if (!targetUserId) {
    res.status(401).json({ error: "Sign in to revoke active sessions." });
    return;
  }

  const revokedCount = await revokeAllUserSessions(targetUserId);
  clearAuthSessionCookie(res);
  memoryStore.addSystemLog({
    level: "auth",
    category: "security",
    message: `All active sessions revoked for user ${session?.email ?? targetUserId}`,
    details: { userId: targetUserId, revokedSessions: revokedCount, ip: req.ip },
  });

  res.json({ success: true, revokedSessions: revokedCount });
});

export default router;
