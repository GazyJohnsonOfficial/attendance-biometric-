export interface AcademicTermPeriod {
  startsOn: string;
  endsOn: string;
  reopened: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDate(value: string, endOfDay = false): Date {
  return new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
}

export function isAcademicTermEnded(
  term: AcademicTermPeriod,
  now = new Date(),
): boolean {
  return now.toISOString().slice(0, 10) > term.endsOn;
}

export function isAcademicTermLocked(
  term: AcademicTermPeriod,
  now = new Date(),
): boolean {
  return isAcademicTermEnded(term, now) && !term.reopened;
}

export function photoEvidenceExpiresAt(term: AcademicTermPeriod): Date {
  const startsAt = utcDate(term.startsOn);
  const endsAt = utcDate(term.endsOn, true);
  const termLengthDays =
    Math.floor((utcDate(term.endsOn).getTime() - startsAt.getTime()) / DAY_MS) + 1;
  return new Date(endsAt.getTime() + termLengthDays * DAY_MS);
}
