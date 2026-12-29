import {
  createHash,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { z } from "zod";
import {
  academicTermsTable,
  and,
  asc,
  attendanceAuditTable,
  attendanceClassesTable,
  attendanceRecordsTable,
  attendanceRosterTable,
  attendanceSessionsTable,
  courseAnnouncementsTable,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lecturerAccountsTable,
  lte,
  ne,
  or,
  sql,
  db,
  studentAccountsTable,
  studentCheckinChallengesTable,
  studentClassesTable,
  studentConsentsTable,
  studentDeviceRebindRequestsTable,
  studentDevicesTable,
  studentEmailVerificationsTable,
  studentIdentityDisputesTable,
  studentBiometricProfilesTable,
  studentCheckinEvidenceTable,
  studentPushTokensTable,
  studentPhotoRecaptureRequestsTable,
  studentSessionsTable,
} from "@workspace/db";
import { logger } from "../../lib/logger";
import { getStudentAppReleaseInfo } from "../../lib/studentAppRelease";
import { BIOMETRIC_CONSENT_POLICY_VERSION } from "../../lib/biometricConsent";
import {
  assertBiometricEncryptionConfigured,
  BiometricEncryptionConfigurationError,
  decryptBiometricPayload,
  encryptBiometricPayload,
} from "../../lib/studentBiometricCrypto";
import {
  matchesStudentDepartment,
  matchesStudentRosterIdentity,
  normalizeStudentDepartment,
  normalizeStudentIndexNumber,
} from "../../lib/studentRosterMatch";
import {
  BiometricEngineUnavailableError,
  findDuplicateFaceMatch,
  runStudentFaceEngine,
} from "../../lib/studentFaceEngine";
import { resolveStudentCheckinStatus } from "../../lib/studentCheckinStatus";
import {
  isAcademicTermEnded,
  photoEvidenceExpiresAt,
} from "../../lib/academicTerms";
import { publishSessionLiveUpdate } from "../../lib/sessionLiveEvents";
import { publishStudentRealtimeUpdate } from "../../lib/studentRealtimeSocket";
import {
  hasStudentEmailDeliverySettings,
  isStudentEmailDeliveryConfigured,
  sendStudentPasswordResetEmail,
  sendStudentVerificationEmail,
} from "../../lib/studentEmail";
import {
  hasDatabaseConnection,
  memoryStore,
  type StoredRosterStudent,
} from "../../lib/attendanceStore";
import {
  extractBearerToken,
  hashStudentVerificationCode,
  hashPassword,
  issueStudentSessionToken,
  requireStudent,
  revokeStudentSessionToken,
  verifyPassword,
  verifyStudentVerificationCode,
  verifySessionQrPayload,
  verifySessionCode,
} from "../../lib/authUtils";

const router: IRouter = Router();
router.use("/v1/me", requireStudent);
router.use("/v1/checkin", requireStudent);

interface PendingStudentPasswordReset {
  studentId: string;
  indexNumber: string;
  email: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
}

const pendingStudentPasswordResets = new Map<string, PendingStudentPasswordReset>();
const studentPasswordResetRequests = new Map<string, number[]>();
const PASSWORD_RESET_TTL_MS = 10 * 60 * 1_000;
const PASSWORD_RESET_LIMIT = 3;
const PASSWORD_RESET_WINDOW_MS = 60 * 60 * 1_000;
const PASSWORD_RESET_MAX_ATTEMPTS = 5;

function pruneStudentPasswordResetState(now: number): void {
  for (const [challengeId, pending] of pendingStudentPasswordResets) {
    if (pending.expiresAt <= now) pendingStudentPasswordResets.delete(challengeId);
  }
  for (const [ip, requests] of studentPasswordResetRequests) {
    const recent = requests.filter((timestamp) => now - timestamp < PASSWORD_RESET_WINDOW_MS);
    if (recent.length === 0) studentPasswordResetRequests.delete(ip);
    else studentPasswordResetRequests.set(ip, recent);
  }
}
const requireActiveStudentDepartment = (
  req: Request,
  res: Response,
  next: () => void,
): void => {
  if (req.method === "PUT" && req.path === "/department") {
    next();
    return;
  }
  const department = req.student?.department;
  if (
    !department ||
    !memoryStore.departmentRecords.some(
      (record) =>
        record.active &&
        normalizeStudentDepartment(record.name) ===
          normalizeStudentDepartment(department),
    )
  ) {
    res.status(409).json({
      error: "Select an active department before accessing student services.",
      departmentRequired: true,
    });
    return;
  }
  next();
};
router.use("/v1/me", requireActiveStudentDepartment);
router.use("/v1/checkin", requireActiveStudentDepartment);

const FACE_ENGINE_MODEL_VERSION =
  "opencv-yunet-2023mar+sface-2021dec";
const PAD_MODEL_VERSION = "anti-spoof-mn3-openvino-2022.1";
const MAX_CHECKIN_FRAME_BASE64_LENGTH = 1_500_000;

// Configurable biometric thresholds with Face-ID strict defaults (OpenCV SFace)
const FACE_MATCH_COSINE_THRESHOLD = Number.parseFloat(
  process.env.FACE_MATCH_COSINE_THRESHOLD ?? "0.45",
);
const FACE_MATCH_BORDERLINE_THRESHOLD = Number.parseFloat(
  process.env.FACE_MATCH_BORDERLINE_THRESHOLD ?? "0.36",
);
const FACE_MATCH_COSINE_THRESHOLD_MIN = Number.parseFloat(
  process.env.FACE_MATCH_COSINE_THRESHOLD_MIN ?? "0.0",
);
const FACE_MATCH_COSINE_THRESHOLD_MAX = Number.parseFloat(
  process.env.FACE_MATCH_COSINE_THRESHOLD_MAX ?? "1.0",
);
const FACE_DUPLICATE_COSINE_THRESHOLD = Number.parseFloat(
  process.env.FACE_DUPLICATE_COSINE_THRESHOLD ?? "0.50",
);
const GEOFENCE_ACCURACY_ALLOWANCE_M = 30;

function evaluateGeofenceProximity(params: {
  sessionLat: string | null;
  sessionLng: string | null;
  locationSkipped: boolean;
  radiusM: number;
  venue: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracyM?: number | null;
  mockLocation?: boolean;
  requireCoordinates: boolean;
}):
  | { ok: true; distanceM: number | null }
  | {
      ok: false;
      statusCode: 400 | 403;
      code: string;
      message: string;
      retryable: boolean;
    } {
  if (params.locationSkipped || !params.sessionLat) {
    return { ok: true, distanceM: null };
  }
  if (params.mockLocation) {
    return {
      ok: false,
      statusCode: 403,
      code: "MOCK_LOCATION_REJECTED",
      message:
        "Mock or spoofed GPS coordinates detected. Turn off location mocking and try again.",
      retryable: false,
    };
  }
  if (params.latitude == null || params.longitude == null) {
    if (!params.requireCoordinates) {
      return { ok: true, distanceM: null };
    }
    return {
      ok: false,
      statusCode: 400,
      code: "LOCATION_REQUIRED",
      message:
        "Location permission is required to verify you are inside the classroom geofence.",
      retryable: true,
    };
  }
  const lat1 = Number(params.sessionLat);
  const lng1 = Number(params.sessionLng ?? "0");
  const dLat = (params.latitude - lat1) * (Math.PI / 180);
  const dLng = (params.longitude - lng1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(params.latitude * (Math.PI / 180)) *
      Math.sin(dLng / 2) ** 2;
  const distanceM = Math.round(
    6371e3 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)),
  );
  const jitterForgivenessM = Math.min(
    Math.max(0, Math.round(params.accuracyM ?? 0)),
    GEOFENCE_ACCURACY_ALLOWANCE_M,
  );
  const effectiveDistanceM = Math.max(0, distanceM - jitterForgivenessM);
  if (effectiveDistanceM > params.radiusM) {
    const accLabel =
      params.accuracyM != null && params.accuracyM > 0
        ? ` (±${Math.round(params.accuracyM)}m GPS accuracy)`
        : "";
    return {
      ok: false,
      statusCode: 403,
      code: "GEOFENCE_OUTSIDE",
      message: `You are ${distanceM}m${accLabel} from ${params.venue} (allowed radius: ${params.radiusM}m). Move inside the classroom or step near a window and retry GPS.`,
      retryable: true,
    };
  }
  return { ok: true, distanceM };
}

// Anti-spoof sensitivity: 'strict', 'moderate', 'lenient'
const PAD_SENSITIVITY_MODE = (process.env.PAD_SENSITIVITY_MODE ?? "moderate") as
  | "strict"
  | "moderate"
  | "lenient";

// Thresholds for different sensitivity modes
const PAD_THRESHOLDS: Record<
  typeof PAD_SENSITIVITY_MODE,
  { realThreshold: number; uncertainThreshold: number }
> = {
  strict: { realThreshold: 0.7, uncertainThreshold: 0.4 },
  moderate: { realThreshold: 0.5, uncertainThreshold: 0.3 },
  lenient: { realThreshold: 0.3, uncertainThreshold: 0.2 },
};

const LEGACY_EVIDENCE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

async function hasActiveBiometricConsent(studentId: string): Promise<boolean> {
  const [consent] = await db
    .select({ id: studentConsentsTable.id })
    .from(studentConsentsTable)
    .where(
      and(
        eq(studentConsentsTable.studentId, studentId),
        eq(studentConsentsTable.policyVersion, BIOMETRIC_CONSENT_POLICY_VERSION),
        isNull(studentConsentsTable.revokedAt),
      ),
    )
    .limit(1);
  return Boolean(consent);
}

async function resolveLecturerNames(
  ownerUserIds: string[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const uniqueIds = Array.from(new Set(ownerUserIds.filter(Boolean)));
  const missingIds: string[] = [];

  for (const userId of uniqueIds) {
    const cached = memoryStore.getOrCreateProfile(userId).fullName.trim();
    if (cached) {
      map.set(userId, cached);
    } else {
      missingIds.push(userId);
    }
  }

  if (missingIds.length > 0) {
    try {
      const rows = await db
        .select({
          userId: lecturerAccountsTable.userId,
          fullName: lecturerAccountsTable.fullName,
        })
        .from(lecturerAccountsTable)
        .where(inArray(lecturerAccountsTable.userId, missingIds));
      for (const row of rows) {
        if (row.fullName.trim()) {
          map.set(row.userId, row.fullName.trim());
        }
      }
    } catch {
      // Fall back to empty string if offline/in-memory mode
    }
  }

  return map;
}

async function resolveCurrentAcademicPeriod(
  fallback?: Array<{ semester?: string | null; academicYear?: string | null }>,
): Promise<{ semester: string; academicYear: string }> {
  const todayIso = new Date().toISOString().slice(0, 10);
  try {
    const terms = await db
      .select({
        name: academicTermsTable.name,
        academicYear: academicTermsTable.academicYear,
        startsOn: academicTermsTable.startsOn,
        endsOn: academicTermsTable.endsOn,
      })
      .from(academicTermsTable)
      .orderBy(desc(academicTermsTable.startsOn));
    const active = terms.find(
      (term) => term.startsOn <= todayIso && term.endsOn >= todayIso,
    );
    const chosen = active ?? terms[0];
    if (chosen) {
      return {
        semester: chosen.name,
        academicYear: chosen.academicYear,
      };
    }
  } catch {
    // Fall back to memoryStore academic terms/config
  }

  const memActive = memoryStore.academicTerms.find(
    (term) => term.startsOn <= todayIso && term.endsOn >= todayIso,
  );
  if (memActive) {
    return {
      semester: memActive.name,
      academicYear: memActive.academicYear,
    };
  }

  const fromClass = fallback?.find(
    (item) => item.semester?.trim() || item.academicYear?.trim(),
  );
  return {
    semester:
      fromClass?.semester?.trim() ||
      memoryStore.academicConfig.semesters[0] ||
      "Semester 1",
    academicYear:
      fromClass?.academicYear?.trim() ||
      memoryStore.academicConfig.currentAcademicYear ||
      "",
  };
}

function decodePhotoBase64(value: string): Buffer | null {
  if (
    value.length > 7_000_000 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      value,
    )
  ) {
    return null;
  }
  const bytes = Buffer.from(value, "base64");
  return bytes.length > 0 && bytes.toString("base64") === value
    ? bytes
    : null;
}

function getPortraitContentType(bytes: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

function readFaceTemplate(encryptedTemplate: string, keyVersion: string, studentId: string): number[] {
  const decrypted = decryptBiometricPayload(
    encryptedTemplate,
    keyVersion,
    `student-template:${studentId}`,
  );
  const template: unknown = JSON.parse(decrypted.toString("utf8"));
  if (
    !Array.isArray(template) ||
    template.length !== 128 ||
    template.some((value) => typeof value !== "number" || !Number.isFinite(value))
  ) {
    throw new Error("Stored biometric template has an invalid shape.");
  }
  return template;
}

async function deleteExpiredCheckinEvidence(): Promise<number> {
  if (!hasDatabaseConnection()) return 0;
  const expired = await db
    .delete(studentCheckinEvidenceTable)
    .where(lte(studentCheckinEvidenceTable.expiresAt, new Date()))
    .returning({ id: studentCheckinEvidenceTable.id });
  return expired.length;
}

function scheduleCheckinEvidenceCleanup(): void {
  const cleanup = () => {
    void deleteExpiredCheckinEvidence()
      .then((deleted) => {
        if (deleted > 0) {
          logger.info(
            { deleted },
            "Deleted expired encrypted student check-in evidence",
          );
        }
      })
      .catch((error: unknown) => {
        logger.error(
          { err: error },
          "Failed to delete expired student check-in evidence",
        );
      });
  };
  const interval = setInterval(cleanup, 60 * 60 * 1000);
  interval.unref();
  cleanup();
}

scheduleCheckinEvidenceCleanup();

// Security Audit Logging for Fraud Pattern Monitoring
interface SecurityAuditEvent {
  eventType: "checkin_attempt" | "checkin_success" | "checkin_failure" | "suspicious_pattern";
  studentId: string;
  indexNumber: string;
  timestamp: Date;
  details: Record<string, unknown>;
}

const RECENT_CHECKIN_ATTEMPTS = new Map<string, number[]>();
const CHECKIN_ATTEMPT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const MAX_CHECKIN_ATTEMPTS_PER_WINDOW = 10;

function logSecurityAuditEvent(event: SecurityAuditEvent): void {
  const logLevel = event.eventType === "suspicious_pattern" ? "warn" : "info";
  logger[logLevel](
    {
      eventType: event.eventType,
      studentId: event.studentId,
      indexNumber: event.indexNumber,
      timestamp: event.timestamp.toISOString(),
      ...event.details,
    },
    `Security audit: ${event.eventType}`,
  );
}

function detectSuspiciousCheckinPattern(
  studentId: string,
  indexNumber: string,
): boolean {
  const now = Date.now();
  const attempts = RECENT_CHECKIN_ATTEMPTS.get(studentId) ?? [];
  const recentAttempts = attempts.filter(
    (timestamp) => now - timestamp < CHECKIN_ATTEMPT_WINDOW_MS,
  );

  if (recentAttempts.length >= MAX_CHECKIN_ATTEMPTS_PER_WINDOW) {
    logSecurityAuditEvent({
      eventType: "suspicious_pattern",
      studentId,
      indexNumber,
      timestamp: new Date(),
      details: {
        pattern: "rapid_checkin_attempts",
        attemptCount: recentAttempts.length,
        windowMs: CHECKIN_ATTEMPT_WINDOW_MS,
      },
    });
    return true;
  }

  recentAttempts.push(now);
  RECENT_CHECKIN_ATTEMPTS.set(studentId, recentAttempts);

  // Cleanup old entries periodically
  if (Math.random() < 0.1) {
    for (const [sid, timestamps] of RECENT_CHECKIN_ATTEMPTS.entries()) {
      const filtered = timestamps.filter(
        (t) => now - t < CHECKIN_ATTEMPT_WINDOW_MS,
      );
      if (filtered.length === 0) {
        RECENT_CHECKIN_ATTEMPTS.delete(sid);
      } else {
        RECENT_CHECKIN_ATTEMPTS.set(sid, filtered);
      }
    }
  }

  return false;
}
function getAuthenticatedStudent(req: Request, res: Response) {
  const student = req.student;
  if (!student) {
    res.status(401).json({ error: "Student sign-in required." });
    return null;
  }
  return student;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  );
}

