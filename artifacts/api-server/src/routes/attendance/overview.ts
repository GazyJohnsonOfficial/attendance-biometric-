import { randomInt, randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import ExcelJS from "exceljs";
import { Router, type IRouter } from "express";
import { z } from "zod";
import {
  GetAttendanceActivityResponse,
  GetAttendanceOverviewResponse,
  GetClassReportParams,
  GetClassReportResponse,
} from "@workspace/api-zod";
import {
  attendanceAuditTable,
  attendanceClassesTable,
  attendanceRecordsTable,
  attendanceRosterTable,
  attendanceSessionsTable,
  db,
} from "@workspace/db";
import requireLecturer from "../../middlewares/requireLecturer";
import {
  findOwnedClass,
  getClassItem,
  getLecturerDepartmentScope,
  getSessionItem,
  lecturerCanAccessDepartment,
  listOwnedClasses,
  writeAttendanceAudit,
} from "../../lib/attendance";
import { persistReferenceRequestWithAudit } from "../../lib/approvalQueues";
import { hasDatabaseConnection, memoryStore, type StoredLecturerProfile } from "../../lib/attendanceStore";
import {
  hashEmailVerificationCode,
  hashPassword,
  issuePersistentSessionToken,
  setAuthSessionCookie,
  verifyEmailVerificationCode,
} from "../../lib/authUtils";
import {
  createLecturerAccount,
  deleteLecturerAccount,
  hasLecturerDuplicate,
  updateLecturerAccount,
} from "../../lib/lecturerAccounts";
import { logger } from "../../lib/logger";
import {
  hasStudentEmailDeliverySettings,
  isStudentEmailDeliveryConfigured,
  sendLecturerVerificationEmail,
  sendNotificationEmails,
} from "../../lib/studentEmail";

const router: IRouter = Router();

const RegisterLecturerBody = z.object({
  staffId: z.string().trim().min(2).max(40),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().min(4).max(32),
  departments: z.array(z.string().trim().min(2).max(120)).min(1).max(10),
  password: z.string().min(6).max(128),
});

const VerifyLecturerRegistrationBody = z.object({
  challengeId: z.string().uuid(),
  code: z.string().trim().regex(/^\d{6}$/),
});

interface PendingLecturerRegistration {
  staffId: string;
  fullName: string;
  email: string;
  phone: string;
  departments: string[];
  passwordHash: string;
  codeHash: string;
  attempts: number;
  expiresAt: number;
}

const pendingLecturerRegistrations = new Map<string, PendingLecturerRegistration>();
const lecturerRegistrationRequests = new Map<string, number[]>();
const REGISTRATION_CODE_TTL_MS = 10 * 60_000;
const REGISTRATION_REQUEST_WINDOW_MS = 60 * 60_000;
const MAX_REGISTRATION_REQUESTS_PER_EMAIL = 3;
const MAX_REGISTRATION_CODE_ATTEMPTS = 5;

function pruneLecturerRegistrationState(now: number): void {
  for (const [challengeId, pending] of pendingLecturerRegistrations) {
    if (pending.expiresAt <= now) pendingLecturerRegistrations.delete(challengeId);
  }
  for (const [email, timestamps] of lecturerRegistrationRequests) {
    const recent = timestamps.filter((timestamp) => now - timestamp < REGISTRATION_REQUEST_WINDOW_MS);
    if (recent.length === 0) lecturerRegistrationRequests.delete(email);
    else lecturerRegistrationRequests.set(email, recent);
  }
}

router.get("/lecturer/register/departments", (_req, res): void => {
  const items = memoryStore.departmentRecords
    .filter((department) => department.active)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((department) => department.name);
  const allowedDomains = [
    ...new Set(
      memoryStore.adminSettings.allowedStaffDomains
        .map((domain) => domain.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  res.json({
    items,
    allowedDomains,
    allowPersonalEmails: memoryStore.adminSettings.allowPersonalStaffEmails,
  });
});

router.post("/lecturer/register", async (req, res): Promise<void> => {
  const parsed = RegisterLecturerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid registration details." });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const staffId = parsed.data.staffId.trim().toUpperCase();
  const fullName = parsed.data.fullName.trim().replace(/\s+/g, " ");
  const phone = parsed.data.phone.trim();
  const activeDepartments = new Set(
    memoryStore.departmentRecords
      .filter((department) => department.active)
      .map((department) => department.name.trim().toLowerCase()),
  );
  const departments = [...new Set(parsed.data.departments.map((department) => department.trim()))];
  if (
    departments.length === 0 ||
    departments.some((department) => !activeDepartments.has(department.toLowerCase()))
  ) {
    res.status(400).json({ error: "Select one or more active institutional departments." });
    return;
  }

  const allowedDomains = memoryStore.adminSettings.allowedStaffDomains;
  const emailDomain = email.split("@")[1] ?? "";
  if (
    !memoryStore.adminSettings.allowPersonalStaffEmails &&
    allowedDomains.length > 0 &&
    !allowedDomains.some((domain) => domain.trim().toLowerCase() === emailDomain)
  ) {
    res.status(400).json({
      error: `Staff email must belong to an approved institutional domain (${allowedDomains.join(", ")}).`,
    });
    return;
  }

  if (await hasLecturerDuplicate(email, staffId)) {
    res.status(409).json({ error: "An account with that email or staff ID already exists." });
    return;
  }

  const now = Date.now();
  pruneLecturerRegistrationState(now);
  const requests = lecturerRegistrationRequests.get(email) ?? [];
  if (requests.length >= MAX_REGISTRATION_REQUESTS_PER_EMAIL) {
    res.status(429).json({ error: "Too many verification requests. Try again later." });
    return;
  }

  const emailConfigured = isStudentEmailDeliveryConfigured();
  if (
    (!emailConfigured && process.env.NODE_ENV === "production") ||
    (hasStudentEmailDeliverySettings() && !emailConfigured)
  ) {
    res.status(503).json({ error: "Lecturer email verification is not configured." });
    return;
  }

  const code = String(randomInt(100000, 1000000));
  const challengeId = randomUUID();
  const pending: PendingLecturerRegistration = {
    staffId,
    fullName,
    email,
    phone,
    departments,
    passwordHash: hashPassword(parsed.data.password),
    codeHash: hashEmailVerificationCode(staffId, email, code),
    attempts: 0,
    expiresAt: now + REGISTRATION_CODE_TTL_MS,
  };
  for (const [id, existing] of pendingLecturerRegistrations) {
    if (existing.email === email) pendingLecturerRegistrations.delete(id);
  }
  pendingLecturerRegistrations.set(challengeId, pending);
  lecturerRegistrationRequests.set(email, [...requests, now]);

  if (emailConfigured) {
    try {
      await sendLecturerVerificationEmail({ email, fullName, code });
    } catch (error) {
      pendingLecturerRegistrations.delete(challengeId);
      logger.error({ err: error }, "Failed to send lecturer verification email");
      res.status(502).json({ error: "Could not send the verification email. Please try again." });
      return;
    }

    res.json({
      challengeId,
      message: "Verification code sent to your institutional email address.",
    });
    return;
  }

  memoryStore.addSystemLog({
    level: "auth",
    category: "security",
    message: `Lecturer development verification preview created for ${staffId}`,
    details: { email },
  });
  res.json({
    challengeId,
    message: "Development verification code created. Email delivery is not enabled.",
    previewVerificationCode: code,
  });
});

router.post("/lecturer/register/verify", async (req, res): Promise<void> => {
  const parsed = VerifyLecturerRegistrationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid verification request." });
    return;
  }

  const now = Date.now();
  pruneLecturerRegistrationState(now);
  const pending = pendingLecturerRegistrations.get(parsed.data.challengeId);
  if (!pending) {
    res.status(400).json({ error: "Verification code expired. Request a new code." });
    return;
  }
  if (
    !verifyEmailVerificationCode(
      pending.staffId,
      pending.email,
      parsed.data.code,
      pending.codeHash,
    )
  ) {
    pending.attempts += 1;
    if (pending.attempts >= MAX_REGISTRATION_CODE_ATTEMPTS) {
      pendingLecturerRegistrations.delete(parsed.data.challengeId);
      res.status(400).json({ error: "Too many incorrect codes. Request a new verification code." });
      return;
    }
    res.status(400).json({ error: "Invalid 6-digit verification code." });
    return;
  }

  if (await hasLecturerDuplicate(pending.email, pending.staffId)) {
    pendingLecturerRegistrations.delete(parsed.data.challengeId);
    res.status(409).json({ error: "An account with that email or staff ID already exists." });
    return;
  }

  const userId = randomUUID();
  const profile: StoredLecturerProfile = {
    userId,
    staffId: pending.staffId,
    fullName: pending.fullName,
    email: pending.email,
    phone: pending.phone,
    departments: pending.departments,
    reviewStatus: "not_yet_reviewed",
    emailVerified: true,
    lastActiveAt: new Date(),
  };
  await createLecturerAccount(profile, pending.passwordHash);
  try {
    await writeAttendanceAudit(userId, "lecturer", userId, "lecturer_registered", {
      staffId: profile.staffId,
      email: profile.email,
      departments: profile.departments,
    });
  } catch (error) {
    await deleteLecturerAccount(userId);
    throw error;
  }
  pendingLecturerRegistrations.delete(parsed.data.challengeId);

  const sessionTtlMs = 8 * 60 * 60 * 1000;
  const token = await issuePersistentSessionToken(
    {
      userId,
      email: profile.email,
      fullName: profile.fullName,
      role: "lecturer",
      departments: profile.departments,
    },
    sessionTtlMs,
  );
  setAuthSessionCookie(res, token, sessionTtlMs);
  res.status(201).json({
    token,
    accountType: "lecturer",
    user: {
      id: userId,
      fullName: profile.fullName,
      email: profile.email,
      role: "lecturer",
      staffId: profile.staffId,
      departments: profile.departments,
    },
  });
});

router.use(requireLecturer);

const UpdateProfileBody = z.object({
  staffId: z.string().trim().min(2).max(40).optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(254).optional(),
  phone: z.string().trim().min(4).max(32).optional(),
  departments: z.array(z.string().trim().min(2).max(120)).min(1).max(10).optional(),
});

router.get("/lecturer/profile", async (req, res): Promise<void> => {
  const profile = memoryStore.getOrCreateProfile(req.userId!);
  res.json(profile);
});

router.patch("/lecturer/profile", async (req, res): Promise<void> => {
  const parsed = UpdateProfileBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const profile = memoryStore.getOrCreateProfile(req.userId!);
  if (parsed.data.departments) {
    const activeDepts = new Set(
      memoryStore.departmentRecords.filter((d) => d.active).map((d) => d.name.toLowerCase()),
    );
    const valid = parsed.data.departments.filter((d) =>
      activeDepts.has(d.trim().toLowerCase()),
    );
    if (valid.length === 0) {
      res.status(400).json({ error: "Select at least one active institutional department." });
      return;
    }
    parsed.data.departments = valid;
  }
  const updated = await updateLecturerAccount(req.userId!, {
    ...parsed.data,
    lastActiveAt: new Date(),
  });
  if (!updated) {
    res.status(404).json({ error: "Lecturer profile not found." });
    return;
  }
  await writeAttendanceAudit(
    req.userId!,
    "lecturer",
    req.userId!,
    "profile_updated",
    { fields: Object.keys(parsed.data) },
  );
  res.json(updated);
});

const ReferenceRequestBody = z.object({
  type: z.enum(["course", "location"]),
  departmentName: z.string().trim().max(120).optional(),
  programmeName: z.string().trim().max(140).optional(),
  level: z.number().int().min(100).max(900).optional(),
  courseCode: z.string().trim().max(24).optional(),
  courseTitle: z.string().trim().max(160).optional(),
  locationName: z.string().trim().max(120).optional(),
  building: z.string().trim().max(120).optional(),
  note: z.string().trim().max(300).optional(),
});

router.get("/lists/requests", async (req, res): Promise<void> => {
  const items = memoryStore.referenceRequests
    .filter(
      (r) =>
        r.lecturerUserId === req.userId! &&
        (r.type !== "course" || lecturerCanAccessDepartment(req.userId!, r.departmentName ?? "")),
    )
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
    }));
  res.json(items);
});

