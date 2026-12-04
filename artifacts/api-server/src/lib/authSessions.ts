import {
  authSessionsTable,
  db,
  eq,
  gt,
  lte,
} from "@workspace/db";
import {
  hasDatabaseConnection,
  memoryStore,
  type StoredAuthSession,
} from "./attendanceStore";

function parseRole(value: string): StoredAuthSession["role"] {
  switch (value) {
    case "lecturer":
    case "super_admin":
    case "department_admin":
    case "student":
      return value;
    default:
      throw new Error(`Unknown role found in stored auth session: ${value}`);
  }
}

function toStoredSession(row: typeof authSessionsTable.$inferSelect): StoredAuthSession {
  return {
    tokenId: row.tokenId,
    userId: row.userId,
    email: row.email,
    fullName: row.fullName,
    role: parseRole(row.role),
    departments: row.departments,
    expiresAt: row.expiresAt.getTime(),
  };
}

export async function initializeAuthSessions(): Promise<void> {
  if (!hasDatabaseConnection()) return;

  const now = new Date();
  await db.delete(authSessionsTable).where(lte(authSessionsTable.expiresAt, now));
  const rows = await db
    .select()
    .from(authSessionsTable)
    .where(gt(authSessionsTable.expiresAt, now));

  memoryStore.authSessions = new Map(
    rows
      .filter((row) => row.role !== "student")
      .map((row) => {
        const session = toStoredSession(row);
        return [session.tokenId, session];
      }),
  );
}

export async function persistAuthSessionRecord(
  session: StoredAuthSession,
): Promise<void> {
  if (session.role === "student") {
    throw new Error("Student sessions must use the student session store.");
  }
  if (!hasDatabaseConnection()) return;

  await db
    .insert(authSessionsTable)
    .values({
      tokenId: session.tokenId,
      userId: session.userId,
      email: session.email,
      fullName: session.fullName,
      role: session.role,
      departments: session.departments ?? [],
      expiresAt: new Date(session.expiresAt),
    })
    .onConflictDoUpdate({
      target: authSessionsTable.tokenId,
      set: {
        userId: session.userId,
        email: session.email,
        fullName: session.fullName,
        role: session.role,
        departments: session.departments ?? [],
        expiresAt: new Date(session.expiresAt),
      },
    });
}

export async function deleteAuthSessionRecord(tokenId: string): Promise<boolean> {
  if (hasDatabaseConnection()) {
    const deleted = await db
      .delete(authSessionsTable)
      .where(eq(authSessionsTable.tokenId, tokenId))
      .returning({ tokenId: authSessionsTable.tokenId });
    const wasInMemory = memoryStore.authSessions.delete(tokenId);
    return deleted.length > 0 || wasInMemory;
  }
  const deleted = memoryStore.authSessions.delete(tokenId);
  if (deleted) memoryStore.persistSnapshot();
  return deleted;
}

export async function deleteUserAuthSessionRecords(userId: string): Promise<number> {
  if (hasDatabaseConnection()) {
    const deleted = await db
      .delete(authSessionsTable)
      .where(eq(authSessionsTable.userId, userId))
      .returning({ tokenId: authSessionsTable.tokenId });
    for (const [tokenId, session] of memoryStore.authSessions.entries()) {
      if (session.userId === userId) memoryStore.authSessions.delete(tokenId);
    }
    return deleted.length;
  }

  let count = 0;
  for (const [tokenId, session] of memoryStore.authSessions.entries()) {
    if (session.userId === userId) {
      memoryStore.authSessions.delete(tokenId);
      count += 1;
    }
  }
  if (count > 0) memoryStore.persistSnapshot();
  return count;
}
