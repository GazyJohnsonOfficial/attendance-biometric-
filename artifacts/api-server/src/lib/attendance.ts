import { randomUUID } from "node:crypto";
import {
  and,
  academicTermsTable,
  asc,
  attendanceAuditTable,
  attendanceClassesTable,
  attendanceRecordsTable,
  attendanceRosterTable,
  attendanceSessionsTable,
  desc,
  db,
  eq,
  inArray,
  or,
  type AttendanceClass,
  type AttendanceSession,
} from "@workspace/db";
import { hasDatabaseConnection, memoryStore } from "./attendanceStore";
import {
  isAcademicTermEnded,
  isAcademicTermLocked,
} from "./academicTerms";

export type AttendanceClassRecord = Omit<AttendanceClass, "academicTermId"> & {
  academicTermId?: string | null;
};

export type AttendanceSessionRecord = Omit<
  AttendanceSession,
  "cancelledAt" | "cancelReason"
> & {
  cancelledAt?: Date | null;
  cancelReason?: string | null;
};

export function averageAttendancePercentage(
  attendedRecords: number,
  denominator: number,
): number | null {
  return denominator > 0
    ? Math.round((attendedRecords / denominator) * 1000) / 10
    : null;
}

export function getLecturerDepartmentScope(userId: string): string[] {
  return memoryStore.lecturerProfiles.find((profile) => profile.userId === userId)?.departments ?? [];
}

export function lecturerCanAccessDepartment(userId: string, department: string): boolean {
  const normalizedDepartment = department.trim().toLowerCase();
  return normalizedDepartment.length > 0 &&
    getLecturerDepartmentScope(userId).some(
      (allowed) => allowed.trim().toLowerCase() === normalizedDepartment,
    );
}

export async function listOwnedClasses(
  ownerUserId: string,
  includeArchived = false,
): Promise<AttendanceClassRecord[]> {
  const departments = new Set(
    getLecturerDepartmentScope(ownerUserId).map((department) => department.trim().toLowerCase()),
  );
  if (departments.size === 0) return [];

  const classrooms: AttendanceClassRecord[] = !hasDatabaseConnection()
    ? memoryStore.classes.filter(
        (classroom) =>
          classroom.ownerUserId === ownerUserId,
      )
    : await db
        .select()
        .from(attendanceClassesTable)
        .where(eq(attendanceClassesTable.ownerUserId, ownerUserId));

  const allowedDepartments = classrooms.filter((classroom) =>
    departments.has(classroom.department.trim().toLowerCase()),
  );
  if (includeArchived || allowedDepartments.length === 0) return allowedDepartments;

  const terms = await academicTermsForClasses(allowedDepartments);
  return allowedDepartments.filter((classroom) => {
    const term = classroom.academicTermId
      ? terms.get(classroom.academicTermId)
      : undefined;
    return !classroom.archived && (!term || !isAcademicTermLocked(term));
  });
}

export async function findOwnedClass(
  classId: string,
  ownerUserId: string,
  includeArchived = false,
): Promise<AttendanceClassRecord | null> {
  if (getLecturerDepartmentScope(ownerUserId).length === 0) return null;

  if (!hasDatabaseConnection()) {
    const classroom = memoryStore.classes.find(
      (c) =>
        c.id === classId &&
        c.ownerUserId === ownerUserId,
    );
    if (!classroom || !lecturerCanAccessDepartment(ownerUserId, classroom.department)) {
      return null;
    }
    if (!includeArchived && classroom.archived) return null;
    if (!includeArchived && await isClassAttendanceLocked(classroom)) return null;
    return classroom;
  }

  const conditions = [
    eq(attendanceClassesTable.id, classId),
    eq(attendanceClassesTable.ownerUserId, ownerUserId),
  ];

  const [classroom] = await db
    .select()
    .from(attendanceClassesTable)
    .where(and(...conditions))
    .limit(1);

  if (!classroom || !lecturerCanAccessDepartment(ownerUserId, classroom.department)) {
    return null;
  }
  if (!includeArchived && await isClassAttendanceLocked(classroom)) return null;
  if (!includeArchived && classroom.archived) return null;
  return classroom;
}

async function academicTermsForClasses(
  classrooms: AttendanceClassRecord[],
): Promise<Map<string, Awaited<ReturnType<typeof getAcademicTerm>>>> {
  const termIds = Array.from(
    new Set(
      classrooms
        .map((classroom) => classroom.academicTermId)
        .filter((termId): termId is string => Boolean(termId)),
    ),
  );
  if (termIds.length === 0) return new Map();

  const terms = !hasDatabaseConnection()
    ? memoryStore.academicTerms.filter((term) => termIds.includes(term.id))
    : await db
        .select()
        .from(academicTermsTable)
        .where(inArray(academicTermsTable.id, termIds));
  return new Map(terms.map((term) => [term.id, term]));
}

