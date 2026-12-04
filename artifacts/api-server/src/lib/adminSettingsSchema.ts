import { z } from "zod";

export const StoredAdminSettingsSchema = z.object({
  attendanceThresholdPct: z.number().min(50).max(100),
  defaultRadiusM: z.number().min(20).max(500),
  maxRadiusM: z.number().min(50).max(1000),
  rotatingCodeSeconds: z.number().min(15).max(300),
  strictGeofence: z.boolean(),
  allowStaticCodes: z.boolean(),
  sessionGraceBeforeMin: z.number().min(0).max(60),
  sessionGraceAfterMin: z.number().min(0).max(60),
  allowLateStatus: z.boolean(),
  lateAfterMinutesDefault: z.number().min(1).max(120),
  faceAutoPassMin: z.number().min(0.4).max(0.99),
  faceMiddleBandMin: z.number().min(0.2).max(0.9),
  middleBandPolicy: z.enum(["lecturer_review", "require_recapture", "flag_only"]),
  registrationPhotoRetentionDays: z.number().min(30).max(1825),
  attendancePhotoRetentionDays: z.number().min(7).max(730),
  purgeSchedule: z.enum(["weekly", "monthly", "end_of_semester"]),
  allowedStaffDomains: z.array(z.string().trim().min(3)).min(1),
  allowPersonalStaffEmails: z.boolean(),
  apiRateLimitPerMin: z.number().min(20).max(2000),
  ipAllowList: z.array(z.string().trim()),
  failedLoginLockoutAttempts: z.number().min(3).max(20),
  sessionTimeoutMinutes: z.number().min(5).max(240),
  twoFactorRequiredForAdmins: z.boolean(),
  privacyPolicyVersion: z.string().trim().min(1).max(24),
  privacyPolicyText: z.string().trim().min(10).max(4000),
  consentNoticeText: z.string().trim().min(10).max(2000),
  requireReconsentOnUpdate: z.boolean(),
  emailTemplateInvite: z.string().trim().min(5).max(2000),
  pushTemplateSessionOpen: z.string().trim().min(5).max(1000),
});

export const UpdateAdminSettingsBodySchema = StoredAdminSettingsSchema.extend({
  reason: z.string().trim().max(300).optional(),
});