router.post("/lists/requests", async (req, res): Promise<void> => {
  const parsed = ReferenceRequestBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  if (parsed.data.type === "course" && (!parsed.data.courseCode || !parsed.data.courseTitle)) {
    res.status(400).json({ error: "Enter both the missing course code and course title." });
    return;
  }
  if (parsed.data.type === "location" && !parsed.data.locationName) {
    res.status(400).json({ error: "Enter the missing lecture hall or location name." });
    return;
  }
  if (
    (parsed.data.type === "course" || parsed.data.departmentName) &&
    !lecturerCanAccessDepartment(req.userId!, parsed.data.departmentName ?? "")
  ) {
    res.status(403).json({ error: "Requests must belong to one of your selected departments." });
    return;
  }

  const profile = memoryStore.getOrCreateProfile(req.userId!);
  const item = {
    id: randomUUID(),
    type: parsed.data.type,
    lecturerUserId: profile.userId,
    lecturerName: profile.fullName,
    lecturerEmail: profile.email,
    departmentName: parsed.data.departmentName,
    programmeName: parsed.data.programmeName,
    level: parsed.data.level,
    courseCode: parsed.data.courseCode?.toUpperCase(),
    courseTitle: parsed.data.courseTitle,
    locationName: parsed.data.locationName,
    building: parsed.data.building,
    note: parsed.data.note,
    status: "pending" as const,
    createdAt: new Date(),
  };
  if (hasDatabaseConnection()) {
    await persistReferenceRequestWithAudit(item, req.userId!);
  } else {
    await writeAttendanceAudit(
      req.userId!,
      "reference_request",
      item.id,
      "reference_request_submitted",
      {
        type: item.type,
        courseCode: item.courseCode,
        locationName: item.locationName,
      },
    );
  }
  memoryStore.referenceRequests.unshift(item);
  memoryStore.persistSnapshot();

  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL?.trim() || "admin@school.edu.gh";
  const requestType = item.type === "course" ? "course" : "location";
  const requestedItem = item.type === "course"
    ? `${item.courseCode}: ${item.courseTitle}`
    : item.locationName ?? "location";
  const requestDetails = [
    `Requested item: ${requestedItem}`,
    item.departmentName ? `Department: ${item.departmentName}` : undefined,
    item.programmeName ? `Programme: ${item.programmeName}` : undefined,
    item.level ? `Level: ${item.level}` : undefined,
    item.building ? `Building: ${item.building}` : undefined,
    item.note ? `Lecturer note: ${item.note}` : undefined,
  ].filter((line): line is string => Boolean(line)).join("\n");
  const emailResults = await Promise.all([
    sendNotificationEmails(
      [{ email: adminEmail, fullName: "Super Administrator" }],
      `Rollcallgo: new ${requestType} request`,
      `A lecturer submitted a request that needs review.\n\n` +
        `Lecturer: ${item.lecturerName} (${item.lecturerEmail})\n` +
        `${requestDetails}\n\n` +
        "Review it in Academic Setup > Requests Inbox.",
    ),
    sendNotificationEmails(
      [{ email: item.lecturerEmail, fullName: item.lecturerName }],
      `Rollcallgo: your ${requestType} request was received`,
      `Your request for ${requestedItem}${item.departmentName ? ` in ${item.departmentName}` : ""} ` +
        "was received and is awaiting Super Admin review.",
    ),
  ]);
  const emailSentCount = emailResults.reduce((total, result) => total + result.sent, 0);
  const emailFailedCount = emailResults.reduce((total, result) => total + result.failed, 0);
  const emailDeliveryStatus = emailFailedCount === 0
    ? "sent"
    : emailSentCount > 0
      ? "partial"
      : emailResults.every((result) => result.status === "not_configured")
        ? "not_configured"
        : "failed";
  const emailDeliveryError = emailDeliveryStatus === "not_configured"
    ? "SMTP email delivery is not configured."
    : emailDeliveryStatus === "sent"
      ? undefined
      : "One or more request notification emails could not be sent.";
  if (emailDeliveryStatus !== "sent") {
    logger.warn(
      { requestId: item.id, emailDeliveryStatus, emailSentCount, emailFailedCount },
      "Reference request email notifications were not fully delivered.",
    );
  }

  res.status(201).json({
    ...item,
    createdAt: item.createdAt.toISOString(),
    resolvedAt: null,
    emailDeliveryStatus,
    emailSentCount,
    emailFailedCount,
    ...(emailDeliveryError ? { emailDeliveryError } : {}),
  });
});

