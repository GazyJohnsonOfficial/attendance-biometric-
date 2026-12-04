import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import {
  attendanceClassesTable,
  attendanceRecordsTable,
  attendanceRosterTable,
  attendanceSessionsTable,
} from "./attendance";

export const studentAccountsTable = pgTable(
  "student_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    indexNumber: text("index_number").notNull(),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    department: text("department"),
    phone: text("phone"),
    passwordHash: text("password_hash").notNull(),
    status: text("status").notNull().default("active"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true })
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("student_accounts_index_number_unique").on(table.indexNumber),
    uniqueIndex("student_accounts_email_unique").on(table.email),
    check(
      "student_accounts_status_check",
      sql`${table.status} in ('active', 'locked', 'disputed', 'disabled')`,
    ),
  ],
);

export const studentEmailVerificationsTable = pgTable(
  "student_email_verifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    indexNumber: text("index_number").notNull(),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    department: text("department"),
    phone: text("phone"),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("student_email_verifications_index_created_idx").on(
      table.indexNumber,
      table.createdAt,
    ),
    index("student_email_verifications_expiry_idx").on(table.expiresAt),
    check(
      "student_email_verifications_attempts_check",
      sql`${table.attempts} >= 0`,
    ),
  ],
);

export const studentSessionsTable = pgTable(
  "student_sessions",
  {
    tokenId: uuid("token_id").primaryKey(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => studentAccountsTable.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("student_sessions_student_expiry_idx").on(
      table.studentId,
      table.expiresAt,
    ),
  ],
);

export const studentPushTokensTable = pgTable(
  "student_push_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => studentAccountsTable.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    platform: text("platform").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("student_push_tokens_token_unique").on(table.token),
    index("student_push_tokens_student_idx").on(table.studentId),
    check(
      "student_push_tokens_platform_check",
      sql`${table.platform} in ('android', 'ios')`,
    ),
  ],
);

export const studentDevicesTable = pgTable(
  "student_devices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => studentAccountsTable.id, { onDelete: "cascade" }),
    deviceId: text("device_id").notNull(),
    deviceModel: text("device_model").notNull(),
    publicKey: text("public_key"),
    attestationStatus: text("attestation_status")
      .notNull()
      .default("unverified"),
    boundAt: timestamp("bound_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("student_devices_student_device_unique").on(
      table.studentId,
      table.deviceId,
    ),
    index("student_devices_active_student_idx").on(
      table.studentId,
      table.revokedAt,
    ),
  ],
);

export const studentConsentsTable = pgTable(
  "student_consents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => studentAccountsTable.id, { onDelete: "cascade" }),
    policyVersion: text("policy_version").notNull(),
    consentedAt: timestamp("consented_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("student_consents_student_policy_unique").on(
      table.studentId,
      table.policyVersion,
    ),
    index("student_consents_student_created_idx").on(
      table.studentId,
      table.consentedAt,
    ),
  ],
);

export const studentBiometricProfilesTable = pgTable(
  "student_biometric_profiles",
  {
    studentId: uuid("student_id")
      .primaryKey()
      .references(() => studentAccountsTable.id, { onDelete: "cascade" }),
    portraitObjectKey: text("portrait_object_key"),
    encryptedPortrait: text("encrypted_portrait"),
    portraitEncryptionKeyVersion: text("portrait_encryption_key_version"),
    portraitContentType: text("portrait_content_type"),
    encryptedTemplate: text("encrypted_template"),
    encryptionKeyVersion: text("encryption_key_version"),
    modelVersion: text("model_version"),
    status: text("status").notNull().default("not_enrolled"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "student_biometric_profiles_status_check",
      sql`${table.status} in ('not_enrolled', 'pending', 'active', 'revoked')`,
    ),
  ],
);

