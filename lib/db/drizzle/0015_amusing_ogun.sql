CREATE TABLE "lecturer_login_challenges" (
	"challenge_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"email" text NOT NULL,
	"full_name" text NOT NULL,
	"departments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"resend_count" integer DEFAULT 0 NOT NULL,
	"last_sent_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "lecturer_login_challenges_user_id_idx" ON "lecturer_login_challenges" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "lecturer_login_challenges_expires_at_idx" ON "lecturer_login_challenges" USING btree ("expires_at");