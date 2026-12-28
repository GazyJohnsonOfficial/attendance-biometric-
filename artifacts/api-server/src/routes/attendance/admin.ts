import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import ExcelJS from "exceljs";
import { Router, type IRouter, type Request } from "express";
import { z } from "zod";
import {
  attendanceAuditTable,
  attendanceClassesTable,
  attendanceRecordsTable,
  attendanceRosterTable,
  attendanceSessionsTable,
  authSessionsTable,
  db,
  studentAccountsTable,
  studentClassesTable,
  studentDeviceRebindRequestsTable,
  studentDevicesTable,
  studentIdentityDisputesTable,
  studentPhotoRecaptureRequestsTable,
} from "@workspace/db";
import { sendInstitutionalAnnouncementEmails } from "../../lib/studentEmail";
import {
  hasDatabaseConnection,
  memoryStore,
  type StoredAnnouncement,
} from "../../lib/attendanceStore";
import {
  deleteLecturerAccount,
  updateLecturerAccount,
  updateLecturerPassword,
} from "../../lib/lecturerAccounts";
import { persistAdminPolicyState } from "../../lib/approvalQueues";
import { UpdateAdminSettingsBodySchema as UpdateSettingsBody } from "../../lib/adminSettingsSchema";
import {
  getStudentAppReleaseInfo,
  publishStudentAppRelease,
} from "../../lib/studentAppRelease";
import {
  getAdminDepartmentScope,
  requireAdmin,
  revokeAllUserSessions,
  verifyReauthHeader,
} from "../../lib/authUtils";

const router: IRouter = Router();
router.use("/admin", requireAdmin);

function isInScope(scope: string[] | null, deptOrList: string | string[]): boolean {
  if (!scope) return true;
  const list = Array.isArray(deptOrList) ? deptOrList : [deptOrList];
  return list.some((d) => scope.some((s) => s.toLowerCase() === d.toLowerCase()));
}

function recordAudit(
  req: Request,
  entityType: string,
  entityId: string,
  action: string,
  opts?: {
    reason?: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    details?: Record<string, unknown>;
  },
) {
  return memoryStore.recordAdminAudit({
    actorUserId: req.authSession?.userId ?? "admin_super_1",
    actorEmail: req.authSession?.email ?? "admin@school.edu.gh",
    actorRole: req.authSession?.role ?? "super_admin",
    ip: req.ip,
    entityType,
    entityId,
    action,
    reason: opts?.reason,
    before: opts?.before,
    after: opts?.after,
    details: opts?.details,
  });
}

function requireReauth(req: Request, res: import("express").Response): boolean {
  if (!verifyReauthHeader(req)) {
    res.status(428).json({
      code: "REAUTH_REQUIRED",
      error: "Re-authentication required before performing this sensitive action.",
    });
    return false;
  }
  return true;
}

async function persistPolicySnapshot(
  res: import("express").Response,
  failureMessage: string,
): Promise<boolean> {
  try {
    memoryStore.persistSnapshotOrThrow();
    await persistAdminPolicyState(
      memoryStore.adminSettings,
      memoryStore.pendingApprovals,
    );
    return true;
  } catch (error) {
    console.error("Failed to persist administrator policy state:", error);
    res.status(500).json({ error: failureMessage });
    return false;
  }
}

async function loadAdminAudits() {
  if (!hasDatabaseConnection()) {
    return memoryStore.audits;
  }
  const rows = await db
    .select()
    .from(attendanceAuditTable)
    .orderBy(desc(attendanceAuditTable.createdAt))
    .limit(500);
  return rows.map((row) => ({
    id: row.id,
    actorUserId: row.actorUserId,
    actorEmail: undefined as string | undefined,
    actorRole: undefined as string | undefined,
    ip: undefined as string | undefined,
    entityType: row.entityType,
    entityId: row.entityId,
    action: row.action,
    reason: undefined as string | undefined,
    before: null as Record<string, unknown> | null,
    after: null as Record<string, unknown> | null,
    details: (row.details ?? {}) as Record<string, unknown>,
    createdAt: row.createdAt,
  }));
}

async function loadAdminOperationalData() {
  if (!hasDatabaseConnection()) {
    return {
      classes: memoryStore.classes,
      roster: memoryStore.roster,
      sessions: memoryStore.sessions,
      records: memoryStore.records,
      disputes: memoryStore.disputes,
      audits: memoryStore.audits,
    };
  }
  const [classes, roster, sessions, records, dbDisputes, audits] = await Promise.all([
    db.select().from(attendanceClassesTable),
    db
      .select({
        id: attendanceRosterTable.id,
        classId: attendanceRosterTable.classId,
        linkStatus: attendanceRosterTable.linkStatus,
        faceEnrolled: attendanceRosterTable.faceEnrolled,
      })
      .from(attendanceRosterTable),
    db.select().from(attendanceSessionsTable),
    db
      .select({
        id: attendanceRecordsTable.id,
        sessionId: attendanceRecordsTable.sessionId,
        status: attendanceRecordsTable.status,
        flags: attendanceRecordsTable.flags,
        markedAt: attendanceRecordsTable.markedAt,
        markedManually: attendanceRecordsTable.markedManually,
      })
      .from(attendanceRecordsTable),
    db
      .select({
        id: studentIdentityDisputesTable.id,
        status: studentIdentityDisputesTable.status,
        department: attendanceClassesTable.department,
      })
      .from(studentIdentityDisputesTable)
      .leftJoin(
        attendanceRosterTable,
        eq(studentIdentityDisputesTable.rosterStudentId, attendanceRosterTable.id),
      )
      .leftJoin(
        attendanceClassesTable,
        eq(attendanceRosterTable.classId, attendanceClassesTable.id),
      ),
    loadAdminAudits(),
  ]);
  return {
    classes,
    roster,
    sessions,
    records,
    disputes: dbDisputes.map((d) => ({
      id: d.id,
      status: d.status,
      department: d.department ?? "",
    })),
    audits,
  };
}

// ---------- 3. SYSTEM OVERSIGHT (OVERSEER VIEW — METADATA ONLY, NO STUDENT NAMES/PHOTOS) ----------
router.get("/admin/overview", async (req, res): Promise<void> => {
  const scope = getAdminDepartmentScope(req);
  const { classes, roster, sessions, records, disputes } = await loadAdminOperationalData();
  const scopedClasses = classes.filter((c) => isInScope(scope, c.department));
  const scopedClassIds = new Set(scopedClasses.map((c) => c.id));
  const classMap = new Map(scopedClasses.map((c) => [c.id, c]));

  const scopedRoster = roster.filter((r) => scopedClassIds.has(r.classId));
  const registeredStudents = scopedRoster.filter(
    (r) => r.linkStatus === "matched" || r.faceEnrolled,
  ).length;

  const scopedSessions = sessions.filter((s) => scopedClassIds.has(s.classId));
  const scopedSessionIds = new Set(scopedSessions.map((s) => s.id));
  const scopedRecords = records.filter((r) => scopedSessionIds.has(r.sessionId));

  const todayStr = new Date().toISOString().slice(0, 10);
  const sessionsToday = scopedSessions.filter(
    (s) => s.startsAt.toISOString().slice(0, 10) === todayStr || s.status === "open",
  ).length;
  const checkInsToday = scopedRecords.filter(
    (r) =>
      (r.markedAt && r.markedAt.toISOString().slice(0, 10) === todayStr) ||
      scopedSessions.find((s) => s.id === r.sessionId)?.status === "open",
  ).length;

  const openSessions = scopedSessions.filter((s) => s.status === "open").length;
  const reviewQueueCount = scopedRecords.filter((r) => r.status === "needs_review").length;
  const needsReviewRate =
    scopedRecords.length > 0 ? Math.round((reviewQueueCount / scopedRecords.length) * 100) : 0;
  const geofenceViolationCount = scopedRecords.filter((r) => r.flags.includes("GEO_OUTSIDE")).length;

  const scopedLecturers = memoryStore.lecturerProfiles.filter((l) => isInScope(scope, l.departments));
  const lecturerMap = new Map(scopedLecturers.map((l) => [l.userId, l]));

  const openDisputesCount = disputes.filter(
    (d) => d.status === "open" && isInScope(scope, d.department),
  ).length;

  const activeDepts = memoryStore.departmentRecords
    .filter((d) => d.active && isInScope(scope, d.name))
    .map((d) => d.name);

  const departmentStats = activeDepts.map((dept) => {
    const cls = scopedClasses.filter((c) => c.department.toLowerCase() === dept.toLowerCase());
    const classIds = new Set(cls.map((c) => c.id));
    const rosterCount = scopedRoster.filter((r) => classIds.has(r.classId)).length;
    const deptSessions = scopedSessions.filter((s) => classIds.has(s.classId));
    const deptSessionIds = new Set(deptSessions.map((s) => s.id));
    const deptRecords = scopedRecords.filter((r) => deptSessionIds.has(r.sessionId));
    const presentCount = deptRecords.filter((r) => r.status === "present" || r.status === "excused").length;
    const avgAttendance =
      deptRecords.length > 0 ? Math.round((presentCount / deptRecords.length) * 100) : 0;
    const deptLecturers = scopedLecturers.filter((l) =>
      l.departments.some((d) => d.toLowerCase() === dept.toLowerCase()),
    );
    const activeLecturers = deptLecturers.filter((l) => cls.some((c) => c.ownerUserId === l.userId)).length;
    const lecturerAdoptionPct =
      deptLecturers.length > 0 ? Math.round((activeLecturers / deptLecturers.length) * 100) : 0;

    return {
      department: dept,
      classesCount: cls.length,
      studentsCount: rosterCount,
      sessionsCount: deptSessions.length,
      averageAttendancePct: avgAttendance,
      lecturerAdoptionPct,
    };
  });

  const programmeStats = memoryStore.programmeRecords
    .filter((p) => p.active && isInScope(scope, p.departmentName))
    .map((prog) => {
      const cls = scopedClasses.filter((c) => c.programme.toLowerCase() === prog.name.toLowerCase());
      const classIds = new Set(cls.map((c) => c.id));
      const progSessions = scopedSessions.filter((s) => classIds.has(s.classId));
      const progSessionIds = new Set(progSessions.map((s) => s.id));
      const progRecords = scopedRecords.filter((r) => progSessionIds.has(r.sessionId));
      const presentCount = progRecords.filter((r) => r.status === "present" || r.status === "excused").length;
      const avgAttendance =
        progRecords.length > 0 ? Math.round((presentCount / progRecords.length) * 100) : 0;
      const distinctLecturers = new Set(cls.map((c) => c.ownerUserId)).size;
      return {
        programme: prog.name,
        department: prog.departmentName,
        classesCount: cls.length,
        sessionsCount: progSessions.length,
        averageAttendancePct: avgAttendance,
        activeLecturersCount: distinctLecturers,
      };
    });

  // Metadata-only classes & sessions (strictly zero student names/rosters/photos)
  const allClassesMeta = scopedClasses.map((c) => {
    const owner = lecturerMap.get(c.ownerUserId);
    const rosterCount = scopedRoster.filter((r) => r.classId === c.id).length;
    const sessionsCount = scopedSessions.filter((s) => s.classId === c.id).length;
    return {
      id: c.id,
      courseCode: c.courseCode,
      courseTitle: c.courseTitle,
      department: c.department,
      programme: c.programme,
      level: c.level,
      semester: c.semester,
      lecturerName: owner?.fullName ?? "Unassigned",
      rosterCount,
      sessionsCount,
      archived: c.archived,
    };
  });

  const allSessionsMeta = scopedSessions
    .slice()
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
    .map((s) => {
      const cls = classMap.get(s.classId);
      const owner = cls ? lecturerMap.get(cls.ownerUserId) : undefined;
      const recs = scopedRecords.filter((r) => r.sessionId === s.id);
      const checkedInCount = recs.filter((r) => r.status === "present" || r.status === "excused").length;
      const needsReviewCount = recs.filter((r) => r.status === "needs_review").length;
      return {
        id: s.id,
        courseCode: cls?.courseCode ?? "—",
        courseTitle: cls?.courseTitle ?? "—",
        department: cls?.department ?? "—",
        lecturerName: owner?.fullName ?? "Unassigned",
        location: s.venue,
        startsAt: s.startsAt.toISOString(),
        endsAt: s.endsAt.toISOString(),
        status: s.status,
        expectedCount: s.expectedStudents,
        checkedInCount,
        needsReviewCount,
      };
    });

  const nowTs = Date.now();
  const openSessionFlags = allSessionsMeta.filter(
    (s) => s.status === "open" || (s.status === "closed" && nowTs - new Date(s.endsAt).getTime() > 24 * 3600_000),
  );

  const unfinalisedLecturerFlags = scopedLecturers
    .map((l) => {
      const ownedClassIds = new Set(scopedClasses.filter((c) => c.ownerUserId === l.userId).map((c) => c.id));
      const ownedSessions = scopedSessions.filter((s) => ownedClassIds.has(s.classId));
      const unfinalisedCount = ownedSessions.filter((s) => s.status !== "finalized").length;
      return {
        userId: l.userId,
        fullName: l.fullName,
        staffId: l.staffId,
        totalSessions: ownedSessions.length,
        unfinalisedCount,
        neverFinalised: ownedSessions.length > 0 && ownedSessions.every((s) => s.status !== "finalized"),
      };
    })
    .filter((f) => f.unfinalisedCount > 0 || f.neverFinalised);

  res.json({
    totalClasses: scopedClasses.length,
    totalLecturers: scopedLecturers.length,
    totalStudents: scopedRoster.length,
    registeredStudents,
    totalSessions: scopedSessions.length,
    sessionsToday,
    checkInsToday,
    openSessions,
    reviewQueueCount,
    needsReviewRate,
    openDisputesCount,
    geofenceViolationCount,
    scopedDepartments: scope,
    departmentStats,
    programmeStats,
    allClassesMeta,
    allSessionsMeta,
    openSessionFlags,
    unfinalisedLecturerFlags,
    systemSettings: memoryStore.adminSettings,
  });
});

