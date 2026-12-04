import { pool } from "@workspace/db";
import { importAdminSettingsSnapshot } from "../src/lib/adminSettings";
import { memoryStore } from "../src/lib/attendanceStore";

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Set DATABASE_URL to the verified Neon connection before importing.");
  }

  await importAdminSettingsSnapshot(memoryStore.adminSettings);
  console.log("Imported local administrator settings.");
}

main()
  .catch((error: unknown) => {
    console.error("Local administrator settings import failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (typeof pool.end === "function") {
      await pool.end();
    }
  });
