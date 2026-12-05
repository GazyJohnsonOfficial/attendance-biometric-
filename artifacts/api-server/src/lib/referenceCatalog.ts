import {
  academicTermsTable,
  db,
  attendanceClassesTable,
  eq,
  lecturerAccountsTable,
  referenceAcademicConfigTable,
  referenceCoursesTable,
  referenceDepartmentsTable,
  referenceLocationsTable,
  referenceProgrammesTable,
  lecturerReferenceRequestsTable,
} from "@workspace/db";
import { referenceRequestToDbValues } from "./approvalQueues";
import {
  hasDatabaseConnection,
  memoryStore,
  type StoredAcademicConfig,
  type StoredCourse,
  type StoredDepartment,
  type StoredLecturerProfile,
  type StoredLocation,
  type StoredProgramme,
  type StoredReferenceRequest,
} from "./attendanceStore";

export interface ReferenceCatalogChanges {
  departments?: StoredDepartment[];
  programmes?: StoredProgramme[];
  courses?: StoredCourse[];
  locations?: StoredLocation[];
  academicConfig?: StoredAcademicConfig;
  lecturerDepartments?: Array<Pick<StoredLecturerProfile, "userId" | "departments">>;
  classDepartmentRename?: { from: string; to: string };
  classProgrammeRename?: { from: string; to: string };
  referenceRequest?: StoredReferenceRequest;
}

export interface ReferenceCatalogSnapshot {
  departments: StoredDepartment[];
  programmes: StoredProgramme[];
  courses: StoredCourse[];
  locations: StoredLocation[];
  academicConfig: StoredAcademicConfig;
}

export async function initializeReferenceCatalog(): Promise<void> {
  if (!hasDatabaseConnection()) return;

  const [departments, programmes, courses, locations, academicConfigs] =
    await Promise.all([
      db.select().from(referenceDepartmentsTable),
      db.select().from(referenceProgrammesTable),
      db.select().from(referenceCoursesTable),
      db.select().from(referenceLocationsTable),
      db.select().from(referenceAcademicConfigTable),
    ]);
  const academicTerms = await db.select().from(academicTermsTable);

  memoryStore.departmentRecords = departments;
  memoryStore.programmeRecords = programmes;
  memoryStore.courseRecords = courses;
  memoryStore.locationRecords = locations;
  memoryStore.academicTerms = academicTerms;
  const academicConfig = academicConfigs.find((row) => row.id === "current");
  if (academicConfig) {
    memoryStore.academicConfig = {
      levels: academicConfig.levels,
      semesters: academicConfig.semesters,
      currentAcademicYear: academicConfig.currentAcademicYear,
      academicYears: academicConfig.academicYears,
      updatedAt: academicConfig.updatedAt.toISOString(),
    };
  }
  memoryStore.syncActiveDepartmentNames();
  memoryStore.syncActiveProgrammeNames();
  memoryStore.syncActiveCourseNames();
  memoryStore.syncActiveLocationNames();
}

export async function persistAcademicTerm(
  term: typeof academicTermsTable.$inferInsert & { id: string },
): Promise<void> {
  if (!hasDatabaseConnection()) return;

  await db
    .insert(academicTermsTable)
    .values(term)
    .onConflictDoUpdate({
      target: academicTermsTable.id,
      set: {
        name: term.name,
        academicYear: term.academicYear,
        startsOn: term.startsOn,
        endsOn: term.endsOn,
        reopened: term.reopened,
        updatedAt: term.updatedAt,
      },
    });
}