function getActiveStudentDepartment(department: string): string | null {
  return (
    memoryStore.departmentRecords.find(
      (record) =>
        record.active &&
        normalizeStudentDepartment(record.name) ===
          normalizeStudentDepartment(department),
    )?.name ?? null
  );
}

function matchesStudentDepartmentSql(department: string) {
  return sql`btrim(regexp_replace(lower(${attendanceClassesTable.department}), '[[:space:]]+', ' ', 'g')) = ${normalizeStudentDepartment(department)}`;
}

async function synchronizeStudentRosterLinks(studentId: string): Promise<void> {
  if (!hasDatabaseConnection()) return;

  const [student] = await db
    .select({
      id: studentAccountsTable.id,
      indexNumber: studentAccountsTable.indexNumber,
      fullName: studentAccountsTable.fullName,
      email: studentAccountsTable.email,
      department: studentAccountsTable.department,
      phone: studentAccountsTable.phone,
    })
    .from(studentAccountsTable)
    .where(eq(studentAccountsTable.id, studentId))
    .limit(1);
  if (!student?.department || !getActiveStudentDepartment(student.department)) {
    return;
  }

  const rosterCandidates = await db
    .select({
      roster: attendanceRosterTable,
      department: attendanceClassesTable.department,
    })
    .from(attendanceRosterTable)
    .innerJoin(
      attendanceClassesTable,
      eq(attendanceRosterTable.classId, attendanceClassesTable.id),
    )
    .where(
      sql`upper(trim(${attendanceRosterTable.indexNumber})) = ${normalizeStudentIndexNumber(student.indexNumber)}`,
    );
  const rosterMatches = rosterCandidates
    .filter(
      ({ roster, department }) =>
        matchesStudentDepartment(student.department, department) &&
        matchesStudentRosterIdentity(student, roster),
    )
    .map(({ roster }) => roster);
  if (rosterMatches.length === 0) return;

  const [profile] = await db
    .select({ status: studentBiometricProfilesTable.status })
    .from(studentBiometricProfilesTable)
    .where(eq(studentBiometricProfilesTable.studentId, student.id))
    .limit(1);
  const faceEnrolled = profile?.status === "active";

  await db.transaction(async (tx) => {
    for (const rosterStudent of rosterMatches) {
      const [existingLink] = await tx
        .select({
          studentId: studentClassesTable.studentId,
          removedAt: studentClassesTable.removedAt,
        })
        .from(studentClassesTable)
        .where(eq(studentClassesTable.rosterStudentId, rosterStudent.id))
        .limit(1);

      if (existingLink) {
        if (
          existingLink.studentId === student.id &&
          existingLink.removedAt === null &&
          student.phone &&
          !rosterStudent.phone?.trim()
        ) {
          await tx
            .update(attendanceRosterTable)
            .set({ phone: student.phone })
            .where(eq(attendanceRosterTable.id, rosterStudent.id));
        }
        continue;
      }

      const [link] = await tx
        .insert(studentClassesTable)
        .values({
          studentId: student.id,
          classId: rosterStudent.classId,
          rosterStudentId: rosterStudent.id,
        })
        .onConflictDoNothing()
        .returning({ id: studentClassesTable.id });
      if (!link) continue;

      const emailMatches =
        rosterStudent.email.trim().toLowerCase() ===
        student.email.trim().toLowerCase();
      const photoReleaseBasis = emailMatches
        ? "auto"
        : faceEnrolled && rosterStudent.photoReleaseBasis === "approved"
          ? "approved"
          : faceEnrolled
            ? "pending"
            : "none";
      await tx
        .update(attendanceRosterTable)
        .set({
          linkStatus:
            photoReleaseBasis === "pending" ? "needs_approval" : "matched",
          faceEnrolled,
          photoReleaseBasis,
          portraitKey: null,
          ...(student.phone && !rosterStudent.phone?.trim()
            ? { phone: student.phone }
            : {}),
        })
        .where(eq(attendanceRosterTable.id, rosterStudent.id));
    }
  });
}

router.get("/v1/app/version", (_req, res): void => {
  res.json(getStudentAppReleaseInfo());
});

// ---------------------------------------------------------------------------
// S1: Student Login
// ---------------------------------------------------------------------------

const StudentLoginBody = z.object({
  indexNumber: z.string().trim().min(1).max(64).optional(),
  indexOrEmail: z.string().trim().min(1).max(254).optional(),
  password: z.string().min(1).max(128),
  rememberMe: z.boolean().default(true),
});

router.post("/v1/auth/student/login", async (req, res): Promise<void> => {
  const parsed = StudentLoginBody.safeParse(req.body);
  const rawIdentifier =
    parsed.success
      ? (parsed.data.indexNumber ?? parsed.data.indexOrEmail ?? "").trim()
      : "";
  if (!parsed.success || !rawIdentifier) {
    res.status(400).json({ error: "Please enter your student index number and password." });
    return;
  }

  if (rawIdentifier.includes("@")) {
    res.status(400).json({
      error: "Sign in with your student index number only. Email login is not allowed.",
    });
    return;
  }

  const normalizedIndex = normalizeStudentIndexNumber(rawIdentifier);
  const password = parsed.data.password;
  const [student] = await db
    .select()
    .from(studentAccountsTable)
    .where(eq(studentAccountsTable.indexNumber, normalizedIndex))
    .limit(1);

  if (!student || !verifyPassword(password, student.passwordHash)) {
    res.status(401).json({ error: "Invalid student index number or password." });
    return;
  }
  if (student.status !== "active") {
    res.status(403).json({ error: "Student account access is restricted. Contact student services." });
    return;
  }

  const [profile] = await db
    .select({ status: studentBiometricProfilesTable.status })
    .from(studentBiometricProfilesTable)
    .where(eq(studentBiometricProfilesTable.studentId, student.id))
    .limit(1);
  const [device] = await db
    .select({ deviceId: studentDevicesTable.deviceId })
    .from(studentDevicesTable)
    .where(
      and(
        eq(studentDevicesTable.studentId, student.id),
        isNull(studentDevicesTable.revokedAt),
      ),
    )
    .orderBy(desc(studentDevicesTable.boundAt))
    .limit(1);

  const token = await issueStudentSessionToken(
    student.id,
    parsed.data.rememberMe ? 30 * 24 * 60 * 60 * 1_000 : 8 * 60 * 60 * 1_000,
  );
  const activeDepartment = student.department
    ? getActiveStudentDepartment(student.department)
    : null;

  memoryStore.addSystemLog({
    level: "auth",
    category: "security",
    message: `Student signed in: ${student.fullName} (${student.indexNumber})`,
    details: { indexNumber: student.indexNumber, email: student.email, ip: req.ip },
  });

  res.json({
    token,
    user: {
      id: student.id,
      indexNumber: student.indexNumber,
      fullName: student.fullName,
      email: student.email,
      department: student.department,
      departmentActive: activeDepartment !== null,
      phone: student.phone,
      faceEnrolled: profile?.status === "active",
      consentActive: await hasActiveBiometricConsent(student.id),
      boundDeviceId: device?.deviceId ?? null,
    },
  });
});

router.post("/v1/auth/student/logout", requireStudent, async (req, res): Promise<void> => {
  const token = extractBearerToken(req);
  if (token) await revokeStudentSessionToken(token);
  res.json({ ok: true });
});

const StudentPasswordResetStartBody = z.object({
  indexOrEmail: z.string().trim().min(1).max(254),
});

router.post("/v1/auth/student/password-reset/start", async (req, res): Promise<void> => {
  const parsed = StudentPasswordResetStartBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter your student index number or university email." });
    return;
  }
  if (!isStudentEmailDeliveryConfigured()) {
    res.status(503).json({ error: "Password reset email delivery is unavailable. Try again later." });
    return;
  }

  const now = Date.now();
  pruneStudentPasswordResetState(now);
  const requests = studentPasswordResetRequests.get(req.ip) ?? [];
  if (requests.length >= PASSWORD_RESET_LIMIT) {
    res.status(429).json({ error: "Too many reset requests. Try again later." });
    return;
  }
  studentPasswordResetRequests.set(req.ip, [...requests, now]);

  const identifier = parsed.data.indexOrEmail.trim().toLowerCase();
  const [student] = await db
    .select({
      id: studentAccountsTable.id,
      indexNumber: studentAccountsTable.indexNumber,
      fullName: studentAccountsTable.fullName,
      email: studentAccountsTable.email,
    })
    .from(studentAccountsTable)
    .where(
      or(
        eq(studentAccountsTable.indexNumber, identifier.toUpperCase()),
        eq(studentAccountsTable.email, identifier),
      ),
    )
    .limit(1);

  const challengeId = randomUUID();
  if (student) {
    const code = String(randomInt(100000, 1000000));
    for (const [id, pending] of pendingStudentPasswordResets) {
      if (pending.studentId === student.id) pendingStudentPasswordResets.delete(id);
    }
    pendingStudentPasswordResets.set(challengeId, {
      studentId: student.id,
      indexNumber: student.indexNumber,
      email: student.email,
      codeHash: hashStudentVerificationCode(
        student.indexNumber,
        student.email,
        code,
      ),
      expiresAt: now + PASSWORD_RESET_TTL_MS,
      attempts: 0,
    });
    try {
      await sendStudentPasswordResetEmail({
        email: student.email,
        fullName: student.fullName,
        code,
      });
    } catch (error) {
      pendingStudentPasswordResets.delete(challengeId);
      logger.error({ err: error }, "Failed to send student password reset email");
      res.status(502).json({ error: "Could not send the reset email. Please try again." });
      return;
    }
  }

  res.json({
    challengeId,
    message: "If a matching account exists, password reset instructions have been sent.",
  });
});

const StudentPasswordResetCompleteBody = z.object({
  challengeId: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/),
  newPassword: z.string().min(6).max(128),
});

router.post("/v1/auth/student/password-reset/complete", async (req, res): Promise<void> => {
  const parsed = StudentPasswordResetCompleteBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid password reset details." });
    return;
  }

  const now = Date.now();
  pruneStudentPasswordResetState(now);
  const pending = pendingStudentPasswordResets.get(parsed.data.challengeId);
  if (!pending || pending.attempts >= PASSWORD_RESET_MAX_ATTEMPTS) {
    res.status(400).json({ error: "Reset code expired or invalid. Request a new code." });
    return;
  }
  if (
    !verifyStudentVerificationCode(
      pending.indexNumber,
      pending.email,
      parsed.data.code,
      pending.codeHash,
    )
  ) {
    pending.attempts += 1;
    if (pending.attempts >= PASSWORD_RESET_MAX_ATTEMPTS) {
      pendingStudentPasswordResets.delete(parsed.data.challengeId);
    }
    res.status(400).json({ error: "Reset code expired or invalid. Request a new code." });
    return;
  }

  await db
    .update(studentAccountsTable)
    .set({ passwordHash: hashPassword(parsed.data.newPassword) })
    .where(eq(studentAccountsTable.id, pending.studentId));
  await db
    .delete(studentSessionsTable)
    .where(eq(studentSessionsTable.studentId, pending.studentId));
  pendingStudentPasswordResets.delete(parsed.data.challengeId);
  res.json({ ok: true, message: "Password updated. Sign in with your new password." });
});

// ---------------------------------------------------------------------------
// S2: Student Registration Start & Verify (PDF §6 API Design)
// ---------------------------------------------------------------------------

const StudentRegisterStartBody = z.object({
  fullName: z.string().trim().min(2).max(120),
  indexNumber: z.string().trim().min(3).max(32),
  email: z.string().trim().email().max(254),
  department: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(25).optional(),
});

router.get("/v1/auth/student/departments", (_req, res): void => {
  const departments = memoryStore.departmentRecords
    .filter((department) => department.active)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((department) => department.name);
  res.json({ items: departments });
});

router.post("/v1/auth/student/register/start", async (req, res): Promise<void> => {
  const parsed = StudentRegisterStartBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid registration details." });
    return;
  }

  const normIndex = parsed.data.indexNumber.trim().toUpperCase();
  const normEmail = parsed.data.email.trim().toLowerCase();
  const fullName = parsed.data.fullName.trim().replace(/\s+/g, " ");
  const phone = parsed.data.phone?.replace(/[\s().-]/g, "") ?? null;
  if (phone && !/^\+?\d{7,15}$/.test(phone)) {
    res.status(400).json({ error: "Enter a valid phone number with 7 to 15 digits." });
    return;
  }
  const department = getActiveStudentDepartment(parsed.data.department);
  if (!department) {
    res.status(400).json({ error: "Select an active department from the list." });
    return;
  }

  const emailConfigured = isStudentEmailDeliveryConfigured();
  if (
    (!emailConfigured && process.env.NODE_ENV !== "development") ||
    (hasStudentEmailDeliverySettings() && !emailConfigured)
  ) {
    res.status(503).json({ error: "Student email verification is not configured." });
    return;
  }

  const [existingAccount] = await db
    .select({ id: studentAccountsTable.id })
    .from(studentAccountsTable)
    .where(
      or(
        eq(studentAccountsTable.indexNumber, normIndex),
        eq(studentAccountsTable.email, normEmail),
      ),
    )
    .limit(1);
  if (existingAccount) {
    res.status(409).json({
      error: `Index number ${normIndex} is already registered on this campus.`,
      indexNumberTaken: true,
      indexNumber: normIndex,
    });
    return;
  }

  const oneHourAgo = new Date(Date.now() - 60 * 60_000);
  const [recentRequests] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(studentEmailVerificationsTable)
    .where(
      and(
        eq(studentEmailVerificationsTable.indexNumber, normIndex),
        eq(studentEmailVerificationsTable.email, normEmail),
        gt(studentEmailVerificationsTable.createdAt, oneHourAgo),
      ),
    );
  if ((recentRequests?.count ?? 0) >= 3) {
    res.status(429).json({ error: "Too many verification requests. Try again later." });
    return;
  }

  const otp = String(randomInt(100000, 999999));
  const createdAt = new Date();
  await db
    .update(studentEmailVerificationsTable)
    .set({ consumedAt: createdAt })
    .where(
      and(
        eq(studentEmailVerificationsTable.indexNumber, normIndex),
        isNull(studentEmailVerificationsTable.consumedAt),
      ),
    );
  const [verification] = await db
    .insert(studentEmailVerificationsTable)
    .values({
      indexNumber: normIndex,
      fullName,
      email: normEmail,
      department,
      phone,
      codeHash: hashStudentVerificationCode(normIndex, normEmail, otp),
      expiresAt: new Date(createdAt.getTime() + 10 * 60_000),
      createdAt,
    })
    .returning({ id: studentEmailVerificationsTable.id });
  if (!verification) {
    throw new Error("Student verification code could not be saved.");
  }

  if (emailConfigured) {
    try {
      await sendStudentVerificationEmail({ email: normEmail, fullName, code: otp });
    } catch (error) {
      await db
        .update(studentEmailVerificationsTable)
        .set({ consumedAt: new Date() })
        .where(eq(studentEmailVerificationsTable.id, verification.id));
      logger.error({ err: error }, "Failed to send student verification email");
      res.status(502).json({ error: "Could not send the verification email. Please try again." });
      return;
    }

    res.json({
      ok: true,
      message: "Verification code sent to your university email address.",
    });
    return;
  }

  memoryStore.addSystemLog({
    level: "auth",
    category: "security",
    message: `Student development verification preview created for ${normIndex}`,
    details: { indexNumber: normIndex, email: normEmail },
  });

  res.json({
    ok: true,
    message: "Development verification code created. Email delivery is not enabled.",
    previewOtp: otp,
  });
});

