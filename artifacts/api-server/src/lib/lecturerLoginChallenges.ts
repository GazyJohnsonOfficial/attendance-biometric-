import {
  and,
  db,
  eq,
  gt,
  lecturerLoginChallengesTable,
  lt,
  lte,
  or,
  sql,
} from "@workspace/db";
import { hasDatabaseConnection } from "./attendanceStore";

export interface LecturerLoginChallenge {
  challengeId: string;
  userId: string;
  email: string;
  fullName: string;
  departments: string[];
  codeHash: string;
  attempts: number;
  resendCount: number;
  lastSentAt: Date;
  expiresAt: Date;
  createdAt: Date;
}

type NewLecturerLoginChallenge = Omit<
  LecturerLoginChallenge,
  "attempts" | "resendCount"
>;

const memoryChallenges = new Map<string, LecturerLoginChallenge>();

function fromRow(
  row: typeof lecturerLoginChallengesTable.$inferSelect,
): LecturerLoginChallenge {
  return {
    ...row,
    departments: row.departments,
  };
}

export async function createLecturerLoginChallenge(
  challenge: NewLecturerLoginChallenge,
): Promise<void> {
  if (hasDatabaseConnection()) {
    await db
      .delete(lecturerLoginChallengesTable)
      .where(
        or(
          eq(lecturerLoginChallengesTable.userId, challenge.userId),
          lte(lecturerLoginChallengesTable.expiresAt, challenge.createdAt),
        ),
      );
    await db.insert(lecturerLoginChallengesTable).values(challenge);
    return;
  }

  for (const [challengeId, existing] of memoryChallenges) {
    if (
      existing.userId === challenge.userId ||
      existing.expiresAt <= challenge.createdAt
    ) {
      memoryChallenges.delete(challengeId);
    }
  }
  memoryChallenges.set(challenge.challengeId, {
    ...challenge,
    attempts: 0,
    resendCount: 0,
  });
}

export async function getLecturerLoginChallenge(
  challengeId: string,
): Promise<LecturerLoginChallenge | null> {
  if (hasDatabaseConnection()) {
    const [row] = await db
      .select()
      .from(lecturerLoginChallengesTable)
      .where(eq(lecturerLoginChallengesTable.challengeId, challengeId))
      .limit(1);
    return row ? fromRow(row) : null;
  }
  return memoryChallenges.get(challengeId) ?? null;
}

export async function deleteLecturerLoginChallenge(
  challengeId: string,
): Promise<void> {
  if (hasDatabaseConnection()) {
    await db
      .delete(lecturerLoginChallengesTable)
      .where(eq(lecturerLoginChallengesTable.challengeId, challengeId));
    return;
  }
  memoryChallenges.delete(challengeId);
}

export async function incrementLecturerLoginChallengeAttempts(
  challengeId: string,
  now: Date,
  maxAttempts: number,
): Promise<number | null> {
  if (hasDatabaseConnection()) {
    const [row] = await db
      .update(lecturerLoginChallengesTable)
      .set({ attempts: sql`${lecturerLoginChallengesTable.attempts} + 1` })
      .where(
        and(
          eq(lecturerLoginChallengesTable.challengeId, challengeId),
          gt(lecturerLoginChallengesTable.expiresAt, now),
          lt(lecturerLoginChallengesTable.attempts, maxAttempts),
        ),
      )
      .returning({ attempts: lecturerLoginChallengesTable.attempts });
    return row?.attempts ?? null;
  }

  const challenge = memoryChallenges.get(challengeId);
  if (!challenge || challenge.expiresAt <= now || challenge.attempts >= maxAttempts) {
    return null;
  }
  challenge.attempts += 1;
  return challenge.attempts;
}

export async function consumeLecturerLoginChallenge(
  challengeId: string,
  now: Date,
  maxAttempts: number,
): Promise<boolean> {
  if (hasDatabaseConnection()) {
    const [row] = await db
      .delete(lecturerLoginChallengesTable)
      .where(
        and(
          eq(lecturerLoginChallengesTable.challengeId, challengeId),
          gt(lecturerLoginChallengesTable.expiresAt, now),
          lt(lecturerLoginChallengesTable.attempts, maxAttempts),
        ),
      )
      .returning({ challengeId: lecturerLoginChallengesTable.challengeId });
    return Boolean(row);
  }

  const challenge = memoryChallenges.get(challengeId);
  if (
    !challenge ||
    challenge.expiresAt <= now ||
    challenge.attempts >= maxAttempts
  ) {
    return false;
  }
  memoryChallenges.delete(challengeId);
  return true;
}

export async function updateLecturerLoginChallengeForResend(
  challengeId: string,
  codeHash: string,
  now: Date,
  expiresAt: Date,
  cooldownMs: number,
  maxResends: number,
): Promise<LecturerLoginChallenge | null> {
  const cutoff = new Date(now.getTime() - cooldownMs);
  if (hasDatabaseConnection()) {
    const [row] = await db
      .update(lecturerLoginChallengesTable)
      .set({
        codeHash,
        attempts: 0,
        resendCount: sql`${lecturerLoginChallengesTable.resendCount} + 1`,
        lastSentAt: now,
        expiresAt,
      })
      .where(
        and(
          eq(lecturerLoginChallengesTable.challengeId, challengeId),
          gt(lecturerLoginChallengesTable.expiresAt, now),
          lte(lecturerLoginChallengesTable.lastSentAt, cutoff),
          lt(lecturerLoginChallengesTable.resendCount, maxResends),
        ),
      )
      .returning();
    return row ? fromRow(row) : null;
  }

  const challenge = memoryChallenges.get(challengeId);
  if (
    !challenge ||
    challenge.expiresAt <= now ||
    challenge.lastSentAt > cutoff ||
    challenge.resendCount >= maxResends
  ) {
    return null;
  }
  Object.assign(challenge, {
    codeHash,
    attempts: 0,
    resendCount: challenge.resendCount + 1,
    lastSentAt: now,
    expiresAt,
  });
  return challenge;
}
