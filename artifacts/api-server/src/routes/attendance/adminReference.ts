import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { Router, type IRouter, type Request } from "express";
import { z } from "zod";
import {
  academicTermsTable,
  attendanceClassesTable,
  attendanceSessionsTable,
  db,
  eq,
  referenceCoursesTable,
  referenceDepartmentsTable,
  referenceLocationsTable,
  referenceProgrammesTable,
  sql,
} from "@workspace/db";
import {
  hasDatabaseConnection,
  memoryStore,
  type StoredAcademicTerm,
  type StoredAcademicConfig,
  type StoredCourse,
  type StoredDepartment,
  type StoredLocation,
  type StoredProgramme,
  type StoredReferenceRequest,
} from "../../lib/attendanceStore";
import { persistAcademicTerm, persistReferenceCatalogChanges } from "../../lib/referenceCatalog";
import { requireAdmin, verifyReauthHeader } from "../../lib/authUtils";
import { isAcademicTermEnded, photoEvidenceExpiresAt } from "../../lib/academicTerms";

const router: IRouter = Router();
router.use("/admin/reference", requireAdmin);

function isSuperAdmin(req: Request): boolean {
  return req.authSession?.role === "super_admin";
}

function auditRefAction(
  req: Request,
  entityType: string,
  entityId: string,
  action: string,
  before?: Record<string, unknown> | null,
  after?: Record<string, unknown> | null,
  details?: Record<string, unknown>,
) {
  memoryStore.recordAdminAudit({
    actorUserId: req.authSession?.userId ?? "admin_super_1",
    actorEmail: req.authSession?.email ?? "admin@school.edu.gh",
    actorRole: req.authSession?.role ?? "super_admin",
    ip: req.ip,
    entityType,
    entityId,
    action,
    before,
    after,
    details,
  });
}

function academicTermResponse(term: StoredAcademicTerm) {
  return {
    ...term,
    status: term.reopened
      ? "reopened"
      : isAcademicTermEnded(term)
        ? "ended"
        : term.startsOn > new Date().toISOString().slice(0, 10)
          ? "upcoming"
          : "active",
  };
}

const AcademicTermDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid YYYY-MM-DD date.")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, "Use a valid calendar date.");

const AcademicTermBody = z
  .object({
    name: z.string().trim().min(2).max(80),
    academicYear: z.string().trim().min(4).max(32),
    startsOn: AcademicTermDate,
    endsOn: AcademicTermDate,
  })
  .refine((value) => value.endsOn >= value.startsOn, {
    message: "The semester end date must be on or after its start date.",
  });

const UpdateAcademicTermBody = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    academicYear: z.string().trim().min(4).max(32).optional(),
    startsOn: AcademicTermDate.optional(),
    endsOn: AcademicTermDate.optional(),
    reopened: z.boolean().optional(),
    reason: z.string().trim().min(3).max(300),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.academicYear !== undefined ||
      value.startsOn !== undefined ||
      value.endsOn !== undefined ||
      value.reopened !== undefined,
    { message: "Provide at least one semester change." },
  );

// ---------- DEPARTMENTS ----------
const CreateDepartmentBody = z.object({
  name: z.string().trim().min(2, "Department name must be at least 2 characters").max(120),
  code: z.string().trim().min(2, "Department code must be at least 2 characters").max(16).optional(),
});

const UpdateDepartmentBody = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    code: z.string().trim().min(2).max(16).optional(),
    active: z.boolean().optional(),
  })
  .refine((d) => d.name !== undefined || d.code !== undefined || d.active !== undefined, {
    message: "At least one field (name, code, or active) must be provided.",
  });

function buildDepartmentResponse(dept: StoredDepartment) {
  const nameLower = dept.name.toLowerCase();
  const linkedClasses = memoryStore.classes.filter((c) => c.department.toLowerCase() === nameLower);
  const classIds = new Set(linkedClasses.map((c) => c.id));
  const studentsCount = memoryStore.roster.filter((r) => classIds.has(r.classId)).length;
  const lecturersCount = memoryStore.lecturerProfiles.filter((l) =>
    l.departments.some((d) => d.toLowerCase() === nameLower),
  ).length;

  return {
    id: dept.id,
    name: dept.name,
    code: dept.code,
    active: dept.active,
    classesCount: linkedClasses.length,
    studentsCount,
    lecturersCount,
    createdAt: dept.createdAt.toISOString(),
    updatedAt: dept.updatedAt.toISOString(),
  };
}

router.get("/admin/reference/departments", (_req, res): void => {
  const items = memoryStore.departmentRecords
    .slice()
    .sort((a, b) => (a.active !== b.active ? (a.active ? -1 : 1) : a.name.localeCompare(b.name)))
    .map(buildDepartmentResponse);
  res.json(items);
});

router.post("/admin/reference/departments", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can add departments." });
    return;
  }
  const parsed = CreateDepartmentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  const name = parsed.data.name.trim();
  if (memoryStore.departmentRecords.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
    res.status(409).json({ error: `Department "${name}" already exists.` });
    return;
  }

  const rawCode =
    parsed.data.code?.trim().toUpperCase() ||
    name
      .split(/\s+/)
      .filter((w) => !["and", "of", "&", "the"].includes(w.toLowerCase()))
      .map((w) => w[0] ?? "")
      .join("")
      .toUpperCase()
      .slice(0, 6) ||
    "DEPT";
  const dupCode = memoryStore.departmentRecords.some((d) => d.code.toLowerCase() === rawCode.toLowerCase());
  const code = dupCode ? `${rawCode.slice(0, 4)}${memoryStore.departmentRecords.length + 1}` : rawCode;

  const now = new Date();
  const created: StoredDepartment = { id: randomUUID(), name, code, active: true, createdAt: now, updatedAt: now };
  await persistReferenceCatalogChanges({ departments: [created] });
  memoryStore.departmentRecords.push(created);
  memoryStore.syncActiveDepartmentNames();
  memoryStore.persistSnapshot();
  auditRefAction(req, "reference_department", created.id, "department_created", null, {
    name: created.name,
    code: created.code,
    active: created.active,
  });
  res.status(201).json(buildDepartmentResponse(created));
});