const StudentRegisterVerifyBody = z.object({
  indexNumber: z.string().trim().min(3).max(32),
  email: z.string().trim().email().max(254),
  code: z.string().trim().regex(/^\d{6}$/),
  password: z.string().min(6).max(128),
  consentGiven: z.boolean(),
  deviceId: z.string().trim().min(1).max(200).optional().default("device_android_default"),
  deviceModel: z.string().trim().min(1).max(200).optional().default("Android Mobile Phone"),
});

router.post("/v1/auth/student/register/verify", async (req, res, next): Promise<void> => {
  const parsed = StudentRegisterVerifyBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid verification request." });
    return;
  }

  if (!parsed.data.consentGiven) {
    res.status(400).json({ error: "You must accept the biometric consent notice to complete registration." });
    return;
  }

  const normIndex = parsed.data.indexNumber.trim().toUpperCase();
  const normEmail = parsed.data.email.trim().toLowerCase();
  const now = new Date();
  const [verification] = await db
    .select()
    .from(studentEmailVerificationsTable)
    .where(
      and(
        eq(studentEmailVerificationsTable.indexNumber, normIndex),
        eq(studentEmailVerificationsTable.email, normEmail),
        isNull(studentEmailVerificationsTable.consumedAt),
        gt(studentEmailVerificationsTable.expiresAt, now),
        sql`${studentEmailVerificationsTable.attempts} < 5`,
      ),
    )
    .orderBy(desc(studentEmailVerificationsTable.createdAt))
    .limit(1);
  if (!verification) {
    res.status(400).json({ error: "Verification code expired. Request a new code." });
    return;
  }

  if (
    !verifyStudentVerificationCode(
      normIndex,
      normEmail,
      parsed.data.code.trim(),
      verification.codeHash,
    )
  ) {
    await db
      .update(studentEmailVerificationsTable)
      .set({ attempts: sql`${studentEmailVerificationsTable.attempts} + 1` })
      .where(
        and(
          eq(studentEmailVerificationsTable.id, verification.id),
          sql`${studentEmailVerificationsTable.attempts} < 5`,
        ),
      );
    res.status(400).json({ error: "Invalid 6-digit verification code." });
    return;
  }
  const department = verification.department
    ? getActiveStudentDepartment(verification.department)
    : null;
  if (!department) {
    res.status(409).json({
      error: "The selected department is no longer active. Restart registration and choose an active department.",
    });
    return;
  }

  try {
    const account = await db.transaction(async (tx) => {
      const consumed = await tx
        .update(studentEmailVerificationsTable)
        .set({ consumedAt: now })
        .where(
          and(
            eq(studentEmailVerificationsTable.id, verification.id),
            isNull(studentEmailVerificationsTable.consumedAt),
            gt(studentEmailVerificationsTable.expiresAt, now),
            sql`${studentEmailVerificationsTable.attempts} < 5`,
          ),
        )
        .returning({ id: studentEmailVerificationsTable.id });
      if (consumed.length === 0) {
        return null;
      }

      const [createdAccount] = await tx
        .insert(studentAccountsTable)
        .values({
          indexNumber: normIndex,
          fullName: verification.fullName,
          email: normEmail,
          department,
          phone: verification.phone,
          passwordHash: hashPassword(parsed.data.password),
          emailVerifiedAt: now,
        })
        .returning();
      if (!createdAccount) {
        throw new Error("Student account creation returned no account.");
      }

      await tx.insert(studentConsentsTable).values({
        studentId: createdAccount.id,
        policyVersion: BIOMETRIC_CONSENT_POLICY_VERSION,
        consentedAt: now,
      });
      await tx.insert(studentDevicesTable).values({
        studentId: createdAccount.id,
        deviceId: parsed.data.deviceId,
        deviceModel: parsed.data.deviceModel,
      });
      return createdAccount;
    });

    if (!account) {
      res.status(400).json({ error: "Verification code expired or already used. Request a new code." });
      return;
    }

    const token = await issueStudentSessionToken(
      account.id,
      30 * 24 * 60 * 60 * 1_000,
    );
    memoryStore.addSystemLog({
      level: "auth",
      category: "security",
      message: `Student account registered: ${account.indexNumber}`,
      details: { indexNumber: account.indexNumber, email: account.email },
    });

    res.json({
      token,
      user: {
        id: account.id,
        indexNumber: account.indexNumber,
        fullName: account.fullName,
        email: account.email,
        department: account.department,
        departmentActive: true,
        phone: account.phone,
        faceEnrolled: false,
        consentActive: true,
        boundDeviceId: parsed.data.deviceId,
      },
      deviceBound: false,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({ error: "An account already exists for this student or email." });
      return;
    }
    next(error);
  }
});

const StudentPhoneBody = z.object({
  phone: z.string().trim().min(7).max(25),
});

router.put("/v1/me/department", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;

  const parsed = z
    .object({ department: z.string().trim().min(2).max(120) })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Select an active department from the list." });
    return;
  }
  const department = getActiveStudentDepartment(parsed.data.department);
  if (!department) {
    res.status(400).json({ error: "Select an active department from the list." });
    return;
  }
  if (
    currentStudent.department &&
    getActiveStudentDepartment(currentStudent.department)
  ) {
    res.status(409).json({
      error: "Your department is already set. Contact student services to change it.",
    });
    return;
  }

  const departmentUpdated = await db.transaction(async (tx) => {
    const [updatedStudent] = await tx
      .update(studentAccountsTable)
      .set({ department, updatedAt: new Date() })
      .where(eq(studentAccountsTable.id, currentStudent.id))
      .returning({ id: studentAccountsTable.id });
    if (!updatedStudent) return false;

    const linkedOutsideDepartment = await tx
      .select({ id: studentClassesTable.id })
      .from(studentClassesTable)
      .innerJoin(
        attendanceClassesTable,
        eq(studentClassesTable.classId, attendanceClassesTable.id),
      )
      .where(
        and(
          eq(studentClassesTable.studentId, currentStudent.id),
          isNull(studentClassesTable.removedAt),
          sql`coalesce(btrim(regexp_replace(lower(${attendanceClassesTable.department}), '[[:space:]]+', ' ', 'g')), '') <> ${normalizeStudentDepartment(department)}`,
        ),
      );
    if (linkedOutsideDepartment.length > 0) {
      await tx
        .update(studentClassesTable)
        .set({ removedAt: new Date() })
        .where(
          inArray(
            studentClassesTable.id,
            linkedOutsideDepartment.map((link) => link.id),
          ),
        );
    }

    return true;
  });
  if (!departmentUpdated) {
    res.status(404).json({ error: "Student account not found." });
    return;
  }

  await synchronizeStudentRosterLinks(currentStudent.id);
  res.json({ ok: true, department });
});

router.put("/v1/me/phone", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;

  const parsed = StudentPhoneBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid phone number with 7 to 15 digits." });
    return;
  }
  const phone = parsed.data.phone.replace(/[\s().-]/g, "");
  if (!/^\+?\d{7,15}$/.test(phone)) {
    res.status(400).json({ error: "Enter a valid phone number with 7 to 15 digits." });
    return;
  }

  const [updatedStudent] = await db
    .update(studentAccountsTable)
    .set({ phone, updatedAt: new Date() })
    .where(eq(studentAccountsTable.id, currentStudent.id))
    .returning({ id: studentAccountsTable.id });
  if (!updatedStudent) {
    res.status(404).json({ error: "Student account not found." });
    return;
  }

  res.json({ ok: true, phone });
});

// ---------------------------------------------------------------------------
// S3: Register Face Portrait (PDF §6 API Design)
// ---------------------------------------------------------------------------

const FaceRegisterBody = z.object({
  photo_base64: z.string().min(1).max(7_000_000),
});

router.post("/v1/me/biometric/consent", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;
  const parsed = z
    .object({ consentGiven: z.literal(true) })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Explicit biometric consent is required.",
    });
    return;
  }

  const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .insert(studentConsentsTable)
        .values({
          studentId: currentStudent.id,
          policyVersion: BIOMETRIC_CONSENT_POLICY_VERSION,
          consentedAt: now,
          revokedAt: null,
        })
        .onConflictDoUpdate({
          target: [
            studentConsentsTable.studentId,
            studentConsentsTable.policyVersion,
          ],
          set: { consentedAt: now, revokedAt: null },
        });
      await tx
        .delete(studentBiometricProfilesTable)
        .where(eq(studentBiometricProfilesTable.studentId, currentStudent.id));
      const rosterLinks = await tx
        .select({ rosterStudentId: studentClassesTable.rosterStudentId })
        .from(studentClassesTable)
        .innerJoin(
          attendanceClassesTable,
          eq(studentClassesTable.classId, attendanceClassesTable.id),
        )
        .where(
          and(
            eq(studentClassesTable.studentId, currentStudent.id),
            isNull(studentClassesTable.removedAt),
            matchesStudentDepartmentSql(currentStudent.department!),
          ),
        );
      if (rosterLinks.length > 0) {
        await tx
          .update(attendanceRosterTable)
          .set({ faceEnrolled: false, portraitKey: null })
          .where(
            inArray(
              attendanceRosterTable.id,
              rosterLinks.map((link) => link.rosterStudentId),
            ),
          );
      }
    });
  res.json({
    ok: true,
    requiresNewFaceEnrollment: true,
    message: "Consent recorded. Submit a new face capture to enroll again.",
  });
});

router.get("/v1/me/biometric/status", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;
  const [profile] = await db
    .select({ status: studentBiometricProfilesTable.status })
    .from(studentBiometricProfilesTable)
    .where(eq(studentBiometricProfilesTable.studentId, currentStudent.id))
    .limit(1);
  res.json({
    consentActive: await hasActiveBiometricConsent(currentStudent.id),
    faceEnrolled: profile?.status === "active",
  });
});

router.post(
  "/v1/me/biometric/consent/revoke",
  async (req, res): Promise<void> => {
    const currentStudent = getAuthenticatedStudent(req, res);
    if (!currentStudent) return;
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(studentConsentsTable)
        .set({ revokedAt: now })
        .where(
          and(
            eq(studentConsentsTable.studentId, currentStudent.id),
            isNull(studentConsentsTable.revokedAt),
          ),
        );
      await tx
        .delete(studentBiometricProfilesTable)
        .where(eq(studentBiometricProfilesTable.studentId, currentStudent.id));
      await tx
        .delete(studentCheckinEvidenceTable)
        .where(eq(studentCheckinEvidenceTable.studentId, currentStudent.id));
      const rosterLinks = await tx
        .select({ rosterStudentId: studentClassesTable.rosterStudentId })
        .from(studentClassesTable)
        .innerJoin(
          attendanceClassesTable,
          eq(studentClassesTable.classId, attendanceClassesTable.id),
        )
        .where(
          and(
            eq(studentClassesTable.studentId, currentStudent.id),
            matchesStudentDepartmentSql(currentStudent.department!),
          ),
        );
      if (rosterLinks.length > 0) {
        await tx
          .update(attendanceRosterTable)
          .set({ faceEnrolled: false, portraitKey: null })
          .where(
            inArray(
              attendanceRosterTable.id,
              rosterLinks.map((link) => link.rosterStudentId),
            ),
          );
      }
    });
    memoryStore.addSystemLog({
      level: "info",
      category: "biometrics",
      message: "Student biometric consent revoked and stored data deleted",
      details: { studentId: currentStudent.id },
    });
    res.json({
      ok: true,
      revokedAt: now.toISOString(),
      message:
        "Biometric consent was revoked. Your face template and retained check-in images were deleted.",
    });
  },
);