export async function persistReferenceCatalogChanges(
  changes: ReferenceCatalogChanges,
): Promise<void> {
  if (!hasDatabaseConnection()) return;

  await db.transaction(async (tx) => {
    for (const department of changes.departments ?? []) {
      await tx
        .insert(referenceDepartmentsTable)
        .values(department)
        .onConflictDoUpdate({
          target: referenceDepartmentsTable.id,
          set: {
            name: department.name,
            code: department.code,
            active: department.active,
            updatedAt: department.updatedAt,
          },
        });
    }
    for (const programme of changes.programmes ?? []) {
      await tx
        .insert(referenceProgrammesTable)
        .values(programme)
        .onConflictDoUpdate({
          target: referenceProgrammesTable.id,
          set: {
            name: programme.name,
            code: programme.code,
            departmentId: programme.departmentId,
            departmentName: programme.departmentName,
            active: programme.active,
            updatedAt: programme.updatedAt,
          },
        });
    }
    for (const course of changes.courses ?? []) {
      await tx
        .insert(referenceCoursesTable)
        .values(course)
        .onConflictDoUpdate({
          target: referenceCoursesTable.id,
          set: {
            code: course.code,
            title: course.title,
            departmentId: course.departmentId,
            departmentName: course.departmentName,
            programmeIds: course.programmeIds,
            programmeNames: course.programmeNames,
            level: course.level,
            active: course.active,
            updatedAt: course.updatedAt,
          },
        });
    }
    for (const location of changes.locations ?? []) {
      await tx
        .insert(referenceLocationsTable)
        .values(location)
        .onConflictDoUpdate({
          target: referenceLocationsTable.id,
          set: {
            name: location.name,
            building: location.building,
            active: location.active,
            updatedAt: location.updatedAt,
          },
        });
    }
    if (changes.academicConfig) {
      const config = changes.academicConfig;
      await tx
        .insert(referenceAcademicConfigTable)
        .values({
          id: "current",
          levels: config.levels,
          semesters: config.semesters,
          currentAcademicYear: config.currentAcademicYear,
          academicYears: config.academicYears,
          updatedAt: new Date(config.updatedAt),
        })
        .onConflictDoUpdate({
          target: referenceAcademicConfigTable.id,
          set: {
            levels: config.levels,
            semesters: config.semesters,
            currentAcademicYear: config.currentAcademicYear,
            academicYears: config.academicYears,
            updatedAt: new Date(config.updatedAt),
          },
        });
    }
    for (const lecturer of changes.lecturerDepartments ?? []) {
      await tx
        .update(lecturerAccountsTable)
        .set({ departments: lecturer.departments })
        .where(eq(lecturerAccountsTable.userId, lecturer.userId));
    }
    if (changes.classDepartmentRename) {
      await tx
        .update(attendanceClassesTable)
        .set({ department: changes.classDepartmentRename.to })
        .where(eq(attendanceClassesTable.department, changes.classDepartmentRename.from));
    }
    if (changes.classProgrammeRename) {
      await tx
        .update(attendanceClassesTable)
        .set({ programme: changes.classProgrammeRename.to })
        .where(eq(attendanceClassesTable.programme, changes.classProgrammeRename.from));
    }
    if (changes.referenceRequest) {
      const updated = await tx
        .update(lecturerReferenceRequestsTable)
        .set(referenceRequestToDbValues(changes.referenceRequest))
        .where(eq(lecturerReferenceRequestsTable.id, changes.referenceRequest.id))
        .returning({ id: lecturerReferenceRequestsTable.id });
      if (updated.length === 0) {
        throw new Error("The lecturer reference request was not found in persistent storage.");
      }
    }
  });
}

export async function importReferenceCatalogSnapshot(
  snapshot: ReferenceCatalogSnapshot,
): Promise<void> {
  if (!hasDatabaseConnection()) {
    throw new Error("Set DATABASE_URL to the verified Neon connection before importing.");
  }

  await db.transaction(async (tx) => {
    const insertRows = async <T>(
      rows: T[],
      insert: (values: T[]) => PromiseLike<{ id: string }[]>,
    ): Promise<void> => {
      if (rows.length === 0) return;
      const inserted = await insert(rows);
      if (inserted.length !== rows.length) {
        throw new Error("A reference catalog conflict was found; no snapshot rows were committed.");
      }
    };

    await insertRows(snapshot.departments, (values) =>
      tx
        .insert(referenceDepartmentsTable)
        .values(values)
        .returning({ id: referenceDepartmentsTable.id }),
    );
    await insertRows(snapshot.programmes, (values) =>
      tx
        .insert(referenceProgrammesTable)
        .values(values)
        .returning({ id: referenceProgrammesTable.id }),
    );
    await insertRows(snapshot.courses, (values) =>
      tx
        .insert(referenceCoursesTable)
        .values(values)
        .returning({ id: referenceCoursesTable.id }),
    );
    await insertRows(snapshot.locations, (values) =>
      tx
        .insert(referenceLocationsTable)
        .values(values)
        .returning({ id: referenceLocationsTable.id }),
    );
    await tx
      .insert(referenceAcademicConfigTable)
      .values({
        id: "current",
        levels: snapshot.academicConfig.levels,
        semesters: snapshot.academicConfig.semesters,
        currentAcademicYear: snapshot.academicConfig.currentAcademicYear,
        academicYears: snapshot.academicConfig.academicYears,
        updatedAt: new Date(snapshot.academicConfig.updatedAt),
      })
      .returning({ id: referenceAcademicConfigTable.id });
  });
}