router.patch("/admin/reference/departments/:departmentId", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can modify departments." });
    return;
  }
  const parsed = UpdateDepartmentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  const dept = memoryStore.departmentRecords.find((d) => d.id === req.params.departmentId);
  if (!dept) {
    res.status(404).json({ error: "Department not found." });
    return;
  }

  const before = { name: dept.name, code: dept.code, active: dept.active };
  const updated = { ...dept };
  let renamedFrom: string | null = null;
  if (parsed.data.name !== undefined) {
    const nextName = parsed.data.name.trim();
    if (memoryStore.departmentRecords.some((d) => d.id !== dept.id && d.name.toLowerCase() === nextName.toLowerCase())) {
      res.status(409).json({ error: `Department "${nextName}" already exists.` });
      return;
    }
    if (nextName !== dept.name) renamedFrom = dept.name;
    updated.name = nextName;
  }
  if (parsed.data.code !== undefined) {
    const nextCode = parsed.data.code.trim().toUpperCase();
    if (memoryStore.departmentRecords.some((d) => d.id !== dept.id && d.code.toLowerCase() === nextCode.toLowerCase())) {
      res.status(409).json({ error: `Department code "${nextCode}" is already in use.` });
      return;
    }
    updated.code = nextCode;
  }
  if (parsed.data.active !== undefined) updated.active = parsed.data.active;
  updated.updatedAt = new Date();

  const nextProgrammes = renamedFrom
    ? memoryStore.programmeRecords
        .filter((programme) => programme.departmentId === dept.id)
        .map((programme) => ({ ...programme, departmentName: updated.name }))
    : [];
  const nextCourses = renamedFrom
    ? memoryStore.courseRecords
        .filter((course) => course.departmentId === dept.id)
        .map((course) => ({ ...course, departmentName: updated.name }))
    : [];
  const nextLecturerDepartments = renamedFrom
    ? memoryStore.lecturerProfiles
        .filter((lecturer) => lecturer.departments.some((name) => name.toLowerCase() === renamedFrom!.toLowerCase()))
        .map((lecturer) => ({
          userId: lecturer.userId,
          departments: lecturer.departments.map((name) =>
            name.toLowerCase() === renamedFrom!.toLowerCase() ? updated.name : name,
          ),
        }))
    : [];
  await persistReferenceCatalogChanges({
    departments: [updated],
    programmes: nextProgrammes,
    courses: nextCourses,
    lecturerDepartments: nextLecturerDepartments,
    classDepartmentRename: renamedFrom ? { from: renamedFrom, to: updated.name } : undefined,
  });

  Object.assign(dept, updated);
  for (const programme of nextProgrammes) {
    const stored = memoryStore.programmeRecords.find((item) => item.id === programme.id);
    if (stored) Object.assign(stored, programme);
  }
  for (const course of nextCourses) {
    const stored = memoryStore.courseRecords.find((item) => item.id === course.id);
    if (stored) Object.assign(stored, course);
  }
  for (const lecturer of nextLecturerDepartments) {
    const stored = memoryStore.lecturerProfiles.find((item) => item.userId === lecturer.userId);
    if (stored) stored.departments = lecturer.departments;
  }
  if (renamedFrom) {
    for (const course of memoryStore.classes) {
      if (course.department.toLowerCase() === renamedFrom.toLowerCase()) {
        course.department = updated.name;
      }
    }
  }
  memoryStore.syncActiveDepartmentNames();
  memoryStore.syncActiveCourseNames();

  const action =
    parsed.data.active !== undefined && parsed.data.active !== before.active
      ? parsed.data.active
        ? "department_reactivated"
        : "department_deactivated"
      : "department_updated";
  auditRefAction(req, "reference_department", dept.id, action, before, {
    name: updated.name,
    code: updated.code,
    active: updated.active,
  });
  memoryStore.persistSnapshot();
  res.json(buildDepartmentResponse(dept));
});

// ---------- PROGRAMMES ----------
const CreateProgrammeBody = z.object({
  name: z.string().trim().min(2).max(140),
  code: z.string().trim().min(2).max(20).optional(),
  departmentId: z.string().trim().min(1),
});

const UpdateProgrammeBody = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  code: z.string().trim().min(2).max(20).optional(),
  departmentId: z.string().trim().min(1).optional(),
  active: z.boolean().optional(),
});

router.delete("/admin/reference/departments/:departmentId", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can delete departments." });
    return;
  }
  const dept = memoryStore.departmentRecords.find((d) => d.id === req.params.departmentId);
  if (!dept) {
    res.status(404).json({ error: "Department not found." });
    return;
  }
  const hasProg = memoryStore.programmeRecords.some((p) => p.departmentId === dept.id);
  const hasCourse = memoryStore.courseRecords.some((c) => c.departmentId === dept.id);
  const hasLecturer = memoryStore.lecturerProfiles.some((l) =>
    l.departments.some((d) => d.toLowerCase() === dept.name.toLowerCase()),
  );
  const hasClass = hasDatabaseConnection()
    ? (
        await db
          .select({ id: attendanceClassesTable.id })
          .from(attendanceClassesTable)
          .where(sql`lower(${attendanceClassesTable.department}) = ${dept.name.toLowerCase()}`)
      ).length > 0
    : memoryStore.classes.some((c) => c.department.toLowerCase() === dept.name.toLowerCase());

  if (hasProg || hasCourse || hasLecturer || hasClass) {
    res.status(409).json({
      error: "Cannot delete this department while programmes, courses, lecturers, or classes still reference it. Deactivate it instead.",
    });
    return;
  }

  if (hasDatabaseConnection()) {
    await db.delete(referenceDepartmentsTable).where(eq(referenceDepartmentsTable.id, dept.id));
  }
  memoryStore.departmentRecords = memoryStore.departmentRecords.filter((d) => d.id !== dept.id);
  memoryStore.syncActiveDepartmentNames();
  memoryStore.persistSnapshot();
  auditRefAction(req, "reference_department", dept.id, "department_deleted", {
    name: dept.name,
    code: dept.code,
  });
  res.json({ success: true, deletedId: dept.id });
});