router.get("/lists/:type", async (req, res): Promise<void> => {
  const { type } = req.params;
  if (type === "departments") {
    const active = memoryStore.departmentRecords
      .filter((d) => d.active)
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({
      items: active.map((d) => d.name),
      records: active.map((d) => ({ id: d.id, name: d.name, code: d.code })),
    });
    return;
  }
  if (type === "programmes") {
    const departmentScope = new Set(
      getLecturerDepartmentScope(req.userId!).map((department) => department.trim().toLowerCase()),
    );
    const activeDeptIds = new Set(
      memoryStore.departmentRecords.filter((d) => d.active).map((d) => d.id),
    );
    const active = memoryStore.programmeRecords
      .filter(
        (p) =>
          p.active &&
          activeDeptIds.has(p.departmentId) &&
          departmentScope.has(p.departmentName.trim().toLowerCase()),
      )
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({
      items: active.map((p) => p.name),
      records: active.map((p) => ({
        id: p.id,
        name: p.name,
        code: p.code,
        departmentId: p.departmentId,
        departmentName: p.departmentName,
      })),
    });
    return;
  }
  if (type === "courses") {
    const departmentScope = new Set(
      getLecturerDepartmentScope(req.userId!).map((department) => department.trim().toLowerCase()),
    );
    const activeDeptIds = new Set(
      memoryStore.departmentRecords.filter((d) => d.active).map((d) => d.id),
    );
    const active = memoryStore.courseRecords
      .filter(
        (c) =>
          c.active &&
          activeDeptIds.has(c.departmentId) &&
          departmentScope.has(c.departmentName.trim().toLowerCase()),
      )
      .sort((a, b) => a.code.localeCompare(b.code));
    res.json({
      items: active.map((c) => ({
        id: c.id,
        courseCode: c.code,
        courseTitle: c.title,
        department: c.departmentName,
        programme: c.programmeNames[0] ?? "",
        programmeNames: c.programmeNames,
        level: c.level,
      })),
    });
    return;
  }
  if (type === "locations") {
    const active = memoryStore.locationRecords
      .filter((l) => l.active)
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({
      items: active.map((loc) => {
        const learned = memoryStore.learnedLocations.find(
          (ll) => ll.name.toLowerCase() === loc.name.toLowerCase(),
        );
        return {
          id: loc.id,
          name: loc.name,
          building: loc.building,
          lat: learned?.lat ?? null,
          lng: learned?.lng ?? null,
          radiusM: learned?.lastRadiusM ?? memoryStore.adminSettings.defaultRadiusM,
        };
      }),
    });
    return;
  }
  if (type === "academic") {
    res.json({
      ...memoryStore.academicConfig,
      defaults: {
        attendanceThresholdPct: memoryStore.adminSettings.attendanceThresholdPct,
        defaultRadiusM: memoryStore.adminSettings.defaultRadiusM,
        maxRadiusM: memoryStore.adminSettings.maxRadiusM,
        allowLateStatus: memoryStore.adminSettings.allowLateStatus,
        lateAfterMinutesDefault: memoryStore.adminSettings.lateAfterMinutesDefault,
        allowStaticCodes: memoryStore.adminSettings.allowStaticCodes,
        rotatingCodeSeconds: memoryStore.adminSettings.rotatingCodeSeconds,
        privacyPolicyVersion: memoryStore.adminSettings.privacyPolicyVersion,
        privacyPolicyText: memoryStore.adminSettings.privacyPolicyText,
        consentNoticeText: memoryStore.adminSettings.consentNoticeText,
      },
    });
    return;
  }
  res.status(404).json({ error: "Unknown reference list type." });
});