router.post(
  "/v1/me/face/register",
  async (req, res): Promise<void> => {
    const currentStudent = getAuthenticatedStudent(req, res);
    if (!currentStudent) return;

    const parsed = FaceRegisterBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid face register payload.",
      });
      return;
    }

    if (!(await hasActiveBiometricConsent(currentStudent.id))) {
      res.status(403).json({
        error: "Record biometric consent before enrolling a face template.",
      });
      return;
    }

    const portraitBytes = decodePhotoBase64(parsed.data.photo_base64);
    if (!portraitBytes) {
      res.status(400).json({ error: "The captured image is not valid base64." });
      return;
    }
    const portraitContentType = getPortraitContentType(portraitBytes);
    if (!portraitContentType) {
      res.status(400).json({
        error: "The captured portrait must be a JPEG, PNG, or WebP image.",
      });
      return;
    }

    let faceResult;
    try {
      faceResult = await runStudentFaceEngine({
        action: "embed",
        image: parsed.data.photo_base64,
      });
    } catch (error) {
      if (!(error instanceof BiometricEngineUnavailableError)) throw error;
      logger.error({ err: error }, "Student face enrollment engine unavailable");
      res.status(503).json({
        error:
          "Self-hosted face matching is unavailable. No biometric data was saved.",
      });
      return;
    }
    if ("error" in faceResult) {
      const messages = {
        INVALID_IMAGE: "The captured image could not be decoded.",
        NO_FACE: "No face was detected. Retake the capture in good lighting.",
        MULTIPLE_FACES: "Only one face may be visible during enrollment.",
        FEATURE_EXTRACTION_FAILED:
          "A usable face template could not be created.",
        INVALID_TEMPLATE: "The face template could not be validated.",
      } as const;
      res.status(422).json({ error: messages[faceResult.error] });
      return;
    }
    if (!("embedding" in faceResult)) {
      throw new Error("Face enrollment returned no face embedding.");
    }

    const otherActiveProfiles = await db
      .select({
        studentId: studentBiometricProfilesTable.studentId,
        encryptedTemplate: studentBiometricProfilesTable.encryptedTemplate,
        encryptionKeyVersion:
          studentBiometricProfilesTable.encryptionKeyVersion,
      })
      .from(studentBiometricProfilesTable)
      .where(
        and(
          ne(studentBiometricProfilesTable.studentId, currentStudent.id),
          eq(studentBiometricProfilesTable.status, "active"),
        ),
      );
    const decryptedCandidates: Array<{
      studentId: string;
      embedding: number[];
    }> = [];
    for (const row of otherActiveProfiles) {
      if (!row.encryptedTemplate || !row.encryptionKeyVersion) continue;
      try {
        decryptedCandidates.push({
          studentId: row.studentId,
          embedding: readFaceTemplate(
            row.encryptedTemplate,
            row.encryptionKeyVersion,
            row.studentId,
          ),
        });
      } catch {
        // Ignore legacy/undecryptable templates when scanning active enrollments.
      }
    }
    const duplicateMatch = findDuplicateFaceMatch({
      candidateEmbedding: faceResult.embedding,
      excludeStudentId: currentStudent.id,
      existingTemplates: decryptedCandidates,
      threshold: FACE_DUPLICATE_COSINE_THRESHOLD,
    });
    if (duplicateMatch) {
      logSecurityAuditEvent({
        eventType: "suspicious_pattern",
        studentId: currentStudent.id,
        indexNumber: currentStudent.indexNumber,
        timestamp: new Date(),
        details: {
          reason: "duplicate_face_registration_blocked",
          conflictingStudentId: duplicateMatch.studentId,
          cosineSimilarity: duplicateMatch.similarity,
          threshold: FACE_DUPLICATE_COSINE_THRESHOLD,
          ip: req.ip,
        },
      });
      res.status(409).json({
        code: "DUPLICATE_FACE_DETECTED",
        error:
          "This face is already enrolled under another student account. Each student may register only one account.",
      });
      return;
    }

    let encryptedPortrait;
    let encryptedTemplate;
    try {
      assertBiometricEncryptionConfigured();
      encryptedPortrait = encryptBiometricPayload(
        portraitBytes,
        `student-portrait:${currentStudent.id}`,
      );
      encryptedTemplate = encryptBiometricPayload(
        Buffer.from(JSON.stringify(faceResult.embedding), "utf8"),
        `student-template:${currentStudent.id}`,
      );
    } catch (error) {
      if (!(error instanceof BiometricEncryptionConfigurationError)) throw error;
      logger.error(
        { err: error },
        "Student biometric encryption is not configured",
      );
      res.status(503).json({
        error:
          "Biometric encryption is not configured. No biometric data was saved.",
      });
      return;
    }

    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .insert(studentBiometricProfilesTable)
        .values({
          studentId: currentStudent.id,
          portraitObjectKey: null,
          encryptedPortrait: encryptedPortrait.ciphertext,
          portraitEncryptionKeyVersion: encryptedPortrait.keyVersion,
          portraitContentType,
          encryptedTemplate: encryptedTemplate.ciphertext,
          encryptionKeyVersion: encryptedTemplate.keyVersion,
          modelVersion: FACE_ENGINE_MODEL_VERSION,
          status: "active",
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: studentBiometricProfilesTable.studentId,
          set: {
            portraitObjectKey: null,
            encryptedPortrait: encryptedPortrait.ciphertext,
            portraitEncryptionKeyVersion: encryptedPortrait.keyVersion,
            portraitContentType,
            encryptedTemplate: encryptedTemplate.ciphertext,
            encryptionKeyVersion: encryptedTemplate.keyVersion,
            modelVersion: FACE_ENGINE_MODEL_VERSION,
            status: "active",
            updatedAt: now,
          },
        });

      const rosterLinks = await tx
        .select({
          rosterStudentId: attendanceRosterTable.id,
          email: attendanceRosterTable.email,
          photoReleaseBasis: attendanceRosterTable.photoReleaseBasis,
        })
        .from(studentClassesTable)
        .innerJoin(
          attendanceRosterTable,
          eq(studentClassesTable.rosterStudentId, attendanceRosterTable.id),
        )
        .innerJoin(
          attendanceClassesTable,
          eq(studentClassesTable.classId, attendanceClassesTable.id),
        )
        .where(
          and(
            eq(studentClassesTable.studentId, currentStudent.id),
            isNull(studentClassesTable.removedAt),
            matchesStudentDepartmentSql(currentStudent.department!),
          ),
        );
      for (const rosterLink of rosterLinks) {
        const emailMatches =
          rosterLink.email.trim().toLowerCase() ===
          currentStudent.email.trim().toLowerCase();
        const photoReleaseBasis = emailMatches
          ? "auto"
          : rosterLink.photoReleaseBasis === "approved"
            ? "approved"
            : "pending";
        await tx
          .update(attendanceRosterTable)
          .set({
            faceEnrolled: true,
            portraitKey: null,
            photoReleaseBasis,
            linkStatus:
              photoReleaseBasis === "pending" ? "needs_approval" : "matched",
          })
          .where(eq(attendanceRosterTable.id, rosterLink.rosterStudentId));
      }
    });

    memoryStore.addSystemLog({
      level: "auth",
      category: "biometrics",
      message: "Encrypted student face template and portrait enrolled",
      details: {
        studentId: currentStudent.id,
        modelVersion: FACE_ENGINE_MODEL_VERSION,
      },
    });
    res.json({
      ok: true,
      faceEnrolled: true,
      message:
        "Your encrypted face template and portrait were saved. Your linked class lecturers can view the portrait while your biometric consent remains active. Check-ins still require lecturer review until server-side liveness is validated.",
    });
  },
);

// ---------------------------------------------------------------------------
// S12: Index Number Taken / "This Index Number Is Mine" Claim
// ---------------------------------------------------------------------------

const StudentClaimBody = z.object({
  indexNumber: z.string().trim().min(3).max(32),
  email: z.string().trim().email().max(254),
  fullName: z.string().trim().min(2).max(120),
  reason: z.string().trim().min(3).max(500),
});

router.post("/v1/auth/student/claim", (req, res): void => {
  const parsed = StudentClaimBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid claim details." });
    return;
  }

  const normIndex = parsed.data.indexNumber.trim().toUpperCase();
  const disputeId = `disp_${randomUUID().slice(0, 8)}`;
  const classMatch = memoryStore.classes[0];

  memoryStore.disputes.unshift({
    id: disputeId,
    caseType: "student_claim",
    classId: classMatch?.id ?? "11111111-1111-4111-8111-111111111101",
    courseCode: classMatch?.courseCode ?? "CS 305",
    department: classMatch?.department ?? "Computer Science",
    studentIndex: normIndex,
    studentName: parsed.data.fullName.trim(),
    claimReason: parsed.data.reason.trim() || `Student claim: Index ${normIndex} reported by ${parsed.data.email.trim()}`,
    status: "open",
    registrationPhotoKey: "yaw-portrait",
    checkinPhotoKey: "kwame-checkin-wide",
    photoViewsCount: 0,
    accountLocked: true,
    createdAt: new Date(),
  });

  memoryStore.addSystemLog({
    level: "warn",
    category: "dispute",
    message: `Identity dispute opened: student claimed registered index ${normIndex}`,
    details: { indexNumber: normIndex, email: parsed.data.email },
  });

  res.json({
    disputeId,
    status: "open",
    accountLocked: true,
    message: "Identity dispute opened. The administrator will resolve your claim in person with your Student ID card.",
  });
});

// ---------------------------------------------------------------------------
// S4: Student Classes & Enrolments (PDF §6.2)
// ---------------------------------------------------------------------------

router.get("/v1/me/announcements", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;

  const enrolments = await db
    .select({ classId: studentClassesTable.classId })
    .from(studentClassesTable)
    .innerJoin(
      attendanceClassesTable,
      eq(studentClassesTable.classId, attendanceClassesTable.id),
    )
    .where(
      and(
        eq(studentClassesTable.studentId, currentStudent.id),
        isNull(studentClassesTable.removedAt),
        eq(attendanceClassesTable.archived, false),
        matchesStudentDepartmentSql(currentStudent.department!),
      ),
    );
  const classIds = enrolments.map((row) => row.classId);

  const courseRows =
    classIds.length > 0
      ? await db
          .select({
            id: courseAnnouncementsTable.id,
            classId: courseAnnouncementsTable.classId,
            sessionId: courseAnnouncementsTable.sessionId,
            lecturerUserId: courseAnnouncementsTable.lecturerUserId,
            category: courseAnnouncementsTable.category,
            title: courseAnnouncementsTable.title,
            message: courseAnnouncementsTable.message,
            sendEmail: courseAnnouncementsTable.sendEmail,
            emailStatus: courseAnnouncementsTable.emailStatus,
            createdAt: courseAnnouncementsTable.createdAt,
            courseCode: attendanceClassesTable.courseCode,
            courseTitle: attendanceClassesTable.courseTitle,
            sessionTopic: attendanceSessionsTable.topic,
            sessionStatus: attendanceSessionsTable.status,
            sessionVenue: attendanceSessionsTable.venue,
            sessionStartsAt: attendanceSessionsTable.startsAt,
          })
          .from(courseAnnouncementsTable)
          .innerJoin(
            attendanceClassesTable,
            eq(courseAnnouncementsTable.classId, attendanceClassesTable.id),
          )
          .leftJoin(
            attendanceSessionsTable,
            eq(courseAnnouncementsTable.sessionId, attendanceSessionsTable.id),
          )
          .where(inArray(courseAnnouncementsTable.classId, classIds))
          .orderBy(desc(courseAnnouncementsTable.createdAt))
      : [];

  const lecturerNames = await resolveLecturerNames(
    courseRows.map((row) => row.lecturerUserId),
  );

  const courseItems = courseRows.map((row) => ({
    id: row.id,
    title: row.title,
    message: row.message,
    sentAt: row.createdAt.toISOString(),
    category: row.category,
    classId: row.classId,
    courseCode: row.courseCode,
    courseTitle: row.courseTitle,
    lecturerName: lecturerNames.get(row.lecturerUserId) ?? "",
    sessionId: row.sessionId,
    sessionTopic: row.sessionTopic ?? null,
    sessionStatus: row.sessionStatus ?? null,
    sessionVenue: row.sessionVenue ?? null,
    sessionStartsAt: row.sessionStartsAt?.toISOString() ?? null,
    sendEmail: row.sendEmail,
    emailStatus: row.emailStatus,
  }));

  const globalItems = memoryStore.announcements
    .filter((announcement) => announcement.audience === "all_students")
    .map((announcement) => ({
      id: announcement.id,
      title: announcement.title,
      message: announcement.message,
      sentAt: announcement.sentAt.toISOString(),
      category: "general",
      classId: null,
      courseCode: null,
      courseTitle: null,
      lecturerName: null,
      sessionId: null,
      sessionTopic: null,
      sessionStatus: null,
      sessionVenue: null,
      sessionStartsAt: null,
      sendEmail: false,
      emailStatus: "not_sent",
    }));

  const merged = [...courseItems, ...globalItems].sort(
    (a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime(),
  );

  res.json(merged);
});

const StudentPushTokenBody = z.object({
  token: z.string().trim().min(20).max(4096),
  platform: z.enum(["android", "ios"]),
});

router.put("/v1/me/push-token", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;

  const parsed = StudentPushTokenBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide a valid Firebase device token." });
    return;
  }

  const [existing] = await db
    .select({ id: studentPushTokensTable.id, studentId: studentPushTokensTable.studentId })
    .from(studentPushTokensTable)
    .where(eq(studentPushTokensTable.token, parsed.data.token))
    .limit(1);
  if (existing && existing.studentId !== currentStudent.id) {
    res.status(409).json({ error: "This device token is already registered to another account." });
    return;
  }

  if (existing) {
    await db
      .update(studentPushTokensTable)
      .set({ platform: parsed.data.platform, updatedAt: new Date() })
      .where(eq(studentPushTokensTable.id, existing.id));
  } else {
    try {
      await db.insert(studentPushTokensTable).values({
        studentId: currentStudent.id,
        token: parsed.data.token,
        platform: parsed.data.platform,
      });
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        res.status(409).json({ error: "This device token is already registered." });
        return;
      }
      throw error;
    }
  }

  res.json({ success: true });
});

router.delete("/v1/me/push-token", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;

  const parsed = StudentPushTokenBody.shape.token.safeParse(req.body?.token);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide the Firebase device token to unregister." });
    return;
  }

  const deleted = await db
    .delete(studentPushTokensTable)
    .where(
      and(
        eq(studentPushTokensTable.studentId, currentStudent.id),
        eq(studentPushTokensTable.token, parsed.data),
      ),
    )
    .returning({ id: studentPushTokensTable.id });
  res.json({ success: true, removed: deleted.length > 0 });
});

