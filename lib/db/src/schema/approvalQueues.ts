import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const adminApprovalsTable = pgTable(
  "admin_approvals",
  {
    id: text("id").primaryKey(),
    actionType: text("action_type").notNull(),
    summary: text("summary").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    requestedByUserId: text("requested_by_user_id").notNull(),
    requestedByEmail: text("requested_by_email").notNull(),
    status: text("status").notNull(),
    reviewedByEmail: text("reviewed_by_email"),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    index("admin_approvals_status_created_at_idx").on(table.status, table.createdAt),
  ],
);

export const lecturerReferenceRequestsTable = pgTable(
  "lecturer_reference_requests",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    lecturerUserId: text("lecturer_user_id").notNull(),
    lecturerName: text("lecturer_name").notNull(),
    lecturerEmail: text("lecturer_email").notNull(),
    departmentName: text("department_name"),
    programmeName: text("programme_name"),
    level: integer("level"),
    courseCode: text("course_code"),
    courseTitle: text("course_title"),
    locationName: text("location_name"),
    building: text("building"),
    note: text("note"),
    status: text("status").notNull(),
    adminNote: text("admin_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    index("lecturer_reference_requests_user_id_idx").on(table.lecturerUserId),
    index("lecturer_reference_requests_status_created_at_idx").on(
      table.status,
      table.createdAt,
    ),
  ],
);