router.get("/overview", async (req, res): Promise<void> => {
  const classrooms = await listOwnedClasses(req.userId!);

  const classIds = classrooms.map((classroom) => classroom.id);
  const classItems = await Promise.all(classrooms.map(getClassItem));
  const rosterCounts = new Map(
    classItems.map((classroom) => [classroom.id, classroom.rosterCount]),
  );
  const rosterCount = classItems.reduce(
    (total, classroom) => total + classroom.rosterCount,
    0,
  );
  const sessions =
    classIds.length > 0
      ? !hasDatabaseConnection()
        ? memoryStore.sessions
            .filter((s) => classIds.includes(s.classId))
            .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
        : await db
            .select()
            .from(attendanceSessionsTable)
            .where(inArray(attendanceSessionsTable.classId, classIds))
            .orderBy(desc(attendanceSessionsTable.startsAt))
      : [];

  const now = new Date();
  const thisWeekStart = startOfUtcWeek(now);
  const finalizedSessions = sessions.filter(
    (session) => session.status === "finalized",
  );
  const finalizedIds = finalizedSessions.map((session) => session.id);
  const finalRecords =
    finalizedIds.length > 0
      ? !hasDatabaseConnection()
        ? memoryStore.records
            .filter((r) => finalizedIds.includes(r.sessionId))
            .map((r) => ({ sessionId: r.sessionId, status: r.status }))
        : await db
            .select({
              sessionId: attendanceRecordsTable.sessionId,
              status: attendanceRecordsTable.status,
            })
            .from(attendanceRecordsTable)
            .where(inArray(attendanceRecordsTable.sessionId, finalizedIds))
      : [];
  const checkedInFinalRecords = finalRecords.filter(
    (record) => record.status === "present" || record.status === "excused",
  );
  const expectedForSession = (session: { classId: string; expectedStudents?: number }) => {
    const rosterCountForClass = rosterCounts.get(session.classId) ?? 0;
    return rosterCountForClass > 0 ? rosterCountForClass : (session.expectedStudents ?? 0);
  };
  const expectedFinal = finalizedSessions.reduce(
    (total, session) => total + expectedForSession(session),
    0,
  );
  const activeSessions = sessions.filter((session) => session.status === "open");
  const reviewSessionIds = sessions.map((session) => session.id);
  const reviewRecords =
    reviewSessionIds.length > 0
      ? !hasDatabaseConnection()
        ? memoryStore.records
            .filter(
              (r) =>
                reviewSessionIds.includes(r.sessionId) &&
                r.status === "needs_review",
            )
            .map((r) => ({ id: r.id }))
        : await db
            .select({ id: attendanceRecordsTable.id })
            .from(attendanceRecordsTable)
            .where(
              and(
                inArray(attendanceRecordsTable.sessionId, reviewSessionIds),
                eq(attendanceRecordsTable.status, "needs_review"),
              ),
            )
      : [];

  const attendanceByWeek = buildWeekBuckets(
    now,
    finalizedSessions,
    checkedInFinalRecords,
    rosterCounts,
  );
  const overview = {
    classCount: classrooms.length,
    rosterCount,
    sessionsThisWeek: sessions.filter(
      (session) =>
        session.startsAt >= thisWeekStart &&
        session.startsAt <= endOfUtcWeek(now),
    ).length,
    reviewCount: reviewRecords.length,
    attendanceRate:
      expectedFinal > 0
        ? Math.round((checkedInFinalRecords.length / expectedFinal) * 100)
        : null,
    attendanceByWeek,
    activeSessions: await Promise.all(
      activeSessions.map((session) => getSessionItem(session)),
    ),
  };

  res.json(GetAttendanceOverviewResponse.parse(overview));
});

