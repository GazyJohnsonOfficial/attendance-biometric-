import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface StoredLecturerProfile {
  userId: string;
  staffId: string;
  fullName: string;
  email: string;
  phone: string;
  departments: string[];
  reviewStatus: "not_yet_reviewed" | "kept" | "suspended" | "removed";
  emailVerified: boolean;
  lastActiveAt: Date;
}

export interface StoredDepartment {
  id: string;
  name: string;
  code: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredProgramme {
  id: string;
  name: string;
  code: string;
  departmentId: string;
  departmentName: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredCourse {
  id: string;
  code: string;
  title: string;
  departmentId: string;
  departmentName: string;
  programmeIds: string[];
  programmeNames: string[];
  level: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredLocation {
  id: string;
  name: string;
  building: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredAcademicConfig {
  levels: number[];
  semesters: string[];
  currentAcademicYear: string;
  academicYears: string[];
  updatedAt: string;
}

export interface StoredAcademicTerm {
  id: string;
  name: string;
  academicYear: string;
  startsOn: string;
  endsOn: string;
  reopened: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredReferenceRequest {
  id: string;
  type: "course" | "location";
  lecturerUserId: string;
  lecturerName: string;
  lecturerEmail: string;
  departmentName?: string;
  programmeName?: string;
  level?: number;
  courseCode?: string;
  courseTitle?: string;
  locationName?: string;
  building?: string;
  note?: string;
  status: "pending" | "approved" | "rejected";
  adminNote?: string;
  createdAt: Date;
  resolvedAt?: Date | null;
}

export interface StoredLearnedCourse {
  courseCode: string;
  courseTitle: string;
  department: string;
  programme: string;
  level: number;
}

export interface StoredLearnedLocation {
  name: string;
  building?: string;
  lat: number | null;
  lng: number | null;
  lastRadiusM: number;
}

export interface StoredClass {
  id: string;
  ownerUserId: string;
  department: string;
  programme: string;
  level: number;
  courseCode: string;
  courseTitle: string;
  semester: string;
  academicYear: string;
  academicTermId?: string | null;
  archived: boolean;
  createdAt: Date;
}

export interface StoredRosterStudent {
  id: string;
  classId: string;
  fullName: string;
  indexNumber: string;
  email: string;
  phone: string | null;
  linkStatus: "invited" | "matched" | "needs_approval" | "conflict";
  faceEnrolled: boolean;
  photoReleaseBasis: "auto" | "approved" | "pending" | "none";
  verificationStatus: "unconfirmed" | "confirmed" | "disputed";
  confirmedByCount: number;
  portraitKey: string | null;
  disputeReason: string | null;
  disputedAt: Date | null;
  createdAt: Date;
}

export interface StoredSession {
  id: string;
  classId: string;
  topic: string;
  startsAt: Date;
  endsAt: Date;
  lateAfterMinutes: number | null;
  venue: string;
  expectedStudents: number;
  codeMode: "rotating" | "static";
  radiusM: number;
  locationLat: string | null;
  locationLng: string | null;
  locationAccuracyM: number | null;
  pinMoved: boolean;
  locationSkipped: boolean;
  status: "scheduled" | "open" | "closed" | "finalized" | "cancelled";
  cancelledAt?: Date | null;
  cancelReason?: string | null;
  createdAt: Date;
  finalizedAt: Date | null;
}

export interface StoredCourseAnnouncement {
  id: string;
  classId: string;
  sessionId: string | null;
  lecturerUserId: string;
  category: string;
  title: string;
  message: string;
  sendEmail: boolean;
  sentEmailCount: number;
  failedEmailCount: number;
  emailStatus: string;
  createdAt: Date;
}

export interface StoredRecord {
  id: string;
  sessionId: string;
  rosterStudentId: string;
  status: "present" | "late" | "needs_review" | "absent" | "excused";
  markedAt: Date | null;
  flags: string[];
  note: string | null;
  faceScore: string | null;
  distanceM: number | null;
  accuracyM: number | null;
  photoKey: string | null;
  markedManually: boolean;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
}

export interface StoredAuditEvent {
  id: string;
  actorUserId: string;
  actorEmail?: string;
  actorRole?: string;
  ip?: string;
  entityType: string;
  entityId: string;
  action: string;
  reason?: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  details: Record<string, unknown>;
  createdAt: Date;
}

export interface StoredSystemLog {
  id: string;
  level: "info" | "warn" | "error" | "auth";
  category: string;
  message: string;
  details: Record<string, unknown>;
  timestamp: string;
}

function isStoredSystemLog(value: unknown): value is StoredSystemLog {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === "string" &&
    (entry.level === "info" ||
      entry.level === "warn" ||
      entry.level === "error" ||
      entry.level === "auth") &&
    typeof entry.category === "string" &&
    typeof entry.message === "string" &&
    Boolean(entry.details && typeof entry.details === "object" && !Array.isArray(entry.details)) &&
    typeof entry.timestamp === "string"
  );
}

export interface StoredAuthSession {
  tokenId: string;
  userId: string;
  email: string;
  fullName: string;
  role: "lecturer" | "super_admin" | "department_admin" | "student";
  departments?: string[];
  expiresAt: number;
}

export interface StoredDispute {
  id: string;
  caseType: "lecturer_dispute" | "student_claim";
  classId: string;
  courseCode: string;
  department: string;
  studentIndex: string;
  studentName: string;
  claimReason: string;
  status: "open" | "resolved";
  resolution?: "keep" | "reset" | "reassign";
  reassignedIndex?: string;
  resolutionNote?: string;
  registrationPhotoKey: string;
  checkinPhotoKey: string;
  photoViewsCount: number;
  accountLocked: boolean;
  createdAt: Date;
  resolvedAt?: Date | null;
}

export interface StoredPhotoRecaptureRequest {
  id: string;
  studentIndex: string;
  courseCode: string;
  department: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  requestedAt: Date;
  resolvedAt?: Date | null;
}

export interface StoredDeviceRequest {
  id: string;
  studentIndex: string;
  courseCode: string;
  department: string;
  currentDevice: string;
  newDevice: string;
  reason: string;
  status: "pending" | "approved" | "denied" | "revoked";
  accountLocked: boolean;
  requestedAt: Date;
  resolvedAt?: Date | null;
}

export interface StoredAdminSettings {
  attendanceThresholdPct: number;
  defaultRadiusM: number;
  maxRadiusM: number;
  rotatingCodeSeconds: number;
  strictGeofence: boolean;
  allowStaticCodes: boolean;
  sessionGraceBeforeMin: number;
  sessionGraceAfterMin: number;
  allowLateStatus: boolean;
  lateAfterMinutesDefault: number;
  faceAutoPassMin: number;
  faceMiddleBandMin: number;
  middleBandPolicy: "lecturer_review" | "require_recapture" | "flag_only";
  registrationPhotoRetentionDays: number;
  attendancePhotoRetentionDays: number;
  purgeSchedule: "weekly" | "monthly" | "end_of_semester";
  allowedStaffDomains: string[];
  allowPersonalStaffEmails: boolean;
  apiRateLimitPerMin: number;
  ipAllowList: string[];
  failedLoginLockoutAttempts: number;
  sessionTimeoutMinutes: number;
  twoFactorRequiredForAdmins: boolean;
  privacyPolicyVersion: string;
  privacyPolicyText: string;
  consentNoticeText: string;
  requireReconsentOnUpdate: boolean;
  emailTemplateInvite: string;
  pushTemplateSessionOpen: string;
}

export interface StoredDataRequest {
  id: string;
  requestType: "deletion" | "data_access";
  requesterIndex: string;
  requesterEmail: string;
  department: string;
  status: "pending" | "fulfilled" | "rejected";
  createdAt: Date;
  resolvedAt?: Date | null;
}

export interface StoredAnnouncement {
  id: string;
  audience: "all_lecturers" | "all_students";
  title: string;
  message: string;
  sentByEmail: string;
  sentAt: Date;
  emailDeliveryStatus?: "sent" | "partial" | "failed" | "unavailable" | "no_recipients";
  emailSentCount?: number;
  emailFailedCount?: number;
  emailDeliveryError?: string;
}

export interface StoredPendingApproval {
  id: string;
  actionType: "reassign_index" | "lower_security_threshold";
  summary: string;
  payload: Record<string, unknown>;
  requestedByUserId: string;
  requestedByEmail: string;
  status: "pending" | "approved" | "rejected";
  reviewedByEmail?: string | null;
  reason: string;
  createdAt: Date;
  resolvedAt?: Date | null;
}

export interface StoredBackupRecord {
  id: string;
  label: string;
  sizeKb: number;
  status: "verified";
  triggeredBy: string;
  createdAt: Date;
}

export interface StoredTwoFactorChallenge {
  challengeId: string;
  email: string;
  code: string;
  userId: string;
  fullName: string;
  role: "super_admin" | "department_admin";
  departments?: string[];
  expiresAt: number;
}

export interface StoredReauthToken {
  token: string;
  userId: string;
  expiresAt: number;
}

function daysAgo(days: number, hourUtc = 10, minuteUtc = 0): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(hourUtc, minuteUtc, 0, 0);
  return d;
}

function minutesFromNow(minutes: number): Date {
  return new Date(Date.now() + minutes * 60_000);
}

export class MemoryAttendanceStore {
  lecturerProfiles: StoredLecturerProfile[] = [];
  departmentRecords: StoredDepartment[] = [];
  programmeRecords: StoredProgramme[] = [];
  courseRecords: StoredCourse[] = [];
  locationRecords: StoredLocation[] = [];
  academicConfig: StoredAcademicConfig = {
    levels: [100, 200, 300, 400],
    semesters: ["Semester 1", "Semester 2"],
    currentAcademicYear: "2026/2027",
    academicYears: ["2025/2026", "2026/2027", "2027/2028"],
    updatedAt: daysAgo(30, 8, 0).toISOString(),
  };
  academicTerms: StoredAcademicTerm[] = [];
  courseAnnouncements: StoredCourseAnnouncement[] = [];
  referenceRequests: StoredReferenceRequest[] = [];
  departments: string[] = [];
  programmes: string[] = [];
  learnedCourses: StoredLearnedCourse[] = [];
  learnedLocations: StoredLearnedLocation[] = [];
  classes: StoredClass[] = [];
  roster: StoredRosterStudent[] = [];
  sessions: StoredSession[] = [];
  records: StoredRecord[] = [];
  audits: StoredAuditEvent[] = [];
  disputes: StoredDispute[] = [];
  photoRecaptureRequests: StoredPhotoRecaptureRequest[] = [];
  deviceRequests: StoredDeviceRequest[] = [];
  adminSettings: StoredAdminSettings = {
    attendanceThresholdPct: 75,
    defaultRadiusM: 100,
    maxRadiusM: 500,
    rotatingCodeSeconds: 45,
    strictGeofence: true,
    allowStaticCodes: true,
    sessionGraceBeforeMin: 15,
    sessionGraceAfterMin: 15,
    allowLateStatus: true,
    lateAfterMinutesDefault: 15,
    faceAutoPassMin: 0.8,
    faceMiddleBandMin: 0.5,
    middleBandPolicy: "lecturer_review",
    registrationPhotoRetentionDays: 365,
    attendancePhotoRetentionDays: 90,
    purgeSchedule: "monthly",
    allowedStaffDomains: ["school.edu.gh"],
    allowPersonalStaffEmails: true,
    apiRateLimitPerMin: 120,
    ipAllowList: [],
    failedLoginLockoutAttempts: 5,
    sessionTimeoutMinutes: 30,
    twoFactorRequiredForAdmins: false,
    privacyPolicyVersion: "v2.2",
    privacyPolicyText:
      "Institutional attendance records, geofence distance flags, and encrypted biometric registration portraits are used for academic attendance verification. Registration portraits are visible only to lecturers of linked classes and are deleted when biometric consent is revoked.",
    consentNoticeText:
      "By enrolling, you consent to encrypted face-template creation and encrypted portrait storage. Your linked class lecturers can view your portrait while biometric consent is active. Revoking consent deletes your template and portrait under policy v2.2.",
    requireReconsentOnUpdate: true,
    emailTemplateInvite:
      "Hello {{studentName}}, you have been added to {{courseCode}} ({{semester}}). Sign in with your campus email to complete verification.",
    pushTemplateSessionOpen:
      "{{courseCode}} attendance is now open at {{venue}}. Check in before {{endsAt}}.",
  };
  dataRequests: StoredDataRequest[] = [];
  announcements: StoredAnnouncement[] = [];
  pendingApprovals: StoredPendingApproval[] = [];
  backups: StoredBackupRecord[] = [];
  adminCredentialHash: string | null = null;
  lecturerPasswordHashes: Map<string, string> = new Map();
  authSessions: Map<string, StoredAuthSession> = new Map();
  twoFactorChallenges: Map<string, StoredTwoFactorChallenge> = new Map();
  reauthTokens: Map<string, StoredReauthToken> = new Map();
  loginAttempts: Map<string, { failedCount: number; lockedUntil: number | null; knownIps: string[] }> = new Map();
  systemLogs: StoredSystemLog[] = [];

  constructor() {
    this.loadSnapshot();
    this.loadSystemLogs();
    this.syncActiveDepartmentNames();
    this.syncActiveProgrammeNames();
    this.syncActiveCourseNames();
    this.syncActiveLocationNames();
  }

  private getSnapshotPath(): string {
    const configuredPath = process.env.ATTENDANCE_STORE_PATH?.trim();
    if (configuredPath) return resolve(configuredPath);
    const moduleDirectory = dirname(fileURLToPath(import.meta.url));
    const packageDirectory =
      basename(moduleDirectory) === "dist"
        ? dirname(moduleDirectory)
        : resolve(moduleDirectory, "..", "..");
    return resolve(packageDirectory, "data", "attendance-store.json");
  }

  private getSystemLogPath(): string {
    return resolve(dirname(this.getSnapshotPath()), "system-logs.json");
  }

  private loadSystemLogs(): void {
    const logPath = this.getSystemLogPath();
    if (!existsSync(logPath)) return;
    try {
      const entries: unknown = JSON.parse(readFileSync(logPath, "utf8"));
      if (!Array.isArray(entries)) {
        throw new Error("Persisted system log file must contain an array.");
      }
      this.systemLogs = entries.filter(isStoredSystemLog).slice(0, 200);
    } catch (error) {
      console.error("Could not load persisted server system logs:", error);
    }
  }

  private persistSystemLogs(): void {
    try {
      const logPath = this.getSystemLogPath();
      mkdirSync(dirname(logPath), { recursive: true });
      writeFileSync(logPath, JSON.stringify(this.systemLogs), "utf8");
    } catch (error) {
      console.error("Could not persist server system logs:", error);
    }
  }

  persistSnapshot(): void {
    try {
      this.persistSnapshotOrThrow();
    } catch {
      // Persistence failure must not prevent the in-memory API from operating.
    }
  }

  persistSnapshotOrThrow(): void {
    const snapshotPath = this.getSnapshotPath();
    mkdirSync(dirname(snapshotPath), { recursive: true });
    writeFileSync(snapshotPath, JSON.stringify({
      lecturerProfiles: this.lecturerProfiles,
      departmentRecords: this.departmentRecords,
      programmeRecords: this.programmeRecords,
      courseRecords: this.courseRecords,
      locationRecords: this.locationRecords,
      academicConfig: this.academicConfig,
      academicTerms: this.academicTerms,
      adminSettings: this.adminSettings,
      referenceRequests: this.referenceRequests,
      classes: this.classes,
      roster: this.roster,
      sessions: this.sessions,
      records: this.records,
      audits: this.audits,
      disputes: this.disputes,
      photoRecaptureRequests: this.photoRecaptureRequests,
      deviceRequests: this.deviceRequests,
      adminCredentialHash: this.adminCredentialHash,
      lecturerPasswordHashes: Array.from(this.lecturerPasswordHashes.entries()),
      authSessions: Array.from(this.authSessions.entries()),
      dataRequests: this.dataRequests,
      announcements: this.announcements,
      pendingApprovals: this.pendingApprovals,
      backups: this.backups,
      systemLogs: this.systemLogs,
    }), "utf8");
  }

  private loadSnapshot(): void {
    const snapshotPath = this.getSnapshotPath();
    if (!existsSync(snapshotPath)) return;
    try {
      const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8")) as Record<string, unknown>;
      const reviveDates = (value: unknown): unknown => {
        if (Array.isArray(value)) return value.map(reviveDates);
        if (!value || typeof value !== "object") return value;
        const result: Record<string, unknown> = {};
        for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
          if (
            typeof item === "string" &&
            /(At|AtUtc|Date|Timestamp|timestamp|expiresAt|startsAt|endsAt|markedAt|requestedAt|resolvedAt|lastActiveAt)$/.test(key)
          ) {
            const date = new Date(item);
            result[key] = Number.isNaN(date.getTime()) ? item : date;
          } else {
            result[key] = reviveDates(item);
          }
        }
        return result;
      };
      for (const key of [
        "lecturerProfiles",
        "departmentRecords",
        "programmeRecords",
        "courseRecords",
        "locationRecords",
        "academicConfig",
        "academicTerms",
        "referenceRequests",
        "classes",
        "roster",
        "sessions",
        "records",
        "audits",
        "disputes",
        "photoRecaptureRequests",
        "deviceRequests",
        "dataRequests",
        "announcements",
        "pendingApprovals",
        "backups",
        "systemLogs",
      ]) {
        if (Array.isArray(snapshot[key])) {
          (this as unknown as Record<string, unknown>)[key] = reviveDates(snapshot[key]);
        }
      }
      if (snapshot.adminSettings && typeof snapshot.adminSettings === "object") {
        this.adminSettings = {
          ...this.adminSettings,
          ...(snapshot.adminSettings as Partial<StoredAdminSettings>),
        };
      }
      if (typeof snapshot.adminCredentialHash === "string") {
        this.adminCredentialHash = snapshot.adminCredentialHash;
      }
      if (Array.isArray(snapshot.lecturerPasswordHashes)) {
        this.lecturerPasswordHashes = new Map(snapshot.lecturerPasswordHashes as [string, string][]);
      }
      if (Array.isArray(snapshot.authSessions)) {
        this.authSessions = new Map(snapshot.authSessions as [string, StoredAuthSession][]);
      }
    } catch {
      // Invalid snapshots are ignored; the store continues with safe defaults.
    }
  }

  addSystemLog(entry: Omit<StoredSystemLog, "id" | "timestamp">): StoredSystemLog {
    const log: StoredSystemLog = {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.systemLogs.unshift(log);
    if (this.systemLogs.length > 200) {
      this.systemLogs.length = 200;
    }
    this.persistSystemLogs();
    return log;
  }

  getOrCreateProfile(userId: string): StoredLecturerProfile {
    const profile = this.lecturerProfiles.find((p) => p.userId === userId);
    return profile ?? {
      userId,
      staffId: "",
      fullName: "",
      email: "",
      phone: "",
      departments: [],
      reviewStatus: "not_yet_reviewed",
      emailVerified: false,
      lastActiveAt: new Date(),
    };
  }

  syncActiveDepartmentNames(): void {
    this.departments = this.departmentRecords
      .filter((d) => d.active)
      .map((d) => d.name);
  }

  syncActiveProgrammeNames(): void {
    this.programmes = this.programmeRecords
      .filter((p) => p.active)
      .map((p) => p.name);
  }

  syncActiveCourseNames(): void {
    this.learnedCourses = this.courseRecords
      .filter((c) => c.active)
      .map((c) => ({
        courseCode: c.code,
        courseTitle: c.title,
        department: c.departmentName,
        programme: c.programmeNames[0] ?? "",
        level: c.level,
      }));
  }

  syncActiveLocationNames(): void {
    this.learnedLocations = this.locationRecords
      .filter((loc) => loc.active)
      .map((loc) => ({
        name: loc.name,
        building: loc.building,
        lat: null,
        lng: null,
        lastRadiusM: this.adminSettings.defaultRadiusM,
      }));
  }

  recordAdminAudit(params: {
    actorUserId: string;
    actorEmail?: string;
    actorRole?: string;
    ip?: string;
    entityType: string;
    entityId: string;
    action: string;
    reason?: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    details?: Record<string, unknown>;
  }): StoredAuditEvent {
    const event: StoredAuditEvent = {
      id: randomUUID(),
      actorUserId: params.actorUserId,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      ip: params.ip ?? "127.0.0.1",
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      reason: params.reason,
      before: params.before ?? null,
      after: params.after ?? null,
      details: {
        ...(params.details ?? {}),
        ...(params.reason ? { reason: params.reason } : {}),
        ...(params.before ? { before: params.before } : {}),
        ...(params.after ? { after: params.after } : {}),
      },
      createdAt: new Date(),
    };
    this.audits.unshift(event);
    return event;
  }

  learnFromClass(_c: Pick<StoredClass, "department" | "programme" | "courseCode" | "courseTitle" | "level">): void {
    // Reference data is owned exclusively by administrators.
  }

  learnLocation(name: string, lat: number | null, lng: number | null, radiusM: number): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    const isAdminLocation = this.locationRecords.some(
      (l) => l.active && l.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (!isAdminLocation) return;
    const existing = this.learnedLocations.find(
      (loc) => loc.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (existing) {
      if (lat !== null && lng !== null) {
        existing.lat = lat;
        existing.lng = lng;
      }
      existing.lastRadiusM = radiusM;
    } else {
      this.learnedLocations.push({
        name: trimmed,
        lat: lat ?? 4.9016,
        lng: lng ?? -1.7831,
        lastRadiusM: radiusM,
      });
    }
  }

}

export const memoryStore = new MemoryAttendanceStore();

export function hasDatabaseConnection(): boolean {
  return Boolean(process.env.DATABASE_URL);
}
