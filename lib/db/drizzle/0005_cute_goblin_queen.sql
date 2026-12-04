ALTER TABLE "student_biometric_profiles" ADD COLUMN "encrypted_portrait" text;--> statement-breakpoint
ALTER TABLE "student_biometric_profiles" ADD COLUMN "portrait_encryption_key_version" text;--> statement-breakpoint
ALTER TABLE "student_biometric_profiles" ADD COLUMN "portrait_content_type" text;