router.get("/activity", async (req, res): Promise<void> => {
  const rawLimit = Number(req.query.limit ?? 12);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, rawLimit), 50) : 12;

  const ownedClasses = await listOwnedClasses(req.userId!, true);
  const ownedClassIds = new Set(ownedClasses.map((classroom) => classroom.id));
  const ownedSessionIds = new Set(
    !hasDatabaseConnection()
      ? memoryStore.sessions
          .filter((session) => ownedClassIds.has(session.classId))
          .map((session) => session.id)
      : (ownedClasses.length > 0
          ? await db
              .select({ id: attendanceSessionsTable.id })
              .from(attendanceSessionsTable)
              .where(inArray(attendanceSessionsTable.classId, [...ownedClassIds]))
          : []
        ).map((session) => session.id),
  );
  const classTitleByCourseCode = new Map(
    ownedClasses.map((item) => [item.courseCode.toUpperCase(), item.courseTitle]),
  );

  const recentEvents = !hasDatabaseConnection()
    ? memoryStore.audits
        .filter((e) => e.actorUserId === req.userId!)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, Math.max(limit * 10, 100))
    : await db
        .select()
        .from(attendanceAuditTable)
        .where(eq(attendanceAuditTable.actorUserId, req.userId!))
        .orderBy(desc(attendanceAuditTable.createdAt))
        .limit(Math.max(limit * 10, 100));
  const events = recentEvents
    .filter((event) => {
      const details = event.details ?? {};
      const classId = typeof details.classId === "string" ? details.classId : "";
      const sessionId = typeof details.sessionId === "string" ? details.sessionId : "";
      return (
        (event.entityType === "lecturer" && event.entityId === req.userId) ||
        ownedClassIds.has(event.entityId) ||
        ownedSessionIds.has(event.entityId) ||
        ownedClassIds.has(classId) ||
        ownedSessionIds.has(sessionId)
      );
    })
    .slice(0, limit);

  res.json(
    GetAttendanceActivityResponse.parse(
      events.map((event) => {
        const details = event.details ?? {};
        const detail = describeActivity(event.action, details, classTitleByCourseCode);
        return {
          id: event.id,
          action: labelActivity(event.action),
          detail,
          occurredAt: event.createdAt,
          tone:
            event.action.includes("dispute") ||
            event.action.includes("reopened") ||
            event.action.includes("removed")
              ? "warning"
              : event.action.includes("created") ||
                  event.action.includes("committed") ||
                  event.action.includes("finalized") ||
                  event.action.includes("confirmed")
                ? "success"
                : "neutral",
        };
      }),
    ),
  );
});