router.get("/v1/me/classes", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;
  await synchronizeStudentRosterLinks(currentStudent.id);
  const studentIndex = currentStudent.indexNumber.toUpperCase();

  const enrolments = await db
    .select({
      classId: attendanceClassesTable.id,
      ownerUserId: attendanceClassesTable.ownerUserId,
      courseCode: attendanceClassesTable.courseCode,
      courseTitle: attendanceClassesTable.courseTitle,
      department: attendanceClassesTable.department,
      programme: attendanceClassesTable.programme,
      level: attendanceClassesTable.level,
      semester: attendanceClassesTable.semester,
      academicYear: attendanceClassesTable.academicYear,
      rosterStudentId: attendanceRosterTable.id,
      rosterEmail: attendanceRosterTable.email,
      photoReleaseBasis: attendanceRosterTable.photoReleaseBasis,
    })
    .from(studentClassesTable)
    .innerJoin(
      attendanceClassesTable,
      eq(studentClassesTable.classId, attendanceClassesTable.id),
    )
    .innerJoin(
      attendanceRosterTable,
      eq(studentClassesTable.rosterStudentId, attendanceRosterTable.id),
    )
    .where(
      and(
        eq(studentClassesTable.studentId, currentStudent.id),
        isNull(studentClassesTable.removedAt),
        eq(attendanceClassesTable.archived, false),
        matchesStudentDepartmentSql(currentStudent.department!),
      ),
    );

  const classIds = enrolments.map((enrolment) => enrolment.classId);
  const lecturerNames = await resolveLecturerNames(
    enrolments.map((enrolment) => enrolment.ownerUserId),
  );
  const currentTerm = await resolveCurrentAcademicPeriod(enrolments);
  const sessions =
    classIds.length > 0
      ? await db
          .select()
          .from(attendanceSessionsTable)
          .where(inArray(attendanceSessionsTable.classId, classIds))
          .orderBy(asc(attendanceSessionsTable.startsAt))
      : [];
  const pendingRequests = enrolments.filter(
    (enrolment) => enrolment.photoReleaseBasis === "pending",
  );

  res.json({
    studentIndex,
    studentDepartment: currentStudent.department,
    currentSemester: currentTerm.semester,
    currentAcademicYear: currentTerm.academicYear,
    classes: enrolments.map((enrolment) => {
      const classSessions = sessions.filter(
        (session) => session.classId === enrolment.classId,
      );
      const activeSession = classSessions.find(
        (session) => session.status === "open",
      );
      const scheduledSession = classSessions.find(
        (session) => session.status === "scheduled",
      );
      const recentCutoff = new Date(Date.now() - 3 * 24 * 60 * 60 * 1_000);
      const upcomingSessions = classSessions
        .filter(
          (session) =>
            session.status === "scheduled" ||
            session.status === "open" ||
            (session.status === "cancelled" && session.startsAt >= recentCutoff),
        )
        .map((session) => ({
          id: session.id,
          topic: session.topic,
          venue: session.venue,
          status: session.status,
          startsAt: session.startsAt.toISOString(),
          endsAt: session.endsAt.toISOString(),
          cancelledAt: session.cancelledAt?.toISOString() ?? null,
          cancelReason: session.cancelReason ?? null,
        }));

      return {
        id: enrolment.classId,
        courseCode: enrolment.courseCode,
        courseTitle: enrolment.courseTitle,
        department: enrolment.department,
        programme: enrolment.programme,
        level: enrolment.level,
        semester: enrolment.semester,
        academicYear: enrolment.academicYear,
        lecturerName: lecturerNames.get(enrolment.ownerUserId) ?? "",
        activeSession: activeSession
          ? {
              id: activeSession.id,
              topic: activeSession.topic,
              venue: activeSession.venue,
              status: activeSession.status,
              codeMode: activeSession.codeMode,
              closesAt: activeSession.endsAt.toISOString(),
            }
          : null,
        scheduledSession: scheduledSession
          ? {
              id: scheduledSession.id,
              topic: scheduledSession.topic,
              venue: scheduledSession.venue,
              status: scheduledSession.status,
              startsAt: scheduledSession.startsAt.toISOString(),
              endsAt: scheduledSession.endsAt.toISOString(),
              cancelledAt: scheduledSession.cancelledAt?.toISOString() ?? null,
              cancelReason: scheduledSession.cancelReason ?? null,
            }
          : null,
        upcomingSessions,
      };
    }),
    pendingPhotoRequestsCount: pendingRequests.length,
    pendingPhotoRequests: pendingRequests.map((request) => {
      return {
        id: request.rosterStudentId,
        classId: request.classId,
        courseCode: request.courseCode,
        courseTitle: request.courseTitle,
        lecturerName: lecturerNames.get(request.ownerUserId) ?? "",
        rosterEmail: request.rosterEmail,
        studentIndex,
      };
    }),
  });
});

// ---------------------------------------------------------------------------
// S5: Photo Release Decision (PDF §4.7 & §9.1 S5)
// ---------------------------------------------------------------------------

const PhotoReleaseDecisionBody = z.object({
  approved: z.boolean(),
  rosterStudentId: z.string().optional(),
});

router.post("/v1/me/photo-release/decision", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;

  const parsed = PhotoReleaseDecisionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid photo release decision payload." });
    return;
  }

  const { approved, rosterStudentId } = parsed.data;
  const conditions = [
    eq(studentClassesTable.studentId, currentStudent.id),
    isNull(studentClassesTable.removedAt),
    eq(attendanceRosterTable.photoReleaseBasis, "pending"),
  ];
  if (rosterStudentId) {
    conditions.push(eq(attendanceRosterTable.id, rosterStudentId));
  }

  const matches = await db
    .select({
      rosterStudentId: attendanceRosterTable.id,
      classId: attendanceRosterTable.classId,
      indexNumber: attendanceRosterTable.indexNumber,
    })
    .from(studentClassesTable)
    .innerJoin(
      attendanceRosterTable,
      eq(studentClassesTable.rosterStudentId, attendanceRosterTable.id),
    )
    .innerJoin(
      attendanceClassesTable,
      eq(studentClassesTable.classId, attendanceClassesTable.id),
    )
    .where(
      and(
        ...conditions,
        matchesStudentDepartmentSql(currentStudent.department!),
      ),
    );

  if (matches.length === 0) {
    res.status(404).json({ error: "No pending photo release request found to update." });
    return;
  }

  const newBasis: StoredRosterStudent["photoReleaseBasis"] = approved ? "approved" : "none";
  const decidedAt = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(attendanceRosterTable)
      .set({ photoReleaseBasis: newBasis })
      .where(
        inArray(
          attendanceRosterTable.id,
          matches.map((match) => match.rosterStudentId),
        ),
      );
    await tx.insert(attendanceAuditTable).values(
      matches.map((match) => ({
        actorUserId: currentStudent.id,
        entityType: "student_photo_release",
        entityId: match.rosterStudentId,
        action: approved ? "approved" : "declined",
        details: { classId: match.classId, decidedAt: decidedAt.toISOString() },
      })),
    );
  });

  for (const match of matches) {
    memoryStore.addSystemLog({
      level: "auth",
      category: "security",
      message: `Student ${match.indexNumber} ${approved ? "approved" : "declined"} photo release for class ${match.classId}`,
      details: {
        indexNumber: match.indexNumber,
        basis: newBasis,
        classId: match.classId,
      },
    });
  }

  res.json({
    ok: true,
    photoReleaseBasis: newBasis,
    updatedCount: matches.length,
    message: approved
      ? "Photo release approved. Your lecturer can now view your registration portrait."
      : "Photo release declined. Live attendance will require individual review.",
  });
});

// ---------------------------------------------------------------------------
// S11: Student Profile Photo Recapture & Device Re-bind Requests (PDF §9.1 S11)
// ---------------------------------------------------------------------------

router.post("/v1/me/recapture/request", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;
  const studentIndex = currentStudent.indexNumber.toUpperCase();

  const [enrolment] = await db
    .select({ rosterStudentId: studentClassesTable.rosterStudentId })
    .from(studentClassesTable)
    .innerJoin(
      attendanceClassesTable,
      eq(studentClassesTable.classId, attendanceClassesTable.id),
    )
    .where(
      and(
        eq(studentClassesTable.studentId, currentStudent.id),
        isNull(studentClassesTable.removedAt),
        matchesStudentDepartmentSql(currentStudent.department!),
      ),
    )
    .orderBy(asc(studentClassesTable.linkedAt))
    .limit(1);
  const [pendingRequest] = await db
    .select({ id: studentPhotoRecaptureRequestsTable.id })
    .from(studentPhotoRecaptureRequestsTable)
    .where(
      and(
        eq(studentPhotoRecaptureRequestsTable.studentId, currentStudent.id),
        eq(studentPhotoRecaptureRequestsTable.status, "pending"),
      ),
    )
    .orderBy(desc(studentPhotoRecaptureRequestsTable.requestedAt))
    .limit(1);
  let requestId = pendingRequest?.id;
  if (!requestId) {
    try {
      const [createdRequest] = await db
        .insert(studentPhotoRecaptureRequestsTable)
        .values({
          studentId: currentStudent.id,
          rosterStudentId: enrolment?.rosterStudentId ?? null,
          reason: "Student-initiated photo recapture request.",
        })
        .returning({ id: studentPhotoRecaptureRequestsTable.id });
      requestId = createdRequest?.id;
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const [racedRequest] = await db
        .select({ id: studentPhotoRecaptureRequestsTable.id })
        .from(studentPhotoRecaptureRequestsTable)
        .where(
          and(
            eq(studentPhotoRecaptureRequestsTable.studentId, currentStudent.id),
            eq(studentPhotoRecaptureRequestsTable.status, "pending"),
          ),
        )
        .orderBy(desc(studentPhotoRecaptureRequestsTable.requestedAt))
        .limit(1);
      requestId = racedRequest?.id;
      if (!requestId) throw error;
    }
  }
  if (!requestId) {
    throw new Error("Photo recapture request could not be persisted.");
  }

  memoryStore.addSystemLog({
    level: "info",
    category: "audit",
    message: `Photo re-capture requested by student ${studentIndex}`,
    details: { requestId, studentIndex },
  });

  res.json({
    ok: true,
    requestId,
    message: "Photo re-capture request submitted for administrator review.",
  });
});

router.post("/v1/me/device/rebind-request", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;
  const studentIndex = currentStudent.indexNumber.toUpperCase();
  const [existingRequest] = await db
    .select({ id: studentDeviceRebindRequestsTable.id })
    .from(studentDeviceRebindRequestsTable)
    .where(
      and(
        eq(studentDeviceRebindRequestsTable.studentId, currentStudent.id),
        eq(studentDeviceRebindRequestsTable.status, "pending"),
      ),
    )
    .orderBy(desc(studentDeviceRebindRequestsTable.requestedAt))
    .limit(1);
  let requestId = existingRequest?.id;
  if (!requestId) {
    try {
      const [request] = await db
        .insert(studentDeviceRebindRequestsTable)
        .values({ studentId: currentStudent.id })
        .returning({ id: studentDeviceRebindRequestsTable.id });
      requestId = request?.id;
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const [racedRequest] = await db
        .select({ id: studentDeviceRebindRequestsTable.id })
        .from(studentDeviceRebindRequestsTable)
        .where(
          and(
            eq(studentDeviceRebindRequestsTable.studentId, currentStudent.id),
            eq(studentDeviceRebindRequestsTable.status, "pending"),
          ),
        )
        .orderBy(desc(studentDeviceRebindRequestsTable.requestedAt))
        .limit(1);
      requestId = racedRequest?.id;
      if (!requestId) throw error;
    }
  }
  if (!requestId) {
    throw new Error("Device rebind request could not be persisted.");
  }

  memoryStore.addSystemLog({
    level: "warn",
    category: "security",
    message: `New phone re-bind requested for student ${studentIndex}`,
    details: { studentIndex, email: currentStudent.email, requestId },
  });

  res.json({
    ok: true,
    requestId,
    message: "Device re-bind request submitted for campus administrator review.",
  });
});

// ---------------------------------------------------------------------------
// S6 & S7: Check-in Contract Step 1 (Start) & Step 2 (Submit) (PDF §6.2)
// ---------------------------------------------------------------------------

const CheckinStartBody = z.object({
  code: z.string().trim().min(3).max(64).optional(),
  qrPayload: z.string().trim().min(1).max(512).optional(),
  deviceId: z.string().trim().min(1).max(200).default("device_android_default"),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  accuracy_m: z.number().nonnegative().optional().nullable(),
  mock_location: z.boolean().optional().default(false),
}).refine(
  (body) => Boolean(body.code) !== Boolean(body.qrPayload),
  "Provide either a session code or a student-app QR payload.",
);

// Enhanced liveness prompts for stronger security
// Can be customized via LIVENESS_PROMPTS_ENABLED environment variable (comma-separated)
const ALL_LIVENESS_PROMPTS = [
  "turn_head",
  "turn_head_left",
  "turn_head_right",
  "blink_twice",
  "smile",
  "tilt_up",
  "tilt_down",
] as const;

const defaultEnabledPrompts = ["turn_head", "blink_twice", "smile"] as const;

const checkinLivenessPrompts: readonly (typeof ALL_LIVENESS_PROMPTS)[number][] = (() => {
  const envPrompts = process.env.LIVENESS_PROMPTS_ENABLED;
  if (!envPrompts) return defaultEnabledPrompts;

  const enabled = envPrompts
    .split(",")
    .map((p) => p.trim())
    .filter((p): p is (typeof ALL_LIVENESS_PROMPTS)[number] =>
      ALL_LIVENESS_PROMPTS.includes(p as any),
    );

  return enabled.length > 0 ? enabled : defaultEnabledPrompts;
})();

function isSessionCodeMode(value: string): value is "rotating" | "static" {
  return value === "rotating" || value === "static";
}

router.post("/v1/checkin/start", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;

  const parsed = CheckinStartBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid check-in start payload." });
    return;
  }

  const cleanInput = parsed.data.code?.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const rotateSec = memoryStore.adminSettings.rotatingCodeSeconds || 45;
  const eligibleSessions = await db
    .select({
      sessionId: attendanceSessionsTable.id,
      classId: attendanceClassesTable.id,
      rosterStudentId: studentClassesTable.rosterStudentId,
      courseCode: attendanceClassesTable.courseCode,
      courseTitle: attendanceClassesTable.courseTitle,
      codeMode: attendanceSessionsTable.codeMode,
      venue: attendanceSessionsTable.venue,
      endsAt: attendanceSessionsTable.endsAt,
      radiusM: attendanceSessionsTable.radiusM,
      locationLat: attendanceSessionsTable.locationLat,
      locationLng: attendanceSessionsTable.locationLng,
      locationSkipped: attendanceSessionsTable.locationSkipped,
    })
    .from(studentClassesTable)
    .innerJoin(
      attendanceClassesTable,
      eq(studentClassesTable.classId, attendanceClassesTable.id),
    )
    .innerJoin(
      attendanceSessionsTable,
      eq(attendanceSessionsTable.classId, attendanceClassesTable.id),
    )
    .where(
      and(
        eq(studentClassesTable.studentId, currentStudent.id),
        isNull(studentClassesTable.removedAt),
        eq(attendanceSessionsTable.status, "open"),
        eq(attendanceClassesTable.archived, false),
        matchesStudentDepartmentSql(currentStudent.department!),
      ),
    );

  const matchedSession = eligibleSessions.find((session) =>
    isSessionCodeMode(session.codeMode) &&
    (parsed.data.qrPayload
      ? verifySessionQrPayload(
          parsed.data.qrPayload,
          session.sessionId,
          session.codeMode,
          rotateSec,
        )
      : verifySessionCode(
          session.sessionId,
          session.codeMode,
          cleanInput ?? "",
          rotateSec,
        )),
  );
  if (!matchedSession) {
    res.status(404).json({
      error: {
        code: "SESSION_NOT_FOUND",
        message: "No active attendance session matches the entered code.",
        retryable: true,
      },
    });
    return;
  }

  const preGeoCheck = evaluateGeofenceProximity({
    sessionLat: matchedSession.locationLat,
    sessionLng: matchedSession.locationLng,
    locationSkipped: matchedSession.locationSkipped,
    radiusM: matchedSession.radiusM,
    venue: matchedSession.venue,
    latitude: parsed.data.latitude,
    longitude: parsed.data.longitude,
    accuracyM: parsed.data.accuracy_m,
    mockLocation: parsed.data.mock_location,
    requireCoordinates: false,
  });
  if ("code" in preGeoCheck) {
    res.status(preGeoCheck.statusCode).json({
      error: {
        code: preGeoCheck.code,
        message: preGeoCheck.message,
        retryable: preGeoCheck.retryable,
      },
    });
    return;
  }

  const challengeId = randomUUID();
  const nonce = randomUUID().replace(/-/g, "").slice(0, 16);
  const livenessPrompt =
    checkinLivenessPrompts[randomInt(0, checkinLivenessPrompts.length)];
  const expiresAt = new Date(Date.now() + 180 * 1000);

  await db.insert(studentCheckinChallengesTable).values({
    id: challengeId,
    sessionId: matchedSession.sessionId,
    rosterStudentId: matchedSession.rosterStudentId,
    studentId: currentStudent.id,
    nonceHash: createHash("sha256").update(nonce).digest("hex"),
    livenessPrompt,
    deviceId: parsed.data.deviceId,
    requestId: randomUUID(),
    expiresAt,
  });

  res.json({
    challenge_id: challengeId,
    nonce,
    liveness_prompt: livenessPrompt,
    expires_in: 180,
    class: {
      course: matchedSession.courseCode,
      title: matchedSession.courseTitle,
      lecturer: "",
      venue: matchedSession.venue,
      closes_at: matchedSession.endsAt.toISOString(),
      session_id: matchedSession.sessionId,
    },
  });
});