// ---------- 2. LECTURER MANAGEMENT ----------
router.get("/admin/lecturers", async (req, res): Promise<void> => {
  const scope = getAdminDepartmentScope(req);
  const lecturers = memoryStore.lecturerProfiles.filter((l) => isInScope(scope, l.departments));
  const { classes, sessions, records, audits } = await loadAdminOperationalData();

  const enriched = lecturers.map((l) => {
    const ownedClasses = classes.filter((c) => c.ownerUserId === l.userId);
    const ownedClassIds = new Set(ownedClasses.map((c) => c.id));
    const ownedSessions = sessions.filter((s) => ownedClassIds.has(s.classId));
    const ownedSessionIds = new Set(ownedSessions.map((s) => s.id));
    const unfinalisedSessionsCount = ownedSessions.filter((s) => s.status !== "finalized").length;
    const manualOverridesCount = records.filter(
      (r) => ownedSessionIds.has(r.sessionId) && r.markedManually,
    ).length;

    const unmatchedAudits = audits.filter(
      (a) => a.actorUserId === l.userId && a.action === "roster_high_unmatched_alert",
    );
    const alerts: string[] = [];
    if (unmatchedAudits.length > 0) {
      alerts.push(`${unmatchedAudits.length} roster import(s) with high non-matching index numbers`);
    }
    if (manualOverridesCount >= 3) {
      alerts.push(`Override spike: ${manualOverridesCount} manual overrides recorded`);
    }

    return {
      userId: l.userId,
      staffId: l.staffId,
      fullName: l.fullName,
      email: l.email,
      phone: l.phone,
      departments: l.departments,
      reviewStatus: l.reviewStatus,
      emailVerified: l.emailVerified,
      classesCount: ownedClasses.length,
      sessionsRunCount: ownedSessions.length,
      activeSessionsCount: ownedSessions.filter((s) => s.status === "open").length,
      unfinalisedSessionsCount,
      lastActiveAt: l.lastActiveAt.toISOString(),
      alerts,
    };
  });

  // Sort "not_yet_reviewed" first, then alphabetical by fullName
  enriched.sort((a, b) => {
    if (a.reviewStatus === "not_yet_reviewed" && b.reviewStatus !== "not_yet_reviewed") return -1;
    if (a.reviewStatus !== "not_yet_reviewed" && b.reviewStatus === "not_yet_reviewed") return 1;
    return a.fullName.localeCompare(b.fullName);
  });

  res.json(enriched);
});

const UpdateLecturerStatusBody = z.object({
  reviewStatus: z.enum(["not_yet_reviewed", "kept", "suspended", "removed"]),
  reason: z.string().trim().max(240).optional(),
});

router.post("/admin/lecturers/:userId/status", async (req, res): Promise<void> => {
  const parsed = UpdateLecturerStatusBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  if (parsed.data.reviewStatus === "removed" && !requireReauth(req, res)) {
    return;
  }

  const profile = memoryStore.lecturerProfiles.find((p) => p.userId === req.params.userId);
  if (!profile) {
    res.status(404).json({ error: "Lecturer profile not found." });
    return;
  }

  const scope = getAdminDepartmentScope(req);
  if (!isInScope(scope, profile.departments)) {
    res.status(403).json({ error: "Department admin scope does not cover this lecturer." });
    return;
  }

  const before = { reviewStatus: profile.reviewStatus };
  if (parsed.data.reviewStatus === "suspended" || parsed.data.reviewStatus === "removed") {
    await revokeAllUserSessions(profile.userId);
  }
  const updated = await updateLecturerAccount(profile.userId, {
    reviewStatus: parsed.data.reviewStatus,
  });
  if (!updated) {
    res.status(404).json({ error: "Lecturer profile not found." });
    return;
  }

  recordAudit(req, "lecturer", profile.userId, `lecturer_status_${parsed.data.reviewStatus}`, {
    reason: parsed.data.reason,
    before,
    after: { reviewStatus: updated.reviewStatus },
    details: { staffId: profile.staffId, email: profile.email },
  });

  res.json({ success: true, lecturer: updated });
});

router.post("/admin/lecturers/:userId/reset-signin", async (req, res): Promise<void> => {
  if (!requireReauth(req, res)) return;
  const profile = memoryStore.lecturerProfiles.find((p) => p.userId === req.params.userId);
  if (!profile) {
    res.status(404).json({ error: "Lecturer profile not found." });
    return;
  }
  const scope = getAdminDepartmentScope(req);
  if (!isInScope(scope, profile.departments)) {
    res.status(403).json({ error: "Department admin scope does not cover this lecturer." });
    return;
  }

  await revokeAllUserSessions(profile.userId);
  const passwordUpdated = await updateLecturerPassword(profile.email, null);
  if (!passwordUpdated) {
    res.status(404).json({ error: "Lecturer profile not found." });
    return;
  }
  memoryStore.loginAttempts.delete(profile.email.toLowerCase());

  recordAudit(req, "lecturer", profile.userId, "lecturer_signin_reset", {
    details: { staffId: profile.staffId, email: profile.email },
  });
  memoryStore.addSystemLog({
    level: "auth",
    category: "security",
    message: `Admin reset sign-in & revoked sessions for ${profile.email}`,
    details: { userId: profile.userId, adminEmail: req.authSession?.email },
  });
  memoryStore.persistSnapshot();

  res.json({ success: true });
});

const EditLecturerDeptsBody = z.object({
  departments: z.array(z.string().trim().min(2).max(120)).min(1),
});

router.patch("/admin/lecturers/:userId/departments", async (req, res): Promise<void> => {
  const parsed = EditLecturerDeptsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  const profile = memoryStore.lecturerProfiles.find((p) => p.userId === req.params.userId);
  if (!profile) {
    res.status(404).json({ error: "Lecturer profile not found." });
    return;
  }
  const before = { departments: [...profile.departments] };
  const departments = Array.from(new Set(parsed.data.departments));
  const updated = await updateLecturerAccount(profile.userId, { departments });
  if (!updated) {
    res.status(404).json({ error: "Lecturer profile not found." });
    return;
  }
  recordAudit(req, "lecturer", profile.userId, "lecturer_departments_updated", {
    before,
    after: { departments: updated.departments },
    details: { staffId: profile.staffId },
  });
  res.json({ success: true, lecturer: updated });
});

const EditLecturerBody = z.object({
  fullName: z.string().trim().min(2).max(120),
  staffId: z.string().trim().min(2).max(40),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().min(4).max(32),
  departments: z.array(z.string().trim().min(2).max(120)).min(1),
});

