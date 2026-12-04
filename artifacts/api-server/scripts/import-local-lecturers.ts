import { db, lecturerAccountsTable, pool } from "@workspace/db";
import { memoryStore } from "../src/lib/attendanceStore";

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Set DATABASE_URL to the Neon direct connection before importing.");
  }
  if (memoryStore.lecturerProfiles.length === 0) {
    console.log("No local lecturer accounts to import.");
    return;
  }

  const accounts = memoryStore.lecturerProfiles.map((profile) => ({
    ...profile,
    passwordHash:
      memoryStore.lecturerPasswordHashes.get(profile.email.toLowerCase()) ?? null,
  }));
  if (accounts.some((account) => !account.passwordHash)) {
    throw new Error("A local lecturer account has no password hash; import was stopped.");
  }

  const imported = await db.transaction(async (tx) => {
    const rows = await tx
      .insert(lecturerAccountsTable)
      .values(accounts)
      .onConflictDoNothing()
      .returning({ userId: lecturerAccountsTable.userId });
    if (rows.length !== accounts.length) {
      throw new Error(
        "Not all local lecturer accounts were imported because an account conflict exists. No rows were committed.",
      );
    }
    return rows.length;
  });

  console.log(`Imported ${imported} local lecturer account(s) into the configured database.`);
}

main()
  .catch((error: unknown) => {
    console.error("Local lecturer import failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (typeof pool.end === "function") {
      await pool.end();
    }
  });