function buildProgrammeResponse(p: StoredProgramme) {
  const coursesCount = memoryStore.courseRecords.filter((c) => c.programmeIds.includes(p.id)).length;
  return {
    id: p.id,
    name: p.name,
    code: p.code,
    departmentId: p.departmentId,
    departmentName: p.departmentName,
    active: p.active,
    coursesCount,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

router.get("/admin/reference/programmes", (_req, res): void => {
  const items = memoryStore.programmeRecords
    .slice()
    .sort((a, b) => (a.active !== b.active ? (a.active ? -1 : 1) : a.name.localeCompare(b.name)))
    .map(buildProgrammeResponse);
  res.json(items);
});

router.post("/admin/reference/programmes", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can manage programmes." });
    return;
  }
  const parsed = CreateProgrammeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  const dept = memoryStore.departmentRecords.find((d) => d.id === parsed.data.departmentId);
  if (!dept) {
    res.status(404).json({ error: "Parent department not found." });
    return;
  }
  const name = parsed.data.name.trim();
  if (memoryStore.programmeRecords.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    res.status(409).json({ error: `Programme "${name}" already exists.` });
    return;
  }
  const code =
    parsed.data.code?.trim().toUpperCase() ||
    name
      .split(/\s+/)
      .map((w) => w[0] ?? "")
      .join("")
      .toUpperCase()
      .slice(0, 8);
  const now = new Date();
  const created: StoredProgramme = {
    id: randomUUID(),
    name,
    code,
    departmentId: dept.id,
    departmentName: dept.name,
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  await persistReferenceCatalogChanges({ programmes: [created] });
  memoryStore.programmeRecords.push(created);
  memoryStore.syncActiveProgrammeNames();
  memoryStore.persistSnapshot();
  auditRefAction(req, "reference_programme", created.id, "programme_created", null, {
    name: created.name,
    code: created.code,
    departmentName: created.departmentName,
    active: created.active,
  });
  res.status(201).json(buildProgrammeResponse(created));
});

router.patch("/admin/reference/programmes/:programmeId", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can modify programmes." });
    return;
  }
  const parsed = UpdateProgrammeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  const prog = memoryStore.programmeRecords.find((p) => p.id === req.params.programmeId);
  if (!prog) {
    res.status(404).json({ error: "Programme not found." });
    return;
  }
  const before = { name: prog.name, code: prog.code, departmentName: prog.departmentName, active: prog.active };
  const updated = { ...prog };
  let renamedFrom: string | null = null;
  if (parsed.data.name !== undefined) {
    const nextName = parsed.data.name.trim();
    if (memoryStore.programmeRecords.some((p) => p.id !== prog.id && p.name.toLowerCase() === nextName.toLowerCase())) {
      res.status(409).json({ error: `Programme "${nextName}" already exists.` });
      return;
    }
    if (nextName !== prog.name) renamedFrom = prog.name;
    updated.name = nextName;
  }
  if (parsed.data.code !== undefined) updated.code = parsed.data.code.trim().toUpperCase();
  if (parsed.data.departmentId !== undefined) {
    const dept = memoryStore.departmentRecords.find((d) => d.id === parsed.data.departmentId);
    if (!dept) {
      res.status(404).json({ error: "Department not found." });
      return;
    }
    updated.departmentId = dept.id;
    updated.departmentName = dept.name;
  }
  if (parsed.data.active !== undefined) updated.active = parsed.data.active;
  updated.updatedAt = new Date();
  const nextCourses = renamedFrom
    ? memoryStore.courseRecords
        .filter((course) => course.programmeNames.includes(renamedFrom!))
        .map((course) => ({
          ...course,
          programmeNames: course.programmeNames.map((name) =>
            name === renamedFrom ? updated.name : name,
          ),
        }))
    : [];
  await persistReferenceCatalogChanges({
    programmes: [updated],
    courses: nextCourses,
    classProgrammeRename: renamedFrom ? { from: renamedFrom, to: updated.name } : undefined,
  });
  Object.assign(prog, updated);
  for (const course of nextCourses) {
    const stored = memoryStore.courseRecords.find((item) => item.id === course.id);
    if (stored) Object.assign(stored, course);
  }
  if (renamedFrom) {
    for (const cls of memoryStore.classes) {
      if (cls.programme === renamedFrom) cls.programme = updated.name;
    }
  }
  memoryStore.syncActiveProgrammeNames();
  memoryStore.syncActiveCourseNames();
  memoryStore.persistSnapshot();
  auditRefAction(req, "reference_programme", prog.id, "programme_updated", before, {
    name: updated.name,
    code: updated.code,
    departmentName: updated.departmentName,
    active: updated.active,
  });
  res.json(buildProgrammeResponse(prog));
});

// ---------- COURSES ----------
const CreateCourseBody = z.object({
  code: z.string().trim().min(2).max(24),
  title: z.string().trim().min(2).max(160),
  departmentId: z.string().trim().min(1),
  programmeIds: z.array(z.string().trim().min(1)).min(1, "Select at least one programme."),
  level: z.number().int().min(100).max(900),
});

const UpdateCourseBody = z.object({
  code: z.string().trim().min(2).max(24).optional(),
  title: z.string().trim().min(2).max(160).optional(),
  departmentId: z.string().trim().min(1).optional(),
  programmeIds: z.array(z.string().trim().min(1)).min(1).optional(),
  level: z.number().int().min(100).max(900).optional(),
  active: z.boolean().optional(),
});

router.delete("/admin/reference/programmes/:programmeId", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can delete programmes." });
    return;
  }
  const prog = memoryStore.programmeRecords.find((p) => p.id === req.params.programmeId);
  if (!prog) {
    res.status(404).json({ error: "Programme not found." });
    return;
  }
  const hasCourse = memoryStore.courseRecords.some((c) => c.programmeIds.includes(prog.id));
  const hasClass = hasDatabaseConnection()
    ? (
        await db
          .select({ id: attendanceClassesTable.id })
          .from(attendanceClassesTable)
          .where(sql`lower(${attendanceClassesTable.programme}) = ${prog.name.toLowerCase()}`)
      ).length > 0
    : memoryStore.classes.some((c) => c.programme.toLowerCase() === prog.name.toLowerCase());

  if (hasCourse || hasClass) {
    res.status(409).json({
      error: "Cannot delete this programme while courses or classes still reference it. Deactivate it instead.",
    });
    return;
  }

  if (hasDatabaseConnection()) {
    await db.delete(referenceProgrammesTable).where(eq(referenceProgrammesTable.id, prog.id));
  }
  memoryStore.programmeRecords = memoryStore.programmeRecords.filter((p) => p.id !== prog.id);
  memoryStore.syncActiveProgrammeNames();
  memoryStore.persistSnapshot();
  auditRefAction(req, "reference_programme", prog.id, "programme_deleted", {
    name: prog.name,
    code: prog.code,
  });
  res.json({ success: true, deletedId: prog.id });
});