export async function getAcademicTerm(termId: string) {
  if (!hasDatabaseConnection()) {
    return memoryStore.academicTerms.find((term) => term.id === termId) ?? null;
  }
  const [term] = await db
    .select()
    .from(academicTermsTable)
    .where(eq(academicTermsTable.id, termId))
    .limit(1);
  return term ?? null;
}

export async function getAcademicTermForClass(classroom: AttendanceClassRecord) {
  return classroom.academicTermId
    ? getAcademicTerm(classroom.academicTermId)
    : null;
}

export async function isClassAttendanceLocked(
  classroom: AttendanceClassRecord,
  now = new Date(),
): Promise<boolean> {
  const term = await getAcademicTermForClass(classroom);
  return term ? isAcademicTermLocked(term, now) : false;
}

export async function isClassAutomaticallyArchived(
  classroom: AttendanceClassRecord,
  now = new Date(),
): Promise<boolean> {
  const term = await getAcademicTermForClass(classroom);
  return Boolean(term && isAcademicTermEnded(term, now) && !term.reopened);
}

export async function findOwnedSession(
  sessionId: string,
  ownerUserId: string,
): Promise<AttendanceSessionRecord | null> {
  if (!hasDatabaseConnection()) {
    const session = memoryStore.sessions.find((s) => s.id === sessionId);
    if (!session) return null;
    const classroom = memoryStore.classes.find(
      (c) => c.id === session.classId && c.ownerUserId === ownerUserId,
    );
    return classroom && lecturerCanAccessDepartment(ownerUserId, classroom.department)
      ? session
      : null;
  }

  const [result] = await db
    .select({ session: attendanceSessionsTable })
    .from(attendanceSessionsTable)
    .innerJoin(
      attendanceClassesTable,
      eq(attendanceSessionsTable.classId, attendanceClassesTable.id),
    )
    .where(
      and(
        eq(attendanceSessionsTable.id, sessionId),
        eq(attendanceClassesTable.ownerUserId, ownerUserId),
      ),
    )
    .limit(1);

  if (!result) return null;
  const classroom = await findOwnedClass(result.session.classId, ownerUserId, true);
  return classroom ? result.session : null;
}

export async function getClassItem(classroom: AttendanceClassRecord) {
  let rosterRows: Array<{
    linkStatus: string;
    faceEnrolled: boolean;
    verificationStatus: string;
  }>;
  let sessions: AttendanceSessionRecord[];

  if (!hasDatabaseConnection()) {
    rosterRows = memoryStore.roster
      .filter((r) => r.classId === classroom.id)
      .map((r) => ({
        linkStatus: r.linkStatus,
        faceEnrolled: r.faceEnrolled,
        verificationStatus: r.verificationStatus,
      }));
    sessions = memoryStore.sessions
      .filter((s) => s.classId === classroom.id)
      .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
  } else {
    [rosterRows, sessions] = await Promise.all([
      db
        .select({
          linkStatus: attendanceRosterTable.linkStatus,
          faceEnrolled: attendanceRosterTable.faceEnrolled,
          verificationStatus: attendanceRosterTable.verificationStatus,
        })
        .from(attendanceRosterTable)
        .where(eq(attendanceRosterTable.classId, classroom.id)),
      db
        .select()
        .from(attendanceSessionsTable)
        .where(eq(attendanceSessionsTable.classId, classroom.id))
        .orderBy(desc(attendanceSessionsTable.startsAt)),
    ]);
  }

  const finalizedSessions = sessions.filter(
    (session) => session.status === "finalized",
  );
  const finalizedIds = finalizedSessions.map((session) => session.id);

  let finalizedRecords: Array<{ status: string }> = [];
  if (finalizedIds.length > 0) {
    if (!hasDatabaseConnection()) {
      finalizedRecords = memoryStore.records
        .filter(
          (r) =>
            finalizedIds.includes(r.sessionId) &&
            (r.status === "present" || r.status === "excused"),
        )
        .map((r) => ({ status: r.status }));
    } else {
      finalizedRecords = await db
        .select({ status: attendanceRecordsTable.status })
        .from(attendanceRecordsTable)
        .where(
          and(
            inArray(attendanceRecordsTable.sessionId, finalizedIds),
            or(
              eq(attendanceRecordsTable.status, "present"),
              eq(attendanceRecordsTable.status, "excused"),
            ),
          ),
        );
    }
  }

  const denominator = finalizedSessions.reduce(
    (total) => total + rosterRows.length,
    0,
  );
  const term = await getAcademicTermForClass(classroom);
  const archived =
    classroom.archived ||
    Boolean(term && isAcademicTermEnded(term) && !term.reopened);

  return {
    id: classroom.id,
    department: classroom.department,
    programme: classroom.programme,
    level: classroom.level,
    courseCode: classroom.courseCode,
    courseTitle: classroom.courseTitle,
    semester: classroom.semester,
    academicYear: classroom.academicYear,
    academicTermId: classroom.academicTermId ?? null,
    termStartsOn: term?.startsOn ?? null,
    termEndsOn: term?.endsOn ?? null,
    editingLocked: Boolean(term && isAcademicTermLocked(term)),
    archived,
    rosterCount: rosterRows.length,
    registeredCount: rosterRows.filter(
      (row) => row.linkStatus === "matched" || row.linkStatus === "needs_approval",
    ).length,
    faceEnrolledCount: rosterRows.filter((row) => row.faceEnrolled).length,
    toConfirmCount: rosterRows.filter(
      (row) =>
        row.linkStatus === "matched" && row.verificationStatus === "unconfirmed",
    ).length,
    averageAttendance: averageAttendancePercentage(
      finalizedRecords.length,
      denominator,
    ),
    lastSessionAt: sessions[0]?.startsAt ?? null,
    createdAt: classroom.createdAt,
  };
}