router.get("/lecturer/notifications", async (req, res): Promise<void> => {
  const now = new Date();
  const ownedClasses = await listOwnedClasses(req.userId!, true);

  const ownedClassIds = new Set(ownedClasses.map((c) => c.id));
  const ownedClassById = new Map(ownedClasses.map((c) => [c.id, c]));
  const ownedCourseCodes = new Set(ownedClasses.map((c) => c.courseCode.toUpperCase()));
  const classTitleByCourseCode = new Map(
    ownedClasses.map((c) => [c.courseCode.toUpperCase(), c.courseTitle]),
  );
  const classNameForCode = (courseCode: string) =>
    classTitleByCourseCode.get(courseCode.toUpperCase()) ?? courseCode;

  const ownedSessions: Array<{
    id: string;
    classId: string;
    topic: string;
    status: string;
    endsAt: Date;
  }> = !hasDatabaseConnection()
    ? memoryStore.sessions.filter((s) => ownedClassIds.has(s.classId))
    : ownedClasses.length > 0
      ? await db
          .select({
            id: attendanceSessionsTable.id,
            classId: attendanceSessionsTable.classId,
            topic: attendanceSessionsTable.topic,
            status: attendanceSessionsTable.status,
            endsAt: attendanceSessionsTable.endsAt,
          })
          .from(attendanceSessionsTable)
          .where(inArray(attendanceSessionsTable.classId, ownedClasses.map((c) => c.id)))
      : [];

  type LecturerNotification = {
    id: string;
    type: "unfinalised_session" | "dispute" | "photo_request" | "reference_request" | "announcement";
    title: string;
    detail: string;
    tone: "warning" | "success" | "neutral";
    href: string;
    createdAt: string;
  };

  const notifications: LecturerNotification[] = [];

  for (const s of ownedSessions) {
    const isPastEnd = s.endsAt.getTime() < now.getTime();
    if (s.status === "closed" || (s.status === "open" && isPastEnd)) {
      const cls = ownedClassById.get(s.classId);
      notifications.push({
        id: `unfinalised-${s.id}`,
        type: "unfinalised_session",
        title: `Session left unfinalised · ${cls?.courseTitle ?? "Class"}`,
        detail: `${s.topic} (${s.status === "closed" ? "Closed, awaiting finalization" : "Ended, still open"})`,
        tone: "warning",
        href: `/sessions/${s.id}`,
        createdAt: s.endsAt.toISOString(),
      });
    }
  }

  for (const d of memoryStore.disputes) {
    if (!ownedClassIds.has(d.classId)) continue;
    notifications.push({
      id: `dispute-${d.id}`,
      type: "dispute",
      title:
        d.status === "open"
          ? `Identity dispute open · ${classNameForCode(d.courseCode)}`
          : `Identity dispute resolved · ${classNameForCode(d.courseCode)}`,
      detail: `${d.studentName} (${d.studentIndex}) — ${
        d.status === "open"
          ? "Check-in locked pending admin resolution."
          : `Resolution: ${d.resolution ?? "resolved"}${d.resolutionNote ? ` · ${d.resolutionNote}` : ""}`
      }`,
      tone: d.status === "open" ? "warning" : "success",
      href: ownedClassIds.has(d.classId) ? `/classes/${d.classId}` : "/classes",
      createdAt: (d.resolvedAt ?? d.createdAt).toISOString(),
    });
  }

  for (const pr of memoryStore.photoRecaptureRequests) {
    if (
      !lecturerCanAccessDepartment(req.userId!, pr.department) ||
      !ownedCourseCodes.has(pr.courseCode.toUpperCase())
    ) {
      continue;
    }
    notifications.push({
      id: `photo-recapture-${pr.id}`,
      type: "photo_request",
      title: `Photo recapture ${pr.status} · ${classNameForCode(pr.courseCode)}`,
      detail: `Student ${pr.studentIndex}: ${pr.reason}`,
      tone: pr.status === "rejected" ? "warning" : pr.status === "approved" ? "success" : "neutral",
      href: "/classes",
      createdAt: (pr.resolvedAt ?? pr.requestedAt).toISOString(),
    });
  }

  for (const rr of memoryStore.referenceRequests) {
    if (rr.lecturerUserId !== req.userId!) continue;
    if (rr.type === "course" && !lecturerCanAccessDepartment(req.userId!, rr.departmentName ?? "")) continue;
    const label = rr.type === "course" ? rr.courseTitle?.trim() || "Course" : rr.locationName ?? "Venue";
    const requestType = rr.type === "course" ? "Course" : "Location";
    const isPending = rr.status === "pending";
    notifications.push({
      id: `ref-req-${rr.id}`,
      type: "reference_request",
      title: isPending ? `${requestType} request submitted` : `${requestType} request ${rr.status}`,
      detail: isPending
        ? `${label}${rr.departmentName ? ` · ${rr.departmentName}` : ""} — awaiting Super Admin review.`
        : `${label}${rr.adminNote ? ` · ${rr.adminNote}` : ""}`,
      tone: isPending ? "neutral" : rr.status === "approved" ? "success" : "warning",
      href: "/classes",
      createdAt: (rr.resolvedAt ?? rr.createdAt).toISOString(),
    });
  }

  for (const announcement of memoryStore.announcements) {
    if (announcement.audience !== "all_lecturers") continue;
    notifications.push({
      id: `announcement-${announcement.id}`,
      type: "announcement",
      title: announcement.title,
      detail: announcement.message,
      tone: "neutral",
      href: "/app",
      createdAt: announcement.sentAt.toISOString(),
    });
  }

  notifications.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  res.json(notifications.slice(0, 20));
});

async function buildClassReportData(classId: string, threshold: number) {
  const [roster, sessions] = !hasDatabaseConnection()
    ? [
        memoryStore.roster
          .filter((r) => r.classId === classId)
          .sort((a, b) => a.fullName.localeCompare(b.fullName)),
        memoryStore.sessions
          .filter((s) => s.classId === classId && s.status === "finalized")
          .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()),
      ]
    : await Promise.all([
        db
          .select()
          .from(attendanceRosterTable)
          .where(eq(attendanceRosterTable.classId, classId))
          .orderBy(attendanceRosterTable.fullName),
        db
          .select()
          .from(attendanceSessionsTable)
          .where(
            and(
              eq(attendanceSessionsTable.classId, classId),
              eq(attendanceSessionsTable.status, "finalized"),
            ),
          )
          .orderBy(attendanceSessionsTable.startsAt),
      ]);

  const sessionIds = sessions.map((session) => session.id);
  const records =
    sessionIds.length > 0
      ? !hasDatabaseConnection()
        ? memoryStore.records
            .filter((r) => sessionIds.includes(r.sessionId))
            .map((r) => ({
              sessionId: r.sessionId,
              rosterStudentId: r.rosterStudentId,
              status: r.status,
            }))
        : await db
            .select({
              sessionId: attendanceRecordsTable.sessionId,
              rosterStudentId: attendanceRecordsTable.rosterStudentId,
              status: attendanceRecordsTable.status,
            })
            .from(attendanceRecordsTable)
            .where(inArray(attendanceRecordsTable.sessionId, sessionIds))
      : [];

  const studentSummaries = roster.map((student) => {
    const attended = records.filter(
      (record) =>
        record.rosterStudentId === student.id &&
        (record.status === "present" || record.status === "excused"),
    ).length;
    const percentage =
      sessions.length > 0
        ? Math.round((attended / sessions.length) * 100)
        : 0;
    return {
      fullName: student.fullName,
      indexNumber: student.indexNumber,
      attended,
      total: sessions.length,
      percentage,
    };
  });

  const sessionTrend = sessions.map((s) => {
    const attended = records.filter(
      (r) =>
        r.sessionId === s.id &&
        (r.status === "present" || r.status === "excused"),
    ).length;
    const total = roster.length > 0 ? roster.length : s.expectedStudents;
    const percentage = total > 0 ? Math.round((attended / total) * 100) : 0;
    return {
      sessionId: s.id,
      label: s.startsAt.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
      topic: s.topic,
      percentage,
      attended,
      total,
    };
  });

  return {
    classId,
    attendanceThreshold: threshold,
    totalSessions: sessions.length,
    sessionTrend,
    students: studentSummaries,
    belowThreshold:
      sessions.length > 0
        ? studentSummaries.filter(
            (student) => student.percentage < threshold,
          )
        : [],
  };
}