const CheckinSubmitBody = z.object({
  challenge_id: z.string().uuid(),
  nonce: z.string().trim().regex(/^[a-f0-9]{16}$/i),
  request_id: z.string().uuid().optional(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  accuracy_m: z.number().nonnegative().optional().nullable(),
  mock_location: z.boolean().optional().default(false),
  integrity_token: z.string().optional().default("integrity_token_valid"),
  liveness_completed: z.boolean().optional().default(true),
  photo_base64: z.string().max(7_000_000).optional(),
  photo_frames_base64: z
    .array(z.string().min(1).max(MAX_CHECKIN_FRAME_BASE64_LENGTH))
    .length(3)
    .optional(),
  photoKey: z.string().max(256).optional().default("yaw-checkin-wide"),
}).refine(
  (value) => !(value.photo_base64 && value.photo_frames_base64),
  "Submit either a single photo or a three-frame sequence, not both.",
);

function respondWithCheckinRecord(
  res: Response,
  record: typeof attendanceRecordsTable.$inferSelect,
  alreadyRecorded = false,
): void {
  const status = ["present", "late", "needs_review"].includes(record.status)
    ? record.status
    : "needs_review";
  const markedAt = record.markedAt ?? record.createdAt;
  const message = alreadyRecorded
    ? `Attendance was already recorded as ${status.replace("_", " ")}.`
    : status === "present"
      ? `Marked present at ${markedAt.toLocaleTimeString("en-GH", { hour: "2-digit", minute: "2-digit" })}`
      : status === "late"
        ? `Marked late at ${markedAt.toLocaleTimeString("en-GH", { hour: "2-digit", minute: "2-digit" })} — attendance accepted but recorded as late arrival`
        : "Attendance was received for lecturer review. Server-side liveness has not been validated.";
  res.json({
    status,
    message,
    marked_at: markedAt.toISOString(),
    ...(status === "needs_review" ? { reasons: record.flags } : {}),
    ...(alreadyRecorded ? { already_recorded: true } : {}),
  });
}

router.post("/v1/checkin/submit", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;

  // Log check-in attempt for security audit
  const isSuspicious = detectSuspiciousCheckinPattern(
    currentStudent.id,
    currentStudent.indexNumber,
  );

  if (isSuspicious) {
    logger.warn(
      {
        studentId: currentStudent.id,
        indexNumber: currentStudent.indexNumber,
        ip: req.ip,
      },
      "Suspicious check-in pattern detected",
    );
  }

  const parsed = CheckinSubmitBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid check-in submission." });
    return;
  }

  const [challenge] = await db
    .select()
    .from(studentCheckinChallengesTable)
    .where(eq(studentCheckinChallengesTable.id, parsed.data.challenge_id))
    .limit(1);
  if (!challenge) {
    res.status(400).json({
      error: {
        code: "CHALLENGE_EXPIRED",
        message: "Check-in challenge expired or already used. Please scan the QR again.",
        retryable: true,
      },
    });
    return;
  }
  if (challenge.studentId !== currentStudent.id) {
    res.status(403).json({
      error: {
        code: "CHALLENGE_NOT_OWNED",
        message: "This check-in challenge belongs to a different student session.",
        retryable: false,
      },
    });
    return;
  }

  const suppliedNonceHash = createHash("sha256")
    .update(parsed.data.nonce)
    .digest();
  const storedNonceHash = Buffer.from(challenge.nonceHash, "hex");
  if (
    storedNonceHash.length !== suppliedNonceHash.length ||
    !timingSafeEqual(storedNonceHash, suppliedNonceHash)
  ) {
    res.status(403).json({
      error: {
        code: "CHALLENGE_INVALID",
        message: "The check-in challenge could not be verified. Please scan the QR again.",
        retryable: false,
      },
    });
    return;
  }

  if (challenge.usedAt) {
    const [existingRecord] = await db
      .select()
      .from(attendanceRecordsTable)
      .where(
        and(
          eq(attendanceRecordsTable.sessionId, challenge.sessionId),
          eq(attendanceRecordsTable.rosterStudentId, challenge.rosterStudentId),
        ),
      )
      .limit(1);
    if (existingRecord) {
      respondWithCheckinRecord(res, existingRecord, true);
      return;
    }
  }
  if (challenge.expiresAt.getTime() <= Date.now()) {
    res.status(400).json({
      error: {
        code: "CHALLENGE_EXPIRED",
        message: "Check-in challenge expired or already used. Please scan the QR again.",
        retryable: true,
      },
    });
    return;
  }

  const [session] = await db
    .select()
    .from(attendanceSessionsTable)
    .where(eq(attendanceSessionsTable.id, challenge.sessionId))
    .limit(1);
  if (!session) {
    res.status(404).json({
      error: {
        code: "SESSION_NOT_FOUND",
        message: "The attendance session no longer exists.",
        retryable: false,
      },
    });
    return;
  }
  if (session.status !== "open") {
    res.status(409).json({
      error: {
        code: "SESSION_CLOSED",
        message: "This session has closed. New check-ins cannot be accepted.",
        retryable: false,
      },
    });
    return;
  }

  const [classTerm] = await db
    .select({
      id: academicTermsTable.id,
      startsOn: academicTermsTable.startsOn,
      endsOn: academicTermsTable.endsOn,
      reopened: academicTermsTable.reopened,
    })
    .from(attendanceClassesTable)
    .innerJoin(
      academicTermsTable,
      eq(attendanceClassesTable.academicTermId, academicTermsTable.id),
    )
    .where(eq(attendanceClassesTable.id, session.classId))
    .limit(1);
  if (classTerm && isAcademicTermEnded(classTerm)) {
    res.status(409).json({
      error: {
        code: "SEMESTER_CLOSED",
        message: "This semester has ended. New attendance check-ins are closed.",
        retryable: false,
      },
    });
    return;
  }

  const [enrolment] = await db
    .select({
      rosterStudentId: attendanceRosterTable.id,
      indexNumber: attendanceRosterTable.indexNumber,
      verificationStatus: attendanceRosterTable.verificationStatus,
      photoReleaseBasis: attendanceRosterTable.photoReleaseBasis,
    })
    .from(studentClassesTable)
    .innerJoin(
      attendanceClassesTable,
      eq(studentClassesTable.classId, attendanceClassesTable.id),
    )
    .innerJoin(
      attendanceRosterTable,
      eq(studentClassesTable.rosterStudentId, attendanceRosterTable.id),
    )
    .where(
      and(
        eq(studentClassesTable.studentId, currentStudent.id),
        eq(studentClassesTable.classId, session.classId),
        eq(studentClassesTable.rosterStudentId, challenge.rosterStudentId),
        isNull(studentClassesTable.removedAt),
        matchesStudentDepartmentSql(currentStudent.department!),
      ),
    )
    .limit(1);
  if (!enrolment) {
    res.status(404).json({
      error: {
        code: "NOT_ENROLLED",
        message: "You are no longer enrolled in this class.",
        retryable: false,
      },
    });
    return;
  }

  const [identityDispute] = await db
    .select({ id: studentIdentityDisputesTable.id })
    .from(studentIdentityDisputesTable)
    .where(
      and(
        eq(studentIdentityDisputesTable.studentId, currentStudent.id),
        eq(studentIdentityDisputesTable.status, "open"),
      ),
    )
    .limit(1);
  if (enrolment.verificationStatus === "disputed" || identityDispute) {
    res.status(403).json({
      error: {
        code: "IDENTITY_DISPUTED",
        message: "Check-in is locked due to an active identity dispute.",
        retryable: false,
      },
    });
    return;
  }

  if (!(await hasActiveBiometricConsent(currentStudent.id))) {
    res.status(403).json({
      error: {
        code: "BIOMETRIC_CONSENT_REQUIRED",
        message:
          "Biometric consent is inactive. Ask your lecturer to record attendance manually.",
        retryable: false,
      },
    });
    return;
  }

  const providedFrames = parsed.data.photo_frames_base64;
  const decodedFrames = providedFrames?.map(decodePhotoBase64) ?? [];
  const framesValid =
    providedFrames !== undefined &&
    decodedFrames.length === 3 &&
    decodedFrames.every((frame) => frame !== null);
  const legacyPhotoBytes = parsed.data.photo_base64
    ? decodePhotoBase64(parsed.data.photo_base64)
    : null;
  const photoEvidenceInvalid =
    (providedFrames !== undefined && !framesValid) ||
    (parsed.data.photo_base64 !== undefined && !legacyPhotoBytes);
  const photoBytes = framesValid
    ? Buffer.from(JSON.stringify(providedFrames), "utf8")
    : legacyPhotoBytes;
  if (photoBytes) {
    try {
      assertBiometricEncryptionConfigured();
    } catch (error) {
      if (!(error instanceof BiometricEncryptionConfigurationError)) throw error;
      logger.error(
        { err: error },
        "Student check-in evidence encryption is not configured",
      );
      res.status(503).json({
        error: {
          code: "BIOMETRIC_ENCRYPTION_UNAVAILABLE",
          message:
            "Encrypted check-in evidence storage is unavailable. No attendance was recorded.",
          retryable: true,
        },
      });
      return;
    }
  }

  let faceMatchOutcome:
    | "matched"
    | "borderline"
    | "mismatch"
    | "no_template"
    | "unsupported_template"
    | "template_unavailable"
    | "unavailable"
    | "invalid_image"
    | "no_face"
    | "multiple_faces"
    | "feature_extraction_failed"
    | "missing_evidence" = "missing_evidence";
  let faceMatchCosineSimilarity: number | null = null;
  let motionSequence:
    | "movement_observed"
    | "movement_not_observed"
    | "uncertain"
    | "not_run" = "not_run";
  let padModelPrediction:
    | "real"
    | "spoof"
    | "uncertain"
    | "unavailable"
    | "not_run" = "not_run";
  if (photoEvidenceInvalid) {
    faceMatchOutcome = "invalid_image";
  } else if (photoBytes) {
    const [biometricProfile] = await db
      .select()
      .from(studentBiometricProfilesTable)
      .where(eq(studentBiometricProfilesTable.studentId, currentStudent.id))
      .limit(1);

    if (
      !biometricProfile?.encryptedTemplate ||
      biometricProfile.status !== "active"
    ) {
      faceMatchOutcome = "no_template";
    } else if (biometricProfile.modelVersion !== FACE_ENGINE_MODEL_VERSION) {
      faceMatchOutcome = "unsupported_template";
    } else {
      let faceTemplate: number[] | null = null;
      try {
        faceTemplate = readFaceTemplate(
          biometricProfile.encryptedTemplate,
          biometricProfile.encryptionKeyVersion ?? "",
          currentStudent.id,
        );
      } catch (error) {
        logger.error(
          { err: error, studentId: currentStudent.id },
          "Could not decrypt stored student face template",
        );
        faceMatchOutcome = "template_unavailable";
      }

      if (faceTemplate) {
        try {
          // Validate face match threshold is within acceptable range
          if (
            isNaN(FACE_MATCH_COSINE_THRESHOLD) ||
            FACE_MATCH_COSINE_THRESHOLD < FACE_MATCH_COSINE_THRESHOLD_MIN ||
            FACE_MATCH_COSINE_THRESHOLD > FACE_MATCH_COSINE_THRESHOLD_MAX
          ) {
            logger.error(
              {
                threshold: FACE_MATCH_COSINE_THRESHOLD,
                min: FACE_MATCH_COSINE_THRESHOLD_MIN,
                max: FACE_MATCH_COSINE_THRESHOLD_MAX,
              },
              "FACE_MATCH_COSINE_THRESHOLD is outside valid range",
            );
            throw new BiometricEngineUnavailableError(
              "Face match threshold configuration is invalid.",
            );
          }

          const faceResult = await runStudentFaceEngine({
            action: "match",
            image: providedFrames?.[0] ?? parsed.data.photo_base64!,
            frames: framesValid ? providedFrames : undefined,
            livenessPrompt: challenge.livenessPrompt,
            template: faceTemplate,
          });
          if ("error" in faceResult) {
            faceMatchOutcome =
              faceResult.error === "NO_FACE"
                ? "no_face"
                : faceResult.error === "MULTIPLE_FACES"
                  ? "multiple_faces"
                  : faceResult.error === "FEATURE_EXTRACTION_FAILED"
                    ? "feature_extraction_failed"
                    : "invalid_image";
          } else if ("cosine_similarity" in faceResult) {
            faceMatchCosineSimilarity = faceResult.cosine_similarity;
            if (faceResult.pad_model_version !== PAD_MODEL_VERSION) {
              throw new BiometricEngineUnavailableError(
                "Presentation-attack model version mismatch.",
              );
            }

            // Apply PAD sensitivity settings
            const padSettings = PAD_THRESHOLDS[PAD_SENSITIVITY_MODE];
            if (faceResult.pad_prediction === "real") {
              padModelPrediction = "real";
            } else if (faceResult.pad_prediction === "spoof") {
              // In strict mode, even model's spoof prediction is treated as spoof
              // In lenient mode, we may downgrade spoof to uncertain
              padModelPrediction =
                PAD_SENSITIVITY_MODE === "lenient" ? "uncertain" : "spoof";
            } else {
              // Model returned uncertain - apply sensitivity-based reclassification
              // The Python model outputs a probability, but here we get a classification
              // We treat "uncertain" from the model based on our sensitivity setting
              padModelPrediction = "uncertain";
            }

            motionSequence = faceResult.motion_sequence;
            faceMatchOutcome =
              faceResult.cosine_similarity >= FACE_MATCH_COSINE_THRESHOLD
                ? "matched"
                : faceResult.cosine_similarity >= FACE_MATCH_BORDERLINE_THRESHOLD
                  ? "borderline"
                  : "mismatch";

            // Log biometric metrics for fraud pattern monitoring
            logger.info(
              {
                studentId: currentStudent.id,
                indexNumber: currentStudent.indexNumber,
                sessionId: challenge.sessionId,
                cosineSimilarity: faceMatchCosineSimilarity,
                threshold: FACE_MATCH_COSINE_THRESHOLD,
                padPrediction: faceResult.pad_prediction,
                appliedPadPrediction: padModelPrediction,
                padSensitivityMode: PAD_SENSITIVITY_MODE,
                motionSequence,
                faceMatchOutcome,
              },
              "Student check-in biometric metrics",
            );
          } else {
            throw new Error("Face matching returned an invalid response.");
          }
        } catch (error) {
          if (!(error instanceof BiometricEngineUnavailableError)) throw error;
          logger.error(
            { err: error, challengeId: challenge.id },
            "Student check-in face engine unavailable",
          );
          faceMatchOutcome = "unavailable";
          padModelPrediction = "unavailable";
          motionSequence = "uncertain";
        }
      }
    }
  }

  const flags: string[] = [];
  if (parsed.data.mock_location) flags.push("MOCK_LOCATION");
  if (parsed.data.accuracy_m != null && parsed.data.accuracy_m > 250) flags.push("GEO_LOW_ACCURACY");
  flags.push("LIVENESS_UNVERIFIED");

  // PAD_MODEL_UNVALIDATED flag is now conditional based on sensitivity mode
  // In strict mode, we trust the model more; in lenient mode, we're explicitly acknowledging model uncertainty
  if (PAD_SENSITIVITY_MODE !== "strict") {
    flags.push("PAD_MODEL_UNVALIDATED");
  }
  flags.push(`PAD_SENSITIVITY_${PAD_SENSITIVITY_MODE.toUpperCase()}`);

  if (motionSequence === "movement_not_observed") {
    flags.push("LIVENESS_MOTION_NOT_OBSERVED");
  }
  if (motionSequence === "uncertain" || motionSequence === "not_run") {
    flags.push("LIVENESS_MOTION_UNVERIFIED");
  }
  if (padModelPrediction === "spoof") flags.push("PAD_MODEL_PREDICTED_SPOOF");
  if (padModelPrediction === "uncertain") flags.push("PAD_MODEL_UNCERTAIN");
  if (padModelPrediction === "unavailable") flags.push("PAD_MODEL_UNAVAILABLE");
  if (!parsed.data.liveness_completed) flags.push("CLIENT_LIVENESS_REJECTED");
  if (faceMatchOutcome === "matched") flags.push("FACE_MATCH_PASSED");
  if (faceMatchOutcome === "borderline") flags.push("FACE_APPEARANCE_SHIFT");
  if (faceMatchOutcome === "mismatch") flags.push("FACE_MATCH_MISMATCH");
  if (
    faceMatchOutcome === "no_template" ||
    faceMatchOutcome === "unsupported_template" ||
    faceMatchOutcome === "template_unavailable" ||
    faceMatchOutcome === "unavailable"
  ) {
    flags.push("FACE_MATCH_UNAVAILABLE");
  }
  if (
    faceMatchOutcome === "invalid_image" ||
    faceMatchOutcome === "no_face" ||
    faceMatchOutcome === "multiple_faces" ||
    faceMatchOutcome === "feature_extraction_failed"
  ) {
    flags.push("FACE_EVIDENCE_INVALID");
  }
  if (faceMatchOutcome === "missing_evidence") {
    flags.push("FACE_EVIDENCE_MISSING");
  }

  const isLate =
    session.lateAfterMinutes != null &&
    memoryStore.adminSettings.allowLateStatus &&
    Date.now() > session.startsAt.getTime() + session.lateAfterMinutes * 60_000;
  if (isLate) flags.push("LATE");

  if (
    challenge.deviceId &&
    challenge.deviceId !== "device_android_default"
  ) {
    const [deviceUse] = await db
      .select({ id: attendanceRecordsTable.id })
      .from(attendanceRecordsTable)
      .where(
        and(
          eq(attendanceRecordsTable.sessionId, session.id),
          eq(attendanceRecordsTable.deviceId, challenge.deviceId),
          ne(attendanceRecordsTable.rosterStudentId, enrolment.rosterStudentId),
        ),
      )
      .limit(1);
    if (deviceUse) flags.push("DUPLICATE_DEVICE");
  }

  // Strict Face-ID verification enforcement before recording attendance
  if (
    faceMatchOutcome === "no_template" ||
    faceMatchOutcome === "unsupported_template" ||
    faceMatchOutcome === "template_unavailable"
  ) {
    res.status(403).json({
      error: {
        code: "FACE_NOT_ENROLLED",
        message:
          "Your face template is not active. Complete face enrollment in your Profile first.",
        retryable: false,
      },
    });
    return;
  }
  if (faceMatchOutcome === "unavailable") {
    res.status(503).json({
      error: {
        code: "BIOMETRIC_ENGINE_UNAVAILABLE",
        message:
          "Self-hosted facial recognition is temporarily unavailable. Try again in a moment.",
        retryable: true,
      },
    });
    return;
  }
  if (
    faceMatchOutcome === "no_face" ||
    faceMatchOutcome === "multiple_faces" ||
    faceMatchOutcome === "invalid_image" ||
    faceMatchOutcome === "feature_extraction_failed" ||
    faceMatchOutcome === "missing_evidence"
  ) {
    const invalidMsg =
      faceMatchOutcome === "no_face"
        ? "No clear face was detected in one or more frames. Look directly into the camera and retry."
        : faceMatchOutcome === "multiple_faces"
          ? "More than one face was visible. Ensure only you are in frame and retry."
          : "Your facial scan frames could not be verified clearly. Retry in good lighting.";
    res.status(422).json({
      error: {
        code: "FACE_CAPTURE_INVALID",
        message: invalidMsg,
        retryable: true,
      },
    });
    return;
  }
  if (faceMatchOutcome === "mismatch") {
    logSecurityAuditEvent({
      eventType: "checkin_rejected_face_mismatch",
      studentId: currentStudent.id,
      indexNumber: currentStudent.indexNumber,
      timestamp: new Date(),
      details: {
        sessionId: session.id,
        classId: session.classId,
        cosineSimilarity: faceMatchCosineSimilarity,
        threshold: FACE_MATCH_COSINE_THRESHOLD,
        ip: req.ip,
      },
    });
    res.status(403).json({
      error: {
        code: "FACE_MISMATCH",
        message:
          "Face verification did not match your registered portrait. Ensure your full face is well-lit and belongs to the registered student.",
        retryable: true,
      },
    });
    return;
  }
  if (padModelPrediction === "spoof") {
    logSecurityAuditEvent({
      eventType: "checkin_rejected_spoof",
      studentId: currentStudent.id,
      indexNumber: currentStudent.indexNumber,
      timestamp: new Date(),
      details: {
        sessionId: session.id,
        classId: session.classId,
        ip: req.ip,
      },
    });
    res.status(403).json({
      error: {
        code: "SPOOF_DETECTED",
        message:
          "Presentation-attack check failed. Hold your live face in front of the camera—photos or screens cannot be accepted.",
        retryable: true,
      },
    });
    return;
  }
  if (motionSequence === "movement_not_observed") {
    res.status(422).json({
      error: {
        code: "LIVENESS_MOVEMENT_REQUIRED",
        message:
          "Natural head movement was not detected. Look forward, complete the turn prompt, then look straight ahead again.",
        retryable: true,
      },
    });
    return;
  }

  const submitGeoCheck = evaluateGeofenceProximity({
    sessionLat: session.locationLat,
    sessionLng: session.locationLng,
    locationSkipped: session.locationSkipped,
    radiusM: session.radiusM,
    venue: session.venue,
    latitude: parsed.data.latitude,
    longitude: parsed.data.longitude,
    accuracyM: parsed.data.accuracy_m,
    mockLocation: parsed.data.mock_location,
    requireCoordinates: true,
  });
  if ("code" in submitGeoCheck) {
    res.status(submitGeoCheck.statusCode).json({
      error: {
        code: submitGeoCheck.code,
        message: submitGeoCheck.message,
        retryable: submitGeoCheck.retryable,
      },
    });
    return;
  }
  const distanceM = submitGeoCheck.distanceM;

  const incomingDeviceId = challenge.deviceId;
  const status = resolveStudentCheckinStatus(flags, isLate);
  const now = new Date();
  const evidenceExpiresAt = classTerm
    ? photoEvidenceExpiresAt(classTerm)
    : new Date(now.getTime() + LEGACY_EVIDENCE_RETENTION_MS);
  const result = await db.transaction(async (tx) => {
    const [claimedChallenge] = await tx
      .update(studentCheckinChallengesTable)
      .set({ usedAt: now })
      .where(
        and(
          eq(studentCheckinChallengesTable.id, challenge.id),
          eq(studentCheckinChallengesTable.studentId, currentStudent.id),
          eq(studentCheckinChallengesTable.nonceHash, challenge.nonceHash),
          isNull(studentCheckinChallengesTable.usedAt),
          gt(studentCheckinChallengesTable.expiresAt, now),
        ),
      )
      .returning({ id: studentCheckinChallengesTable.id });
    if (!claimedChallenge) return { kind: "challenge_unavailable" as const };

    const [currentSession] = await tx
      .select({ status: attendanceSessionsTable.status })
      .from(attendanceSessionsTable)
      .where(eq(attendanceSessionsTable.id, session.id))
      .for("update");
    if (!currentSession || currentSession.status !== "open") {
      return { kind: "session_closed" as const };
    }

    const [existingRecord] = await tx
      .select()
      .from(attendanceRecordsTable)
      .where(
        and(
          eq(attendanceRecordsTable.sessionId, session.id),
          eq(attendanceRecordsTable.rosterStudentId, enrolment.rosterStudentId),
        ),
      )
      .limit(1)
      .for("update");
    if (existingRecord) {
      return { kind: "recorded" as const, record: existingRecord, alreadyRecorded: true };
    }

    const [record] = await tx
      .insert(attendanceRecordsTable)
      .values({
        id: randomUUID(),
        sessionId: session.id,
        rosterStudentId: enrolment.rosterStudentId,
        status,
        markedAt: now,
        flags,
        note: `Flagged by mobile verification: ${flags.join(", ")}`,
        faceScore:
          faceMatchCosineSimilarity == null
            ? null
            : faceMatchCosineSimilarity.toFixed(4),
        distanceM,
        accuracyM:
          parsed.data.accuracy_m == null
            ? null
            : Math.round(parsed.data.accuracy_m),
        photoKey: parsed.data.photoKey,
        deviceId: incomingDeviceId,
        markedManually: false,
      })
      .onConflictDoNothing({
        target: [
          attendanceRecordsTable.sessionId,
          attendanceRecordsTable.rosterStudentId,
        ],
      })
      .returning();
    if (!record) {
      const [racedRecord] = await tx
        .select()
        .from(attendanceRecordsTable)
        .where(
          and(
            eq(attendanceRecordsTable.sessionId, session.id),
            eq(attendanceRecordsTable.rosterStudentId, enrolment.rosterStudentId),
          ),
        )
        .limit(1);
      if (!racedRecord) throw new Error("Attendance record could not be persisted.");
      return { kind: "recorded" as const, record: racedRecord, alreadyRecorded: true };
    }

    await tx.insert(attendanceAuditTable).values({
      actorUserId: currentStudent.id,
      entityType: "attendance_record",
      entityId: record.id,
      action: "student_checkin",
      details: {
        sessionId: session.id,
        status,
        flags,
        faceMatchOutcome,
        faceMatchCosineSimilarity,
        motionSequence,
        padModelPrediction:
          padModelPrediction === "not_run" ? null : padModelPrediction,
        padModelVersion:
          padModelPrediction === "not_run" ? null : PAD_MODEL_VERSION,
        challengeId: challenge.id,
        requestId: parsed.data.request_id ?? challenge.requestId,
      },
    });

    if (photoBytes) {
      const encryptedEvidence = encryptBiometricPayload(
        photoBytes,
        `checkin-evidence:${record.id}`,
      );
      await tx.insert(studentCheckinEvidenceTable).values({
        studentId: currentStudent.id,
        attendanceRecordId: record.id,
        encryptedEvidence: encryptedEvidence.ciphertext,
        encryptionKeyVersion: encryptedEvidence.keyVersion,
        expiresAt: evidenceExpiresAt,
      });
    }

    return { kind: "recorded" as const, record, alreadyRecorded: false };
  });

  // Log successful check-in for security audit
  if (result.kind === "recorded") {
    logSecurityAuditEvent({
      eventType: "checkin_success",
      studentId: currentStudent.id,
      indexNumber: currentStudent.indexNumber,
      timestamp: new Date(),
      details: {
        sessionId: session.id,
        classId: session.classId,
        status: result.record.status,
        flags: result.record.flags,
        faceMatchOutcome,
        faceMatchCosineSimilarity,
        padModelPrediction,
        motionSequence,
        livenessCompleted: parsed.data.liveness_completed,
        mockLocation: parsed.data.mock_location,
        accuracyM: parsed.data.accuracy_m,
        ip: req.ip,
      },
    });
  }

  if (result.kind === "session_closed") {
    res.status(409).json({
      error: {
        code: "SESSION_CLOSED",
        message: "This session has closed. New check-ins cannot be accepted.",
        retryable: false,
      },
    });
    return;
  }
  if (result.kind === "challenge_unavailable") {
    const [existingRecord] = await db
      .select()
      .from(attendanceRecordsTable)
      .where(
        and(
          eq(attendanceRecordsTable.sessionId, session.id),
          eq(attendanceRecordsTable.rosterStudentId, enrolment.rosterStudentId),
        ),
      )
      .limit(1);
    if (existingRecord) {
      respondWithCheckinRecord(res, existingRecord, true);
      return;
    }
    res.status(400).json({
      error: {
        code: "CHALLENGE_EXPIRED",
        message: "Check-in challenge expired or already used. Please scan the QR again.",
        retryable: true,
      },
    });
    return;
  }

  if (!result.alreadyRecorded) {
    publishSessionLiveUpdate(session.id);
    void publishStudentRealtimeUpdate({
      studentIds: [currentStudent.id],
      classId: session.classId,
      sessionId: session.id,
      event: "attendance_updated",
    });
  }
  respondWithCheckinRecord(res, result.record, result.alreadyRecorded);
});

