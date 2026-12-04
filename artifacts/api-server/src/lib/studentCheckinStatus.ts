export type StudentCheckinStatus = "needs_review" | "late" | "present";

export function resolveStudentCheckinStatus(
  flags: readonly string[],
  isLate: boolean,
): StudentCheckinStatus {
  const nonLateFlags = flags.filter((flag) => flag !== "LATE");
  return nonLateFlags.length > 0 ? "needs_review" : isLate ? "late" : "present";
}