function buildCourseResponse(c: StoredCourse) {
  return {
    id: c.id,
    code: c.code,
    title: c.title,
    departmentId: c.departmentId,
    departmentName: c.departmentName,
    programmeIds: c.programmeIds,
    programmeNames: c.programmeNames,
    level: c.level,
    active: c.active,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

router.get("/admin/reference/courses", (_req, res): void => {
  const items = memoryStore.courseRecords
    .slice()
    .sort((a, b) => (a.active !== b.active ? (a.active ? -1 : 1) : a.code.localeCompare(b.code)))
    .map(buildCourseResponse);
  res.json(items);
});

router.post("/admin/reference/courses", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can add courses." });
    return;
  }
  const parsed = CreateCourseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  const dept = memoryStore.departmentRecords.find((d) => d.id === parsed.data.departmentId);
  if (!dept) {
    res.status(404).json({ error: "Department not found." });
    return;
  }
  const code = parsed.data.code.trim().toUpperCase();
  if (memoryStore.courseRecords.some((c) => c.code.toLowerCase() === code.toLowerCase())) {
    res.status(409).json({ error: `Course code "${code}" already exists.` });
    return;
  }
  const progs = memoryStore.programmeRecords.filter((p) => parsed.data.programmeIds.includes(p.id));
  if (progs.length === 0) {
    res.status(400).json({ error: "Select at least one valid programme." });
    return;
  }
  const now = new Date();
  const created: StoredCourse = {
    id: randomUUID(),
    code,
    title: parsed.data.title.trim(),
    departmentId: dept.id,
    departmentName: dept.name,
    programmeIds: progs.map((p) => p.id),
    programmeNames: progs.map((p) => p.name),
    level: parsed.data.level,
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  await persistReferenceCatalogChanges({ courses: [created] });
  memoryStore.courseRecords.push(created);
  memoryStore.syncActiveCourseNames();
  memoryStore.persistSnapshot();
  auditRefAction(req, "reference_course", created.id, "course_created", null, {
    code: created.code,
    title: created.title,
    level: created.level,
    programmes: created.programmeNames,
  });
  res.status(201).json(buildCourseResponse(created));
});

router.patch("/admin/reference/courses/:courseId", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can edit courses." });
    return;
  }
  const parsed = UpdateCourseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  const course = memoryStore.courseRecords.find((c) => c.id === req.params.courseId);
  if (!course) {
    res.status(404).json({ error: "Course not found." });
    return;
  }
  const before = {
    code: course.code,
    title: course.title,
    level: course.level,
    active: course.active,
    programmeNames: course.programmeNames,
  };
  const updated = { ...course };
  if (parsed.data.code !== undefined) {
    const nextCode = parsed.data.code.trim().toUpperCase();
    if (memoryStore.courseRecords.some((c) => c.id !== course.id && c.code.toLowerCase() === nextCode.toLowerCase())) {
      res.status(409).json({ error: `Course code "${nextCode}" already exists.` });
      return;
    }
    updated.code = nextCode;
  }
  if (parsed.data.title !== undefined) updated.title = parsed.data.title.trim();
  if (parsed.data.departmentId !== undefined) {
    const dept = memoryStore.departmentRecords.find((d) => d.id === parsed.data.departmentId);
    if (!dept) {
      res.status(404).json({ error: "Department not found." });
      return;
    }
    updated.departmentId = dept.id;
    updated.departmentName = dept.name;
  }
  if (parsed.data.programmeIds !== undefined) {
    const progs = memoryStore.programmeRecords.filter((p) => parsed.data.programmeIds!.includes(p.id));
    if (progs.length === 0) {
      res.status(400).json({ error: "Select at least one valid programme." });
      return;
    }
    updated.programmeIds = progs.map((p) => p.id);
    updated.programmeNames = progs.map((p) => p.name);
  }
  if (parsed.data.level !== undefined) updated.level = parsed.data.level;
  if (parsed.data.active !== undefined) updated.active = parsed.data.active;
  updated.updatedAt = new Date();
  await persistReferenceCatalogChanges({ courses: [updated] });
  Object.assign(course, updated);
  memoryStore.syncActiveCourseNames();
  memoryStore.persistSnapshot();
  auditRefAction(req, "reference_course", course.id, "course_updated", before, {
    code: updated.code,
    title: updated.title,
    level: updated.level,
    active: updated.active,
    programmeNames: updated.programmeNames,
  });
  res.json(buildCourseResponse(course));
});

router.delete("/admin/reference/courses/:courseId", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can delete courses." });
    return;
  }
  const course = memoryStore.courseRecords.find((c) => c.id === req.params.courseId);
  if (!course) {
    res.status(404).json({ error: "Course not found." });
    return;
  }
  const hasClass = hasDatabaseConnection()
    ? (
        await db
          .select({ id: attendanceClassesTable.id })
          .from(attendanceClassesTable)
          .where(sql`lower(${attendanceClassesTable.courseCode}) = ${course.code.toLowerCase()}`)
      ).length > 0
    : memoryStore.classes.some((c) => c.courseCode.toLowerCase() === course.code.toLowerCase());

  if (hasClass) {
    res.status(409).json({
      error: "Cannot delete this course while classes still reference it. Deactivate it instead.",
    });
    return;
  }

  if (hasDatabaseConnection()) {
    await db.delete(referenceCoursesTable).where(eq(referenceCoursesTable.id, course.id));
  }
  memoryStore.courseRecords = memoryStore.courseRecords.filter((c) => c.id !== course.id);
  memoryStore.syncActiveCourseNames();
  memoryStore.persistSnapshot();
  auditRefAction(req, "reference_course", course.id, "course_deleted", {
    code: course.code,
    title: course.title,
  });
  res.json({ success: true, deletedId: course.id });
});

// ---------- ADMIN-MANAGED ACADEMIC TERMS ----------
router.get("/admin/reference/academic-terms", (_req, res): void => {
  res.json(
    memoryStore.academicTerms
      .slice()
      .sort((a, b) => b.startsOn.localeCompare(a.startsOn))
      .map(academicTermResponse),
  );
});

router.post("/admin/reference/academic-terms", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can create semesters." });
    return;
  }
  const parsed = AcademicTermBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  if (
    memoryStore.academicTerms.some(
      (term) =>
        term.name.toLowerCase() === parsed.data.name.toLowerCase() &&
        term.academicYear.toLowerCase() === parsed.data.academicYear.toLowerCase(),
    )
  ) {
    res.status(409).json({ error: "A semester with this name and academic year already exists." });
    return;
  }

  const now = new Date();
  const created: StoredAcademicTerm = {
    id: randomUUID(),
    ...parsed.data,
    reopened: false,
    createdAt: now,
    updatedAt: now,
  };
  try {
    if (hasDatabaseConnection()) {
      await persistAcademicTerm(created);
      memoryStore.academicTerms.push(created);
    } else {
      memoryStore.academicTerms.push(created);
      memoryStore.persistSnapshotOrThrow();
    }
  } catch (error) {
    memoryStore.academicTerms = memoryStore.academicTerms.filter((term) => term.id !== created.id);
    if ((error as { code?: string }).code === "23505") {
      res.status(409).json({ error: "A semester with this name and academic year already exists." });
      return;
    }
    throw error;
  }

  auditRefAction(req, "academic_term", created.id, "academic_term_created", null, {
    name: created.name,
    academicYear: created.academicYear,
    startsOn: created.startsOn,
    endsOn: created.endsOn,
  });
  res.status(201).json(academicTermResponse(created));
});