// ---------------------------------------------------------------------------
// Manual Self-Reported Check-In (ManualCheckInModal)
// ---------------------------------------------------------------------------

const ManualCheckinBody = z.object({
  code: z.string().trim().min(1).max(24),
  sessionId: z.string().uuid().optional(),
  note: z.string().trim().max(240).optional(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  accuracy_m: z.number().nonnegative().optional().nullable(),
});

router.post("/v1/checkin/manual", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;

  const parsed = ManualCheckinBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: "INVALID_PAYLOAD",
        message: parsed.error.issues[0]?.message ?? "Enter a valid session code.",
      },
    });
    return;
  }

  const rawCode = parsed.data.code.trim().toUpperCase();
  const formatValid = /^[A-Z0-9]{3}-?[A-Z0-9]{3}$/.test(rawCode);
  if (!formatValid) {
    res.status(400).json({
      error: {
        code: "INVALID_CODE_FORMAT",
        message: "Session code must be 6 letters or numbers (e.g. K7Q-2XP).",
      },
    });
    return;
  }

  const cleanInput = rawCode.replace(/-/g, "");
  const rotateSec = memoryStore.adminSettings.rotatingCodeSeconds || 45;
  const eligibleSessions = await db
    .select({
      sessionId: attendanceSessionsTable.id,
      classId: attendanceClassesTable.id,
      courseCode: attendanceClassesTable.courseCode,
      courseTitle: attendanceClassesTable.courseTitle,
      codeMode: attendanceSessionsTable.codeMode,
      topic: attendanceSessionsTable.topic,
      venue: attendanceSessionsTable.venue,
      startsAt: attendanceSessionsTable.startsAt,
      endsAt: attendanceSessionsTable.endsAt,
      lateAfterMinutes: attendanceSessionsTable.lateAfterMinutes,
      radiusM: attendanceSessionsTable.radiusM,
      locationLat: attendanceSessionsTable.locationLat,
      locationLng: attendanceSessionsTable.locationLng,
      locationSkipped: attendanceSessionsTable.locationSkipped,
      rosterStudentId: attendanceRosterTable.id,
      rosterFullName: attendanceRosterTable.fullName,
      rosterIndexNumber: attendanceRosterTable.indexNumber,
      verificationStatus: attendanceRosterTable.verificationStatus,
    })
    .from(studentClassesTable)
    .innerJoin(
      attendanceClassesTable,
      eq(studentClassesTable.classId, attendanceClassesTable.id),
    )
    .innerJoin(
      attendanceSessionsTable,
      eq(attendanceSessionsTable.classId, attendanceClassesTable.id),
    )
    .innerJoin(
      attendanceRosterTable,
      eq(studentClassesTable.rosterStudentId, attendanceRosterTable.id),
    )
    .where(
      and(
        eq(studentClassesTable.studentId, currentStudent.id),
        isNull(studentClassesTable.removedAt),
        eq(attendanceSessionsTable.status, "open"),
        eq(attendanceClassesTable.archived, false),
        matchesStudentDepartmentSql(currentStudent.department!),
      ),
    );
  const matchedSession = eligibleSessions.find(
    (session) =>
      (!parsed.data.sessionId || session.sessionId === parsed.data.sessionId) &&
      isSessionCodeMode(session.codeMode) &&
      verifySessionCode(session.sessionId, session.codeMode, cleanInput, rotateSec),
  );
  if (!matchedSession) {
    res.status(404).json({
      error: {
        code: "INVALID_OR_EXPIRED_CODE",
        message: "No open session matches that code, or the rotating code has expired. Check the lecturer's screen and try again.",
      },
    });
    return;
  }

  const [identityDispute] = await db
    .select({ id: studentIdentityDisputesTable.id })
    .from(studentIdentityDisputesTable)
    .where(
      and(
        eq(studentIdentityDisputesTable.studentId, currentStudent.id),
        eq(studentIdentityDisputesTable.status, "open"),
      ),
    )
    .limit(1);
  if (matchedSession.verificationStatus === "disputed" || identityDispute) {
    res.status(403).json({
      error: {
        code: "IDENTITY_DISPUTED",
        message: "Check-in is locked due to an active identity dispute.",
      },
    });
    return;
  }

  const [existingRecord] = await db
    .select()
    .from(attendanceRecordsTable)
    .where(
      and(
        eq(attendanceRecordsTable.sessionId, matchedSession.sessionId),
        eq(attendanceRecordsTable.rosterStudentId, matchedSession.rosterStudentId),
      ),
    )
    .limit(1);

  if (existingRecord) {
    res.json({
      success: true,
      alreadyCheckedIn: true,
      status: existingRecord.status,
      courseCode: matchedSession.courseCode,
      courseTitle: matchedSession.courseTitle,
      topic: matchedSession.topic,
      venue: matchedSession.venue,
      studentName: matchedSession.rosterFullName,
      indexNumber: matchedSession.rosterIndexNumber,
      flags: existingRecord.flags,
      markedAt: (existingRecord.markedAt ?? existingRecord.createdAt).toISOString(),
      message: `You are already marked ${existingRecord.status} for ${matchedSession.courseCode}.`,
    });
    return;
  }

  const flags: string[] = [];
  const manualGeoCheck = evaluateGeofenceProximity({
    sessionLat: matchedSession.locationLat,
    sessionLng: matchedSession.locationLng,
    locationSkipped: matchedSession.locationSkipped,
    radiusM: matchedSession.radiusM,
    venue: matchedSession.venue,
    latitude: parsed.data.latitude,
    longitude: parsed.data.longitude,
    accuracyM: parsed.data.accuracy_m,
    mockLocation: false,
    requireCoordinates: true,
  });
  if ("code" in manualGeoCheck) {
    res.status(manualGeoCheck.statusCode).json({
      error: {
        code: manualGeoCheck.code,
        message: manualGeoCheck.message,
      },
    });
    return;
  }
  const distanceM = manualGeoCheck.distanceM;

  if (
    matchedSession.lateAfterMinutes != null &&
    memoryStore.adminSettings.allowLateStatus &&
    Date.now() > matchedSession.startsAt.getTime() + matchedSession.lateAfterMinutes * 60_000
  ) {
    flags.push("LATE");
  }

  const nonLateFlags = flags.filter((flag) => flag !== "LATE");
  const manualStatus =
    nonLateFlags.length > 0 ? "needs_review" : flags.includes("LATE") ? "late" : "present";
  const now = new Date();
  const baseNote = parsed.data.note?.trim()
    ? `Self-reported via session code (${parsed.data.note.trim()})`
    : "Self-reported via session code";

  const result = await db.transaction(async (tx) => {
    const [currentSession] = await tx
      .select({ status: attendanceSessionsTable.status })
      .from(attendanceSessionsTable)
      .where(eq(attendanceSessionsTable.id, matchedSession.sessionId))
      .for("update");
    if (!currentSession || currentSession.status !== "open") {
      return { kind: "session_closed" as const };
    }

    const [record] = await tx
      .insert(attendanceRecordsTable)
      .values({
        sessionId: matchedSession.sessionId,
        rosterStudentId: matchedSession.rosterStudentId,
        status: manualStatus,
        markedAt: now,
        flags,
        note: baseNote,
        distanceM,
        accuracyM:
          parsed.data.accuracy_m == null
            ? null
            : Math.round(parsed.data.accuracy_m),
        markedManually: false,
      })
      .onConflictDoNothing({
        target: [
          attendanceRecordsTable.sessionId,
          attendanceRecordsTable.rosterStudentId,
        ],
      })
      .returning();
    if (!record) {
      const [racedRecord] = await tx
        .select()
        .from(attendanceRecordsTable)
        .where(
          and(
            eq(attendanceRecordsTable.sessionId, matchedSession.sessionId),
            eq(attendanceRecordsTable.rosterStudentId, matchedSession.rosterStudentId),
          ),
        )
        .limit(1);
      if (!racedRecord) throw new Error("Attendance record could not be persisted.");
      return { kind: "already_recorded" as const, record: racedRecord };
    }

    await tx.insert(attendanceAuditTable).values({
      actorUserId: currentStudent.id,
      entityType: "attendance_record",
      entityId: record.id,
      action: "student_manual_checkin",
      details: {
        sessionId: matchedSession.sessionId,
        status: manualStatus,
        flags,
      },
    });
    return { kind: "recorded" as const };
  });

  if (result.kind === "session_closed") {
    res.status(409).json({
      error: {
        code: "SESSION_CLOSED",
        message: "This session has closed. New check-ins cannot be accepted.",
      },
    });
    return;
  }
  if (result.kind === "already_recorded") {
    res.json({
      success: true,
      alreadyCheckedIn: true,
      status: result.record.status,
      courseCode: matchedSession.courseCode,
      courseTitle: matchedSession.courseTitle,
      topic: matchedSession.topic,
      venue: matchedSession.venue,
      studentName: matchedSession.rosterFullName,
      indexNumber: matchedSession.rosterIndexNumber,
      flags: result.record.flags,
      markedAt: (result.record.markedAt ?? result.record.createdAt).toISOString(),
      message: `You are already marked ${result.record.status} for ${matchedSession.courseCode}.`,
    });
    return;
  }

  memoryStore.addSystemLog({
    level: "info",
    category: "checkin",
    message: `Student ${matchedSession.rosterIndexNumber} self-reported ${manualStatus} for ${matchedSession.courseCode}`,
    details: {
      sessionId: matchedSession.sessionId,
      indexNumber: matchedSession.rosterIndexNumber,
      status: manualStatus,
      flags,
    },
  });

  publishSessionLiveUpdate(matchedSession.sessionId);
  void publishStudentRealtimeUpdate({
    studentIds: [currentStudent.id],
    classId: matchedSession.classId,
    sessionId: matchedSession.sessionId,
    event: "attendance_updated",
  });
  res.json({
    success: true,
    alreadyCheckedIn: false,
    status: manualStatus,
    courseCode: matchedSession.courseCode,
    courseTitle: matchedSession.courseTitle,
    topic: matchedSession.topic,
    venue: matchedSession.venue,
    studentName: matchedSession.rosterFullName,
    indexNumber: matchedSession.rosterIndexNumber,
    flags,
    markedAt: now.toISOString(),
    message:
      manualStatus === "present"
        ? `Marked present at ${now.toLocaleTimeString("en-GH", { hour: "2-digit", minute: "2-digit" })}.`
        : manualStatus === "late"
          ? `Marked late arrival at ${now.toLocaleTimeString("en-GH", { hour: "2-digit", minute: "2-digit" })} — recorded as late.`
          : "Attendance recorded and sent to your lecturer for review.",
  });
});

