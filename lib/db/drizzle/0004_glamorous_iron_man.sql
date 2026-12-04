CREATE TABLE "student_push_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"token" text NOT NULL,
	"platform" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_push_tokens_platform_check" CHECK ("student_push_tokens"."platform" in ('android', 'ios'))
);
--> statement-breakpoint
ALTER TABLE "student_push_tokens" ADD CONSTRAINT "student_push_tokens_student_id_student_accounts_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "student_push_tokens_token_unique" ON "student_push_tokens" USING btree ("token");--> statement-breakpoint
CREATE INDEX "student_push_tokens_student_idx" ON "student_push_tokens" USING btree ("student_id");