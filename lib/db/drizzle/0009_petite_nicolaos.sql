CREATE TABLE "lecturer_accounts" (
	"user_id" text PRIMARY KEY NOT NULL,
	"staff_id" text NOT NULL,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text NOT NULL,
	"departments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"review_status" text DEFAULT 'not_yet_reviewed' NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"password_hash" text NOT NULL,
	"last_active_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "lecturer_accounts_staff_id_unique" ON "lecturer_accounts" USING btree ("staff_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lecturer_accounts_email_unique" ON "lecturer_accounts" USING btree ("email");--> statement-breakpoint
CREATE INDEX "lecturer_accounts_review_status_idx" ON "lecturer_accounts" USING btree ("review_status");