// ---------------------------------------------------------------------------
// S9: Student Attendance History (PDF §6.2)
// ---------------------------------------------------------------------------

router.get("/v1/me/attendance", async (req, res): Promise<void> => {
  const currentStudent = getAuthenticatedStudent(req, res);
  if (!currentStudent) return;
  await synchronizeStudentRosterLinks(currentStudent.id);
  const indexQuery = currentStudent.indexNumber.toUpperCase();

  const [rows, enrolments] = await Promise.all([
    db
      .select({
        id: attendanceRecordsTable.id,
        status: attendanceRecordsTable.status,
        markedAt: attendanceRecordsTable.markedAt,
        startsAt: attendanceSessionsTable.startsAt,
        topic: attendanceSessionsTable.topic,
        venue: attendanceSessionsTable.venue,
        classId: attendanceClassesTable.id,
        courseCode: attendanceClassesTable.courseCode,
        courseTitle: attendanceClassesTable.courseTitle,
        department: attendanceClassesTable.department,
        programme: attendanceClassesTable.programme,
        level: attendanceClassesTable.level,
        semester: attendanceClassesTable.semester,
        academicYear: attendanceClassesTable.academicYear,
        archived: attendanceClassesTable.archived,
        ownerUserId: attendanceClassesTable.ownerUserId,
      })
      .from(studentClassesTable)
      .innerJoin(
        attendanceRecordsTable,
        eq(studentClassesTable.rosterStudentId, attendanceRecordsTable.rosterStudentId),
      )
      .innerJoin(
        attendanceSessionsTable,
        eq(attendanceRecordsTable.sessionId, attendanceSessionsTable.id),
      )
      .innerJoin(
        attendanceClassesTable,
        eq(attendanceSessionsTable.classId, attendanceClassesTable.id),
      )
      .where(
        and(
          eq(studentClassesTable.studentId, currentStudent.id),
          isNull(studentClassesTable.removedAt),
          matchesStudentDepartmentSql(currentStudent.department!),
        ),
      ),
    db
      .select({
        classId: attendanceClassesTable.id,
        courseCode: attendanceClassesTable.courseCode,
        courseTitle: attendanceClassesTable.courseTitle,
        department: attendanceClassesTable.department,
        programme: attendanceClassesTable.programme,
        level: attendanceClassesTable.level,
        semester: attendanceClassesTable.semester,
        academicYear: attendanceClassesTable.academicYear,
        archived: attendanceClassesTable.archived,
        ownerUserId: attendanceClassesTable.ownerUserId,
      })
      .from(studentClassesTable)
      .innerJoin(
        attendanceClassesTable,
        eq(studentClassesTable.classId, attendanceClassesTable.id),
      )
      .where(
        and(
          eq(studentClassesTable.studentId, currentStudent.id),
          isNull(studentClassesTable.removedAt),
          matchesStudentDepartmentSql(currentStudent.department!),
        ),
      ),
  ]);

  const lecturerNames = await resolveLecturerNames([
    ...rows.map((row) => row.ownerUserId),
    ...enrolments.map((row) => row.ownerUserId),
  ]);
  const currentTerm = await resolveCurrentAcademicPeriod(
    enrolments.length > 0 ? enrolments : rows,
  );
  const records = rows
    .sort(
      (a, b) =>
        (b.markedAt ?? b.startsAt).getTime() -
        (a.markedAt ?? a.startsAt).getTime(),
    )
    .map((record) => ({
      id: record.id,
      classId: record.classId,
      courseCode: record.courseCode,
      courseTitle: record.courseTitle,
      department: record.department,
      programme: record.programme,
      level: record.level,
      semester: record.semester,
      academicYear: record.academicYear,
      archived: record.archived,
      venue: record.venue,
      lecturerName: lecturerNames.get(record.ownerUserId) ?? "",
      topic: record.topic || "Lecture Session",
      date: record.startsAt.toISOString(),
      status: record.status,
      markedAt: record.markedAt?.toISOString() ?? null,
    }));

  const statsByClass = new Map<
    string,
    {
      total: number;
      attended: number;
      present: number;
      late: number;
      absent: number;
      excused: number;
      review: number;
    }
  >();
  for (const record of records) {
    const entry = statsByClass.get(record.classId) ?? {
      total: 0,
      attended: 0,
      present: 0,
      late: 0,
      absent: 0,
      excused: 0,
      review: 0,
    };
    entry.total += 1;
    if (record.status === "present") {
      entry.present += 1;
      entry.attended += 1;
    } else if (record.status === "late") {
      entry.late += 1;
      entry.attended += 1;
    } else if (record.status === "absent") {
      entry.absent += 1;
    } else if (record.status === "excused") {
      entry.excused += 1;
    } else {
      entry.review += 1;
    }
    statsByClass.set(record.classId, entry);
  }

  const enrolledCourses = enrolments
    .map((cls) => {
      const stats = statsByClass.get(cls.classId) ?? {
        total: 0,
        attended: 0,
        present: 0,
        late: 0,
        absent: 0,
        excused: 0,
        review: 0,
      };
      return {
        classId: cls.classId,
        courseCode: cls.courseCode,
        courseTitle: cls.courseTitle,
        department: cls.department,
        programme: cls.programme,
        level: cls.level,
        semester: cls.semester,
        academicYear: cls.academicYear,
        archived: cls.archived,
        lecturerName: lecturerNames.get(cls.ownerUserId) ?? "",
        totalSessions: stats.total,
        attendedCount: stats.attended,
        presentCount: stats.present,
        lateCount: stats.late,
        absentCount: stats.absent,
        excusedCount: stats.excused,
        reviewCount: stats.review,
        percentage:
          stats.total > 0 ? Math.round((stats.attended / stats.total) * 100) : 0,
      };
    })
    .sort((a, b) => {
      const yearCmp = b.academicYear.localeCompare(a.academicYear);
      if (yearCmp !== 0) return yearCmp;
      if (b.level !== a.level) return b.level - a.level;
      return a.courseCode.localeCompare(b.courseCode);
    });

  const totalSessions = records.length;
  const attendedCount = records.filter(
    (r) => r.status === "present" || r.status === "late",
  ).length;
  const percentage =
    totalSessions > 0 ? Math.round((attendedCount / totalSessions) * 100) : 0;

  res.json({
    studentIndex: indexQuery,
    currentSemester: currentTerm.semester,
    currentAcademicYear: currentTerm.academicYear,
    totalSessions,
    attendedCount,
    percentage,
    records,
    enrolledCourses,
  });
});

export default router;
