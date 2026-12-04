import {
  db,
  eq,
  lecturerAccountsTable,
  or,
} from "@workspace/db";
import {
  hasDatabaseConnection,
  memoryStore,
  type StoredLecturerProfile,
} from "./attendanceStore";

type LecturerAccountRow = typeof lecturerAccountsTable.$inferSelect;

function toProfile(row: LecturerAccountRow): StoredLecturerProfile {
  return {
    userId: row.userId,
    staffId: row.staffId,
    fullName: row.fullName,
    email: row.email,
    phone: row.phone,
    departments: row.departments,
    reviewStatus: row.reviewStatus as StoredLecturerProfile["reviewStatus"],
    emailVerified: row.emailVerified,
    lastActiveAt: row.lastActiveAt,
  };
}

export async function initializeLecturerAccounts(): Promise<void> {
  if (!hasDatabaseConnection()) return;

  const rows = await db.select().from(lecturerAccountsTable);
  memoryStore.lecturerProfiles = rows.map(toProfile);
  memoryStore.lecturerPasswordHashes = new Map(
    rows.flatMap((row) =>
      row.passwordHash ? [[row.email.toLowerCase(), row.passwordHash] as const] : [],
    ),
  );
}

export async function findLecturerAccountByEmail(email: string): Promise<{
  profile: StoredLecturerProfile;
  passwordHash: string | null;
} | null> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!hasDatabaseConnection()) {
    const profile = memoryStore.lecturerProfiles.find(
      (item) => item.email.toLowerCase() === normalizedEmail,
    );
    return profile
      ? {
          profile,
          passwordHash: memoryStore.lecturerPasswordHashes.get(normalizedEmail) ?? null,
        }
      : null;
  }

  const [row] = await db
    .select()
    .from(lecturerAccountsTable)
    .where(eq(lecturerAccountsTable.email, normalizedEmail))
    .limit(1);
  return row ? { profile: toProfile(row), passwordHash: row.passwordHash } : null;
}

export async function hasLecturerDuplicate(
  email: string,
  staffId: string,
): Promise<boolean> {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedStaffId = staffId.trim().toUpperCase();
  if (!hasDatabaseConnection()) {
    return memoryStore.lecturerProfiles.some(
      (profile) =>
        profile.email.trim().toLowerCase() === normalizedEmail ||
        profile.staffId.trim().toUpperCase() === normalizedStaffId,
    );
  }

  const [row] = await db
    .select({ userId: lecturerAccountsTable.userId })
    .from(lecturerAccountsTable)
    .where(
      or(
        eq(lecturerAccountsTable.email, normalizedEmail),
        eq(lecturerAccountsTable.staffId, normalizedStaffId),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export async function createLecturerAccount(
  profile: StoredLecturerProfile,
  passwordHash: string,
): Promise<void> {
  if (hasDatabaseConnection()) {
    await db.insert(lecturerAccountsTable).values({
      ...profile,
      passwordHash,
    });
  }

  memoryStore.lecturerProfiles = [
    profile,
    ...memoryStore.lecturerProfiles.filter((item) => item.userId !== profile.userId),
  ];
  memoryStore.lecturerPasswordHashes.set(profile.email.toLowerCase(), passwordHash);
  memoryStore.persistSnapshot();
}

export async function deleteLecturerAccount(userId: string): Promise<void> {
  const profile = memoryStore.lecturerProfiles.find((item) => item.userId === userId);
  if (hasDatabaseConnection()) {
    await db
      .delete(lecturerAccountsTable)
      .where(eq(lecturerAccountsTable.userId, userId));
  }
  memoryStore.lecturerProfiles = memoryStore.lecturerProfiles.filter(
    (item) => item.userId !== userId,
  );
  if (profile) {
    memoryStore.lecturerPasswordHashes.delete(profile.email.toLowerCase());
  }
  memoryStore.persistSnapshot();
}

export async function updateLecturerAccount(
  userId: string,
  changes: Partial<StoredLecturerProfile>,
): Promise<StoredLecturerProfile | null> {
  const profile = memoryStore.lecturerProfiles.find((item) => item.userId === userId);
  if (!profile) return null;

  const next = { ...profile, ...changes };
  if (hasDatabaseConnection()) {
    const [updated] = await db
      .update(lecturerAccountsTable)
      .set({
        staffId: next.staffId,
        fullName: next.fullName,
        email: next.email.trim().toLowerCase(),
        phone: next.phone,
        departments: next.departments,
        reviewStatus: next.reviewStatus,
        emailVerified: next.emailVerified,
        lastActiveAt: next.lastActiveAt,
      })
      .where(eq(lecturerAccountsTable.userId, userId))
      .returning();
    if (!updated) return null;
    Object.assign(profile, toProfile(updated));
  } else {
    Object.assign(profile, next);
  }

  memoryStore.persistSnapshot();
  return profile;
}

export async function updateLecturerPassword(
  email: string,
  passwordHash: string | null,
): Promise<boolean> {
  const normalizedEmail = email.trim().toLowerCase();
  const profile = memoryStore.lecturerProfiles.find(
    (item) => item.email.toLowerCase() === normalizedEmail,
  );
  if (!profile) return false;

  if (hasDatabaseConnection()) {
    const [updated] = await db
      .update(lecturerAccountsTable)
      .set({ passwordHash })
      .where(eq(lecturerAccountsTable.userId, profile.userId))
      .returning({ userId: lecturerAccountsTable.userId });
    if (!updated) return false;
  }

  if (passwordHash) {
    memoryStore.lecturerPasswordHashes.set(normalizedEmail, passwordHash);
  } else {
    memoryStore.lecturerPasswordHashes.delete(normalizedEmail);
  }
  memoryStore.persistSnapshot();
  return true;
}
