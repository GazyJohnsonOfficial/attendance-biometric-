import { pool } from "@workspace/db";
import { importApprovalQueueSnapshot } from "../src/lib/approvalQueues";
import { memoryStore } from "../src/lib/attendanceStore";

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Set DATABASE_URL to the verified Neon connection before importing.");
  }

  const result = await importApprovalQueueSnapshot({
    approvals: memoryStore.pendingApprovals,
    referenceRequests: memoryStore.referenceRequests,
  });

  console.log(
    `Imported ${result.approvals} administrator policy approval(s) and ` +
      `${result.referenceRequests} lecturer reference request(s).`,
  );
}

main()
  .catch((error: unknown) => {
    console.error("Local approval queue import failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (typeof pool.end === "function") {
      await pool.end();
    }
  });
