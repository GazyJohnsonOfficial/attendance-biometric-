CREATE TABLE "attendance_audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"action" text NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendance_classes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" text NOT NULL,
	"department" text NOT NULL,
	"programme" text NOT NULL,
	"level" integer NOT NULL,
	"course_code" text NOT NULL,
	"course_title" text NOT NULL,
	"semester" text NOT NULL,
	"academic_year" text NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendance_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"roster_student_id" uuid NOT NULL,
	"status" text NOT NULL,
	"marked_at" timestamp with time zone,
	"flags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text,
	"face_score" text,
	"distance_m" integer,
	"accuracy_m" integer,
	"photo_key" text,
	"marked_manually" boolean DEFAULT false NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendance_roster" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"class_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"index_number" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"link_status" text DEFAULT 'invited' NOT NULL,
	"face_enrolled" boolean DEFAULT false NOT NULL,
	"photo_release_basis" text DEFAULT 'none' NOT NULL,
	"verification_status" text DEFAULT 'unconfirmed' NOT NULL,
	"confirmed_by_count" integer DEFAULT 0 NOT NULL,
	"portrait_key" text,
	"dispute_reason" text,
	"disputed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendance_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"class_id" uuid NOT NULL,
	"topic" text DEFAULT '' NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"late_after_minutes" integer,
	"venue" text DEFAULT '' NOT NULL,
	"expected_students" integer NOT NULL,
	"code_mode" text DEFAULT 'rotating' NOT NULL,
	"radius_m" integer DEFAULT 100 NOT NULL,
	"location_lat" text,
	"location_lng" text,
	"location_accuracy_m" integer,
	"pin_moved" boolean DEFAULT false NOT NULL,
	"location_skipped" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finalized_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "student_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"index_number" text NOT NULL,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"email_verified_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_accounts_status_check" CHECK ("student_accounts"."status" in ('active', 'locked', 'disputed', 'disabled'))
);
--> statement-breakpoint
CREATE TABLE "student_biometric_profiles" (
	"student_id" uuid PRIMARY KEY NOT NULL,
	"portrait_object_key" text,
	"encrypted_template" text,
	"encryption_key_version" text,
	"model_version" text,
	"status" text DEFAULT 'not_enrolled' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_biometric_profiles_status_check" CHECK ("student_biometric_profiles"."status" in ('not_enrolled', 'pending', 'active', 'revoked'))
);
--> statement-breakpoint
CREATE TABLE "student_checkin_challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"roster_student_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"nonce_hash" text NOT NULL,
	"liveness_prompt" text NOT NULL,
	"device_id" text,
	"request_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "student_class_enrolments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"class_id" uuid NOT NULL,
	"roster_student_id" uuid NOT NULL,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "student_consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"policy_version" text NOT NULL,
	"consented_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "student_device_rebind_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" text
);
--> statement-breakpoint
CREATE TABLE "student_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"device_id" text NOT NULL,
	"device_model" text NOT NULL,
	"public_key" text,
	"attestation_status" text DEFAULT 'unverified' NOT NULL,
	"bound_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "student_email_verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"index_number" text NOT NULL,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_email_verifications_attempts_check" CHECK ("student_email_verifications"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "student_identity_disputes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"roster_student_id" uuid,
	"reason" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" text,
	"outcome" text
);
--> statement-breakpoint
CREATE TABLE "student_photo_recapture_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"roster_student_id" uuid,
	"reason" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "student_photo_release_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"roster_student_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "student_photo_release_status_check" CHECK ("student_photo_release_requests"."status" in ('pending', 'approved', 'declined', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "student_sessions" (
	"token_id" uuid PRIMARY KEY NOT NULL,
	"student_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_session_id_attendance_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."attendance_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_roster_student_id_attendance_roster_id_fk" FOREIGN KEY ("roster_student_id") REFERENCES "public"."attendance_roster"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_roster" ADD CONSTRAINT "attendance_roster_class_id_attendance_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."attendance_classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_class_id_attendance_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."attendance_classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_biometric_profiles" ADD CONSTRAINT "student_biometric_profiles_student_id_student_accounts_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_checkin_challenges" ADD CONSTRAINT "student_checkin_challenges_session_id_attendance_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."attendance_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_checkin_challenges" ADD CONSTRAINT "student_checkin_challenges_roster_student_id_attendance_roster_id_fk" FOREIGN KEY ("roster_student_id") REFERENCES "public"."attendance_roster"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_checkin_challenges" ADD CONSTRAINT "student_checkin_challenges_student_id_student_accounts_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_class_enrolments" ADD CONSTRAINT "student_class_enrolments_student_id_student_accounts_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_class_enrolments" ADD CONSTRAINT "student_class_enrolments_class_id_attendance_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."attendance_classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_class_enrolments" ADD CONSTRAINT "student_class_enrolments_roster_student_id_attendance_roster_id_fk" FOREIGN KEY ("roster_student_id") REFERENCES "public"."attendance_roster"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_consents" ADD CONSTRAINT "student_consents_student_id_student_accounts_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_device_rebind_requests" ADD CONSTRAINT "student_device_rebind_requests_student_id_student_accounts_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_devices" ADD CONSTRAINT "student_devices_student_id_student_accounts_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_identity_disputes" ADD CONSTRAINT "student_identity_disputes_student_id_student_accounts_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_identity_disputes" ADD CONSTRAINT "student_identity_disputes_roster_student_id_attendance_roster_id_fk" FOREIGN KEY ("roster_student_id") REFERENCES "public"."attendance_roster"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_photo_recapture_requests" ADD CONSTRAINT "student_photo_recapture_requests_student_id_student_accounts_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_photo_recapture_requests" ADD CONSTRAINT "student_photo_recapture_requests_roster_student_id_attendance_roster_id_fk" FOREIGN KEY ("roster_student_id") REFERENCES "public"."attendance_roster"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_photo_release_requests" ADD CONSTRAINT "student_photo_release_requests_roster_student_id_attendance_roster_id_fk" FOREIGN KEY ("roster_student_id") REFERENCES "public"."attendance_roster"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_photo_release_requests" ADD CONSTRAINT "student_photo_release_requests_student_id_student_accounts_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_sessions" ADD CONSTRAINT "student_sessions_student_id_student_accounts_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attendance_audit_actor_created_idx" ON "attendance_audit_log" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "attendance_audit_entity_idx" ON "attendance_audit_log" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "attendance_classes_owner_created_idx" ON "attendance_classes" USING btree ("owner_user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_classes_owner_course_term_unique" ON "attendance_classes" USING btree ("owner_user_id","course_code","semester","academic_year");--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_records_session_roster_unique" ON "attendance_records" USING btree ("session_id","roster_student_id");--> statement-breakpoint
CREATE INDEX "attendance_records_session_status_idx" ON "attendance_records" USING btree ("session_id","status");--> statement-breakpoint
CREATE INDEX "attendance_records_student_marked_idx" ON "attendance_records" USING btree ("roster_student_id","marked_at");--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_roster_class_index_unique" ON "attendance_roster" USING btree ("class_id","index_number");--> statement-breakpoint
CREATE INDEX "attendance_roster_class_name_idx" ON "attendance_roster" USING btree ("class_id","full_name");--> statement-breakpoint
CREATE INDEX "attendance_sessions_class_start_idx" ON "attendance_sessions" USING btree ("class_id","starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "student_accounts_index_number_unique" ON "student_accounts" USING btree ("index_number");--> statement-breakpoint
CREATE UNIQUE INDEX "student_accounts_email_unique" ON "student_accounts" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "student_checkin_challenges_request_unique" ON "student_checkin_challenges" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "student_checkin_challenges_expiry_idx" ON "student_checkin_challenges" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "student_checkin_challenges_student_created_idx" ON "student_checkin_challenges" USING btree ("student_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "student_class_enrolments_roster_unique" ON "student_class_enrolments" USING btree ("roster_student_id");--> statement-breakpoint
CREATE UNIQUE INDEX "student_class_enrolments_student_class_unique" ON "student_class_enrolments" USING btree ("student_id","class_id");--> statement-breakpoint
CREATE INDEX "student_class_enrolments_student_idx" ON "student_class_enrolments" USING btree ("student_id","removed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "student_consents_student_policy_unique" ON "student_consents" USING btree ("student_id","policy_version");--> statement-breakpoint
CREATE INDEX "student_consents_student_created_idx" ON "student_consents" USING btree ("student_id","consented_at");--> statement-breakpoint
CREATE INDEX "student_device_rebind_student_status_idx" ON "student_device_rebind_requests" USING btree ("student_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "student_devices_student_device_unique" ON "student_devices" USING btree ("student_id","device_id");--> statement-breakpoint
CREATE INDEX "student_devices_active_student_idx" ON "student_devices" USING btree ("student_id","revoked_at");--> statement-breakpoint
CREATE INDEX "student_email_verifications_index_created_idx" ON "student_email_verifications" USING btree ("index_number","created_at");--> statement-breakpoint
CREATE INDEX "student_email_verifications_expiry_idx" ON "student_email_verifications" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "student_identity_disputes_student_status_idx" ON "student_identity_disputes" USING btree ("student_id","status");--> statement-breakpoint
CREATE INDEX "student_photo_recapture_student_status_idx" ON "student_photo_recapture_requests" USING btree ("student_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "student_photo_release_roster_unique" ON "student_photo_release_requests" USING btree ("roster_student_id");--> statement-breakpoint
CREATE INDEX "student_sessions_student_expiry_idx" ON "student_sessions" USING btree ("student_id","expires_at");