router.get(
  "/classes/:classId/reports/summary",
  async (req, res): Promise<void> => {
    const params = GetClassReportParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const classroom = await findOwnedClass(params.data.classId, req.userId!, true);
    if (!classroom) {
      res.status(404).json({ error: "Class not found." });
      return;
    }
    const rawThreshold = Number(req.query.threshold ?? 75);
    const threshold = Number.isFinite(rawThreshold)
      ? Math.min(Math.max(50, Math.round(rawThreshold)), 100)
      : 75;

    const reportData = await buildClassReportData(classroom.id, threshold);
    res.json(GetClassReportResponse.parse(reportData));
  },
);

router.get(
  "/classes/:classId/reports/export",
  async (req, res): Promise<void> => {
    const params = GetClassReportParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const classroom = await findOwnedClass(params.data.classId, req.userId!, true);
    if (!classroom) {
      res.status(404).json({ error: "Class not found." });
      return;
    }
    const rawThreshold = Number(req.query.threshold ?? 75);
    const threshold = Number.isFinite(rawThreshold)
      ? Math.min(Math.max(50, Math.round(rawThreshold)), 100)
      : 75;
    const format = req.query.format === "csv" ? "csv" : "xlsx";

    const reportData = await buildClassReportData(classroom.id, threshold);
    const safeName = `${classroom.courseTitle.toLowerCase().replace(/[^a-z0-9_-]+/g, "-")}-attendance-report`;

    if (format === "csv") {
      const escapeCsv = (val: string | number) =>
        `"${String(val).replaceAll('"', '""')}"`;
      const csv = [
        [
          "full_name",
          "index_number",
          "attended_sessions",
          "total_sessions",
          "attendance_percentage",
          "below_threshold",
        ].join(","),
        ...reportData.students.map((st) =>
          [
            st.fullName,
            st.indexNumber,
            st.attended,
            st.total,
            `${st.percentage}%`,
            st.percentage < threshold ? "YES" : "NO",
          ]
            .map(escapeCsv)
            .join(","),
        ),
      ].join("\n");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${safeName}.csv"`,
      );
      res.send(csv);
      return;
    }

    const workbook = new ExcelJS.Workbook();
    const summarySheet = workbook.addWorksheet("Student Summary");
    summarySheet.addRow([
      `${classroom.courseTitle} (${classroom.semester} ${classroom.academicYear})`,
    ]);
    summarySheet.addRow([
      `Threshold: ${threshold}%`,
      `Finalized Sessions: ${reportData.totalSessions}`,
      `Students Below Threshold: ${reportData.belowThreshold.length}`,
    ]);
    summarySheet.addRow([]);
    summarySheet.addRow([
      "Full Name",
      "Index Number",
      "Attended Sessions",
      "Total Sessions",
      "Attendance %",
      "Status",
    ]);
    summarySheet.getRow(4).font = { bold: true };
    for (const st of reportData.students) {
      summarySheet.addRow([
        st.fullName,
        st.indexNumber,
        st.attended,
        st.total,
        `${st.percentage}%`,
        st.percentage < threshold ? `Below ${threshold}%` : "On Track",
      ]);
    }
    summarySheet.columns.forEach((col) => {
      col.width = 22;
    });

    const trendSheet = workbook.addWorksheet("Session Breakdown");
    trendSheet.addRow(["Date", "Topic", "Attended", "Roster Size", "Attendance %"]);
    trendSheet.getRow(1).font = { bold: true };
    for (const s of reportData.sessionTrend) {
      trendSheet.addRow([s.label, s.topic, s.attended, s.total, `${s.percentage}%`]);
    }
    trendSheet.columns.forEach((col) => {
      col.width = 24;
    });

    const buffer = await workbook.xlsx.writeBuffer();
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeName}.xlsx"`,
    );
    res.send(Buffer.from(buffer));
  },
);

export default router;

function startOfUtcWeek(date: Date): Date {
  const result = new Date(date);
  result.setUTCHours(0, 0, 0, 0);
  result.setUTCDate(result.getUTCDate() - ((result.getUTCDay() + 6) % 7));
  return result;
}

function endOfUtcWeek(date: Date): Date {
  const result = startOfUtcWeek(date);
  result.setUTCDate(result.getUTCDate() + 7);
  result.setUTCMilliseconds(result.getUTCMilliseconds() - 1);
  return result;
}

function buildWeekBuckets(
  now: Date,
  sessions: Array<{
    id: string;
    classId: string;
    expectedStudents?: number;
    startsAt: Date;
  }>,
  attendedRecords: Array<{ sessionId: string }>,
  rosterCounts: Map<string, number>,
) {
  const currentWeek = startOfUtcWeek(now);
  return Array.from({ length: 6 }, (_, index) => {
    const weekStart = new Date(currentWeek);
    weekStart.setUTCDate(weekStart.getUTCDate() - (5 - index) * 7);
    const weekEnd = new Date(weekStart);
    weekEnd.setUTCDate(weekEnd.getUTCDate() + 7);
    const weekSessions = sessions.filter(
      (session) => session.startsAt >= weekStart && session.startsAt < weekEnd,
    );
    const sessionIds = new Set(weekSessions.map((session) => session.id));
    const attended = attendedRecords.filter((record) =>
      sessionIds.has(record.sessionId),
    ).length;
    const expected = weekSessions.reduce(
      (total, session) => {
        const rosterCountForClass = rosterCounts.get(session.classId) ?? 0;
        return total + (rosterCountForClass > 0 ? rosterCountForClass : (session.expectedStudents ?? 0));
      },
      0,
    );
    const label = weekStart.toLocaleDateString("en-GB", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });

    return {
      week: label,
      attended,
      expected,
    };
  });
}