router.patch("/admin/reference/academic-terms/:termId", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can update semesters." });
    return;
  }
  if (!verifyReauthHeader(req)) {
    res.status(403).json({ error: "Re-authenticate before changing semester dates or edit access." });
    return;
  }
  const parsed = UpdateAcademicTermBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  const termIndex = memoryStore.academicTerms.findIndex((term) => term.id === req.params.termId);
  const existing = termIndex >= 0
    ? memoryStore.academicTerms[termIndex]
    : hasDatabaseConnection()
      ? (await db
          .select()
          .from(academicTermsTable)
          .where(eq(academicTermsTable.id, req.params.termId))
          .limit(1))[0]
      : undefined;
  if (!existing) {
    res.status(404).json({ error: "Semester not found." });
    return;
  }

  const updatedFields = AcademicTermBody.safeParse({
    name: parsed.data.name ?? existing.name,
    academicYear: parsed.data.academicYear ?? existing.academicYear,
    startsOn: parsed.data.startsOn ?? existing.startsOn,
    endsOn: parsed.data.endsOn ?? existing.endsOn,
  });
  if (!updatedFields.success) {
    res.status(400).json({ error: updatedFields.error.issues[0]?.message ?? updatedFields.error.message });
    return;
  }
  const updated: StoredAcademicTerm = {
    ...existing,
    ...updatedFields.data,
    reopened: parsed.data.reopened ?? existing.reopened,
    updatedAt: new Date(),
  };
  if (updated.reopened && !isAcademicTermEnded(updated)) {
    res.status(409).json({ error: "Only an ended semester can be reopened for corrections." });
    return;
  }
  if (
    memoryStore.academicTerms.some(
      (term) =>
        term.id !== updated.id &&
        term.name.toLowerCase() === updated.name.toLowerCase() &&
        term.academicYear.toLowerCase() === updated.academicYear.toLowerCase(),
    )
  ) {
    res.status(409).json({ error: "A semester with this name and academic year already exists." });
    return;
  }

  const before = {
    name: existing.name,
    academicYear: existing.academicYear,
    startsOn: existing.startsOn,
    endsOn: existing.endsOn,
    reopened: existing.reopened,
  };
  try {
    if (hasDatabaseConnection()) {
      const expiresAt = photoEvidenceExpiresAt(updated);
      await db.transaction(async (tx) => {
        await tx
          .update(academicTermsTable)
          .set({
            name: updated.name,
            academicYear: updated.academicYear,
            startsOn: updated.startsOn,
            endsOn: updated.endsOn,
            reopened: updated.reopened,
            updatedAt: updated.updatedAt,
          })
          .where(eq(academicTermsTable.id, updated.id));
        await tx
          .update(attendanceClassesTable)
          .set({ semester: updated.name, academicYear: updated.academicYear })
          .where(eq(attendanceClassesTable.academicTermId, updated.id));
        await tx.execute(sql`
          UPDATE student_checkin_evidence AS evidence
          SET expires_at = ${expiresAt}
          FROM attendance_records AS record
          JOIN attendance_sessions AS session ON session.id = record.session_id
          JOIN attendance_classes AS classroom ON classroom.id = session.class_id
          WHERE evidence.attendance_record_id = record.id
            AND classroom.academic_term_id = ${updated.id}
        `);
      });
    } else {
      for (const classroom of memoryStore.classes) {
        if (classroom.academicTermId === updated.id) {
          classroom.semester = updated.name;
          classroom.academicYear = updated.academicYear;
        }
      }
      memoryStore.academicTerms[termIndex] = updated;
      memoryStore.persistSnapshotOrThrow();
    }
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      res.status(409).json({ error: "This change would create a duplicate class or semester." });
      return;
    }
    throw error;
  }

  if (hasDatabaseConnection() && termIndex >= 0) {
    memoryStore.academicTerms[termIndex] = updated;
  } else if (hasDatabaseConnection()) {
    memoryStore.academicTerms.push(updated);
  }
  auditRefAction(req, "academic_term", updated.id, "academic_term_updated", before, {
    name: updated.name,
    academicYear: updated.academicYear,
    startsOn: updated.startsOn,
    endsOn: updated.endsOn,
    reopened: updated.reopened,
    reason: parsed.data.reason,
  });
  res.json(academicTermResponse(updated));
});

router.delete("/admin/reference/academic-terms/:termId", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can delete semesters." });
    return;
  }
  const term = memoryStore.academicTerms.find((t) => t.id === req.params.termId);
  if (!term) {
    res.status(404).json({ error: "Semester not found." });
    return;
  }
  const hasClass = hasDatabaseConnection()
    ? (
        await db
          .select({ id: attendanceClassesTable.id })
          .from(attendanceClassesTable)
          .where(eq(attendanceClassesTable.academicTermId, term.id))
      ).length > 0
    : memoryStore.classes.some((c) => c.academicTermId === term.id);

  if (hasClass) {
    res.status(409).json({
      error: "Cannot delete this semester because classes are linked to it.",
    });
    return;
  }

  if (hasDatabaseConnection()) {
    await db.delete(academicTermsTable).where(eq(academicTermsTable.id, term.id));
  }
  memoryStore.academicTerms = memoryStore.academicTerms.filter((t) => t.id !== term.id);
  memoryStore.persistSnapshot();
  auditRefAction(req, "academic_term", term.id, "academic_term_deleted", {
    name: term.name,
    academicYear: term.academicYear,
  });
  res.json({ success: true, deletedId: term.id });
});

// ---------- ACADEMIC CONFIG (LEVELS, SEMESTERS, CURRENT ACADEMIC YEAR) ----------
const UpdateAcademicBody = z.object({
  levels: z.array(z.number().int().min(100).max(900)).min(1),
  semesters: z.array(z.string().trim().min(2).max(40)).min(1),
  currentAcademicYear: z.string().trim().min(4).max(32),
  academicYears: z.array(z.string().trim().min(4).max(32)).min(1),
});

router.get("/admin/reference/academic", (_req, res): void => {
  res.json(memoryStore.academicConfig);
});

router.post("/admin/reference/academic", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can update academic term lists." });
    return;
  }
  const parsed = UpdateAcademicBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  const before = { ...memoryStore.academicConfig };
  const years = Array.from(new Set([...parsed.data.academicYears, parsed.data.currentAcademicYear]));
  const updated: StoredAcademicConfig = {
    levels: Array.from(new Set(parsed.data.levels)).sort((a, b) => a - b),
    semesters: Array.from(new Set(parsed.data.semesters)),
    currentAcademicYear: parsed.data.currentAcademicYear,
    academicYears: years,
    updatedAt: new Date().toISOString(),
  };
  await persistReferenceCatalogChanges({ academicConfig: updated });
  memoryStore.academicConfig = updated;
  auditRefAction(
    req,
    "reference_academic",
    "academic_config",
    "academic_config_updated",
    before,
    { ...memoryStore.academicConfig },
  );
  memoryStore.persistSnapshot();
  res.json(memoryStore.academicConfig);
});

// ---------- LOCATIONS (NAMES & BUILDING ONLY — NO COORDINATES OR RADIUS) ----------
const CreateLocationBody = z.object({
  name: z.string().trim().min(2).max(120),
  building: z.string().trim().max(120).optional().default(""),
});

const UpdateLocationBody = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  building: z.string().trim().max(120).optional(),
  active: z.boolean().optional(),
});

function buildLocationResponse(loc: StoredLocation) {
  return {
    id: loc.id,
    name: loc.name,
    building: loc.building,
    active: loc.active,
    createdAt: loc.createdAt.toISOString(),
    updatedAt: loc.updatedAt.toISOString(),
  };
}

router.get("/admin/reference/locations", (_req, res): void => {
  const items = memoryStore.locationRecords
    .slice()
    .sort((a, b) => (a.active !== b.active ? (a.active ? -1 : 1) : a.name.localeCompare(b.name)))
    .map(buildLocationResponse);
  res.json(items);
});

