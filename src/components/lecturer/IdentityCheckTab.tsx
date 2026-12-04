import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useClassIdentity, useStudentPortrait } from '@/lib/lecturerApi';

export function IdentityCheckTab({ classId }: { classId: string; readOnly?: boolean }) {
  const identity = useClassIdentity(classId, true);
  const [search, setSearch] = useState('');
  const rows = identity.data?.rows ?? [];
  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((row) =>
      `${row.fullName} ${row.indexNumber}`.toLowerCase().includes(query),
    );
  }, [rows, search]);

  if (identity.isLoading) {
    return (
      <div className="surface max-w-xl divide-y overflow-hidden px-4">
        {[1, 2, 3].map((key) => (
          <div key={key} className="h-16 animate-pulse bg-muted/50" />
        ))}
      </div>
    );
  }

  if (identity.isError || !identity.data) {
    return (
      <div className="surface p-6 text-sm text-muted-foreground">
        Could not load the class roster.{' '}
        <button className="cursor-pointer text-primary underline" onClick={() => identity.refetch()}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="surface flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:p-4">
        <label className="relative min-w-0 flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            className="field pl-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name or index number"
            aria-label="Search class roster"
            data-testid="input-search-identity"
          />
        </label>
      </div>

      {filteredRows.length === 0 ? (
        <div className="surface px-5 py-10 text-center text-sm text-muted-foreground">
          {rows.length === 0
            ? 'There are no students on this class roster yet.'
            : 'No students match your search.'}
        </div>
      ) : (
        <div className="surface w-full max-w-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] table-fixed">
              <thead>
                <tr className="table-head border-b text-left">
                  <th className="w-[36%] px-5 py-3">Student</th>
                  <th className="w-[34%] px-3 py-3">Index number</th>
                  <th className="w-[30%] px-3 py-3">Face profile</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredRows.map((student) => {
                  return (
                    <tr
                      key={student.id}
                      className="text-sm"
                      data-testid={`identity-row-${student.indexNumber}`}
                    >
                      <td className="px-5 py-3.5 font-semibold">{student.fullName}</td>
                      <td className="px-3 py-3.5 font-mono text-xs">{student.indexNumber}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-col items-start gap-1.5">
                          {student.faceEnrolled && (
                            <StudentPortrait
                              classId={classId}
                              indexNumber={student.indexNumber}
                              fullName={student.fullName}
                            />
                          )}
                          <span className="text-xs text-muted-foreground">
                            {student.faceEnrolled ? 'Enrolled' : 'Pending'}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function StudentPortrait({
  classId,
  indexNumber,
  fullName,
}: {
  classId: string;
  indexNumber: string;
  fullName: string;
}) {
  const portrait = useStudentPortrait(classId, indexNumber, true);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  useEffect(() => {
    if (!portrait.data) {
      setImageUrl(null);
      return undefined;
    }

    const objectUrl = URL.createObjectURL(portrait.data);
    setImageUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [portrait.data]);

  const message = portrait.isLoading ? 'Loading image' : 'Image unavailable';

  return imageUrl ? (
    <>
      <button
        type="button"
        className="block h-14 w-14 cursor-zoom-in overflow-hidden rounded-lg bg-[#e9e5dc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-label={`View full-size biometric image of ${fullName}`}
        onClick={() => setIsPreviewOpen(true)}
      >
        <img
          src={imageUrl}
          alt={`Biometric photo of ${fullName}`}
          className="h-full w-full object-cover object-top"
        />
      </button>
      <Dialog open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
        <DialogContent className="max-w-4xl border-0 bg-transparent p-2 shadow-none">
          <DialogTitle className="sr-only">Full-size photo of {fullName}</DialogTitle>
          <img
            src={imageUrl}
            alt={`Full-size biometric photo of ${fullName}`}
            className="max-h-[85vh] w-full rounded-lg object-contain"
          />
        </DialogContent>
      </Dialog>
    </>
  ) : portrait.isError ? (
    <button
      type="button"
      className="text-left text-xs text-primary underline"
      onClick={() => portrait.refetch()}
      aria-label="Image unavailable. Retry loading image."
    >
      Image unavailable · Retry
    </button>
  ) : (
    <span className="text-xs text-muted-foreground">{message}</span>
  );
}
