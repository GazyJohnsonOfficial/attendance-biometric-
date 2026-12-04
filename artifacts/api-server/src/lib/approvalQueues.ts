import {
  adminApprovalsTable,
  adminSettingsTable,
  attendanceAuditTable,
  db,
  lecturerReferenceRequestsTable,
} from "@workspace/db";
import {
  hasDatabaseConnection,
  memoryStore,
  type StoredAdminSettings,
  type StoredPendingApproval,
  type StoredReferenceRequest,
} from "./attendanceStore";
import { StoredAdminSettingsSchema } from "./adminSettingsSchema";

function parseApprovalActionType(value: string): StoredPendingApproval["actionType"] {
  if (value !== "lower_security_threshold") {
    throw new Error(`Unsupported persisted administrator approval type: ${value}`);
  }
  return value;
}

function parseApprovalStatus(value: string): StoredPendingApproval["status"] {
  if (value === "pending" || value === "approved" || value === "rejected") {
    return value;
  }
  throw new Error(`Unsupported persisted administrator approval status: ${value}`);
}

function parseReferenceRequestType(value: string): StoredReferenceRequest["type"] {
  if (value === "course" || value === "location") return value;
  throw new Error(`Unsupported lecturer reference request type: ${value}`);
}

function parseReferenceRequestStatus(value: string): StoredReferenceRequest["status"] {
  if (value === "pending" || value === "approved" || value === "rejected") {
    return value;
  }
  throw new Error(`Unsupported lecturer reference request status: ${value}`);
}

function toPendingApproval(
  row: typeof adminApprovalsTable.$inferSelect,
): StoredPendingApproval {
  if (!row.payload || Array.isArray(row.payload) || typeof row.payload !== "object") {
    throw new Error(`Invalid payload in administrator approval ${row.id}.`);
  }
  const actionType = parseApprovalActionType(row.actionType);
  const payload = StoredAdminSettingsSchema.safeParse(row.payload);
  if (!payload.success) {
    throw new Error(`Invalid policy settings in administrator approval ${row.id}.`);
  }
  return {
    id: row.id,
    actionType,
    summary: row.summary,
    payload: { ...payload.data },
    requestedByUserId: row.requestedByUserId,
    requestedByEmail: row.requestedByEmail,
    status: parseApprovalStatus(row.status),
    reviewedByEmail: row.reviewedByEmail,
    reason: row.reason,
    createdAt: row.createdAt,
    resolvedAt: row.resolvedAt,
  };
}

function toStoredReferenceRequest(
  row: typeof lecturerReferenceRequestsTable.$inferSelect,
): StoredReferenceRequest {
  return {
    id: row.id,
    type: parseReferenceRequestType(row.type),
    lecturerUserId: row.lecturerUserId,
    lecturerName: row.lecturerName,
    lecturerEmail: row.lecturerEmail,
    ...(row.departmentName !== null ? { departmentName: row.departmentName } : {}),
    ...(row.programmeName !== null ? { programmeName: row.programmeName } : {}),
    ...(row.level !== null ? { level: row.level } : {}),
    ...(row.courseCode !== null ? { courseCode: row.courseCode } : {}),
    ...(row.courseTitle !== null ? { courseTitle: row.courseTitle } : {}),
    ...(row.locationName !== null ? { locationName: row.locationName } : {}),
    ...(row.building !== null ? { building: row.building } : {}),
    ...(row.note !== null ? { note: row.note } : {}),
    status: parseReferenceRequestStatus(row.status),
    ...(row.adminNote !== null ? { adminNote: row.adminNote } : {}),
    createdAt: row.createdAt,
    resolvedAt: row.resolvedAt,
  };
}

export function referenceRequestToDbValues(request: StoredReferenceRequest) {
  return {
    id: request.id,
    type: request.type,
    lecturerUserId: request.lecturerUserId,
    lecturerName: request.lecturerName,
    lecturerEmail: request.lecturerEmail,
    departmentName: request.departmentName ?? null,
    programmeName: request.programmeName ?? null,
    level: request.level ?? null,
    courseCode: request.courseCode ?? null,
    courseTitle: request.courseTitle ?? null,
    locationName: request.locationName ?? null,
    building: request.building ?? null,
    note: request.note ?? null,
    status: request.status,
    adminNote: request.adminNote ?? null,
    createdAt: request.createdAt,
    resolvedAt: request.resolvedAt ?? null,
  };
}