router.post("/admin/reference/locations", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can add locations." });
    return;
  }
  const parsed = CreateLocationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  const name = parsed.data.name.trim();
  if (memoryStore.locationRecords.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
    res.status(409).json({ error: `Location "${name}" already exists.` });
    return;
  }
  const now = new Date();
  const created: StoredLocation = {
    id: randomUUID(),
    name,
    building: parsed.data.building.trim(),
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  await persistReferenceCatalogChanges({ locations: [created] });
  memoryStore.locationRecords.push(created);
  memoryStore.syncActiveLocationNames();
  memoryStore.persistSnapshot();
  auditRefAction(req, "reference_location", created.id, "location_created", null, {
    name: created.name,
    building: created.building,
  });
  res.status(201).json(buildLocationResponse(created));
});

router.patch("/admin/reference/locations/:locationId", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can edit locations." });
    return;
  }
  const parsed = UpdateLocationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  const loc = memoryStore.locationRecords.find((l) => l.id === req.params.locationId);
  if (!loc) {
    res.status(404).json({ error: "Location not found." });
    return;
  }
  const before = { name: loc.name, building: loc.building, active: loc.active };
  const updated = { ...loc };
  if (parsed.data.name !== undefined) {
    const nextName = parsed.data.name.trim();
    if (memoryStore.locationRecords.some((l) => l.id !== loc.id && l.name.toLowerCase() === nextName.toLowerCase())) {
      res.status(409).json({ error: `Location "${nextName}" already exists.` });
      return;
    }
    updated.name = nextName;
  }
  if (parsed.data.building !== undefined) updated.building = parsed.data.building.trim();
  if (parsed.data.active !== undefined) updated.active = parsed.data.active;
  updated.updatedAt = new Date();
  await persistReferenceCatalogChanges({ locations: [updated] });
  Object.assign(loc, updated);
  memoryStore.syncActiveLocationNames();
  memoryStore.persistSnapshot();
  auditRefAction(req, "reference_location", loc.id, "location_updated", before, {
    name: updated.name,
    building: updated.building,
    active: updated.active,
  });
  res.json(buildLocationResponse(loc));
});

router.delete("/admin/reference/locations/:locationId", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can delete locations." });
    return;
  }
  const loc = memoryStore.locationRecords.find((l) => l.id === req.params.locationId);
  if (!loc) {
    res.status(404).json({ error: "Location not found." });
    return;
  }
  const hasSession = hasDatabaseConnection()
    ? (
        await db
          .select({ id: attendanceSessionsTable.id })
          .from(attendanceSessionsTable)
          .where(sql`lower(${attendanceSessionsTable.venue}) = ${loc.name.toLowerCase()}`)
      ).length > 0
    : memoryStore.sessions.some((s) => s.venue.toLowerCase() === loc.name.toLowerCase());

  if (hasSession) {
    res.status(409).json({
      error: "Cannot delete this location while attendance sessions reference it. Deactivate it instead.",
    });
    return;
  }

  if (hasDatabaseConnection()) {
    await db.delete(referenceLocationsTable).where(eq(referenceLocationsTable.id, loc.id));
  }
  memoryStore.locationRecords = memoryStore.locationRecords.filter((l) => l.id !== loc.id);
  memoryStore.syncActiveLocationNames();
  memoryStore.persistSnapshot();
  auditRefAction(req, "reference_location", loc.id, "location_deleted", {
    name: loc.name,
    building: loc.building,
  });
  res.json({ success: true, deletedId: loc.id });
});

// ---------- BULK IMPORT FROM EXCEL / CSV ----------
const BulkImportBody = z.object({
  target: z.enum(["departments", "programmes", "courses", "academic", "locations"]),
  fileBase64: z.string().optional(),
  csvText: z.string().optional(),
});

type BulkImportTarget = z.infer<typeof BulkImportBody>["target"];
interface BulkImportRow {
  rowNumber: number;
  cells: string[];
}

function parseCsvLines(csvText: string): BulkImportRow[] {
  const text = csvText.replace(/^\uFEFF/, "");
  const rows: BulkImportRow[] = [];
  let cells: string[] = [];
  let cell = "";
  let inQuotes = false;
  let rowNumber = 1;
  let recordStartRow = 1;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (inQuotes) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += character;
        if (character === "\n" || (character === "\r" && text[index + 1] !== "\n")) {
          rowNumber += 1;
        }
      }
      continue;
    }

    if (character === '"' && cell.trim() === "") {
      cell = "";
      inQuotes = true;
    } else if (character === ",") {
      cells.push(cell.trim());
      cell = "";
    } else if (character === "\n" || character === "\r") {
      cells.push(cell.trim());
      if (cells.some(Boolean)) rows.push({ rowNumber: recordStartRow, cells });
      cells = [];
      cell = "";
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      rowNumber += 1;
      recordStartRow = rowNumber;
    } else {
      cell += character;
    }
  }

  if (inQuotes) {
    throw new Error("CSV contains an unclosed quoted field.");
  }
  if (cell.length > 0 || cells.length > 0) {
    cells.push(cell.trim());
    if (cells.some(Boolean)) rows.push({ rowNumber: recordStartRow, cells });
  }
  return rows;
}

function normalizeImportHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, " ");
}

function isImportHeader(target: BulkImportTarget, row: BulkImportRow): boolean {
  const headers = row.cells.map(normalizeImportHeader);
  const first = headers[0];
  if (target === "departments") {
    return (first === "name" || first === "department name") && headers.includes("code");
  }
  if (target === "programmes") {
    return (
      (first === "name" || first === "programme" || first === "programme name") &&
      headers.some((header) => header === "department" || header === "department name")
    );
  }
  if (target === "courses") {
    return (
      (first === "code" || first === "course code") &&
      (headers.includes("title") || headers.includes("course title"))
    );
  }
  if (target === "academic") {
    return first === "levels" && headers.includes("semesters") && headers.includes("current academic year");
  }
  return (
    (first === "name" || first === "location" || first === "location name") &&
    (headers.includes("building") || headers.includes("building block"))
  );
}

function splitSemicolonList(value: string): string[] {
  return value.split(";").map((item) => item.trim()).filter(Boolean);
}

function generatedDepartmentCode(name: string, existingCodes: Set<string>): string {
  const initials = name
    .split(/\s+/)
    .filter((word) => !["and", "of", "&", "the"].includes(word.toLowerCase()))
    .map((word) => word[0] ?? "")
    .join("")
    .toUpperCase()
    .slice(0, 6);
  const base = initials.length >= 2 ? initials : name.replace(/[^A-Z0-9]/gi, "").slice(0, 4).toUpperCase() || "DEPT";
  let candidate = base;
  let suffix = 2;
  while (existingCodes.has(candidate.toLowerCase())) {
    const suffixText = String(suffix);
    candidate = `${base.slice(0, 16 - suffixText.length)}${suffixText}`;
    suffix += 1;
  }
  return candidate;
}

