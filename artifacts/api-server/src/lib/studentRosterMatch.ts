export interface StudentRosterIdentity {
  indexNumber: string;
  fullName: string;
}

export function normalizeStudentIndexNumber(value: string): string {
  return value.trim().toUpperCase();
}

export function normalizeStudentFullName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

export function normalizeStudentDepartment(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

export function matchesStudentDepartment(
  studentDepartment: string | null | undefined,
  classDepartment: string,
): boolean {
  return Boolean(
    studentDepartment &&
      normalizeStudentDepartment(studentDepartment) ===
        normalizeStudentDepartment(classDepartment),
  );
}

export function matchesStudentRosterIdentity(
  student: StudentRosterIdentity,
  rosterStudent: StudentRosterIdentity,
): boolean {
  return (
    normalizeStudentIndexNumber(student.indexNumber) ===
      normalizeStudentIndexNumber(rosterStudent.indexNumber) &&
    normalizeStudentFullName(student.fullName) ===
      normalizeStudentFullName(rosterStudent.fullName)
  );
}
