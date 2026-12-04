import app from "./app";
import { initializeAdminSettings } from "./lib/adminSettings";
import { initializeApprovalQueues } from "./lib/approvalQueues";
import { initializeAuthSessions } from "./lib/authSessions";
import { initializeLecturerAccounts } from "./lib/lecturerAccounts";
import { initializeReferenceCatalog } from "./lib/referenceCatalog";
import { logger } from "./lib/logger";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

await initializeLecturerAccounts();
await initializeReferenceCatalog();
await initializeAdminSettings();
await initializeApprovalQueues();
await initializeAuthSessions();

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});