export async function getRosterResponse(classId: string) {
  const rows = !hasDatabaseConnection()
    ? memoryStore.roster
        .filter((r) => r.classId === classId)
        .sort((a, b) => a.fullName.localeCompare(b.fullName))
    : await db
        .select()
        .from(attendanceRosterTable)
        .where(eq(attendanceRosterTable.classId, classId))
        .orderBy(asc(attendanceRosterTable.fullName));

  return {
    rows: rows.map((row) => {
      return {
        id: row.id,
        fullName: row.fullName,
        indexNumber: row.indexNumber,
        email: row.email,
        phone: row.phone,
        linkStatus: row.linkStatus,
        faceEnrolled: row.faceEnrolled,
        photoReleaseBasis: row.photoReleaseBasis,
        verificationStatus: row.verificationStatus,
        confirmedByCount: row.confirmedByCount,
        portraitKey: row.faceEnrolled ? row.portraitKey : null,
        disputeReason: row.disputeReason,
      };
    }),
    rosterCount: rows.length,
    registeredCount: rows.filter(
      (row) => row.linkStatus === "matched" || row.linkStatus === "needs_approval",
    ).length,
    faceEnrolledCount: rows.filter((row) => row.faceEnrolled).length,
  };
}

export async function getSessionItem(session: AttendanceSessionRecord) {
  let rosterRows: Array<{ id: string; linkStatus: string; faceEnrolled: boolean }>;
  let recordRows: Array<{ status: string }>;

  if (!hasDatabaseConnection()) {
    rosterRows = memoryStore.roster
      .filter((r) => r.classId === session.classId)
      .map((r) => ({
        id: r.id,
        linkStatus: r.linkStatus,
        faceEnrolled: r.faceEnrolled,
      }));
    recordRows = memoryStore.records
      .filter((r) => r.sessionId === session.id)
      .map((r) => ({ status: r.status }));
  } else {
    [rosterRows, recordRows] = await Promise.all([
      db
        .select({
          id: attendanceRosterTable.id,
          linkStatus: attendanceRosterTable.linkStatus,
          faceEnrolled: attendanceRosterTable.faceEnrolled,
        })
        .from(attendanceRosterTable)
        .where(eq(attendanceRosterTable.classId, session.classId)),
      db
        .select({ status: attendanceRecordsTable.status })
        .from(attendanceRecordsTable)
        .where(eq(attendanceRecordsTable.sessionId, session.id)),
    ]);
  }

  return {
    id: session.id,
    classId: session.classId,
    topic: session.topic,
    startsAt: session.startsAt,
    endsAt: session.endsAt,
    lateAfterMinutes: session.lateAfterMinutes ?? null,
    venue: session.venue,
    expectedStudents: session.expectedStudents,
    codeMode: session.codeMode,
    radiusM: session.radiusM,
    locationLat: session.locationLat ?? null,
    locationLng: session.locationLng ?? null,
    locationAccuracyM: session.locationAccuracyM ?? null,
    pinMoved: Boolean(session.pinMoved),
    locationSkipped: Boolean(session.locationSkipped),
    status: session.status,
    cancelledAt: session.cancelledAt ?? null,
    cancelReason: session.cancelReason ?? null,
    rosterCount: rosterRows.length,
    registeredCount: rosterRows.filter(
      (row) => row.linkStatus === "matched" || row.linkStatus === "needs_approval",
    ).length,
    faceEnrolledCount: rosterRows.filter((row) => row.faceEnrolled).length,
    checkedInCount: recordRows.filter(
      (record) =>
        record.status === "present" ||
        record.status === "needs_review" ||
        record.status === "excused",
    ).length,
    reviewCount: recordRows.filter((record) => record.status === "needs_review")
      .length,
    createdAt: session.createdAt,
  };
}