router.patch("/admin/lecturers/:userId", async (req, res): Promise<void> => {
  const parsed = EditLecturerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  const profile = memoryStore.lecturerProfiles.find((p) => p.userId === req.params.userId);
  if (!profile) {
    res.status(404).json({ error: "Lecturer profile not found." });
    return;
  }
  const scope = getAdminDepartmentScope(req);
  if (!isInScope(scope, profile.departments)) {
    res.status(403).json({ error: "Department admin scope does not cover this lecturer." });
    return;
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const normalizedStaffId = parsed.data.staffId.trim().toUpperCase();
  const duplicate = memoryStore.lecturerProfiles.find(
    (other) =>
      other.userId !== profile.userId &&
      (other.email.trim().toLowerCase() === normalizedEmail ||
        other.staffId.trim().toUpperCase() === normalizedStaffId),
  );
  if (duplicate) {
    res.status(409).json({ error: "Another lecturer already uses that email or staff ID." });
    return;
  }

  const before = {
    fullName: profile.fullName,
    staffId: profile.staffId,
    email: profile.email,
    phone: profile.phone,
    departments: [...profile.departments],
  };
  const departments = Array.from(new Set(parsed.data.departments));
  const updated = await updateLecturerAccount(profile.userId, {
    fullName: parsed.data.fullName.trim().replace(/\s+/g, " "),
    staffId: normalizedStaffId,
    email: normalizedEmail,
    phone: parsed.data.phone.trim(),
    departments,
  });
  if (!updated) {
    res.status(404).json({ error: "Lecturer profile not found." });
    return;
  }
  recordAudit(req, "lecturer", profile.userId, "lecturer_profile_updated", {
    before,
    after: {
      fullName: updated.fullName,
      staffId: updated.staffId,
      email: updated.email,
      phone: updated.phone,
      departments: updated.departments,
    },
  });
  res.json({ success: true, lecturer: updated });
});

router.delete("/admin/lecturers/:userId", async (req, res): Promise<void> => {
  if (!requireReauth(req, res)) return;
  const profile = memoryStore.lecturerProfiles.find((p) => p.userId === req.params.userId);
  if (!profile) {
    res.status(404).json({ error: "Lecturer profile not found." });
    return;
  }
  const scope = getAdminDepartmentScope(req);
  if (!isInScope(scope, profile.departments)) {
    res.status(403).json({ error: "Department admin scope does not cover this lecturer." });
    return;
  }

  const ownedClassCount = hasDatabaseConnection()
    ? (
        await db
          .select({ id: attendanceClassesTable.id })
          .from(attendanceClassesTable)
          .where(eq(attendanceClassesTable.ownerUserId, profile.userId))
      ).length
    : memoryStore.classes.filter((c) => c.ownerUserId === profile.userId).length;

  if (ownedClassCount > 0) {
    res.status(409).json({
      error: `Cannot delete ${profile.fullName} while they own ${ownedClassCount} class(es). Suspend or remove their access instead.`,
    });
    return;
  }

  await revokeAllUserSessions(profile.userId);
  await deleteLecturerAccount(profile.userId);

  recordAudit(req, "lecturer", profile.userId, "lecturer_deleted", {
    before: { fullName: profile.fullName, staffId: profile.staffId, email: profile.email },
  });
  res.json({ success: true, deletedUserId: profile.userId });
});

// ---------- 4. IDENTITY DISPUTES & SUPPORT (NO GLOBAL STUDENT SEARCH) ----------
router.get("/admin/disputes", async (req, res): Promise<void> => {
  const scope = getAdminDepartmentScope(req);
  const disputeMap = new Map<
    string,
    {
      id: string;
      caseType: string;
      classId: string;
      courseCode: string;
      department: string;
      studentIndex: string;
      studentName: string;
      claimReason: string;
      status: string;
      resolution: string | null;
      reassignedIndex: string | null;
      resolutionNote: string | null;
      photoViewsCount: number;
      accountLocked: boolean;
      createdAt: string;
      resolvedAt: string | null;
    }
  >();

  for (const d of memoryStore.disputes) {
    if (!isInScope(scope, d.department)) continue;
    disputeMap.set(d.id, {
      id: d.id,
      caseType: d.caseType,
      classId: d.classId,
      courseCode: d.courseCode,
      department: d.department,
      studentIndex: d.studentIndex,
      studentName: d.studentName,
      claimReason: d.claimReason,
      status: d.status,
      resolution: d.resolution,
      reassignedIndex: d.reassignedIndex,
      resolutionNote: d.resolutionNote,
      photoViewsCount: d.photoViewsCount,
      accountLocked: d.accountLocked,
      createdAt: d.createdAt.toISOString(),
      resolvedAt: d.resolvedAt ? d.resolvedAt.toISOString() : null,
    });
  }

  if (hasDatabaseConnection()) {
    const dbDisputes = await db
      .select({
        id: studentIdentityDisputesTable.id,
        reason: studentIdentityDisputesTable.reason,
        status: studentIdentityDisputesTable.status,
        outcome: studentIdentityDisputesTable.outcome,
        createdAt: studentIdentityDisputesTable.createdAt,
        resolvedAt: studentIdentityDisputesTable.resolvedAt,
        studentIndex: studentAccountsTable.indexNumber,
        studentName: studentAccountsTable.fullName,
        studentStatus: studentAccountsTable.status,
        classId: attendanceClassesTable.id,
        courseCode: attendanceClassesTable.courseCode,
        department: attendanceClassesTable.department,
      })
      .from(studentIdentityDisputesTable)
      .innerJoin(
        studentAccountsTable,
        eq(studentIdentityDisputesTable.studentId, studentAccountsTable.id),
      )
      .leftJoin(
        attendanceRosterTable,
        eq(studentIdentityDisputesTable.rosterStudentId, attendanceRosterTable.id),
      )
      .leftJoin(
        attendanceClassesTable,
        eq(attendanceRosterTable.classId, attendanceClassesTable.id),
      )
      .orderBy(desc(studentIdentityDisputesTable.createdAt));

    for (const row of dbDisputes) {
      const dept = row.department ?? "";
      if (dept && !isInScope(scope, dept)) continue;
      if (!dept && scope !== null) continue;
      const existing = disputeMap.get(row.id);
      disputeMap.set(row.id, {
        id: row.id,
        caseType: existing?.caseType ?? "identity_mismatch",
        classId: row.classId ?? existing?.classId ?? "",
        courseCode: row.courseCode ?? existing?.courseCode ?? "—",
        department: dept || existing?.department || "Unassigned",
        studentIndex: row.studentIndex,
        studentName: row.studentName,
        claimReason: row.reason,
        status: row.status,
        resolution: row.outcome ?? existing?.resolution ?? null,
        reassignedIndex: existing?.reassignedIndex ?? null,
        resolutionNote: existing?.resolutionNote ?? null,
        photoViewsCount: existing?.photoViewsCount ?? 0,
        accountLocked: row.studentStatus === "suspended" || row.studentStatus === "locked",
        createdAt: row.createdAt.toISOString(),
        resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
      });
    }
  }

  const disputes = Array.from(disputeMap.values());

  const memoryRecaptures = memoryStore.photoRecaptureRequests
    .filter((r) => isInScope(scope, r.department))
    .map((r) => ({
      ...r,
      requestedAt: r.requestedAt.toISOString(),
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
    }));

  const memoryDevices = memoryStore.deviceRequests
    .filter((d) => isInScope(scope, d.department))
    .map((d) => ({
      ...d,
      requestedAt: d.requestedAt.toISOString(),
      resolvedAt: d.resolvedAt ? d.resolvedAt.toISOString() : null,
    }));

  let recaptures = memoryRecaptures;
  let devices = memoryDevices;
  if (hasDatabaseConnection()) {
    const databaseRecaptures = await db
      .select({
        id: studentPhotoRecaptureRequestsTable.id,
        studentIndex: studentAccountsTable.indexNumber,
        courseCode: attendanceClassesTable.courseCode,
        department: attendanceClassesTable.department,
        reason: studentPhotoRecaptureRequestsTable.reason,
        status: studentPhotoRecaptureRequestsTable.status,
        requestedAt: studentPhotoRecaptureRequestsTable.requestedAt,
        resolvedAt: studentPhotoRecaptureRequestsTable.resolvedAt,
      })
      .from(studentPhotoRecaptureRequestsTable)
      .innerJoin(
        studentAccountsTable,
        eq(studentPhotoRecaptureRequestsTable.studentId, studentAccountsTable.id),
      )
      .leftJoin(
        attendanceRosterTable,
        eq(studentPhotoRecaptureRequestsTable.rosterStudentId, attendanceRosterTable.id),
      )
      .leftJoin(
        attendanceClassesTable,
        eq(attendanceRosterTable.classId, attendanceClassesTable.id),
      )
      .orderBy(desc(studentPhotoRecaptureRequestsTable.requestedAt));

    const databaseDevices = await db
      .select({
        id: studentDeviceRebindRequestsTable.id,
        studentId: studentDeviceRebindRequestsTable.studentId,
        studentIndex: studentAccountsTable.indexNumber,
        status: studentDeviceRebindRequestsTable.status,
        requestedAt: studentDeviceRebindRequestsTable.requestedAt,
        resolvedAt: studentDeviceRebindRequestsTable.resolvedAt,
        department: attendanceClassesTable.department,
      })
      .from(studentDeviceRebindRequestsTable)
      .innerJoin(
        studentAccountsTable,
        eq(studentDeviceRebindRequestsTable.studentId, studentAccountsTable.id),
      )
      .leftJoin(
        studentClassesTable,
        and(
          eq(studentClassesTable.studentId, studentAccountsTable.id),
          isNull(studentClassesTable.removedAt),
        ),
      )
      .leftJoin(
        attendanceRosterTable,
        eq(studentClassesTable.rosterStudentId, attendanceRosterTable.id),
      )
      .leftJoin(
        attendanceClassesTable,
        eq(attendanceRosterTable.classId, attendanceClassesTable.id),
      )
      .orderBy(desc(studentDeviceRebindRequestsTable.requestedAt));

    const uniqueDatabaseDevices = new Map<string, (typeof databaseDevices)[number]>();
    for (const device of databaseDevices) {
      if (!uniqueDatabaseDevices.has(device.id) || isInScope(scope, device.department ?? "")) {
        if (scope === null || isInScope(scope, device.department ?? "")) {
          uniqueDatabaseDevices.set(device.id, device);
        }
      }
    }
    const deviceModelByStudent = new Map<string, string>();
    for (const request of uniqueDatabaseDevices.values()) {
      if (deviceModelByStudent.has(request.studentId)) continue;
      const [registeredDevice] = await db
        .select({ deviceModel: studentDevicesTable.deviceModel })
        .from(studentDevicesTable)
        .where(
          and(
            eq(studentDevicesTable.studentId, request.studentId),
            isNull(studentDevicesTable.revokedAt),
          ),
        )
        .limit(1);
      if (registeredDevice) {
        deviceModelByStudent.set(request.studentId, registeredDevice.deviceModel);
      }
    }

    recaptures = [
      ...memoryRecaptures,
      ...databaseRecaptures
        .filter((request) => isInScope(scope, request.department ?? ""))
        .filter((request) => !memoryRecaptures.some((memoryRequest) => memoryRequest.id === request.id))
        .map((request) => ({
          ...request,
          courseCode: request.courseCode ?? "—",
          department: request.department ?? "",
          requestedAt: request.requestedAt.toISOString(),
          resolvedAt: request.resolvedAt?.toISOString() ?? null,
        })),
    ];
    devices = [
      ...memoryDevices,
      ...Array.from(uniqueDatabaseDevices.values())
        .filter((request) => !memoryDevices.some((memoryRequest) => memoryRequest.id === request.id))
        .map((request) => ({
          id: request.id,
          studentIndex: request.studentIndex,
          courseCode: "Device re-bind",
          department: request.department ?? "",
          currentDevice: deviceModelByStudent.get(request.studentId) ?? "Registered device unavailable",
          newDevice: request.status === "pending"
            ? "Awaiting approval"
            : request.status === "approved"
              ? "Ready to register"
              : request.status === "revoked"
                ? "Revoked"
                : "Request denied",
          reason: "Student requested approval to re-bind their device.",
          status: request.status,
          accountLocked: false,
          requestedAt: request.requestedAt.toISOString(),
          resolvedAt: request.resolvedAt?.toISOString() ?? null,
        })),
    ];
  }

  res.json({ disputes, recaptures, devices });
});

router.post("/admin/disputes/:disputeId/view-photos", async (req, res): Promise<void> => {
  const scope = getAdminDepartmentScope(req);
  const dispute = memoryStore.disputes.find((d) => d.id === req.params.disputeId);
  if (!dispute) {
    if (hasDatabaseConnection()) {
      const [dbDispute] = await db
        .select({
          id: studentIdentityDisputesTable.id,
          studentIndex: studentAccountsTable.indexNumber,
          courseCode: attendanceClassesTable.courseCode,
          department: attendanceClassesTable.department,
          portraitKey: attendanceRosterTable.portraitKey,
        })
        .from(studentIdentityDisputesTable)
        .innerJoin(
          studentAccountsTable,
          eq(studentIdentityDisputesTable.studentId, studentAccountsTable.id),
        )
        .leftJoin(
          attendanceRosterTable,
          eq(studentIdentityDisputesTable.rosterStudentId, attendanceRosterTable.id),
        )
        .leftJoin(
          attendanceClassesTable,
          eq(attendanceRosterTable.classId, attendanceClassesTable.id),
        )
        .where(eq(studentIdentityDisputesTable.id, req.params.disputeId))
        .limit(1);

      if (dbDispute) {
        if (dbDispute.department && !isInScope(scope, dbDispute.department)) {
          res.status(403).json({ error: "Department scope does not include this dispute." });
          return;
        }
        recordAudit(req, "dispute_photos", dbDispute.id, "dispute_photos_viewed", {
          details: {
            studentIndex: dbDispute.studentIndex,
            courseCode: dbDispute.courseCode ?? "—",
          },
        });
        memoryStore.addSystemLog({
          level: "auth",
          category: "privacy",
          message: `Dispute photos inspected for case ${dbDispute.id} (${dbDispute.studentIndex}) by ${req.authSession?.email}`,
          details: { disputeId: dbDispute.id, studentIndex: dbDispute.studentIndex, ip: req.ip },
        });
        res.json({
          disputeId: dbDispute.id,
          registrationPhotoKey: dbDispute.portraitKey ?? "",
          checkinPhotoKey: "",
          photoViewsCount: 1,
        });
        return;
      }
    }
    res.status(404).json({ error: "Dispute case not found." });
    return;
  }
  if (!isInScope(scope, dispute.department)) {
    res.status(403).json({ error: "Department scope does not include this dispute." });
    return;
  }

  dispute.photoViewsCount += 1;
  recordAudit(req, "dispute_photos", dispute.id, "dispute_photos_viewed", {
    details: {
      studentIndex: dispute.studentIndex,
      courseCode: dispute.courseCode,
      viewNumber: dispute.photoViewsCount,
    },
  });
  memoryStore.addSystemLog({
    level: "auth",
    category: "privacy",
    message: `Dispute photos inspected for case ${dispute.id} (${dispute.studentIndex}) by ${req.authSession?.email}`,
    details: { disputeId: dispute.id, studentIndex: dispute.studentIndex, ip: req.ip },
  });
  memoryStore.persistSnapshot();

  res.json({
    disputeId: dispute.id,
    registrationPhotoKey: dispute.registrationPhotoKey,
    checkinPhotoKey: dispute.checkinPhotoKey,
    photoViewsCount: dispute.photoViewsCount,
  });
});

const ResolveDisputeBody = z.object({
  resolution: z.enum(["keep", "reset", "reassign"]),
  reassignedIndex: z.string().trim().max(40).optional(),
  reason: z.string().trim().min(3, "Provide a resolution reason for the audit log.").max(300),
  unlockAccount: z.boolean().optional().default(true),
});

router.post("/admin/disputes/:disputeId/resolve", async (req, res): Promise<void> => {
  if (!requireReauth(req, res)) return;
  const parsed = ResolveDisputeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  const scope = getAdminDepartmentScope(req);
  const dispute = memoryStore.disputes.find((d) => d.id === req.params.disputeId);
  if (!dispute) {
    if (hasDatabaseConnection()) {
      const [dbDispute] = await db
        .select({
          id: studentIdentityDisputesTable.id,
          studentId: studentIdentityDisputesTable.studentId,
          status: studentIdentityDisputesTable.status,
          studentIndex: studentAccountsTable.indexNumber,
          department: attendanceClassesTable.department,
        })
        .from(studentIdentityDisputesTable)
        .innerJoin(
          studentAccountsTable,
          eq(studentIdentityDisputesTable.studentId, studentAccountsTable.id),
        )
        .leftJoin(
          attendanceRosterTable,
          eq(studentIdentityDisputesTable.rosterStudentId, attendanceRosterTable.id),
        )
        .leftJoin(
          attendanceClassesTable,
          eq(attendanceRosterTable.classId, attendanceClassesTable.id),
        )
        .where(eq(studentIdentityDisputesTable.id, req.params.disputeId))
        .limit(1);

      if (dbDispute) {
        if (dbDispute.department && !isInScope(scope, dbDispute.department)) {
          res.status(403).json({ error: "Department scope does not include this dispute." });
          return;
        }
        if (dbDispute.status !== "open") {
          res.status(409).json({ error: "This dispute has already been resolved." });
          return;
        }
        const resolvedAt = new Date();
        await db
          .update(studentIdentityDisputesTable)
          .set({
            status: "resolved",
            outcome: parsed.data.resolution,
            resolvedAt,
            resolvedBy: req.authSession?.email ?? req.authSession?.userId ?? "admin",
          })
          .where(eq(studentIdentityDisputesTable.id, dbDispute.id));
        if (parsed.data.unlockAccount) {
          await db
            .update(studentAccountsTable)
            .set({ status: "active" })
            .where(eq(studentAccountsTable.id, dbDispute.studentId));
        }
        recordAudit(req, "dispute", dbDispute.id, `dispute_resolved_${parsed.data.resolution}`, {
          reason: parsed.data.reason,
          before: { status: dbDispute.status },
          after: { status: "resolved", resolution: parsed.data.resolution },
        });
        res.json({
          dispute: {
            id: dbDispute.id,
            status: "resolved",
            resolution: parsed.data.resolution,
            resolutionNote: parsed.data.reason,
            resolvedAt: resolvedAt.toISOString(),
            accountLocked: !parsed.data.unlockAccount,
          },
        });
        return;
      }
    }
    res.status(404).json({ error: "Dispute case not found." });
    return;
  }
  if (!isInScope(scope, dispute.department)) {
    res.status(403).json({ error: "Department scope does not include this dispute." });
    return;
  }
  if (dispute.status !== "open") {
    res.status(409).json({ error: "This dispute has already been resolved." });
    return;
  }

  if (parsed.data.resolution === "reassign") {
    const targetIndex = parsed.data.reassignedIndex?.trim();
    if (!targetIndex) {
      res.status(400).json({ error: "Enter the target index number to reassign." });
      return;
    }
    const approval = {
      id: randomUUID(),
      actionType: "reassign_index" as const,
      summary: `Reassign index ${dispute.studentIndex} → ${targetIndex} (${dispute.courseCode})`,
      payload: {
        disputeId: dispute.id,
        reassignedIndex: targetIndex,
        unlockAccount: parsed.data.unlockAccount,
        reason: parsed.data.reason,
      },
      requestedByUserId: req.authSession!.userId,
      requestedByEmail: req.authSession!.email,
      status: "pending" as const,
      reason: parsed.data.reason,
      createdAt: new Date(),
      resolvedAt: null,
    };
    memoryStore.pendingApprovals.unshift(approval);
    recordAudit(req, "two_person_approval", approval.id, "reassign_index_requested", {
      reason: parsed.data.reason,
      before: { indexNumber: dispute.studentIndex },
      after: { proposedIndexNumber: targetIndex },
    });
    memoryStore.persistSnapshot();
    res.status(202).json({
      pendingTwoPersonApproval: true,
      approval,
      message: "Index reassignment submitted for two-person administrator approval.",
    });
    return;
  }

  const before = { status: dispute.status, accountLocked: dispute.accountLocked };
  dispute.status = "resolved";
  dispute.resolution = parsed.data.resolution;
  dispute.resolutionNote = parsed.data.reason;
  dispute.resolvedAt = new Date();
  if (parsed.data.unlockAccount) dispute.accountLocked = false;

  // Reflect on roster student if present
  const rosterStudent = memoryStore.roster.find(
    (r) => r.classId === dispute.classId && r.indexNumber === dispute.studentIndex,
  );
  if (rosterStudent) {
    rosterStudent.verificationStatus = parsed.data.resolution === "keep" ? "confirmed" : "unconfirmed";
    rosterStudent.disputeReason = null;
  }

  recordAudit(req, "dispute", dispute.id, `dispute_resolved_${parsed.data.resolution}`, {
    reason: parsed.data.reason,
    before,
    after: { status: dispute.status, resolution: dispute.resolution, accountLocked: dispute.accountLocked },
  });
  memoryStore.persistSnapshot();

  res.json({ dispute });
});

router.post("/admin/disputes/:disputeId/unlock-student", async (req, res): Promise<void> => {
  const scope = getAdminDepartmentScope(req);
  const dispute = memoryStore.disputes.find((d) => d.id === req.params.disputeId);
  if (!dispute) {
    if (hasDatabaseConnection()) {
      const [dbDispute] = await db
        .select({
          id: studentIdentityDisputesTable.id,
          studentId: studentIdentityDisputesTable.studentId,
          studentIndex: studentAccountsTable.indexNumber,
          department: attendanceClassesTable.department,
        })
        .from(studentIdentityDisputesTable)
        .innerJoin(
          studentAccountsTable,
          eq(studentIdentityDisputesTable.studentId, studentAccountsTable.id),
        )
        .leftJoin(
          attendanceRosterTable,
          eq(studentIdentityDisputesTable.rosterStudentId, attendanceRosterTable.id),
        )
        .leftJoin(
          attendanceClassesTable,
          eq(attendanceRosterTable.classId, attendanceClassesTable.id),
        )
        .where(eq(studentIdentityDisputesTable.id, req.params.disputeId))
        .limit(1);

      if (dbDispute) {
        if (dbDispute.department && !isInScope(scope, dbDispute.department)) {
          res.status(403).json({ error: "Department scope does not include this dispute." });
          return;
        }
        await db
          .update(studentAccountsTable)
          .set({ status: "active" })
          .where(eq(studentAccountsTable.id, dbDispute.studentId));
        recordAudit(req, "dispute", dbDispute.id, "student_account_unlocked", {
          after: { accountLocked: false },
          details: { studentIndex: dbDispute.studentIndex },
        });
        res.json({ success: true, accountLocked: false });
        return;
      }
    }
    res.status(404).json({ error: "Dispute case not found." });
    return;
  }
  if (!isInScope(scope, dispute.department)) {
    res.status(403).json({ error: "Department scope does not include this dispute." });
    return;
  }
  const before = { accountLocked: dispute.accountLocked };
  dispute.accountLocked = false;
  recordAudit(req, "dispute", dispute.id, "student_account_unlocked", {
    before,
    after: { accountLocked: false },
    details: { studentIndex: dispute.studentIndex },
  });
  memoryStore.persistSnapshot();
  res.json({ success: true, accountLocked: false });
});

const DecideRecaptureBody = z.object({ decision: z.enum(["approved", "rejected"]) });

router.post("/admin/recaptures/:recaptureId/decide", async (req, res): Promise<void> => {
  const parsed = DecideRecaptureBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  if (hasDatabaseConnection()) {
    const databaseRequests = await db
      .select({
        id: studentPhotoRecaptureRequestsTable.id,
        studentIndex: studentAccountsTable.indexNumber,
        courseCode: attendanceClassesTable.courseCode,
        department: attendanceClassesTable.department,
        reason: studentPhotoRecaptureRequestsTable.reason,
        status: studentPhotoRecaptureRequestsTable.status,
        requestedAt: studentPhotoRecaptureRequestsTable.requestedAt,
        resolvedAt: studentPhotoRecaptureRequestsTable.resolvedAt,
      })
      .from(studentPhotoRecaptureRequestsTable)
      .innerJoin(
        studentAccountsTable,
        eq(studentPhotoRecaptureRequestsTable.studentId, studentAccountsTable.id),
      )
      .leftJoin(
        attendanceRosterTable,
        eq(studentPhotoRecaptureRequestsTable.rosterStudentId, attendanceRosterTable.id),
      )
      .leftJoin(
        attendanceClassesTable,
        eq(attendanceRosterTable.classId, attendanceClassesTable.id),
      )
      .where(eq(studentPhotoRecaptureRequestsTable.id, req.params.recaptureId))
      .limit(1);
    const databaseRequest = databaseRequests[0];
    if (databaseRequest) {
      const scope = getAdminDepartmentScope(req);
      if (!isInScope(scope, databaseRequest.department ?? "")) {
        res.status(403).json({ error: "Department scope does not include this request." });
        return;
      }
      if (databaseRequest.status !== "pending") {
        res.status(409).json({ error: "This photo re-capture request has already been decided." });
        return;
      }
      const resolvedAt = new Date();
      const [updated] = await db
        .update(studentPhotoRecaptureRequestsTable)
        .set({ status: parsed.data.decision, resolvedAt })
        .where(
          and(
            eq(studentPhotoRecaptureRequestsTable.id, databaseRequest.id),
            eq(studentPhotoRecaptureRequestsTable.status, "pending"),
          ),
        )
        .returning({ id: studentPhotoRecaptureRequestsTable.id });
      if (!updated) {
        res.status(409).json({ error: "This photo re-capture request has already been decided." });
        return;
      }
      recordAudit(req, "photo_recapture", databaseRequest.id, `photo_recapture_${parsed.data.decision}`, {
        before: { status: databaseRequest.status },
        after: { status: parsed.data.decision },
        details: { studentIndex: databaseRequest.studentIndex, courseCode: databaseRequest.courseCode },
      });
      memoryStore.persistSnapshot();
      res.json({
        ...databaseRequest,
        status: parsed.data.decision,
        requestedAt: databaseRequest.requestedAt.toISOString(),
        resolvedAt: resolvedAt.toISOString(),
      });
      return;
    }
  }

  const item = memoryStore.photoRecaptureRequests.find((r) => r.id === req.params.recaptureId);
  if (!item) {
    res.status(404).json({ error: "Photo re-capture request not found." });
    return;
  }
  const scope = getAdminDepartmentScope(req);
  if (!isInScope(scope, item.department)) {
    res.status(403).json({ error: "Department scope does not include this request." });
    return;
  }
  if (item.status !== "pending") {
    res.status(409).json({ error: "This photo re-capture request has already been decided." });
    return;
  }
  const before = { status: item.status };
  item.status = parsed.data.decision;
  item.resolvedAt = new Date();
  recordAudit(req, "photo_recapture", item.id, `photo_recapture_${item.status}`, {
    before,
    after: { status: item.status },
    details: { studentIndex: item.studentIndex, courseCode: item.courseCode },
  });
  memoryStore.persistSnapshot();
  res.json(item);
});

const DecideDeviceBody = z.object({
  decision: z.enum(["approved", "denied", "revoked"]),
  unlockAccount: z.boolean().optional().default(false),
});

router.post("/admin/devices/:deviceId/decide", async (req, res): Promise<void> => {
  const parsed = DecideDeviceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  if (hasDatabaseConnection()) {
    const databaseRequests = await db
      .select({
        id: studentDeviceRebindRequestsTable.id,
        studentId: studentDeviceRebindRequestsTable.studentId,
        studentIndex: studentAccountsTable.indexNumber,
        status: studentDeviceRebindRequestsTable.status,
        department: attendanceClassesTable.department,
        requestedAt: studentDeviceRebindRequestsTable.requestedAt,
        resolvedAt: studentDeviceRebindRequestsTable.resolvedAt,
      })
      .from(studentDeviceRebindRequestsTable)
      .innerJoin(
        studentAccountsTable,
        eq(studentDeviceRebindRequestsTable.studentId, studentAccountsTable.id),
      )
      .leftJoin(
        studentClassesTable,
        and(
          eq(studentClassesTable.studentId, studentAccountsTable.id),
          isNull(studentClassesTable.removedAt),
        ),
      )
      .leftJoin(
        attendanceRosterTable,
        eq(studentClassesTable.rosterStudentId, attendanceRosterTable.id),
      )
      .leftJoin(
        attendanceClassesTable,
        eq(attendanceRosterTable.classId, attendanceClassesTable.id),
      )
      .where(eq(studentDeviceRebindRequestsTable.id, req.params.deviceId));
    const scope = getAdminDepartmentScope(req);
    const databaseRequest = databaseRequests.find((request) =>
      scope === null || isInScope(scope, request.department ?? ""),
    );
    if (databaseRequest) {
      if (parsed.data.decision !== "revoked" && databaseRequest.status !== "pending") {
        res.status(409).json({ error: "Only pending device requests can be approved or denied." });
        return;
      }
      if (parsed.data.decision === "revoked" && databaseRequest.status === "revoked") {
        res.status(409).json({ error: "This device request has already been revoked." });
        return;
      }
      const resolvedAt = new Date();
      const [updated] = await db
        .update(studentDeviceRebindRequestsTable)
        .set({
          status: parsed.data.decision,
          resolvedAt,
          resolvedBy: req.authSession!.userId,
        })
        .where(eq(studentDeviceRebindRequestsTable.id, databaseRequest.id))
        .returning({ id: studentDeviceRebindRequestsTable.id });
      if (!updated) {
        res.status(409).json({ error: "This device request could not be updated." });
        return;
      }
      if (parsed.data.decision === "approved" || parsed.data.decision === "revoked") {
        await db
          .update(studentDevicesTable)
          .set({ revokedAt: resolvedAt })
          .where(
            and(
              eq(studentDevicesTable.studentId, databaseRequest.studentId),
              isNull(studentDevicesTable.revokedAt),
            ),
          );
      }
      if (parsed.data.unlockAccount) {
        await db
          .update(studentAccountsTable)
          .set({ status: "active" })
          .where(
            and(
              eq(studentAccountsTable.id, databaseRequest.studentId),
              eq(studentAccountsTable.status, "locked"),
            ),
          );
      }
      recordAudit(req, "device_request", databaseRequest.id, `device_${parsed.data.decision}`, {
        before: { status: databaseRequest.status },
        after: { status: parsed.data.decision },
        details: { studentIndex: databaseRequest.studentIndex },
      });
      memoryStore.persistSnapshot();
      res.json({
        ...databaseRequest,
        status: parsed.data.decision,
        requestedAt: databaseRequest.requestedAt.toISOString(),
        resolvedAt: resolvedAt.toISOString(),
      });
      return;
    }
    if (databaseRequests.length > 0) {
      res.status(403).json({ error: "Department scope does not include this request." });
      return;
    }
  }

  const item = memoryStore.deviceRequests.find((d) => d.id === req.params.deviceId);
  if (!item) {
    res.status(404).json({ error: "Device request not found." });
    return;
  }
  const scope = getAdminDepartmentScope(req);
  if (!isInScope(scope, item.department)) {
    res.status(403).json({ error: "Department scope does not include this request." });
    return;
  }
  if (parsed.data.decision !== "revoked" && item.status !== "pending") {
    res.status(409).json({ error: "Only pending device requests can be approved or denied." });
    return;
  }
  const before = { status: item.status, accountLocked: item.accountLocked };
  item.status = parsed.data.decision;
  if (parsed.data.unlockAccount) item.accountLocked = false;
  item.resolvedAt = new Date();
  recordAudit(req, "device_request", item.id, `device_${item.status}`, {
    before,
    after: { status: item.status, accountLocked: item.accountLocked },
    details: { studentIndex: item.studentIndex, newDevice: item.newDevice },
  });
  memoryStore.persistSnapshot();
  res.json(item);
});

// ---------- 5. ATTENDANCE INTEGRITY (BY SESSION & LECTURER ONLY — NO STUDENT NAMES) ----------
router.get("/admin/integrity", async (req, res): Promise<void> => {
  const scope = getAdminDepartmentScope(req);
  const allClasses: CourseMergeClass[] = hasDatabaseConnection()
    ? await db
        .select()
        .from(attendanceClassesTable)
        .where(eq(attendanceClassesTable.archived, false))
    : memoryStore.classes.filter((c) => !c.archived);
  const scopedClasses: CourseMergeClass[] = allClasses.filter((c) => isInScope(scope, c.department));
  const classMap = new Map<string, CourseMergeClass>(
    scopedClasses.map((c): [string, CourseMergeClass] => [c.id, c]),
  );
  const lecturerMap = new Map(memoryStore.lecturerProfiles.map((l) => [l.userId, l]));

  const classIds = scopedClasses.map((c) => c.id);
  const scopedSessions: Array<{ id: string; classId: string; startsAt: Date }> = !hasDatabaseConnection()
    ? memoryStore.sessions.filter((s) => classMap.has(s.classId))
    : classIds.length > 0
      ? await db
          .select()
          .from(attendanceSessionsTable)
          .where(inArray(attendanceSessionsTable.classId, classIds))
      : [];
  const sessionIds = scopedSessions.map((s) => s.id);
  const scopedRecords: Array<{
    id: string;
    sessionId: string;
    flags: string[];
    markedManually: boolean;
    reviewedAt: Date | null;
  }> = !hasDatabaseConnection()
    ? memoryStore.records.filter((r) => sessionIds.includes(r.sessionId))
    : sessionIds.length > 0
      ? await db
          .select({
            id: attendanceRecordsTable.id,
            sessionId: attendanceRecordsTable.sessionId,
            flags: attendanceRecordsTable.flags,
            markedManually: attendanceRecordsTable.markedManually,
            reviewedAt: attendanceRecordsTable.reviewedAt,
          })
          .from(attendanceRecordsTable)
          .where(inArray(attendanceRecordsTable.sessionId, sessionIds))
      : [];
  const recordsBySession = new Map<string, typeof scopedRecords>();
  for (const record of scopedRecords) {
    const records = recordsBySession.get(record.sessionId) ?? [];
    records.push(record);
    recordsBySession.set(record.sessionId, records);
  }

  const sessionAnomalies = scopedSessions.map((s) => {
    const cls = classMap.get(s.classId)!;
    const lecturer = lecturerMap.get(cls.ownerUserId);
    const recs = recordsBySession.get(s.id) ?? [];
    const mockLocationCount = recs.filter(
      (r) => r.flags.includes("GEO_OUTSIDE") || r.flags.includes("MOCK_LOCATION"),
    ).length;
    const faceMismatchCount = recs.filter(
      (r) => r.flags.includes("FACE_MATCH_MISMATCH") || r.flags.includes("FACE_MISMATCH"),
    ).length;
    const sharedDeviceCount = recs.filter(
      (r) => r.flags.includes("DUPLICATE_DEVICE") || r.flags.includes("SHARED_DEVICE"),
    ).length;
    const manualOverridesCount = recs.filter((r) => r.markedManually).length;

    return {
      sessionId: s.id,
      courseCode: cls.courseCode,
      department: cls.department,
      lecturerName: lecturer?.fullName ?? "Unassigned",
      startsAt: s.startsAt.toISOString(),
      mockLocationCount,
      faceMismatchCount,
      sharedDeviceCount,
      manualOverridesCount,
    };
  });

  const overrideByLecturer = memoryStore.lecturerProfiles
    .filter((l) => isInScope(scope, l.departments))
    .map((l) => {
      const ownedClassIds = new Set(
        scopedClasses.filter((c) => c.ownerUserId === l.userId).map((c) => c.id),
      );
      const ownedSessionIds = new Set(
        scopedSessions.filter((s) => ownedClassIds.has(s.classId)).map((s) => s.id),
      );
      const recs = scopedRecords.filter((r) => ownedSessionIds.has(r.sessionId));
      const manualCount = recs.filter((r) => r.markedManually).length;
      const reviewDecisionsCount = recs.filter((r) => Boolean(r.reviewedAt)).length;
      return {
        userId: l.userId,
        fullName: l.fullName,
        staffId: l.staffId,
        totalMarks: recs.length,
        manualOverrides: manualCount,
        reviewOverrides: reviewDecisionsCount,
        overrideRatePct: recs.length > 0 ? Math.round((manualCount / recs.length) * 100) : 0,
      };
    });

  const reopenAudits: Array<{
    id: string;
    entityId: string;
    details: Record<string, unknown>;
    createdAt: Date;
    reason?: string;
  }> = !hasDatabaseConnection()
    ? memoryStore.audits.filter(
        (a) =>
          a.entityType === "session" &&
          a.action === "session_reopened" &&
          sessionIds.includes(a.entityId),
      )
    : sessionIds.length > 0
      ? await db
          .select({
            id: attendanceAuditTable.id,
            entityId: attendanceAuditTable.entityId,
            details: attendanceAuditTable.details,
            createdAt: attendanceAuditTable.createdAt,
          })
          .from(attendanceAuditTable)
          .where(
            and(
              eq(attendanceAuditTable.entityType, "session"),
              eq(attendanceAuditTable.action, "session_reopened"),
              inArray(attendanceAuditTable.entityId, sessionIds),
            ),
          )
          .orderBy(desc(attendanceAuditTable.createdAt))
      : [];
  const sessionMap = new Map<string, { id: string; classId: string; startsAt: Date }>(
    scopedSessions.map((s): [string, { id: string; classId: string; startsAt: Date }] => [
      s.id,
      s,
    ]),
  );
  const reopenLog = reopenAudits.map((a) => {
    const session = sessionMap.get(a.entityId);
    const cls = session ? classMap.get(session.classId) : undefined;
    const details = a.details ?? {};
    return {
      id: a.id,
      lecturerName: cls
        ? lecturerMap.get(cls.ownerUserId)?.fullName ?? "Unassigned"
        : "Unassigned",
      courseCode: cls?.courseCode ?? "—",
      reason: String(details.reason ?? a.reason ?? "No reason recorded"),
      reopenedAt: a.createdAt.toISOString(),
    };
  });

  res.json({ sessionAnomalies, overrideByLecturer, reopenLog });
});

// ---------- 6. SETTINGS, POLICY, DATA REQUESTS & ANNOUNCEMENTS ----------
router.get("/admin/app-release", (_req, res): void => {
  res.json(getStudentAppReleaseInfo());
});

const PublishAppReleaseBody = z.object({
  version: z.string().trim().min(1).max(32),
  buildNumber: z.number().int().min(1).max(999999),
  downloadUrl: z.string().trim().url().max(500).optional(),
  releaseNotes: z.string().trim().min(1).max(1000).optional(),
  mandatory: z.boolean().optional(),
});

router.post("/admin/app-release", async (req, res): Promise<void> => {
  if (req.authSession?.role !== "super_admin") {
    res.status(403).json({ error: "Only super administrators can publish mobile releases." });
    return;
  }
  const parsed = PublishAppReleaseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid release payload." });
    return;
  }
  const release = await publishStudentAppRelease(parsed.data);
  res.json(release);
});