export async function initializeApprovalQueues(): Promise<void> {
  if (!hasDatabaseConnection()) return;

  const [approvals, referenceRequests] = await Promise.all([
    db.select().from(adminApprovalsTable),
    db.select().from(lecturerReferenceRequestsTable),
  ]);
  const deferredStudentApprovals = memoryStore.pendingApprovals.filter(
    (approval) => approval.actionType === "reassign_index",
  );
  memoryStore.pendingApprovals = [
    ...approvals.map(toPendingApproval),
    ...deferredStudentApprovals,
  ];
  memoryStore.referenceRequests = referenceRequests.map(toStoredReferenceRequest);
}

export async function persistAdminPolicyState(
  settings: StoredAdminSettings,
  approvals: StoredPendingApproval[],
): Promise<void> {
  if (!hasDatabaseConnection()) return;

  const policyApprovals = approvals
    .filter((approval) => approval.actionType === "lower_security_threshold")
    .map((approval) => ({
      id: approval.id,
      actionType: approval.actionType,
      summary: approval.summary,
      payload: approval.payload,
      requestedByUserId: approval.requestedByUserId,
      requestedByEmail: approval.requestedByEmail,
      status: approval.status,
      reviewedByEmail: approval.reviewedByEmail ?? null,
      reason: approval.reason,
      createdAt: approval.createdAt,
      resolvedAt: approval.resolvedAt ?? null,
    }));

  await db.transaction(async (tx) => {
    await tx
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

    if (policyApprovals.length > 0) {
        for (const approval of policyApprovals) {
          await tx
            .insert(adminApprovalsTable)
            .values(approval)
            .onConflictDoUpdate({
              target: adminApprovalsTable.id,
              set: {
                actionType: approval.actionType,
                summary: approval.summary,
                payload: approval.payload,
                requestedByUserId: approval.requestedByUserId,
                requestedByEmail: approval.requestedByEmail,
                status: approval.status,
                reviewedByEmail: approval.reviewedByEmail,
                reason: approval.reason,
                createdAt: approval.createdAt,
                resolvedAt: approval.resolvedAt,
              },
            });
        }
    }
  });
}

export async function persistReferenceRequestWithAudit(
  request: StoredReferenceRequest,
  actorUserId: string,
): Promise<void> {
  if (!hasDatabaseConnection()) return;

  await db.transaction(async (tx) => {
    await tx.insert(lecturerReferenceRequestsTable).values(referenceRequestToDbValues(request));
    await tx.insert(attendanceAuditTable).values({
      actorUserId,
      entityType: "reference_request",
      entityId: request.id,
      action: "reference_request_submitted",
      details: {
        type: request.type,
        courseCode: request.courseCode,
        locationName: request.locationName,
      },
    });
  });
}

export async function importApprovalQueueSnapshot(input: {
  approvals: StoredPendingApproval[];
  referenceRequests: StoredReferenceRequest[];
}): Promise<{ approvals: number; referenceRequests: number }> {
  if (!hasDatabaseConnection()) {
    throw new Error("Set DATABASE_URL to the verified Neon connection before importing.");
  }

  const policyApprovals = input.approvals
    .filter((approval) => approval.actionType === "lower_security_threshold")
    .map((approval) => ({
      id: approval.id,
      actionType: approval.actionType,
      summary: approval.summary,
      payload: approval.payload,
      requestedByUserId: approval.requestedByUserId,
      requestedByEmail: approval.requestedByEmail,
      status: approval.status,
      reviewedByEmail: approval.reviewedByEmail ?? null,
      reason: approval.reason,
      createdAt: approval.createdAt,
      resolvedAt: approval.resolvedAt ?? null,
    }));

  await db.transaction(async (tx) => {
    if (policyApprovals.length > 0) {
      const inserted = await tx
        .insert(adminApprovalsTable)
        .values(policyApprovals)
        .onConflictDoNothing()
        .returning({ id: adminApprovalsTable.id });
      if (inserted.length !== policyApprovals.length) {
        throw new Error("An administrator approval already exists; no queue rows were imported.");
      }
    }

    if (input.referenceRequests.length > 0) {
      const inserted = await tx
        .insert(lecturerReferenceRequestsTable)
        .values(input.referenceRequests.map(referenceRequestToDbValues))
        .onConflictDoNothing()
        .returning({ id: lecturerReferenceRequestsTable.id });
      if (inserted.length !== input.referenceRequests.length) {
        throw new Error("A lecturer reference request already exists; no queue rows were imported.");
      }
    }
  });

  return {
    approvals: policyApprovals.length,
    referenceRequests: input.referenceRequests.length,
  };
}