export const studentCheckinEvidenceTable = pgTable(
  "student_checkin_evidence",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => studentAccountsTable.id, { onDelete: "cascade" }),
    attendanceRecordId: uuid("attendance_record_id")
      .notNull()
      .references(() => attendanceRecordsTable.id, { onDelete: "cascade" }),
    encryptedEvidence: text("encrypted_evidence").notNull(),
    encryptionKeyVersion: text("encryption_key_version").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("student_checkin_evidence_record_unique").on(
      table.attendanceRecordId,
    ),
    index("student_checkin_evidence_expiry_idx").on(table.expiresAt),
    index("student_checkin_evidence_student_created_idx").on(
      table.studentId,
      table.createdAt,
    ),
  ],
);

export const studentPhotoReleaseRequestsTable = pgTable(
  "student_photo_release_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    rosterStudentId: uuid("roster_student_id")
      .notNull()
      .references(() => attendanceRosterTable.id, { onDelete: "cascade" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => studentAccountsTable.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("student_photo_release_roster_unique").on(
      table.rosterStudentId,
    ),
    check(
      "student_photo_release_status_check",
      sql`${table.status} in ('pending', 'approved', 'declined', 'cancelled')`,
    ),
  ],
);

export const studentCheckinChallengesTable = pgTable(
  "student_checkin_challenges",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => attendanceSessionsTable.id, { onDelete: "cascade" }),
    rosterStudentId: uuid("roster_student_id")
      .notNull()
      .references(() => attendanceRosterTable.id, { onDelete: "cascade" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => studentAccountsTable.id, { onDelete: "cascade" }),
    nonceHash: text("nonce_hash").notNull(),
    livenessPrompt: text("liveness_prompt").notNull(),
    deviceId: text("device_id"),
    requestId: uuid("request_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("student_checkin_challenges_request_unique").on(
      table.requestId,
    ),
    index("student_checkin_challenges_expiry_idx").on(table.expiresAt),
    index("student_checkin_challenges_student_created_idx").on(
      table.studentId,
      table.createdAt,
    ),
  ],
);

export const studentPhotoRecaptureRequestsTable = pgTable(
  "student_photo_recapture_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => studentAccountsTable.id, { onDelete: "cascade" }),
    rosterStudentId: uuid("roster_student_id")
      .references(() => attendanceRosterTable.id, { onDelete: "set null" }),
    reason: text("reason").notNull(),
    status: text("status").notNull().default("pending"),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    index("student_photo_recapture_student_status_idx").on(
      table.studentId,
      table.status,
    ),
    uniqueIndex("student_photo_recapture_one_pending_unique")
      .on(table.studentId)
      .where(sql`${table.status} = 'pending'`),
  ],
);

export const studentDeviceRebindRequestsTable = pgTable(
  "student_device_rebind_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => studentAccountsTable.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: text("resolved_by"),
  },
  (table) => [
    index("student_device_rebind_student_status_idx").on(
      table.studentId,
      table.status,
    ),
    uniqueIndex("student_device_rebind_one_pending_unique")
      .on(table.studentId)
      .where(sql`${table.status} = 'pending'`),
  ],
);

export const studentIdentityDisputesTable = pgTable(
  "student_identity_disputes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => studentAccountsTable.id, { onDelete: "cascade" }),
    rosterStudentId: uuid("roster_student_id")
      .references(() => attendanceRosterTable.id, { onDelete: "set null" }),
    reason: text("reason").notNull(),
    status: text("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: text("resolved_by"),
    outcome: text("outcome"),
  },
  (table) => [
    index("student_identity_disputes_student_status_idx").on(
      table.studentId,
      table.status,
    ),
  ],
);

export const studentClassesTable = pgTable(
  "student_class_enrolments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => studentAccountsTable.id, { onDelete: "cascade" }),
    classId: uuid("class_id")
      .notNull()
      .references(() => attendanceClassesTable.id, { onDelete: "cascade" }),
    rosterStudentId: uuid("roster_student_id")
      .notNull()
      .references(() => attendanceRosterTable.id, { onDelete: "cascade" }),
    linkedAt: timestamp("linked_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("student_class_enrolments_roster_unique").on(
      table.rosterStudentId,
    ),
    uniqueIndex("student_class_enrolments_student_class_unique").on(
      table.studentId,
      table.classId,
    ),
    index("student_class_enrolments_student_idx").on(
      table.studentId,
      table.removedAt,
    ),
  ],
);
