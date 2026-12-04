import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const lecturerAccountsTable = pgTable(
  "lecturer_accounts",
  {
    userId: text("user_id").primaryKey(),
    staffId: text("staff_id").notNull(),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    departments: jsonb("departments").$type<string[]>().notNull().default([]),
    reviewStatus: text("review_status").notNull().default("not_yet_reviewed"),
    emailVerified: boolean("email_verified").notNull().default(false),
    passwordHash: text("password_hash"),
    lastActiveAt: timestamp("last_active_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("lecturer_accounts_staff_id_unique").on(table.staffId),
    uniqueIndex("lecturer_accounts_email_unique").on(table.email),
    index("lecturer_accounts_review_status_idx").on(table.reviewStatus),
  ],
);

export type LecturerAccount = typeof lecturerAccountsTable.$inferSelect;