function labelActivity(action: string): string {
  const labels: Record<string, string> = {
    class_created: "Class created",
    class_copied: "Class copied to new semester",
    class_updated: "Class details updated",
    class_archived: "Class archive status changed",
    roster_committed: "Roster saved",
    student_invite_email_delivery: "Roster invitation email delivery",
    student_invite_email_sent: "Legacy invite email log (delivery unverified)",
    roster_high_unmatched_alert: "High unmatched roster alert",
    student_added: "Student added to roster",
    student_updated: "Roster student updated",
    student_removed: "Student removed from roster",
    photo_view_logged: "Identity check viewed",
    photo_confirmed: "Registration photo confirmed",
    photo_disputed: "Identity photo disputed",
    session_created: "Attendance session created",
    session_scheduled_email_delivery: "Scheduled session email delivery",
    session_scheduled_email_sent: "Legacy schedule email log (delivery unverified)",
    session_opened: "Scheduled session opened",
    session_opened_push_delivery: "Session open push delivery",
    session_opened_push_sent: "Legacy push log (delivery unverified)",
    session_extended: "Session window extended",
    session_closed: "Session closed",
    session_reopened: "Session reopened",
    session_finalized: "Attendance finalized",
    manual_mark: "Manual mark recorded",
    review_decision: "Review decision saved",
    bulk_review_decision: "Bulk attendance updated",
    lecturer_registered: "Lecturer account registered",
    profile_updated: "Lecturer profile updated",
  };
  return labels[action] ?? "Attendance activity";
}

function describeActivity(
  action: string,
  details: Record<string, unknown>,
  classTitleByCourseCode: ReadonlyMap<string, string>,
): string {
  const courseCode = typeof details.courseCode === "string" ? details.courseCode : "";
  const course = classTitleByCourseCode.get(courseCode.toUpperCase()) ?? courseCode;
  const index = typeof details.indexNumber === "string" ? details.indexNumber : "";
  const rowCount =
    typeof details.rowCount === "number" ? details.rowCount : undefined;
  const absencesAdded =
    typeof details.absencesAdded === "number" ? details.absencesAdded : undefined;
  const minutesAdded =
    typeof details.minutesAdded === "number" ? details.minutesAdded : undefined;
  const bulkCount = typeof details.count === "number" ? details.count : undefined;
  const bulkStatus = typeof details.status === "string" ? details.status : undefined;

  if (action === "lecturer_registered") {
    const staffId = typeof details.staffId === "string" ? details.staffId : "";
    return `${staffId ? `Staff ID ${staffId} · ` : ""}Pending admin review (instant access active)`;
  }
  if (action === "class_copied") {
    const sem = typeof details.semester === "string" ? details.semester : "";
    const yr = typeof details.academicYear === "string" ? details.academicYear : "";
    const copiedRoster = typeof details.copiedRosterCount === "number" ? details.copiedRosterCount : 0;
    return `${course ? `${course} · ` : ""}${sem} ${yr} (${copiedRoster} students copied)`.trim();
  }
  if (
    action === "student_invite_email_delivery" ||
    action === "session_scheduled_email_delivery" ||
    action === "session_opened_push_delivery"
  ) {
    const status = typeof details.status === "string" ? details.status : "unknown";
    const sent = typeof details.sent === "number" ? details.sent : 0;
    const failed = typeof details.failed === "number" ? details.failed : 0;
    return `${course ? `${course} · ` : ""}${status}: ${sent} sent, ${failed} failed`;
  }
  if (
    action === "student_invite_email_sent" ||
    action === "session_scheduled_email_sent" ||
    action === "session_opened_push_sent"
  ) {
    return "Legacy notification log; delivery was not verified";
  }
  if (action === "roster_high_unmatched_alert") {
    const unmatched = typeof details.unmatchedCount === "number" ? details.unmatchedCount : 0;
    const total = typeof details.totalCount === "number" ? details.totalCount : 0;
    return `${course ? `${course} · ` : ""}${unmatched} of ${total} rows not matched to registered accounts`;
  }
  if (action === "bulk_review_decision" && bulkCount !== undefined && bulkStatus) {
    return `${bulkCount} student${bulkCount === 1 ? "" : "s"} marked ${bulkStatus}`;
  }
  if (action === "roster_committed" && rowCount !== undefined) {
    return `${course ? `${course} · ` : ""}${rowCount} roster rows saved`;
  }
  if (action === "session_finalized" && absencesAdded !== undefined) {
    return `${absencesAdded} unmarked students set absent`;
  }
  if (action === "session_extended" && minutesAdded !== undefined) {
    return `Extended by ${minutesAdded} minutes`;
  }
  if (action === "photo_disputed" && index) {
    return `${course ? `${course} · ` : ""}Index ${index} locked for dispute`;
  }
  if (action === "photo_confirmed" && index) {
    return `${course ? `${course} · ` : ""}Index ${index} identity confirmed`;
  }
  if ((action === "student_added" || action === "student_updated" || action === "student_removed") && index) {
    return `${course ? `${course} · ` : ""}Index ${index}`;
  }
  if (course) {
    return course;
  }
  if (action === "manual_mark" && index) {
    return `Index ${index}`;
  }
  return "Your attendance workspace was updated";
}
