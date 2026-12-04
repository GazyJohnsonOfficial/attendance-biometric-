import { and, eq, inArray } from "drizzle-orm";
import {
  attendanceRosterTable,
  db,
  studentAccountsTable,
  studentPushTokensTable,
} from "@workspace/db";
import {
  hasDatabaseConnection,
  memoryStore,
} from "./attendanceStore";
import {
  sendFirebasePush,
  type PushDeliveryResult,
} from "./firebasePush";
import type { AnnouncementEmailRecipient } from "./studentEmail";

export async function getClassNotificationRecipients(
  classId: string,
): Promise<AnnouncementEmailRecipient[]> {
  if (!hasDatabaseConnection()) {
    return memoryStore.roster
      .filter((student) => student.classId === classId)
      .map((student) => ({
        fullName: student.fullName,
        email: student.email,
      }));
  }

  return db
    .select({
      fullName: attendanceRosterTable.fullName,
      email: attendanceRosterTable.email,
    })
    .from(attendanceRosterTable)
    .where(eq(attendanceRosterTable.classId, classId));
}

export async function sendClassPushNotification(
  classId: string,
  message: {
    title: string;
    body: string;
    data: Record<string, string>;
  },
): Promise<PushDeliveryResult> {
  if (!hasDatabaseConnection()) {
    return {
      status: "no_recipients",
      sent: 0,
      failed: 0,
      invalidTokens: [],
    };
  }

  const rows = await db
    .select({ token: studentPushTokensTable.token })
    .from(studentPushTokensTable)
    .innerJoin(
      studentAccountsTable,
      eq(studentPushTokensTable.studentId, studentAccountsTable.id),
    )
    .innerJoin(
      attendanceRosterTable,
      eq(attendanceRosterTable.indexNumber, studentAccountsTable.indexNumber),
    )
    .where(
      and(
        eq(attendanceRosterTable.classId, classId),
        eq(studentAccountsTable.status, "active"),
      ),
    );

  const result = await sendFirebasePush({
    tokens: rows.map((row) => row.token),
    ...message,
  });

  if (result.invalidTokens.length > 0) {
    await db
      .delete(studentPushTokensTable)
      .where(inArray(studentPushTokensTable.token, result.invalidTokens));
  }

  return result;
}
