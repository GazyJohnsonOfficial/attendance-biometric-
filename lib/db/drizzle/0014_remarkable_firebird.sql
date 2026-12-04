CREATE TABLE "admin_approvals" (
	"id" text PRIMARY KEY NOT NULL,
	"action_type" text NOT NULL,
	"summary" text NOT NULL,
	"payload" jsonb NOT NULL,
	"requested_by_user_id" text NOT NULL,
	"requested_by_email" text NOT NULL,
	"status" text NOT NULL,
	"reviewed_by_email" text,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "lecturer_reference_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"lecturer_user_id" text NOT NULL,
	"lecturer_name" text NOT NULL,
	"lecturer_email" text NOT NULL,
	"department_name" text,
	"programme_name" text,
	"level" integer,
	"course_code" text,
	"course_title" text,
	"location_name" text,
	"building" text,
	"note" text,
	"status" text NOT NULL,
	"admin_note" text,
	"created_at" timestamp with time zone NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "admin_approvals_status_created_at_idx" ON "admin_approvals" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "lecturer_reference_requests_user_id_idx" ON "lecturer_reference_requests" USING btree ("lecturer_user_id");--> statement-breakpoint
CREATE INDEX "lecturer_reference_requests_status_created_at_idx" ON "lecturer_reference_requests" USING btree ("status","created_at");