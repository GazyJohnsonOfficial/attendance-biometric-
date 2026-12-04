import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  integer,
} from "drizzle-orm/pg-core";

export const lecturerLoginChallengesTable = pgTable(
  "lecturer_login_challenges",
  {
    challengeId: text("challenge_id").primaryKey(),
    userId: text("user_id").notNull(),
    email: text("email").notNull(),
    fullName: text("full_name").notNull(),
    departments: jsonb("departments").$type<string[]>().notNull().default([]),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    resendCount: integer("resend_count").notNull().default(0),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("lecturer_login_challenges_user_id_idx").on(table.userId),
    index("lecturer_login_challenges_expires_at_idx").on(table.expiresAt),
  ],
);
