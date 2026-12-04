CREATE TABLE "reference_academic_config" (
	"id" text PRIMARY KEY NOT NULL,
	"levels" jsonb NOT NULL,
	"semesters" jsonb NOT NULL,
	"current_academic_year" text NOT NULL,
	"academic_years" jsonb NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reference_courses" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"department_id" text NOT NULL,
	"department_name" text NOT NULL,
	"programme_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"programme_names" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"level" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reference_departments" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reference_locations" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"building" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reference_programmes" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"department_id" text NOT NULL,
	"department_name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "reference_courses_code_ci_unique" ON "reference_courses" USING btree (lower("code"));--> statement-breakpoint
CREATE UNIQUE INDEX "reference_departments_name_ci_unique" ON "reference_departments" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "reference_departments_code_ci_unique" ON "reference_departments" USING btree (lower("code"));--> statement-breakpoint
CREATE UNIQUE INDEX "reference_locations_name_ci_unique" ON "reference_locations" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "reference_programmes_name_ci_unique" ON "reference_programmes" USING btree (lower("name"));