CREATE TABLE "student_checkin_evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"attendance_record_id" uuid NOT NULL,
	"encrypted_evidence" text NOT NULL,
	"encryption_key_version" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "student_checkin_evidence" ADD CONSTRAINT "student_checkin_evidence_student_id_student_accounts_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_checkin_evidence" ADD CONSTRAINT "student_checkin_evidence_attendance_record_id_attendance_records_id_fk" FOREIGN KEY ("attendance_record_id") REFERENCES "public"."attendance_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "student_checkin_evidence_record_unique" ON "student_checkin_evidence" USING btree ("attendance_record_id");--> statement-breakpoint
CREATE INDEX "student_checkin_evidence_expiry_idx" ON "student_checkin_evidence" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "student_checkin_evidence_student_created_idx" ON "student_checkin_evidence" USING btree ("student_id","created_at");