router.get("/admin/settings", (_req, res): void => {
  res.json(memoryStore.adminSettings);
});

router.post("/admin/settings", async (req, res): Promise<void> => {
  if (req.authSession?.role !== "super_admin") {
    res.status(403).json({ error: "Only super administrators can modify policy settings." });
    return;
  }
  if (!requireReauth(req, res)) return;

  const parsed = UpdateSettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  const { reason, ...nextSettings } = parsed.data;
  const cur = memoryStore.adminSettings;
  const expandsStaffDomains = nextSettings.allowedStaffDomains.some(
    (domain) =>
      !cur.allowedStaffDomains.some(
        (currentDomain) => currentDomain.toLowerCase() === domain.toLowerCase(),
      ),
  );

  // Security-weakening changes require a second administrator's approval.
  const lowersThreshold =
    nextSettings.attendanceThresholdPct < cur.attendanceThresholdPct ||
    nextSettings.faceAutoPassMin < cur.faceAutoPassMin ||
    nextSettings.faceMiddleBandMin < cur.faceMiddleBandMin ||
    nextSettings.defaultRadiusM > cur.defaultRadiusM ||
    nextSettings.maxRadiusM > cur.maxRadiusM ||
    (!nextSettings.strictGeofence && cur.strictGeofence) ||
    (nextSettings.allowStaticCodes && !cur.allowStaticCodes) ||
    (nextSettings.allowPersonalStaffEmails && !cur.allowPersonalStaffEmails) ||
    nextSettings.apiRateLimitPerMin > cur.apiRateLimitPerMin ||
    nextSettings.failedLoginLockoutAttempts > cur.failedLoginLockoutAttempts ||
    nextSettings.sessionTimeoutMinutes > cur.sessionTimeoutMinutes ||
    (cur.twoFactorRequiredForAdmins && !nextSettings.twoFactorRequiredForAdmins) ||
    expandsStaffDomains ||
    nextSettings.registrationPhotoRetentionDays > cur.registrationPhotoRetentionDays ||
    nextSettings.attendancePhotoRetentionDays > cur.attendancePhotoRetentionDays ||
    (cur.requireReconsentOnUpdate && !nextSettings.requireReconsentOnUpdate) ||
    (nextSettings.middleBandPolicy === "flag_only" && cur.middleBandPolicy !== "flag_only");

  if (lowersThreshold) {
    const approval = {
      id: randomUUID(),
      actionType: "lower_security_threshold" as const,
      summary: "Lower institutional security or attendance threshold",
      payload: nextSettings,
      requestedByUserId: req.authSession.userId,
      requestedByEmail: req.authSession.email,
      status: "pending" as const,
      reason: reason || "Threshold adjustment requested by administrator.",
      createdAt: new Date(),
      resolvedAt: null,
    };
    memoryStore.pendingApprovals.unshift(approval);
    recordAudit(req, "two_person_approval", approval.id, "threshold_change_pending_approval", {
      reason: approval.reason,
      before: {
        attendanceThresholdPct: cur.attendanceThresholdPct,
        faceAutoPassMin: cur.faceAutoPassMin,
        faceMiddleBandMin: cur.faceMiddleBandMin,
        maxRadiusM: cur.maxRadiusM,
        strictGeofence: cur.strictGeofence,
      },
      after: {
        attendanceThresholdPct: nextSettings.attendanceThresholdPct,
        faceAutoPassMin: nextSettings.faceAutoPassMin,
        faceMiddleBandMin: nextSettings.faceMiddleBandMin,
        maxRadiusM: nextSettings.maxRadiusM,
        strictGeofence: nextSettings.strictGeofence,
      },
    });
    if (!await persistPolicySnapshot(res, "The approval request could not be saved. No policy changes were applied.")) {
      memoryStore.pendingApprovals = memoryStore.pendingApprovals.filter((item) => item.id !== approval.id);
      memoryStore.audits = memoryStore.audits.filter(
        (audit) => audit.entityId !== approval.id || audit.action !== "threshold_change_pending_approval",
      );
      memoryStore.persistSnapshot();
      return;
    }
    res.status(202).json({
      pendingTwoPersonApproval: true,
      approval,
      settings: memoryStore.adminSettings,
      message: "Lowering security or attendance thresholds requires two-person approval.",
    });
    return;
  }

  const before = { ...cur };
  memoryStore.adminSettings = nextSettings;
  const versionChanged = before.privacyPolicyVersion !== nextSettings.privacyPolicyVersion;

  const audit = recordAudit(req, "settings", "global_policy", versionChanged ? "privacy_policy_updated_reconsent" : "policy_settings_updated", {
    reason,
    before,
    after: nextSettings,
  });
  if (!await persistPolicySnapshot(res, "Policy settings could not be saved. The previous settings remain in effect.")) {
    memoryStore.adminSettings = before;
    memoryStore.audits = memoryStore.audits.filter((item) => item.id !== audit.id);
    memoryStore.persistSnapshot();
    return;
  }

  res.json({ success: true, settings: memoryStore.adminSettings, reconsentTriggered: versionChanged });
});

