import { sql } from "drizzle-orm";
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const referenceDepartmentsTable = pgTable(
  "reference_departments",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    code: text("code").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("reference_departments_name_ci_unique").on(sql`lower(${table.name})`),
    uniqueIndex("reference_departments_code_ci_unique").on(sql`lower(${table.code})`),
  ],
);

export const referenceProgrammesTable = pgTable(
  "reference_programmes",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    code: text("code").notNull(),
    departmentId: text("department_id").notNull(),
    departmentName: text("department_name").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("reference_programmes_name_ci_unique").on(sql`lower(${table.name})`),
  ],
);

export const referenceCoursesTable = pgTable(
  "reference_courses",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    title: text("title").notNull(),
    departmentId: text("department_id").notNull(),
    departmentName: text("department_name").notNull(),
    programmeIds: jsonb("programme_ids").$type<string[]>().notNull().default([]),
    programmeNames: jsonb("programme_names").$type<string[]>().notNull().default([]),
    level: integer("level").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("reference_courses_code_ci_unique").on(sql`lower(${table.code})`),
  ],
);

export const referenceLocationsTable = pgTable(
  "reference_locations",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    building: text("building").notNull().default(""),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("reference_locations_name_ci_unique").on(sql`lower(${table.name})`),
  ],
);

export const referenceAcademicConfigTable = pgTable("reference_academic_config", {
  id: text("id").primaryKey(),
  levels: jsonb("levels").$type<number[]>().notNull(),
  semesters: jsonb("semesters").$type<string[]>().notNull(),
  currentAcademicYear: text("current_academic_year").notNull(),
  academicYears: jsonb("academic_years").$type<string[]>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});
