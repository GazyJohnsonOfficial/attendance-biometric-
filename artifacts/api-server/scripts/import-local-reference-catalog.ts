import { pool } from "@workspace/db";
import { importReferenceCatalogSnapshot } from "../src/lib/referenceCatalog";
import { memoryStore } from "../src/lib/attendanceStore";

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Set DATABASE_URL to the verified Neon connection before importing.");
  }

  await importReferenceCatalogSnapshot({
    departments: memoryStore.departmentRecords,
    programmes: memoryStore.programmeRecords,
    courses: memoryStore.courseRecords,
    locations: memoryStore.locationRecords,
    academicConfig: memoryStore.academicConfig,
  });

  console.log(
    `Imported local reference data: ${memoryStore.departmentRecords.length} department(s), ` +
      `${memoryStore.programmeRecords.length} programme(s), ` +
      `${memoryStore.courseRecords.length} course(s), ` +
      `${memoryStore.locationRecords.length} location(s), and academic settings.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error("Local reference catalog import failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (typeof pool.end === "function") {
      await pool.end();
    }
  });
