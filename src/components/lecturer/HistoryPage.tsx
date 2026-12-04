import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { Archive, ArrowRight, BookOpen, CalendarDays, Search, Users } from 'lucide-react';
import type { ClassItem } from '@workspace/api-client-react';
import { useAllClasses, useAllSessions } from '@/lib/lecturerApi';

type ClassStateFilter = 'all' | 'current' | 'archived';

function formatHistoryDate(value: string | null | undefined) {
  if (!value) return 'No attendance recorded';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-GH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function HistoryClassCard({
  item,
  sessionCount,
  finalizedCount,
}: {
  item: ClassItem;
  sessionCount: number;
  finalizedCount: number;
}) {
  return (
    <article className="surface flex min-w-0 flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="eyebrow">{item.department}</div>
          <h2 className="mt-2 line-clamp-2 text-lg font-bold leading-snug">{item.courseTitle}</h2>
          <p className="mt-1 truncate text-sm text-muted-foreground">{item.programme}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
            item.archived
              ? 'bg-slate-100 text-slate-700'
              : 'bg-emerald-50 text-emerald-700'
          }`}
        >
          {item.archived ? 'Archived' : 'Current'}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        <span className="rounded-md bg-muted px-2.5 py-1.5 font-medium">{item.semester}</span>
        <span className="rounded-md bg-muted px-2.5 py-1.5 font-medium">{item.academicYear}</span>
        <span className="rounded-md bg-muted px-2.5 py-1.5 font-medium">Level {item.level}</span>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 border-t pt-4 text-xs tabular-nums">
        <div>
          <div className="font-semibold text-foreground">{item.rosterCount}</div>
          <div className="mt-0.5 text-muted-foreground">students</div>
        </div>
        <div>
          <div className="font-semibold text-foreground">{sessionCount}</div>
          <div className="mt-0.5 text-muted-foreground">sessions</div>
        </div>
        <div>
          <div className="font-semibold text-foreground">{finalizedCount}</div>
          <div className="mt-0.5 text-muted-foreground">finalized</div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Last session · {formatHistoryDate(item.lastSessionAt)}</span>
        {finalizedCount > 0 && item.averageAttendance !== null && (
          <span>{item.averageAttendance}% average</span>
        )}
      </div>

      <Link
        href={`/classes/${item.id}`}
        className="btn btn-outline mt-4 w-full !py-2.5 text-sm"
        data-testid={`link-history-class-${item.id}`}
      >
        Review class records <ArrowRight size={15} />
      </Link>
    </article>
  );
}

export function HistoryPageContent() {
  const classes = useAllClasses(true);
  const sessions = useAllSessions(true);
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState<ClassStateFilter>('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [programmeFilter, setProgrammeFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');
  const [semesterFilter, setSemesterFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all');

  const allClasses = classes.data ?? [];
  const allSessions = sessions.data ?? [];
  const departments = useMemo(
    () => [...new Set(allClasses.map((item) => item.department))].sort(),
    [allClasses],
  );
  const programmes = useMemo(
    () => [...new Set(allClasses.map((item) => item.programme))].sort(),
    [allClasses],
  );
  const academicYears = useMemo(
    () => [...new Set(allClasses.map((item) => item.academicYear))].sort().reverse(),
    [allClasses],
  );
  const semesters = useMemo(
    () => [...new Set(allClasses.map((item) => item.semester))].sort(),
    [allClasses],
  );
  const levels = useMemo(
    () => [...new Set(allClasses.map((item) => item.level))].sort((a, b) => a - b),
    [allClasses],
  );
  const filteredClasses = useMemo(() => {
    const query = search.trim().toLowerCase();
    return allClasses.filter((item) => {
      const stateMatches =
        stateFilter === 'all' ||
        (stateFilter === 'archived' ? item.archived : !item.archived);
      const searchMatches =
        !query ||
        `${item.courseTitle} ${item.courseCode} ${item.programme} ${item.department} ${item.semester} ${item.academicYear} ${item.level}`
          .toLowerCase()
          .includes(query);
      return (
        stateMatches &&
        searchMatches &&
        (departmentFilter === 'all' || item.department === departmentFilter) &&
        (programmeFilter === 'all' || item.programme === programmeFilter) &&
        (yearFilter === 'all' || item.academicYear === yearFilter) &&
        (semesterFilter === 'all' || item.semester === semesterFilter) &&
        (levelFilter === 'all' || item.level === Number(levelFilter))
      );
    });
  }, [allClasses, search, stateFilter, departmentFilter, programmeFilter, yearFilter, semesterFilter, levelFilter]);

  if (classes.isLoading || sessions.isLoading) {
    return <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map((item) => <div key={item} className="h-64 animate-pulse rounded-2xl bg-muted/70" />)}</div>;
  }

  if (classes.isError || sessions.isError) {
    return (
      <div className="surface p-6 text-sm text-muted-foreground" role="alert">
        Couldn’t load your class history.{' '}
        <button
          type="button"
          className="font-semibold text-primary underline"
          onClick={() => {
            void classes.refetch();
            void sessions.refetch();
          }}
        >
          Retry
        </button>
      </div>
    );
  }

  const archivedCount = allClasses.filter((item) => item.archived).length;
  const finalizedCount = allSessions.filter((item) => item.status === 'finalized').length;
  const studentCount = allClasses.reduce((total, item) => total + item.rosterCount, 0);

  return (
    <div className="space-y-5">
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Classes in history', value: allClasses.length, icon: BookOpen },
          { label: 'Archived classes', value: archivedCount, icon: Archive },
          { label: 'Student roster entries', value: studentCount, icon: Users },
          { label: 'Finalized sessions', value: finalizedCount, icon: CalendarDays },
        ].map(({ label, value, icon: Icon }) => (
          <div key={label} className="surface flex items-center justify-between px-4 py-4">
            <div>
              <div className="text-xs font-medium text-muted-foreground">{label}</div>
              <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
            </div>
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
              <Icon size={18} />
            </span>
          </div>
        ))}
      </section>

      <section className="surface space-y-3 p-3 sm:p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <label className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              className="field pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search class, course code, or semester"
              aria-label="Search class history"
              data-testid="input-search-history"
            />
          </label>
          <select className="field" value={stateFilter} onChange={(event) => setStateFilter(event.target.value as ClassStateFilter)} aria-label="Filter class state">
            <option value="all">Current & archived</option>
            <option value="current">Current classes</option>
            <option value="archived">Archived classes</option>
          </select>
          <select className="field" value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)} aria-label="Filter by department">
            <option value="all">All departments</option>
            {departments.map((department) => <option key={department} value={department}>{department}</option>)}
          </select>
          <select className="field" value={programmeFilter} onChange={(event) => setProgrammeFilter(event.target.value)} aria-label="Filter by programme">
            <option value="all">All programmes</option>
            {programmes.map((programme) => <option key={programme} value={programme}>{programme}</option>)}
          </select>
          <select className="field" value={yearFilter} onChange={(event) => setYearFilter(event.target.value)} aria-label="Filter by academic year">
            <option value="all">All academic years</option>
            {academicYears.map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
          <select className="field" value={semesterFilter} onChange={(event) => setSemesterFilter(event.target.value)} aria-label="Filter by semester">
            <option value="all">All semesters</option>
            {semesters.map((semester) => <option key={semester} value={semester}>{semester}</option>)}
          </select>
          <select className="field" value={levelFilter} onChange={(event) => setLevelFilter(event.target.value)} aria-label="Filter by level">
            <option value="all">All levels</option>
            {levels.map((level) => <option key={level} value={String(level)}>Level {level}</option>)}
          </select>
        </div>
        <div className="text-xs text-muted-foreground" data-testid="text-history-count">
          Showing {filteredClasses.length} of {allClasses.length} classes. Open a class to review its roster, identity checks, attendance sessions, and reports.
        </div>
      </section>

      {filteredClasses.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredClasses.map((item) => {
            const classSessions = allSessions.filter((session) => session.classId === item.id);
            return (
              <HistoryClassCard
                key={item.id}
                item={item}
                sessionCount={classSessions.length}
                finalizedCount={classSessions.filter((session) => session.status === 'finalized').length}
              />
            );
          })}
        </div>
      ) : (
        <div className="surface px-5 py-12 text-center">
          <Archive size={24} className="mx-auto text-primary" />
          <h2 className="mt-3 font-bold">{allClasses.length ? 'No matching classes' : 'No class history yet'}</h2>
          <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">
            {allClasses.length
              ? 'Adjust the search or filters to find another class.'
              : 'Classes you create will appear here with their semester details, student rosters, attendance sessions, and reports.'}
          </p>
        </div>
      )}
    </div>
  );
}