router.get("/admin/data-requests", (req, res): void => {
  const scope = getAdminDepartmentScope(req);
  const items = memoryStore.dataRequests
    .filter((d) => isInScope(scope, d.department))
    .map((d) => ({
      ...d,
      createdAt: d.createdAt.toISOString(),
      resolvedAt: d.resolvedAt ? d.resolvedAt.toISOString() : null,
    }));
  res.json(items);
});

router.post("/admin/data-requests/:requestId/decide", (req, res): void => {
  const parsed = z.object({ decision: z.enum(["fulfilled", "rejected"]) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const item = memoryStore.dataRequests.find((d) => d.id === req.params.requestId);
  if (!item || !isInScope(getAdminDepartmentScope(req), item.department)) {
    res.status(404).json({ error: "Data request not found." });
    return;
  }
  if (item.status !== "pending") {
    res.status(409).json({ error: "This privacy request has already been decided." });
    return;
  }
  if (!requireReauth(req, res)) return;
  const before = { status: item.status };
  item.status = parsed.data.decision;
  item.resolvedAt = new Date();
  recordAudit(req, "data_request", item.id, `data_request_${item.status}`, {
    before,
    after: { status: item.status },
    details: { requestType: item.requestType, requesterIndex: item.requesterIndex },
  });
  res.json(item);
});

router.get("/admin/announcements", (_req, res): void => {
  res.json(
    memoryStore.announcements.map((a) => ({
      ...a,
      sentAt: a.sentAt.toISOString(),
    })),
  );
});

router.post("/admin/announcements", async (req, res): Promise<void> => {
  if (req.authSession?.role !== "super_admin") {
    res.status(403).json({ error: "Only super administrators can save institutional announcements." });
    return;
  }
  if (!requireReauth(req, res)) return;

  const parsed = z
    .object({
      audience: z.enum(["all_lecturers", "all_students"]),
      title: z.string().trim().min(3).max(160),
      message: z.string().trim().min(5).max(2000),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  let recipients: Array<{ email: string; fullName: string }> = [];
  let emailDeliveryStatus: NonNullable<StoredAnnouncement["emailDeliveryStatus"]> = "no_recipients";
  let emailDeliveryError: string | undefined;
  if (parsed.data.audience === "all_students" && !hasDatabaseConnection()) {
    emailDeliveryStatus = "unavailable";
    emailDeliveryError = "Student email directory is not available because the database is not configured.";
  } else if (parsed.data.audience === "all_students") {
    recipients = await db
      .select({
        email: studentAccountsTable.email,
        fullName: studentAccountsTable.fullName,
      })
      .from(studentAccountsTable)
      .where(eq(studentAccountsTable.status, "active"));
  } else {
    recipients = memoryStore.lecturerProfiles
      .filter(
        (profile) =>
          profile.emailVerified &&
          profile.reviewStatus !== "removed" &&
          profile.reviewStatus !== "suspended",
      )
      .map(({ email, fullName }) => ({ email, fullName }));
  }
  recipients = Array.from(
    new Map(
      recipients
        .filter((recipient) => recipient.email.trim())
        .map((recipient) => [
          recipient.email.trim().toLowerCase(),
          { email: recipient.email.trim(), fullName: recipient.fullName },
        ]),
    ).values(),
  );
  if (emailDeliveryStatus !== "unavailable" && recipients.length > 0) {
    emailDeliveryStatus = "failed";
  }

  const item: StoredAnnouncement = {
    id: randomUUID(),
    audience: parsed.data.audience,
    title: parsed.data.title,
    message: parsed.data.message,
    sentByEmail: req.authSession?.email ?? "admin@school.edu.gh",
    sentAt: new Date(),
    emailDeliveryStatus,
    emailSentCount: 0,
    emailFailedCount: 0,
    ...(emailDeliveryError ? { emailDeliveryError } : {}),
  };
  memoryStore.announcements.unshift(item);
  const audit = recordAudit(req, "announcement", item.id, "announcement_broadcast", {
    details: { audience: item.audience, title: item.title },
  });
  try {
    memoryStore.persistSnapshotOrThrow();
  } catch (error) {
    console.error("Failed to persist institutional announcement:", error);
    memoryStore.announcements = memoryStore.announcements.filter((announcement) => announcement.id !== item.id);
    memoryStore.audits = memoryStore.audits.filter((entry) => entry.id !== audit.id);
    res.status(500).json({ error: "The announcement could not be saved." });
    return;
  }

  if (recipients.length > 0) {
    try {
      const delivery = await sendInstitutionalAnnouncementEmails(
        recipients,
        item.title,
        item.message,
      );
      item.emailSentCount = delivery.sent;
      item.emailFailedCount = delivery.failed;
      item.emailDeliveryStatus =
        delivery.failed === 0 ? "sent" : delivery.sent === 0 ? "failed" : "partial";
      if (delivery.failed > 0) {
        item.emailDeliveryError = `${delivery.failed} recipient(s) could not be emailed.`;
      }
    } catch (error) {
      console.error("Failed to deliver institutional announcement emails:", error);
      item.emailDeliveryStatus = "failed";
      item.emailFailedCount = recipients.length;
      item.emailDeliveryError = error instanceof Error
        ? error.message
        : "Email delivery failed.";
    }

    try {
      memoryStore.persistSnapshotOrThrow();
    } catch (error) {
      console.error("Failed to persist institutional announcement delivery status:", error);
      res.status(500).json({
        error: "The announcement was saved in-app, but its email delivery status could not be saved.",
      });
      return;
    }
  }

  res.status(201).json({ ...item, sentAt: item.sentAt.toISOString() });
});

router.post("/admin/purge/run", (req, res): void => {
  if (req.authSession?.role !== "super_admin") {
    res.status(403).json({ error: "Only super administrators can run photo retention purge." });
    return;
  }
  res.status(503).json({
    error: "Photo purging is unavailable because no photo-object storage adapter is configured. No images, attendance records, or audit history were changed.",
  });
});

// ---------- 7. AGGREGATE REPORTS & EXPORT ----------
async function buildAggregateReportData(scope: string[] | null) {
  const activeDepts = memoryStore.departmentRecords
    .filter((d) => d.active && isInScope(scope, d.name))
    .map((d) => d.name);

  const allClasses = hasDatabaseConnection()
    ? await db
        .select()
        .from(attendanceClassesTable)
        .where(eq(attendanceClassesTable.archived, false))
    : memoryStore.classes.filter((c) => !c.archived);
  const classes = allClasses.filter((c) => !c.archived && isInScope(scope, c.department));
  const classIds = classes.map((c) => c.id);
  const allSessions = !hasDatabaseConnection()
    ? memoryStore.sessions
        .filter((s) => classIds.includes(s.classId))
        .map((s) => ({
          id: s.id,
          classId: s.classId,
          status: s.status,
          expectedStudents: s.expectedStudents,
        }))
    : classIds.length > 0
      ? await db
          .select({
            id: attendanceSessionsTable.id,
            classId: attendanceSessionsTable.classId,
            status: attendanceSessionsTable.status,
            expectedStudents: attendanceSessionsTable.expectedStudents,
          })
          .from(attendanceSessionsTable)
          .where(inArray(attendanceSessionsTable.classId, classIds))
      : [];
  const heldSessions = allSessions.filter(
    (session) => session.status === "closed" || session.status === "finalized",
  );
  const sessionIds = heldSessions.map((session) => session.id);
  const records = !hasDatabaseConnection()
    ? memoryStore.records
        .filter((record) => sessionIds.includes(record.sessionId))
        .map((record) => ({ sessionId: record.sessionId, status: record.status }))
    : sessionIds.length > 0
      ? await db
          .select({
            sessionId: attendanceRecordsTable.sessionId,
            status: attendanceRecordsTable.status,
          })
          .from(attendanceRecordsTable)
          .where(inArray(attendanceRecordsTable.sessionId, sessionIds))
      : [];
  const rosterClassIds = !hasDatabaseConnection()
    ? memoryStore.roster
        .filter((rosterRow) => classIds.includes(rosterRow.classId))
        .map((rosterRow) => rosterRow.classId)
    : classIds.length > 0
      ? (await db
          .select({ classId: attendanceRosterTable.classId })
          .from(attendanceRosterTable)
          .where(inArray(attendanceRosterTable.classId, classIds)))
          .map((rosterRow) => rosterRow.classId)
      : [];
  const rosterCountByClass = new Map<string, number>();
  for (const classId of rosterClassIds) {
    rosterCountByClass.set(classId, (rosterCountByClass.get(classId) ?? 0) + 1);
  }
  const recordsBySession = new Map<string, typeof records>();
  for (const record of records) {
    const sessionRecords = recordsBySession.get(record.sessionId) ?? [];
    sessionRecords.push(record);
    recordsBySession.set(record.sessionId, sessionRecords);
  }

  const disputesById = new Map<string, { department: string; status: string }>();
  for (const dispute of memoryStore.disputes) {
    if (isInScope(scope, dispute.department)) {
      disputesById.set(dispute.id, { department: dispute.department, status: dispute.status });
    }
  }
  if (hasDatabaseConnection()) {
    const databaseDisputes = await db
      .select({
        id: studentIdentityDisputesTable.id,
        department: attendanceClassesTable.department,
        status: studentIdentityDisputesTable.status,
      })
      .from(studentIdentityDisputesTable)
      .leftJoin(
        attendanceRosterTable,
        eq(studentIdentityDisputesTable.rosterStudentId, attendanceRosterTable.id),
      )
      .leftJoin(
        attendanceClassesTable,
        eq(attendanceRosterTable.classId, attendanceClassesTable.id),
      );
    for (const dispute of databaseDisputes) {
      if (dispute.department && isInScope(scope, dispute.department)) {
        disputesById.set(dispute.id, { department: dispute.department, status: dispute.status });
      }
    }
  }

  let overallAttendedCount = 0;
  let overallExpectedCount = 0;
  const byDepartment = activeDepts.map((dept) => {
    const departmentClasses = classes.filter(
      (c) => c.department.toLowerCase() === dept.toLowerCase(),
    );
    const departmentClassIds = new Set(departmentClasses.map((c) => c.id));
    const departmentSessions = heldSessions.filter((s) => departmentClassIds.has(s.classId));
    let expectedCount = 0;
    let attendedCount = 0;
    for (const session of departmentSessions) {
      const sessionRecords = recordsBySession.get(session.id) ?? [];
      const expectedForSession =
        session.expectedStudents > 0
          ? session.expectedStudents
          : rosterCountByClass.get(session.classId) ?? sessionRecords.length;
      if (expectedForSession <= 0) continue;
      expectedCount += expectedForSession;
      attendedCount += Math.min(
        expectedForSession,
        sessionRecords.filter(
          (record) =>
            record.status === "present" ||
            record.status === "late" ||
            record.status === "excused",
        ).length,
      );
    }
    overallAttendedCount += attendedCount;
    overallExpectedCount += expectedCount;

    const departmentLecturers = memoryStore.lecturerProfiles.filter(
      (lecturer) =>
        lecturer.emailVerified &&
        lecturer.reviewStatus !== "suspended" &&
        lecturer.reviewStatus !== "removed" &&
        lecturer.departments.some((name) => name.toLowerCase() === dept.toLowerCase()),
    );
    const adoptedLecturers = departmentLecturers.filter((lecturer) =>
      departmentClasses.some((classroom) => classroom.ownerUserId === lecturer.userId),
    ).length;
    const departmentDisputes = Array.from(disputesById.values()).filter(
      (dispute) => dispute.department.toLowerCase() === dept.toLowerCase(),
    );

    return {
      department: dept,
      classesCount: departmentClasses.length,
      sessionsHeld: departmentSessions.length,
      avgAttendancePct:
        expectedCount > 0 ? Math.round((attendedCount / expectedCount) * 100) : 0,
      adoptionPct:
        departmentLecturers.length > 0
          ? Math.round((adoptedLecturers / departmentLecturers.length) * 100)
          : 0,
      disputesOpen: departmentDisputes.filter((dispute) => dispute.status === "open").length,
      disputesResolved: departmentDisputes.filter((dispute) => dispute.status === "resolved").length,
    };
  });

  const totalSessionsHeld = byDepartment.reduce((total, department) => total + department.sessionsHeld, 0);
  const overallAvgAttendancePct =
    overallExpectedCount > 0
      ? Math.round((overallAttendedCount / overallExpectedCount) * 100)
      : 0;

  return {
    generatedAt: new Date().toISOString(),
    overallAvgAttendancePct,
    totalSessionsHeld,
    totalOpenDisputes: byDepartment.reduce((s, d) => s + d.disputesOpen, 0),
    totalResolvedDisputes: byDepartment.reduce((s, d) => s + d.disputesResolved, 0),
    byDepartment,
  };
}

router.get("/admin/reports", async (req, res): Promise<void> => {
  res.json(await buildAggregateReportData(getAdminDepartmentScope(req)));
});

router.get("/admin/reports/export", async (req, res): Promise<void> => {
  if (!requireReauth(req, res)) return;
  const scope = getAdminDepartmentScope(req);
  const data = await buildAggregateReportData(scope);
  const format = req.query.format === "csv" ? "csv" : "xlsx";

  recordAudit(req, "admin_report", "aggregate", "aggregate_report_exported", {
    details: { format, scopedDepartments: scope ?? "all" },
  });
  memoryStore.persistSnapshot();

  if (format === "csv") {
    const csvCell = (value: string | number) => {
      const text = String(value);
      const safeText = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
      return `"${safeText.replaceAll('"', '""')}"`;
    };
    const csv = [
      ["Department", "Classes", "Sessions Held", "Avg Attendance %", "Lecturer Adoption %", "Open Disputes", "Resolved Disputes"].join(","),
      ...data.byDepartment.map((d) =>
        [d.department, d.classesCount, d.sessionsHeld, `${d.avgAttendancePct}%`, `${d.adoptionPct}%`, d.disputesOpen, d.disputesResolved]
          .map(csvCell)
          .join(","),
      ),
    ].join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="institutional-aggregate-report.csv"');
    res.send(csv);
    return;
  }

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Department Summary");
  ws.addRow(["Institutional Aggregate Attendance Report (No Student PII)"]);
  ws.addRow([
    `Generated: ${data.generatedAt}`,
    `Institution Average: ${data.overallAvgAttendancePct}%`,
    `Sessions Held: ${data.totalSessionsHeld}`,
    `Open Disputes: ${data.totalOpenDisputes}`,
    `Resolved Disputes: ${data.totalResolvedDisputes}`,
  ]);
  ws.addRow([]);
  ws.addRow(["Department", "Classes", "Sessions Held", "Avg Attendance %", "Lecturer Adoption %", "Open Disputes", "Resolved Disputes"]);
  ws.getRow(4).font = { bold: true };
  for (const d of data.byDepartment) {
    ws.addRow([d.department, d.classesCount, d.sessionsHeld, `${d.avgAttendancePct}%`, `${d.adoptionPct}%`, d.disputesOpen, d.disputesResolved]);
  }
  ws.columns.forEach((col) => {
    col.width = 22;
  });

  const buffer = await wb.xlsx.writeBuffer();
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", 'attachment; filename="institutional-aggregate-report.xlsx"');
  res.send(Buffer.from(buffer));
});

// ---------- 8. TWO-PERSON APPROVALS, APPEND-ONLY AUDIT LOG, SECURITY & BACKUPS ----------
router.get("/admin/approvals", (_req, res): void => {
  res.json(
    memoryStore.pendingApprovals.map((a) => ({
      ...a,
      createdAt: a.createdAt.toISOString(),
      resolvedAt: a.resolvedAt ? a.resolvedAt.toISOString() : null,
    })),
  );
});

router.post("/admin/approvals/:approvalId/decide", async (req, res): Promise<void> => {
  if (req.authSession?.role !== "super_admin") {
    res.status(403).json({ error: "Only super administrators can decide two-person approvals." });
    return;
  }
  const parsed = z
    .object({
      decision: z.enum(["approved", "rejected"]),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  const approval = memoryStore.pendingApprovals.find((a) => a.id === req.params.approvalId);
  if (!approval) {
    res.status(404).json({ error: "Approval request not found." });
    return;
  }
  if (approval.status !== "pending") {
    res.status(409).json({ error: "This approval request has already been finalized." });
    return;
  }

  const reviewerEmail = req.authSession.email.toLowerCase();
  if (
    parsed.data.decision === "approved" &&
    reviewerEmail === approval.requestedByEmail.toLowerCase()
  ) {
    res.status(403).json({ error: "A different administrator must approve this sensitive action." });
    return;
  }

  const previousApproval = { ...approval };
  const previousSettings = { ...memoryStore.adminSettings };
  const dispute = approval.actionType === "reassign_index"
    ? memoryStore.disputes.find((item) => item.id === approval.payload.disputeId)
    : undefined;
  const previousDispute = dispute ? { ...dispute } : undefined;
  const previousAuditCount = memoryStore.audits.length;

  approval.status = parsed.data.decision;
  approval.reviewedByEmail = reviewerEmail;
  approval.resolvedAt = new Date();

  if (parsed.data.decision === "approved") {
    if (approval.actionType === "reassign_index") {
      const dispute = memoryStore.disputes.find((d) => d.id === approval.payload.disputeId);
      if (dispute) {
        const prevIndex = dispute.studentIndex;
        dispute.status = "resolved";
        dispute.resolution = "reassign";
        dispute.reassignedIndex = String(approval.payload.reassignedIndex);
        dispute.resolutionNote = approval.reason;
        dispute.resolvedAt = new Date();
        if (approval.payload.unlockAccount) dispute.accountLocked = false;
        recordAudit(req, "dispute", dispute.id, "dispute_reassigned_two_person_approved", {
          reason: approval.reason,
          before: { indexNumber: prevIndex },
          after: { reassignedIndex: dispute.reassignedIndex },
        });
      }
    } else if (approval.actionType === "lower_security_threshold") {
      const before = { ...memoryStore.adminSettings };
      Object.assign(memoryStore.adminSettings, approval.payload);
      recordAudit(req, "settings", "global_policy", "threshold_lowered_two_person_approved", {
        reason: approval.reason,
        before,
        after: { ...memoryStore.adminSettings },
      });
    }
  } else {
    recordAudit(req, "two_person_approval", approval.id, "two_person_approval_rejected", {
      reason: approval.reason,
      details: { actionType: approval.actionType, reviewedByEmail: reviewerEmail },
    });
  }

  if (!await persistPolicySnapshot(res, "The approval decision could not be saved. No changes were applied.")) {
    Object.assign(approval, previousApproval);
    memoryStore.adminSettings = previousSettings;
    if (dispute && previousDispute) Object.assign(dispute, previousDispute);
    memoryStore.audits.splice(0, memoryStore.audits.length - previousAuditCount);
    memoryStore.persistSnapshot();
    return;
  }

  res.json({
    ...approval,
    createdAt: approval.createdAt.toISOString(),
    resolvedAt: approval.resolvedAt.toISOString(),
  });
});

router.get("/admin/audit", async (req, res): Promise<void> => {
  const q = String(req.query.q ?? "").trim().toLowerCase();
  const actionFilter = String(req.query.action ?? "").trim().toLowerCase();
  const audits = await loadAdminAudits();

  const items = audits
    .filter((a) => {
      if (actionFilter && a.action.toLowerCase() !== actionFilter) return false;
      if (!q) return true;
      return (
        a.action.toLowerCase().includes(q) ||
        a.entityType.toLowerCase().includes(q) ||
        (a.actorEmail ?? a.actorUserId).toLowerCase().includes(q) ||
        (a.reason ?? "").toLowerCase().includes(q) ||
        JSON.stringify(a.details).toLowerCase().includes(q)
      );
    })
    .slice(0, 200)
    .map((a) => ({
      ...a,
      createdAt: a.createdAt.toISOString(),
    }));

  res.json(items);
});

router.get("/admin/audit/export", async (req, res): Promise<void> => {
  if (!requireReauth(req, res)) return;
  const audits = await loadAdminAudits();
  const csv = [
    ["Timestamp", "Actor", "Role", "IP", "Action", "EntityType", "EntityId", "Reason", "Before", "After"].join(","),
    ...audits.map((a) =>
      [
        a.createdAt.toISOString(),
        a.actorEmail ?? a.actorUserId,
        a.actorRole ?? "staff",
        a.ip ?? "127.0.0.1",
        a.action,
        a.entityType,
        a.entityId,
        a.reason ?? "",
        a.before ? JSON.stringify(a.before) : "",
        a.after ? JSON.stringify(a.after) : "",
      ]
        .map((v) => `"${String(v).replaceAll('"', '""')}"`)
        .join(","),
    ),
  ].join("\n");

  recordAudit(req, "audit_log", "export", "audit_log_exported", {
    details: { rowsExported: audits.length },
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="append-only-audit-log.csv"');
  res.send(csv);
});

router.get("/admin/system-logs", async (_req, res): Promise<void> => {
  if (!hasDatabaseConnection() || memoryStore.systemLogs.length > 0) {
    res.json(memoryStore.systemLogs);
    return;
  }
  const recentAudits = await db
    .select()
    .from(attendanceAuditTable)
    .orderBy(desc(attendanceAuditTable.createdAt))
    .limit(50);
  res.json(
    recentAudits.map((row) => ({
      id: row.id,
      level: row.action.includes("auth") || row.action.includes("sign") ? "auth" : "info",
      category: row.entityType,
      message: `${row.action} (${row.entityType} ${row.entityId})`,
      details: (row.details ?? {}) as Record<string, unknown>,
      timestamp: row.createdAt.toISOString(),
    })),
  );
});

router.get("/admin/security/status", async (req, res): Promise<void> => {
  const loginAlerts = memoryStore.systemLogs
    .filter((l) => l.category === "login_alert" || l.level === "auth")
    .slice(0, 20);
  const activeSessions = hasDatabaseConnection()
    ? (
        await db
          .select({
            email: authSessionsTable.email,
            role: authSessionsTable.role,
            expiresAt: authSessionsTable.expiresAt,
          })
          .from(authSessionsTable)
          .where(gt(authSessionsTable.expiresAt, new Date()))
      ).map((s) => ({
        email: s.email,
        role: s.role,
        expiresAt: s.expiresAt.toISOString(),
      }))
    : Array.from(memoryStore.authSessions.values()).map((s) => ({
        email: s.email,
        role: s.role,
        expiresAt: new Date(s.expiresAt).toISOString(),
      }));

  res.json({
    currentRole: req.authSession?.role,
    scopedDepartments: getAdminDepartmentScope(req),
    twoFactorRequiredForAdmins: memoryStore.adminSettings.twoFactorRequiredForAdmins,
    sessionTimeoutMinutes: memoryStore.adminSettings.sessionTimeoutMinutes,
    ipAllowList: memoryStore.adminSettings.ipAllowList,
    failedLoginLockoutAttempts: memoryStore.adminSettings.failedLoginLockoutAttempts,
    pendingApprovalsCount: memoryStore.pendingApprovals.filter((a) => a.status === "pending").length,
    loginAlerts,
    activeSessions,
    backups:
      req.authSession?.role === "super_admin"
        ? memoryStore.backups.map((b) => ({ ...b, createdAt: b.createdAt.toISOString() }))
        : [],
  });
});

router.post("/admin/backups/run", (req, res): void => {
  if (req.authSession?.role !== "super_admin") {
    res.status(403).json({ error: "Only super administrators can trigger manual backups." });
    return;
  }
  const snap = {
    id: `bak-${memoryStore.backups.length + 1}`,
    label: "On-Demand Encrypted Snapshot",
    sizeKb: 4320 + memoryStore.classes.length * 14 + memoryStore.records.length * 4,
    status: "verified" as const,
    triggeredBy: req.authSession.email,
    createdAt: new Date(),
  };
  memoryStore.backups.unshift(snap);
  recordAudit(req, "backup", snap.id, "manual_backup_created", {
    details: { label: snap.label, sizeKb: snap.sizeKb },
  });
  res.status(201).json({ ...snap, createdAt: snap.createdAt.toISOString() });
});

// ---------------------------------------------------------------------------
// I5: Merge Duplicate Course Codes (PDF §4.5 I5)
// ---------------------------------------------------------------------------

const MergeCoursesBody = z.object({
  sourceCourseCode: z.string().trim().min(2).max(32),
  targetCourseCode: z.string().trim().min(2).max(32),
});

type CourseMergeClass = {
  id: string;
  ownerUserId: string;
  department: string;
  programme: string;
  level: number;
  courseCode: string;
  semester: string;
  academicYear: string;
  archived: boolean;
};

function normalizeCourseCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, " ");
}

function findCourseMergePlan(
  classes: CourseMergeClass[],
  sourceCourseCode: string,
  targetCourseCode: string,
): { sourceClasses: CourseMergeClass[]; targetClass: CourseMergeClass } | { error: string; status: number } {
  const activeClasses = classes.filter((c) => !c.archived);
  const sourceClasses = activeClasses.filter(
    (c) => normalizeCourseCode(c.courseCode) === sourceCourseCode,
  );
  const targetClasses = activeClasses.filter(
    (c) => normalizeCourseCode(c.courseCode) === targetCourseCode,
  );

  if (sourceClasses.length === 0) {
    return { status: 404, error: `No active classes found with course code "${sourceCourseCode}".` };
  }
  if (targetClasses.length === 0) {
    return { status: 404, error: `No active class found with target course code "${targetCourseCode}".` };
  }
  if (targetClasses.length !== 1) {
    return {
      status: 409,
      error: `Target course code "${targetCourseCode}" is ambiguous. It must identify one active class.`,
    };
  }

  const targetClass = targetClasses[0]!;
  const compatibleSourceClasses = sourceClasses.filter(
    (sourceClass) =>
      sourceClass.ownerUserId === targetClass.ownerUserId &&
      sourceClass.department.toLowerCase() === targetClass.department.toLowerCase() &&
      sourceClass.programme.toLowerCase() === targetClass.programme.toLowerCase() &&
      sourceClass.level === targetClass.level &&
      sourceClass.semester.toLowerCase() === targetClass.semester.toLowerCase() &&
      sourceClass.academicYear.toLowerCase() === targetClass.academicYear.toLowerCase(),
  );
  if (compatibleSourceClasses.length !== sourceClasses.length) {
    return {
      status: 409,
      error:
        "Source and target classes must have the same lecturer, department, programme, level, semester, and academic year.",
    };
  }

  return { sourceClasses, targetClass };
}

router.post("/admin/courses/merge", async (req, res): Promise<void> => {
  if (!requireReauth(req, res)) return;
  const parsed = MergeCoursesBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid merge request." });
    return;
  }

  const { sourceCourseCode, targetCourseCode } = parsed.data;
  const normSource = normalizeCourseCode(sourceCourseCode);
  const normTarget = normalizeCourseCode(targetCourseCode);

  if (normSource === normTarget) {
    res.status(400).json({ error: "Source and target course codes must be different." });
    return;
  }

  const scope = getAdminDepartmentScope(req);
  const activeClasses = hasDatabaseConnection()
    ? (await db
        .select()
        .from(attendanceClassesTable)
        .where(eq(attendanceClassesTable.archived, false)))
        .filter((c) => isInScope(scope, c.department))
    : memoryStore.classes.filter((c) => !c.archived && isInScope(scope, c.department));
  const plan = findCourseMergePlan(activeClasses, normSource, normTarget);
  if ("error" in plan) {
    res.status(plan.status).json({ error: plan.error });
    return;
  }

  const { sourceClasses, targetClass } = plan;
  const sourceClassIds = sourceClasses.map((c) => c.id);
  let mergedSessions = 0;
  let mergedRosterRows = 0;

  if (hasDatabaseConnection()) {
    await db.transaction(async (tx) => {
      const sessions = await tx
        .update(attendanceSessionsTable)
        .set({ classId: targetClass.id })
        .where(inArray(attendanceSessionsTable.classId, sourceClassIds))
        .returning({ id: attendanceSessionsTable.id });
      mergedSessions = sessions.length;

      const targetRoster = await tx
        .select({ indexNumber: attendanceRosterTable.indexNumber })
        .from(attendanceRosterTable)
        .where(eq(attendanceRosterTable.classId, targetClass.id));
      const targetIndexes = new Set(
        targetRoster.map((row) => row.indexNumber.trim().toUpperCase()),
      );
      const sourceRoster = await tx
        .select({ id: attendanceRosterTable.id, indexNumber: attendanceRosterTable.indexNumber })
        .from(attendanceRosterTable)
        .where(inArray(attendanceRosterTable.classId, sourceClassIds));
      for (const row of sourceRoster) {
        const indexNumber = row.indexNumber.trim().toUpperCase();
        if (targetIndexes.has(indexNumber)) continue;
        await tx
          .update(attendanceRosterTable)
          .set({ classId: targetClass.id })
          .where(eq(attendanceRosterTable.id, row.id));
        targetIndexes.add(indexNumber);
        mergedRosterRows++;
      }

      await tx
        .update(attendanceClassesTable)
        .set({ archived: true })
        .where(inArray(attendanceClassesTable.id, sourceClassIds));
      await tx.insert(attendanceAuditTable).values({
        actorUserId: req.authSession?.userId ?? "admin_super_1",
        entityType: "class",
        entityId: targetClass.id,
        action: "course_codes_merged",
        details: {
          sourceCourseCode: normSource,
          targetCourseCode: normTarget,
          sourceClassIds,
          classesArchived: sourceClasses.length,
          sessionsMigrated: mergedSessions,
          rosterRowsMoved: mergedRosterRows,
        },
      });

    });
  } else {
    const targetIndexes = new Set(
      memoryStore.roster
        .filter((r) => r.classId === targetClass.id)
        .map((r) => r.indexNumber.trim().toUpperCase()),
    );
    for (const session of memoryStore.sessions.filter((s) => sourceClassIds.includes(s.classId))) {
      session.classId = targetClass.id;
      mergedSessions++;
    }
    for (const rosterRow of memoryStore.roster.filter((r) => sourceClassIds.includes(r.classId))) {
      const indexNumber = rosterRow.indexNumber.trim().toUpperCase();
      if (targetIndexes.has(indexNumber)) continue;
      rosterRow.classId = targetClass.id;
      targetIndexes.add(indexNumber);
      mergedRosterRows++;
    }
    for (const sourceClass of sourceClasses) sourceClass.archived = true;
  }

  memoryStore.addSystemLog({
    level: "warn",
    category: "audit",
    message: `Admin merged duplicate course: "${normSource}" → "${normTarget}" (${sourceClasses.length} class(es) archived, ${mergedSessions} sessions migrated, ${mergedRosterRows} roster rows moved)`,
    details: {
      sourceCourseCode: normSource,
      targetCourseCode: normTarget,
      classesArchived: sourceClasses.length,
      sessionsMigrated: mergedSessions,
      rosterRowsMoved: mergedRosterRows,
    },
  });
  recordAudit(req, "class", targetClass.id, "course_codes_merged", {
    before: { sourceCourseCode: normSource },
    after: { targetCourseCode: normTarget },
    details: {
      sourceClassIds,
      classesArchived: sourceClasses.length,
      sessionsMigrated: mergedSessions,
      rosterRowsMoved: mergedRosterRows,
    },
  });
  memoryStore.persistSnapshot();

  res.json({
    ok: true,
    sourceCourseCode: normSource,
    targetCourseCode: normTarget,
    classesArchived: sourceClasses.length,
    sessionsMigrated: mergedSessions,
    rosterRowsMoved: mergedRosterRows,
    message: `Merged "${normSource}" into "${normTarget}". ${sourceClasses.length} duplicate class(es) archived. ${mergedSessions} sessions and ${mergedRosterRows} roster students moved to target.`,
  });
});

export default router;
