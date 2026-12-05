import { sql } from "drizzle-orm";
import {
  date,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  check,
  boolean,
} from "drizzle-orm/pg-core";

export const academicTermsTable = pgTable(
  "academic_terms",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    academicYear: text("academic_year").notNull(),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    endsOn: date("ends_on", { mode: "string" }).notNull(),
    reopened: boolean("reopened").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("academic_terms_name_year_unique").on(
      sql`lower(${table.name})`,
      sql`lower(${table.academicYear})`,
    ),
    index("academic_terms_dates_idx").on(table.startsOn, table.endsOn),
    check(
      "academic_terms_date_order_check",
      sql`${table.endsOn} >= ${table.startsOn}`,
    ),
  ],
);

export type AcademicTerm = typeof academicTermsTable.$inferSelect;