router.post("/admin/reference/import", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can bulk import reference data." });
    return;
  }
  const parsed = BulkImportBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }

  let rows: BulkImportRow[] = [];
  if (parsed.data.fileBase64) {
    try {
      const buf = Buffer.from(parsed.data.fileBase64, "base64");
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buf as unknown as ArrayBuffer);
      const sheet = workbook.worksheets.find((worksheet) => worksheet.rowCount > 0);
      if (sheet) {
        sheet.eachRow((row, rowNumber) => {
          const vals = row.values;
          if (Array.isArray(vals)) {
            rows.push({
              rowNumber,
              cells: vals.slice(1).map((value) => String(value ?? "").trim()),
            });
          }
        });
      }
    } catch {
      res.status(400).json({ error: "Could not parse uploaded Excel workbook. Try CSV or a valid .xlsx file." });
      return;
    }
  } else if (parsed.data.csvText?.trim()) {
    try {
      rows = parseCsvLines(parsed.data.csvText);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : "Could not parse CSV input.",
      });
      return;
    }
  } else {
    res.status(400).json({ error: "Provide either CSV text or an Excel (.xlsx) file." });
    return;
  }

  if (rows.length === 0) {
    res.status(400).json({ error: "No rows found in import input." });
    return;
  }

  const dataRows = isImportHeader(parsed.data.target, rows[0]) ? rows.slice(1) : rows;
  if (dataRows.length === 0) {
    res.status(400).json({ error: "The file contains a header but no data rows." });
    return;
  }
  if (parsed.data.target === "academic" && dataRows.length !== 1) {
    res.status(400).json({ error: "Academic settings import requires exactly one data row." });
    return;
  }

  let added = 0;
  let skipped = 0;
  const errors: string[] = [];
  const now = new Date();

  for (const row of dataRows) {
    const cols = row.cells;
    if (!cols.some(Boolean)) continue;

    if (parsed.data.target === "departments") {
      const [nameRaw, codeValue] = cols;
      const name = nameRaw?.trim() ?? "";
      const codeRaw = codeValue?.trim() ?? "";
      if (name.length < 2 || name.length > 120) {
        errors.push(`Row ${row.rowNumber}: department name must be 2–120 characters.`);
        continue;
      }
      if (memoryStore.departmentRecords.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
        skipped += 1;
        continue;
      }
      const existingCodes = new Set(memoryStore.departmentRecords.map((department) => department.code.toLowerCase()));
      const code = codeRaw
        ? codeRaw.toUpperCase()
        : generatedDepartmentCode(name, existingCodes);
      if (code.length < 2 || code.length > 16) {
        errors.push(`Row ${row.rowNumber}: department code must be 2–16 characters.`);
        continue;
      }
      if (existingCodes.has(code.toLowerCase())) {
        errors.push(`Row ${row.rowNumber}: department code "${code}" is already in use.`);
        continue;
      }
      const department: StoredDepartment = {
        id: randomUUID(),
        name,
        code,
        active: true,
        createdAt: now,
        updatedAt: now,
      };
      await persistReferenceCatalogChanges({ departments: [department] });
      memoryStore.departmentRecords.push(department);
      added += 1;
    } else if (parsed.data.target === "programmes") {
      const [nameRaw, codeValue, deptNameValue] = cols;
      const name = nameRaw?.trim() ?? "";
      const codeRaw = codeValue?.trim() ?? "";
      const deptName = deptNameValue?.trim() ?? "";
      if (name.length < 2 || name.length > 140 || !deptName) {
        errors.push(`Row ${row.rowNumber}: requires a 2–140 character programme name and an existing department.`);
        continue;
      }
      const dept = memoryStore.departmentRecords.find((d) => d.name.toLowerCase() === deptName.toLowerCase());
      if (!dept) {
        errors.push(`Row ${row.rowNumber}: unknown department "${deptName}".`);
        continue;
      }
      if (memoryStore.programmeRecords.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        skipped += 1;
        continue;
      }
      const code = (codeRaw || name.slice(0, 6)).toUpperCase();
      if (code.length < 2 || code.length > 20) {
        errors.push(`Row ${row.rowNumber}: programme code must be 2–20 characters.`);
        continue;
      }
      const programme: StoredProgramme = {
        id: randomUUID(),
        name,
        code,
        departmentId: dept.id,
        departmentName: dept.name,
        active: true,
        createdAt: now,
        updatedAt: now,
      };
      await persistReferenceCatalogChanges({ programmes: [programme] });
      memoryStore.programmeRecords.push(programme);
      added += 1;
    } else if (parsed.data.target === "courses") {
      const [codeValue, titleValue, deptNameValue, progNamesValue, levelRaw] = cols;
      const codeRaw = codeValue?.trim() ?? "";
      const title = titleValue?.trim() ?? "";
      const deptName = deptNameValue?.trim() ?? "";
      const programmeNames = splitSemicolonList(progNamesValue ?? "");
      if (
        codeRaw.length < 2 ||
        codeRaw.length > 24 ||
        title.length < 2 ||
        title.length > 160 ||
        !deptName ||
        programmeNames.length === 0
      ) {
        errors.push(`Row ${row.rowNumber}: requires Code, Title, Department, Programme(s), and Level.`);
        continue;
      }
      const code = codeRaw.toUpperCase();
      if (memoryStore.courseRecords.some((c) => c.code.toLowerCase() === code.toLowerCase())) {
        skipped += 1;
        continue;
      }
      const dept = memoryStore.departmentRecords.find((d) => d.name.toLowerCase() === deptName.toLowerCase());
      if (!dept) {
        errors.push(`Row ${row.rowNumber}: unknown department "${deptName}".`);
        continue;
      }
      const programmesForCourse = programmeNames.map((programmeName) =>
        memoryStore.programmeRecords.find(
          (programme) => programme.name.toLowerCase() === programmeName.toLowerCase(),
        ),
      );
      if (programmesForCourse.some((programme) => !programme)) {
        const unknownProgramme = programmeNames.find((programmeName) =>
          !memoryStore.programmeRecords.some(
            (programme) => programme.name.toLowerCase() === programmeName.toLowerCase(),
          ),
        );
        errors.push(`Row ${row.rowNumber}: unknown programme "${unknownProgramme}".`);
        continue;
      }
      const validProgrammes = programmesForCourse.filter(
        (programme): programme is StoredProgramme => Boolean(programme),
      );
      if (validProgrammes.some((programme) => programme.departmentId !== dept.id)) {
        errors.push(`Row ${row.rowNumber}: every programme must belong to department "${dept.name}".`);
        continue;
      }
      const levelNum = Number(levelRaw);
      if (
        !Number.isInteger(levelNum) ||
        levelNum < 100 ||
        levelNum > 900 ||
        !memoryStore.academicConfig.levels.includes(levelNum)
      ) {
        errors.push(
          `Row ${row.rowNumber}: level must match one of the configured levels (${memoryStore.academicConfig.levels.join(", ")}).`,
        );
        continue;
      }
      const course: StoredCourse = {
        id: randomUUID(),
        code,
        title,
        departmentId: dept.id,
        departmentName: dept.name,
        programmeIds: validProgrammes.map((programme) => programme.id),
        programmeNames: validProgrammes.map((programme) => programme.name),
        level: levelNum,
        active: true,
        createdAt: now,
        updatedAt: now,
      };
      await persistReferenceCatalogChanges({ courses: [course] });
      memoryStore.courseRecords.push(course);
      added += 1;
    } else if (parsed.data.target === "academic") {
      const [levelsValue, semestersValue, currentYearValue, yearsValue] = cols;
      const levels = splitSemicolonList(levelsValue ?? "").map(Number);
      const semesters = splitSemicolonList(semestersValue ?? "");
      const currentAcademicYear = currentYearValue?.trim() ?? "";
      const academicYears = splitSemicolonList(yearsValue ?? "");
      const config = UpdateAcademicBody.safeParse({
        levels,
        semesters,
        currentAcademicYear,
        academicYears,
      });
      if (!config.success) {
        errors.push(`Row ${row.rowNumber}: ${config.error.issues[0]?.message ?? "invalid academic settings."}`);
        continue;
      }
      const years = Array.from(new Set([...config.data.academicYears, config.data.currentAcademicYear]));
      const academicConfig: StoredAcademicConfig = {
        levels: Array.from(new Set(config.data.levels)).sort((a, b) => a - b),
        semesters: Array.from(new Set(config.data.semesters)),
        currentAcademicYear: config.data.currentAcademicYear,
        academicYears: years,
        updatedAt: new Date().toISOString(),
      };
      await persistReferenceCatalogChanges({ academicConfig });
      memoryStore.academicConfig = academicConfig;
      added += 1;
    } else if (parsed.data.target === "locations") {
      const [nameValue, buildingValue = ""] = cols;
      const name = nameValue?.trim() ?? "";
      const building = buildingValue.trim();
      if (name.length < 2 || name.length > 120) {
        errors.push(`Row ${row.rowNumber}: location name must be 2–120 characters.`);
        continue;
      }
      if (building.length > 120) {
        errors.push(`Row ${row.rowNumber}: building name must be 120 characters or fewer.`);
        continue;
      }
      if (memoryStore.locationRecords.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
        skipped += 1;
        continue;
      }
      const location: StoredLocation = {
        id: randomUUID(),
        name,
        building,
        active: true,
        createdAt: now,
        updatedAt: now,
      };
      await persistReferenceCatalogChanges({ locations: [location] });
      memoryStore.locationRecords.push(location);
      added += 1;
    }
  }

  memoryStore.syncActiveDepartmentNames();
  memoryStore.syncActiveProgrammeNames();
  memoryStore.syncActiveCourseNames();
  memoryStore.syncActiveLocationNames();
  memoryStore.persistSnapshot();

  auditRefAction(req, `reference_${parsed.data.target}`, "bulk-import", "reference_bulk_imported", null, {
    target: parsed.data.target,
    added,
    skipped,
    errorsCount: errors.length,
  });

  res.json({ added, skipped, errors });
});

