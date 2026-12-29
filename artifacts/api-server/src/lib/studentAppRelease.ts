import { z } from "zod";
import { adminSettingsTable, db, eq } from "@workspace/db";
import { hasDatabaseConnection } from "./attendanceStore";
import { publishStudentRealtimeUpdate } from "./studentRealtimeSocket";

export const StudentAppReleaseSchema = z.object({
  version: z.string().trim().min(1).max(32),
  buildNumber: z.number().int().min(1).max(999999),
  downloadUrl: z.string().trim().url().max(500),
  releaseNotes: z.string().trim().min(1).max(1000),
  mandatory: z.boolean().default(false),
  updatedAt: z.string().trim().min(1),
});

export type StudentAppReleaseInfo = z.infer<typeof StudentAppReleaseSchema>;

const RELEASE_SETTINGS_ID = "student_app_release";

function getCodeDefaultRelease(): StudentAppReleaseInfo {
  const envBuild = Number.parseInt(process.env.STUDENT_APP_BUILD ?? "", 10);
  return {
    version: process.env.STUDENT_APP_VERSION?.trim() || "1.1.3",
    buildNumber: Number.isFinite(envBuild) && envBuild >= 1 ? envBuild : 4,
    downloadUrl:
      process.env.STUDENT_APP_DOWNLOAD_URL?.trim() ||
      "https://rollcallgo-landing.vercel.app/downloads/rollcallgo-student.apk",
    releaseNotes:
      process.env.STUDENT_APP_RELEASE_NOTES?.trim() ||
      "Faster department loading with automatic retry and cross-account duplicate-face enrollment protection.",
    mandatory: false,
    updatedAt: new Date().toISOString(),
  };
}

let cachedRelease: StudentAppReleaseInfo = getCodeDefaultRelease();

export async function initializeStudentAppRelease(): Promise<void> {
  const fallback = getCodeDefaultRelease();
  if (!hasDatabaseConnection()) {
    cachedRelease = fallback;
    return;
  }

  const [row] = await db
    .select()
    .from(adminSettingsTable)
    .where(eq(adminSettingsTable.id, RELEASE_SETTINGS_ID))
    .limit(1);

  if (!row) {
    cachedRelease = fallback;
    return;
  }

  const parsed = StudentAppReleaseSchema.safeParse(row.settings);
  if (!parsed.success) {
    cachedRelease = fallback;
    return;
  }

  cachedRelease =
    fallback.buildNumber >= parsed.data.buildNumber ? fallback : parsed.data;
}

export function getStudentAppReleaseInfo(): StudentAppReleaseInfo {
  return cachedRelease;
}

export async function publishStudentAppRelease(input: {
  version: string;
  buildNumber: number;
  downloadUrl?: string;
  releaseNotes?: string;
  mandatory?: boolean;
}): Promise<StudentAppReleaseInfo> {
  const current = cachedRelease;
  const next: StudentAppReleaseInfo = StudentAppReleaseSchema.parse({
    version: input.version,
    buildNumber: input.buildNumber,
    downloadUrl: input.downloadUrl?.trim() || current.downloadUrl,
    releaseNotes: input.releaseNotes?.trim() || current.releaseNotes,
    mandatory: input.mandatory ?? false,
    updatedAt: new Date().toISOString(),
  });

  if (hasDatabaseConnection()) {
    await db
      .insert(adminSettingsTable)
      .values({
        id: RELEASE_SETTINGS_ID,
        settings: next,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: adminSettingsTable.id,
        set: {
          settings: next,
          updatedAt: new Date(),
        },
      });
  }

  cachedRelease = next;
  await publishStudentRealtimeUpdate({
    event: "app_update_available",
    broadcastAll: true,
  });
  return next;
}
