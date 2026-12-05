CREATE TABLE "academic_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"academic_year" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"reopened" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academic_terms_date_order_check" CHECK ("academic_terms"."ends_on" >= "academic_terms"."starts_on")
);
--> statement-breakpoint
ALTER TABLE "attendance_classes" ADD COLUMN "academic_term_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "academic_terms_name_year_unique" ON "academic_terms" USING btree (lower("name"),lower("academic_year"));--> statement-breakpoint
CREATE INDEX "academic_terms_dates_idx" ON "academic_terms" USING btree ("starts_on","ends_on");--> statement-breakpoint
ALTER TABLE "attendance_classes" ADD CONSTRAINT "attendance_classes_academic_term_id_academic_terms_id_fk" FOREIGN KEY ("academic_term_id") REFERENCES "public"."academic_terms"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attendance_classes_academic_term_idx" ON "attendance_classes" USING btree ("academic_term_id");