export async function getSessionRecords(sessionId: string) {
  if (!hasDatabaseConnection()) {
    const rosterById = new Map(memoryStore.roster.map((r) => [r.id, r]));
    return memoryStore.records
      .filter((r) => r.sessionId === sessionId)
      .map((record) => {
        const student = rosterById.get(record.rosterStudentId);
        const canSeePortrait =
          student &&
          (student.photoReleaseBasis === "auto" ||
            student.photoReleaseBasis === "approved");
        return {
          id: record.id,
          sessionId: record.sessionId,
          studentName: student?.fullName ?? "Unknown Student",
          indexNumber: student?.indexNumber ?? "—",
          studentEmail: student?.email ?? null,
          studentPhone: student?.phone ?? null,
          status: record.status,
          markedAt: record.markedAt,
          flags: record.flags,
          note: record.note,
          faceScore: record.faceScore ?? null,
          distanceM: record.distanceM ?? null,
          accuracyM: record.accuracyM ?? null,
          photoKey: record.photoKey ?? null,
          portraitKey: canSeePortrait ? student.portraitKey : null,
          markedManually: record.markedManually,
        };
      })
      .sort((a, b) => a.studentName.localeCompare(b.studentName));
  }

  const rows = await db
    .select({
      record: attendanceRecordsTable,
      studentName: attendanceRosterTable.fullName,
      indexNumber: attendanceRosterTable.indexNumber,
      studentEmail: attendanceRosterTable.email,
      studentPhone: attendanceRosterTable.phone,
      photoReleaseBasis: attendanceRosterTable.photoReleaseBasis,
      portraitKey: attendanceRosterTable.portraitKey,
    })
    .from(attendanceRecordsTable)
    .innerJoin(
      attendanceRosterTable,
      eq(attendanceRecordsTable.rosterStudentId, attendanceRosterTable.id),
    )
    .where(eq(attendanceRecordsTable.sessionId, sessionId))
    .orderBy(asc(attendanceRosterTable.fullName));

  return rows.map(
    ({
      record,
      studentName,
      indexNumber,
      studentEmail,
      studentPhone,
      photoReleaseBasis,
      portraitKey,
    }) => ({
      id: record.id,
      sessionId: record.sessionId,
      studentName,
      indexNumber,
      studentEmail: studentEmail ?? null,
      studentPhone: studentPhone ?? null,
      status: record.status,
      markedAt: record.markedAt,
      flags: record.flags,
      note: record.note,
      faceScore: record.faceScore ?? null,
      distanceM: record.distanceM ?? null,
      accuracyM: record.accuracyM ?? null,
      photoKey: record.photoKey ?? null,
      portraitKey:
        photoReleaseBasis === "auto" || photoReleaseBasis === "approved"
          ? portraitKey
          : null,
      markedManually: record.markedManually,
    }),
  );
}

export async function getSessionDetail(session: AttendanceSessionRecord) {
  const [sessionItem, records] = await Promise.all([
    getSessionItem(session),
    getSessionRecords(session.id),
  ]);

  return { session: sessionItem, records };
}

export async function writeAttendanceAudit(
  actorUserId: string,
  entityType: string,
  entityId: string,
  action: string,
  details: Record<string, unknown> = {},
): Promise<void> {
  if (!hasDatabaseConnection()) {
    memoryStore.audits.unshift({
      id: randomUUID(),
      actorUserId,
      entityType,
      entityId,
      action,
      details,
      createdAt: new Date(),
    });
    return;
  }

  await db.insert(attendanceAuditTable).values({
    actorUserId,
    entityType,
    entityId,
    action,
    details,
  });
}

export async function getClassSessions(classId: string) {
  const sessions = !hasDatabaseConnection()
    ? memoryStore.sessions
        .filter((s) => s.classId === classId)
        .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
    : await db
        .select()
        .from(attendanceSessionsTable)
        .where(eq(attendanceSessionsTable.classId, classId))
        .orderBy(desc(attendanceSessionsTable.startsAt));

  return Promise.all(sessions.map((session) => getSessionItem(session)));
}
