import {
  adminSettingsTable,
  db,
  eq,
} from "@workspace/db";
import {
  hasDatabaseConnection,
  memoryStore,
  type StoredAdminSettings,
} from "./attendanceStore";
import { StoredAdminSettingsSchema } from "./adminSettingsSchema";

export async function initializeAdminSettings(): Promise<void> {
  if (!hasDatabaseConnection()) return;

  const [row] = await db
    .select()
    .from(adminSettingsTable)
    .where(eq(adminSettingsTable.id, "current"))
    .limit(1);
  if (!row) return;

  const parsed = StoredAdminSettingsSchema.safeParse(row.settings);
  if (!parsed.success) {
    throw new Error("Stored administrator settings are invalid; refusing to start.");
  }
  memoryStore.adminSettings = parsed.data;
}

export async function persistAdminSettings(
  settings: StoredAdminSettings,
): Promise<void> {
  if (!hasDatabaseConnection()) return;

  await db
    .insert(adminSettingsTable)
    .values({
      id: "current",
      settings: { ...settings },
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: adminSettingsTable.id,
      set: {
        settings: { ...settings },
        updatedAt: new Date(),
      },
    });
}

export async function importAdminSettingsSnapshot(
  settings: StoredAdminSettings,
): Promise<void> {
  if (!hasDatabaseConnection()) {
    throw new Error("Set DATABASE_URL to the verified Neon connection before importing.");
  }

  const [row] = await db
    .insert(adminSettingsTable)
    .values({
      id: "current",
      settings: { ...settings },
      updatedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning({ id: adminSettingsTable.id });
  if (!row) {
    throw new Error("Administrator settings already exist; the local import was not applied.");
  }
}