// ---------- LECTURER REQUESTS INBOX ----------
const ResolveRequestBody = z.object({
  decision: z.enum(["approved", "rejected"]),
  adminNote: z.string().trim().max(240).optional(),
});

router.get("/admin/reference/requests", (_req, res): void => {
  const items = memoryStore.referenceRequests
    .slice()
    .sort((a, b) => {
      if (a.status === "pending" && b.status !== "pending") return -1;
      if (a.status !== "pending" && b.status === "pending") return 1;
      return b.createdAt.getTime() - a.createdAt.getTime();
    })
    .map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
    }));
  res.json(items);
});

router.post("/admin/reference/requests/:requestId/resolve", async (req, res): Promise<void> => {
  if (!isSuperAdmin(req)) {
    res.status(403).json({ error: "Only super administrators can approve or reject reference requests." });
    return;
  }
  const parsed = ResolveRequestBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? parsed.error.message });
    return;
  }
  const reqItem = memoryStore.referenceRequests.find((r) => r.id === req.params.requestId);
  if (!reqItem) {
    res.status(404).json({ error: "Reference request not found." });
    return;
  }
  if (reqItem.status !== "pending") {
    res.status(409).json({ error: "This request has already been resolved." });
    return;
  }

  const now = new Date();
  let createdCourse: StoredCourse | undefined;
  let createdLocation: StoredLocation | undefined;
  if (parsed.data.decision === "approved") {
    if (reqItem.type === "course" && reqItem.courseCode && reqItem.courseTitle) {
      const dept =
        memoryStore.departmentRecords.find(
          (d) => d.name.toLowerCase() === (reqItem.departmentName ?? "").toLowerCase(),
        ) ?? memoryStore.departmentRecords[0];
      const prog =
        memoryStore.programmeRecords.find(
          (p) => p.name.toLowerCase() === (reqItem.programmeName ?? "").toLowerCase(),
        ) ?? memoryStore.programmeRecords[0];
        if (!dept) {
          res.status(409).json({ error: "Add a department before approving a course request." });
          return;
        }
      if (!memoryStore.courseRecords.some((c) => c.code.toLowerCase() === reqItem.courseCode!.toLowerCase())) {
          createdCourse = {
          id: randomUUID(),
          code: reqItem.courseCode.toUpperCase(),
          title: reqItem.courseTitle,
          departmentId: dept.id,
          departmentName: dept.name,
          programmeIds: prog ? [prog.id] : [],
          programmeNames: prog ? [prog.name] : [],
          level: reqItem.level ?? 300,
          active: true,
          createdAt: now,
          updatedAt: now,
        };
      }
    } else if (reqItem.type === "location" && reqItem.locationName) {
      if (
        !memoryStore.locationRecords.some(
          (l) => l.name.toLowerCase() === reqItem.locationName!.toLowerCase(),
        )
      ) {
        createdLocation = {
          id: randomUUID(),
          name: reqItem.locationName,
          building: reqItem.building ?? "",
          active: true,
          createdAt: now,
          updatedAt: now,
        };
      }
    }
  }

  const updatedRequest: StoredReferenceRequest = {
    ...reqItem,
    status: parsed.data.decision,
    resolvedAt: now,
  };
  if (parsed.data.adminNote !== undefined) {
    updatedRequest.adminNote = parsed.data.adminNote;
  }

  await persistReferenceCatalogChanges({
    courses: createdCourse ? [createdCourse] : undefined,
    locations: createdLocation ? [createdLocation] : undefined,
    referenceRequest: updatedRequest,
  });
  if (createdCourse) memoryStore.courseRecords.push(createdCourse);
  if (createdLocation) memoryStore.locationRecords.push(createdLocation);
  if (createdCourse) memoryStore.syncActiveCourseNames();
  if (createdLocation) memoryStore.syncActiveLocationNames();
  Object.assign(reqItem, updatedRequest);
  memoryStore.persistSnapshot();

  auditRefAction(
    req,
    "reference_request",
    reqItem.id,
    parsed.data.decision === "approved" ? "reference_request_approved" : "reference_request_rejected",
    { status: "pending" },
    { status: reqItem.status, adminNote: reqItem.adminNote },
    { type: reqItem.type },
  );

  res.json({
    ...reqItem,
    createdAt: reqItem.createdAt.toISOString(),
    resolvedAt: reqItem.resolvedAt?.toISOString() ?? null,
  });
});

export default router;
