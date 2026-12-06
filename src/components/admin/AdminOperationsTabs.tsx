import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, Check, Edit3, Eye, KeyRound, LockOpen, RefreshCw, ShieldAlert,
  Smartphone, Trash2, UserCheck, UserX, X, Camera, GitMerge,
} from 'lucide-react';
import { customFetch } from '@/api-client-react/custom-fetch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import type { DepartmentReferenceItem } from './AdminPortal';

type RequireReauthFn = (label: string, onVerified: (reauthToken: string) => void | Promise<void>) => void;

export function AdminLecturersTab({
  departments,
  requireReauth,
}: {
  departments: DepartmentReferenceItem[];
  requireReauth: RequireReauthFn;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [editingDeptsUserId, setEditingDeptsUserId] = useState<string | null>(null);
  const [selectedDepts, setSelectedDepts] = useState<string[]>([]);
  const [editingLecturerId, setEditingLecturerId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    staffId: '',
    email: '',
    phone: '',
    departments: [] as string[],
  });

  const lecturersQuery = useQuery({
    queryKey: ['admin-lecturers'],
    queryFn: () => customFetch<any[]>('/api/admin/lecturers'),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin-lecturers'] });
    qc.invalidateQueries({ queryKey: ['admin-overview'] });
    qc.invalidateQueries({ queryKey: ['admin-audit'] });
  };

  const updateStatusMutation = useMutation({
    mutationFn: ({
      userId,
      reviewStatus,
      reauthToken,
    }: {
      userId: string;
      reviewStatus: 'kept' | 'suspended' | 'removed';
      reauthToken?: string;
    }) =>
      customFetch(`/api/admin/lecturers/${userId}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(reauthToken ? { 'X-Admin-Reauth': reauthToken } : {}),
        },
        body: JSON.stringify({ reviewStatus }),
      }),
    onSuccess: () => {
      invalidate();
      toast({ title: 'Lecturer account status updated' });
    },
    onError: (err) => {
      toast({ title: 'Status update failed', description: err instanceof Error ? err.message : '', variant: 'destructive' });
    },
  });

  const resetSignInMutation = useMutation({
    mutationFn: ({ userId, reauthToken }: { userId: string; reauthToken: string }) =>
      customFetch(`/api/admin/lecturers/${userId}/reset-signin`, {
        method: 'POST',
        headers: { 'X-Admin-Reauth': reauthToken },
      }),
    onSuccess: () => {
      invalidate();
      toast({
        title: 'Lecturer sign-in reset',
        description: 'Active sessions were revoked. The lecturer must use Forgot Password to set a new password.',
      });
    },
    onError: (err) => {
      toast({
        title: 'Sign-in reset failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    },
  });

  const updateDeptsMutation = useMutation({
    mutationFn: ({ userId, depts }: { userId: string; depts: string[] }) =>
      customFetch(`/api/admin/lecturers/${userId}/departments`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ departments: depts }),
      }),
    onSuccess: () => {
      invalidate();
      setEditingDeptsUserId(null);
      toast({ title: 'Lecturer departments updated' });
    },
    onError: (err) => {
      toast({
        title: 'Department update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    },
  });

  const updateLecturerMutation = useMutation({
    mutationFn: ({
      userId,
      data,
    }: {
      userId: string;
      data: {
        fullName: string;
        staffId: string;
        email: string;
        phone: string;
        departments: string[];
      };
    }) =>
      customFetch(`/api/admin/lecturers/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      invalidate();
      setEditingLecturerId(null);
      toast({ title: 'Lecturer profile updated' });
    },
    onError: (err) => {
      toast({
        title: 'Profile update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    },
  });

  const deleteLecturerMutation = useMutation({
    mutationFn: ({ userId, reauthToken }: { userId: string; reauthToken: string }) =>
      customFetch(`/api/admin/lecturers/${userId}`, {
        method: 'DELETE',
        headers: { 'X-Admin-Reauth': reauthToken },
      }),
    onSuccess: () => {
      invalidate();
      toast({ title: 'Lecturer deleted permanently' });
    },
    onError: (err) => {
      toast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    },
  });

  const lecturers = lecturersQuery.data ?? [];
  const activeDepts = departments.filter((d) => d.active);

  return (
    <div className="space-y-6" data-testid="section-admin-lecturers">
      <div className="surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
          <div>
            <h2 className="font-serif text-lg font-bold">Lecturer Management &amp; Activity Totals</h2>
            <p className="text-xs text-muted-foreground">
              Accounts awaiting review appear first. Displays per-lecturer activity totals only (no student names).
            </p>
          </div>
          <button
            type="button"
            onClick={() => lecturersQuery.refetch()}
            disabled={lecturersQuery.isFetching}
            className="btn btn-outline !px-3 !py-1.5 !text-xs whitespace-nowrap shrink-0"
          >
            <RefreshCw size={13} className={lecturersQuery.isFetching ? 'animate-spin' : undefined} />
            {lecturersQuery.isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-muted/40 font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-5 py-3">Lecturer &amp; Contact</th>
                <th className="px-5 py-3">Departments</th>
                <th className="px-5 py-3">Activity Totals</th>
                <th className="px-5 py-3">Status &amp; Alerts</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {lecturersQuery.isLoading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-muted-foreground" role="status">
                    Loading lecturer accounts…
                  </td>
                </tr>
              ) : lecturersQuery.isError ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center" role="alert">
                    <p className="text-rose-700">
                      Could not load lecturer accounts: {lecturersQuery.error instanceof Error
                        ? lecturersQuery.error.message
                        : 'Please try again.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => lecturersQuery.refetch()}
                      className="btn btn-outline mt-3 !px-3 !py-1.5 !text-xs"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              ) : lecturers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-muted-foreground" role="status">
                    No lecturer accounts are available in your department scope.
                  </td>
                </tr>
              ) : lecturers.map((l) => {
                const statusLabel =
                  l.reviewStatus === 'not_yet_reviewed'
                    ? 'Not reviewed'
                    : l.reviewStatus === 'kept'
                      ? 'Active (Kept)'
                      : l.reviewStatus === 'suspended'
                        ? 'Suspended'
                        : 'Removed';
                const statusTone =
                  l.reviewStatus === 'not_yet_reviewed'
                    ? 'text-amber-700'
                    : l.reviewStatus === 'kept'
                      ? 'text-emerald-700'
                      : 'text-rose-700';

                return (
                  <tr key={l.userId} className="hover:bg-muted/20" data-testid={`row-lecturer-${l.userId}`}>
                    <td className="px-5 py-4 align-top">
                      <div className="font-bold text-foreground">{l.fullName}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                        {l.staffId} · {l.email}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">{l.phone}</div>
                    </td>
                    <td className="px-5 py-4 align-top">
                      {editingDeptsUserId === l.userId ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap gap-1.5 max-w-xs">
                            {activeDepts.map((d) => {
                              const checked = selectedDepts.includes(d.name);
                              return (
                                <label key={d.id} className="inline-flex items-center gap-1 text-[11px] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      setSelectedDepts((prev) =>
                                        prev.includes(d.name) ? prev.filter((x) => x !== d.name) : [...prev, d.name],
                                      )
                                    }
                                    className="accent-primary"
                                  />
                                  {d.name}
                                </label>
                              );
                            })}
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              className="btn btn-primary !px-2 !py-1 !text-[11px] whitespace-nowrap shrink-0"
                              disabled={updateDeptsMutation.isPending || selectedDepts.length === 0}
                              onClick={() => updateDeptsMutation.mutate({ userId: l.userId, depts: selectedDepts })}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline !px-2 !py-1 !text-[11px] whitespace-nowrap shrink-0"
                              onClick={() => setEditingDeptsUserId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <div>{l.departments.join(' · ')}</div>
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                            onClick={() => {
                              setEditingDeptsUserId(l.userId);
                              setSelectedDepts(l.departments);
                            }}
                          >
                            <Edit3 size={11} /> Edit departments
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-4 align-top font-mono text-[11px] tabular-nums space-y-0.5">
                      <div>
                        {l.classesCount} classes · {l.sessionsRunCount} sessions run
                      </div>
                      <div className={l.unfinalisedSessionsCount > 0 ? 'text-amber-700 font-semibold' : 'text-muted-foreground'}>
                        {l.unfinalisedSessionsCount} unfinalised
                      </div>
                      <div className="text-muted-foreground">
                        Last active: {new Date(l.lastActiveAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="px-5 py-4 align-top space-y-1.5">
                      <div className={`font-semibold ${statusTone}`}>{statusLabel}</div>
                      {(l.alerts ?? []).map((alert: string, idx: number) => (
                        <div key={idx} className="flex items-start gap-1.5 text-[11px] font-medium text-rose-700">
                          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                          <span>{alert}</span>
                        </div>
                      ))}
                    </td>
                    <td className="px-5 py-4 align-top text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {l.reviewStatus !== 'kept' && (
                          <button
                            type="button"
                            disabled={updateStatusMutation.isPending}
                            onClick={() => updateStatusMutation.mutate({ userId: l.userId, reviewStatus: 'kept' })}
                            className="btn btn-primary !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                            data-testid={`button-keep-lecturer-${l.userId}`}
                          >
                            <UserCheck size={12} /> {l.reviewStatus === 'suspended' ? 'Reactivate' : 'Keep'}
                          </button>
                        )}
                        {l.reviewStatus === 'kept' && (
                          <button
                            type="button"
                            disabled={updateStatusMutation.isPending}
                            onClick={() => updateStatusMutation.mutate({ userId: l.userId, reviewStatus: 'suspended' })}
                            className="btn btn-outline !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                          >
                            Suspend
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={updateLecturerMutation.isPending}
                          onClick={() => {
                            setEditingDeptsUserId(null);
                            setEditingLecturerId(l.userId);
                            setEditForm({
                              fullName: l.fullName,
                              staffId: l.staffId,
                              email: l.email,
                              phone: l.phone,
                              departments: l.departments ?? [],
                            });
                          }}
                          className="btn btn-outline !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                          data-testid={`button-edit-lecturer-${l.userId}`}
                        >
                          <Edit3 size={12} /> Edit
                        </button>
                        <button
                          type="button"
                          disabled={resetSignInMutation.isPending}
                          onClick={() =>
                            requireReauth(`Reset sign-in for lecturer ${l.fullName}`, (reauthToken) => {
                              resetSignInMutation.mutate({ userId: l.userId, reauthToken });
                            })
                          }
                          className="btn btn-outline !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                        >
                          <KeyRound size={12} /> Reset Sign-in
                        </button>
                        {l.reviewStatus !== 'removed' && (
                          <button
                            type="button"
                            disabled={updateStatusMutation.isPending}
                            onClick={() =>
                              requireReauth(`Remove lecturer ${l.fullName}`, (reauthToken) => {
                                updateStatusMutation.mutate({
                                  userId: l.userId,
                                  reviewStatus: 'removed',
                                  reauthToken,
                                });
                              })
                            }
                            className="btn btn-outline !px-2.5 !py-1 !text-xs text-rose-700 hover:bg-rose-50 whitespace-nowrap shrink-0"
                            data-testid={`button-remove-lecturer-${l.userId}`}
                          >
                            <UserX size={12} /> Remove
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={deleteLecturerMutation.isPending}
                          onClick={() =>
                            requireReauth(`Permanently delete lecturer ${l.fullName}`, (reauthToken) => {
                              deleteLecturerMutation.mutate({ userId: l.userId, reauthToken });
                            })
                          }
                          className="btn btn-outline !px-2.5 !py-1 !text-xs text-rose-700 hover:bg-rose-50 whitespace-nowrap shrink-0"
                          data-testid={`button-delete-lecturer-${l.userId}`}
                        >
                          <Trash2 size={12} /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={editingLecturerId !== null} onOpenChange={(open) => { if (!open) setEditingLecturerId(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit lecturer profile</DialogTitle>
            <DialogDescription>
              Update the lecturer&apos;s contact details and assigned departments.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!editingLecturerId || editForm.departments.length === 0) return;
              updateLecturerMutation.mutate({ userId: editingLecturerId, data: editForm });
            }}
          >
            <label className="block text-xs font-semibold">
              Full name
              <input
                className="field mt-1"
                value={editForm.fullName}
                onChange={(e) => setEditForm((prev) => ({ ...prev, fullName: e.target.value }))}
                required
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">
                Staff ID
                <input
                  className="field mt-1 font-mono"
                  value={editForm.staffId}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, staffId: e.target.value }))}
                  required
                />
              </label>
              <label className="block text-xs font-semibold">
                Phone
                <input
                  className="field mt-1 font-mono"
                  value={editForm.phone}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, phone: e.target.value }))}
                  required
                />
              </label>
            </div>
            <label className="block text-xs font-semibold">
              Email
              <input
                className="field mt-1 font-mono"
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm((prev) => ({ ...prev, email: e.target.value }))}
                required
              />
            </label>
            <div>
              <div className="text-xs font-semibold mb-1.5">Departments</div>
              <div className="flex flex-wrap gap-2 rounded-lg border p-2.5">
                {activeDepts.map((d) => {
                  const checked = editForm.departments.includes(d.name);
                  return (
                    <label key={d.id} className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setEditForm((prev) => ({
                            ...prev,
                            departments: prev.departments.includes(d.name)
                              ? prev.departments.filter((x) => x !== d.name)
                              : [...prev.departments, d.name],
                          }))
                        }
                        className="accent-primary"
                      />
                      {d.name}
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setEditingLecturerId(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={updateLecturerMutation.isPending || editForm.departments.length === 0}
              >
                {updateLecturerMutation.isPending ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

    </div>
  );
}

export function AdminDisputesTab({ requireReauth }: { requireReauth: RequireReauthFn }) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [casePhotos, setCasePhotos] = useState<{
    disputeId: string;
    registrationPhotoKey: string;
    checkinPhotoKey: string;
    photoViewsCount: number;
  } | null>(null);
  const [resolution, setResolution] = useState<'keep' | 'reset' | 'reassign'>('keep');
  const [reassignedIndex, setReassignedIndex] = useState('');
  const [reason, setReason] = useState('');
  const [unlockOnResolve, setUnlockOnResolve] = useState(true);

  const disputesQuery = useQuery({
    queryKey: ['admin-disputes'],
    queryFn: () =>
      customFetch<{ disputes: any[]; recaptures: any[]; devices: any[] }>('/api/admin/disputes'),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin-disputes'] });
    qc.invalidateQueries({ queryKey: ['admin-overview'] });
    qc.invalidateQueries({ queryKey: ['admin-audit'] });
    qc.invalidateQueries({ queryKey: ['admin-approvals'] });
    qc.invalidateQueries({ queryKey: ['admin-security-status'] });
  };

  const inspectPhotosMutation = useMutation({
    mutationFn: (disputeId: string) =>
      customFetch<{
        disputeId: string;
        registrationPhotoKey: string;
        checkinPhotoKey: string;
        photoViewsCount: number;
      }>(`/api/admin/disputes/${disputeId}/view-photos`, { method: 'POST' }),
    onSuccess: (data) => {
      setActiveCaseId(data.disputeId);
      setCasePhotos(data);
      invalidate();
      toast({
        title: 'Case photos unlocked & view logged',
        description: `Audit entry #${data.photoViewsCount} recorded.`,
      });
    },
    onError: (err) => {
      toast({
        title: 'Could not open case photos',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    },
  });

  const resolveDisputeMutation = useMutation({
    mutationFn: ({
      disputeId,
      reauthToken,
    }: {
      disputeId: string;
      reauthToken: string;
    }) =>
      customFetch<any>(`/api/admin/disputes/${disputeId}/resolve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Reauth': reauthToken,
        },
        body: JSON.stringify({
          resolution,
          ...(resolution === 'reassign' ? { reassignedIndex } : {}),
          reason,
          unlockAccount: unlockOnResolve,
        }),
      }),
    onSuccess: (res) => {
      invalidate();
      setActiveCaseId(null);
      setCasePhotos(null);
      setReason('');
      setReassignedIndex('');
      if (res.pendingTwoPersonApproval) {
        toast({
          title: 'Two-person approval required',
          description: 'Index reassignment queued for second administrator approval in Security & Audit.',
        });
      } else if (resolution === 'reset') {
        toast({
          title: 'Identity verification reset',
          description: 'The student must submit a photo re-capture request before their identity can be confirmed again.',
        });
      } else {
        toast({ title: 'Identity dispute resolved' });
      }
    },
    onError: (err) => {
      toast({ title: 'Resolution failed', description: err instanceof Error ? err.message : '', variant: 'destructive' });
    },
  });

  const unlockStudentMutation = useMutation({
    mutationFn: (disputeId: string) =>
      customFetch(`/api/admin/disputes/${disputeId}/unlock-student`, { method: 'POST' }),
    onSuccess: () => {
      invalidate();
      toast({ title: 'Student account unlocked' });
    },
    onError: (err) => {
      toast({
        title: 'Could not unlock student account',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    },
  });

  const recaptureMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      customFetch(`/api/admin/recaptures/${id}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      }),
    onSuccess: () => {
      invalidate();
      toast({ title: 'Photo re-capture request updated' });
    },
    onError: (err) => {
      toast({
        title: 'Photo re-capture decision failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    },
  });

  const deviceMutation = useMutation({
    mutationFn: ({
      id,
      decision,
      unlockAccount,
    }: {
      id: string;
      decision: 'approved' | 'denied' | 'revoked';
      unlockAccount?: boolean;
    }) =>
      customFetch(`/api/admin/devices/${id}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, unlockAccount: Boolean(unlockAccount) }),
      }),
    onSuccess: () => {
      invalidate();
      toast({ title: 'Device request updated' });
    },
    onError: (err) => {
      toast({
        title: 'Device request update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    },
  });

  const disputes = disputesQuery.data?.disputes ?? [];
  const recaptures = disputesQuery.data?.recaptures ?? [];
  const devices = disputesQuery.data?.devices ?? [];
  const activeCase = disputes.find((d) => d.id === activeCaseId);

  return (
    <div className="space-y-6" data-testid="section-admin-disputes">
      {/* Identity Disputes Queue */}
      <div className="surface overflow-hidden">
        <div className="border-b px-6 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="eyebrow">Privacy-Scoped Resolution</div>
              <h2 className="mt-1 font-serif text-lg font-bold">Identity Disputes &amp; Ownership Claims</h2>
              <p className="text-xs text-muted-foreground">
                Student photos remain hidden until you open a specific case, and every inspection is permanently audit-logged. Account unlocks operate directly from each case (no global student search).
              </p>
            </div>
            <button
              type="button"
              onClick={() => disputesQuery.refetch()}
              disabled={disputesQuery.isFetching}
              className="btn btn-outline !px-3 !py-1.5 !text-xs whitespace-nowrap shrink-0"
            >
              <RefreshCw size={13} className={disputesQuery.isFetching ? 'animate-spin' : undefined} />
              {disputesQuery.isFetching ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </div>

        <div className="divide-y">
          {disputesQuery.isLoading ? (
            <div className="px-6 py-8 text-center text-xs text-muted-foreground" role="status">
              Loading identity dispute cases…
            </div>
          ) : disputesQuery.isError ? (
            <div className="px-6 py-8 text-center text-xs" role="alert">
              <p className="text-rose-700">
                Could not load identity dispute cases: {disputesQuery.error instanceof Error
                  ? disputesQuery.error.message
                  : 'Please try again.'}
              </p>
              <button
                type="button"
                onClick={() => disputesQuery.refetch()}
                className="btn btn-outline mt-3 !px-3 !py-1.5 !text-xs"
              >
                Retry
              </button>
            </div>
          ) : disputes.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-muted-foreground" role="status">
              No identity disputes or ownership claims are currently in your queue.
            </div>
          ) : disputes.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 text-xs">
              <div className="space-y-1 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2 font-semibold">
                  <span className="font-mono text-primary">
                    {d.caseType === 'student_claim' ? 'Index Claim' : 'Lecturer Dispute'}
                  </span>
                  <span className="text-muted-foreground">·</span>
                  <span>
                    {d.studentName} ({d.studentIndex})
                  </span>
                  <span className="text-muted-foreground">·</span>
                  <span className="font-mono">{d.courseCode}</span>
                  <span className="text-muted-foreground">·</span>
                  <span className={d.status === 'open' ? 'text-amber-700' : 'text-emerald-700'}>
                    {d.status === 'open' ? 'Open Case' : `Resolved (${d.resolution})`}
                  </span>
                  {d.accountLocked && (
                    <span className="text-rose-700">· Account Locked</span>
                  )}
                </div>
                <p className="text-muted-foreground">{d.claimReason}</p>
                <div className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  Photo views logged: {d.photoViewsCount} · Opened {new Date(d.createdAt).toLocaleDateString()}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {d.status === 'open' && (
                  <button
                    type="button"
                    disabled={inspectPhotosMutation.isPending}
                    onClick={() => inspectPhotosMutation.mutate(d.id)}
                    className="btn btn-primary !px-3 !py-1.5 !text-xs whitespace-nowrap shrink-0"
                    data-testid={`button-inspect-dispute-${d.id}`}
                  >
                    <Eye size={13} /> Inspect Photos &amp; Resolve
                  </button>
                )}
                {d.accountLocked && (
                  <button
                    type="button"
                    disabled={unlockStudentMutation.isPending}
                    onClick={() => unlockStudentMutation.mutate(d.id)}
                    className="btn btn-outline !px-3 !py-1.5 !text-xs whitespace-nowrap shrink-0"
                    data-testid={`button-unlock-dispute-${d.id}`}
                  >
                    <LockOpen size={13} /> Unlock Account
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Photo Re-capture Requests & New-Phone Device Queue */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="surface overflow-hidden">
          <div className="border-b px-5 py-4">
            <h3 className="flex items-center gap-2 font-serif text-base font-bold">
              <Camera size={16} className="text-primary" /> Photo Re-capture Requests
            </h3>
          </div>
          <div className="divide-y">
            {disputesQuery.isLoading ? (
              <div className="px-5 py-6 text-center text-xs text-muted-foreground" role="status">
                Loading photo re-capture requests…
              </div>
            ) : disputesQuery.isError ? (
              <div className="px-5 py-6 text-center text-xs text-rose-700" role="alert">
                Could not load requests. Use Refresh above to retry.
              </div>
            ) : recaptures.length === 0 ? (
              <div className="px-5 py-6 text-center text-xs text-muted-foreground" role="status">
                No photo re-capture requests are currently in your queue.
              </div>
            ) : recaptures.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 px-5 py-4 text-xs">
                <div className="space-y-1">
                  <div className="font-semibold">
                    Index <span className="font-mono">{r.studentIndex}</span> · {r.courseCode}
                  </div>
                  <p className="text-muted-foreground">{r.reason}</p>
                </div>
                {r.status === 'pending' ? (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={recaptureMutation.isPending}
                      onClick={() => recaptureMutation.mutate({ id: r.id, decision: 'approved' })}
                      className="btn btn-primary !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={recaptureMutation.isPending}
                      onClick={() => recaptureMutation.mutate({ id: r.id, decision: 'rejected' })}
                      className="btn btn-outline !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                    >
                      Reject
                    </button>
                  </div>
                ) : (
                  <span className={r.status === 'approved' ? 'font-semibold text-emerald-700' : 'font-semibold text-rose-700'}>
                    {r.status}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="surface overflow-hidden">
          <div className="border-b px-5 py-4">
            <h3 className="flex items-center gap-2 font-serif text-base font-bold">
              <Smartphone size={16} className="text-primary" /> New-Phone Requests &amp; Device Revocation
            </h3>
          </div>
          <div className="divide-y">
            {disputesQuery.isLoading ? (
              <div className="px-5 py-6 text-center text-xs text-muted-foreground" role="status">
                Loading device requests…
              </div>
            ) : disputesQuery.isError ? (
              <div className="px-5 py-6 text-center text-xs text-rose-700" role="alert">
                Could not load requests. Use Refresh above to retry.
              </div>
            ) : devices.length === 0 ? (
              <div className="px-5 py-6 text-center text-xs text-muted-foreground" role="status">
                No new-phone requests or active device actions are in your queue.
              </div>
            ) : devices.map((dev) => (
              <div key={dev.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs">
                <div className="space-y-1 max-w-sm">
                  <div className="font-semibold">
                    Index <span className="font-mono">{dev.studentIndex}</span> ·{' '}
                    <span className={dev.status === 'approved' ? 'text-emerald-700' : dev.status === 'pending' ? 'text-amber-700' : 'text-rose-700'}>
                      {dev.status}
                    </span>
                  </div>
                  <div className="text-muted-foreground">
                    Old: {dev.currentDevice} → New: <span className="text-foreground font-medium">{dev.newDevice}</span>
                  </div>
                  <p className="text-muted-foreground">{dev.reason}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {dev.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        disabled={deviceMutation.isPending}
                        onClick={() => deviceMutation.mutate({ id: dev.id, decision: 'approved', unlockAccount: true })}
                        className="btn btn-primary !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={deviceMutation.isPending}
                        onClick={() => deviceMutation.mutate({ id: dev.id, decision: 'denied' })}
                        className="btn btn-outline !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                      >
                        Deny
                      </button>
                    </>
                  )}
                  {dev.status !== 'revoked' && (
                    <button
                      type="button"
                      disabled={deviceMutation.isPending}
                      onClick={() => deviceMutation.mutate({ id: dev.id, decision: 'revoked' })}
                      className="btn btn-outline !px-2.5 !py-1 !text-xs text-rose-700 whitespace-nowrap shrink-0"
                    >
                      Revoke Device
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Case Photo Inspection & Resolution Modal */}
      {activeCase && casePhotos && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setActiveCaseId(null);
              setCasePhotos(null);
            }
          }}
        >
          <section className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border bg-card p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <div className="eyebrow">Audit-Logged Case Inspection · View #{casePhotos.photoViewsCount}</div>
                <h3 className="mt-1 font-serif text-lg font-bold">
                  {activeCase.studentName} ({activeCase.studentIndex}) · {activeCase.courseCode}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveCaseId(null);
                  setCasePhotos(null);
                }}
                className="rounded p-1.5 hover:bg-muted cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-muted-foreground">Registration Reference Portrait</div>
                <div className="overflow-hidden rounded-xl border bg-muted aspect-[4/3]">
                  <div className="grid h-full place-items-center text-sm text-muted-foreground">
                    No photo stored
                  </div>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-muted-foreground">Flagged Session Check-in Capture</div>
                <div className="overflow-hidden rounded-xl border bg-muted aspect-[4/3]">
                  <div className="grid h-full place-items-center text-sm text-muted-foreground">
                    No photo stored
                  </div>
                </div>
              </div>
            </div>

            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                if (!reason.trim()) return;
                requireReauth(
                  `Resolve dispute ${activeCase.studentIndex} (${resolution})`,
                  (reauthToken) => {
                    resolveDisputeMutation.mutate({ disputeId: activeCase.id, reauthToken });
                  },
                );
              }}
              className="space-y-4 border-t pt-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold">
                  In-person resolution decision
                  <select
                    className="field mt-1.5"
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value as typeof resolution)}
                    data-testid="select-dispute-resolution"
                  >
                    <option value="keep">Keep existing identity (Confirm)</option>
                    <option value="reset">Reset verification to unconfirmed</option>
                    <option value="reassign">Reassign index number (Two-person approval)</option>
                  </select>
                </label>

                {resolution === 'reset' && (
                  <p className="text-[11px] text-muted-foreground sm:col-span-2">
                    The student will need to submit a separate photo re-capture request before identity can be confirmed again.
                  </p>
                )}

                {resolution === 'reassign' && (
                  <label className="block text-xs font-semibold">
                    Target index number
                    <input
                      className="field mt-1.5 font-mono uppercase"
                      placeholder="e.g. 5231099"
                      value={reassignedIndex}
                      onChange={(e) => setReassignedIndex(e.target.value.toUpperCase())}
                      required
                      data-testid="input-reassign-index"
                    />
                  </label>
                )}
              </div>

              <label className="block text-xs font-semibold">
                Mandatory audit reason (verified with student ID)
                <input
                  className="field mt-1.5"
                  placeholder="e.g. Verified student physical ID card in Academic Registry"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                  data-testid="input-dispute-reason"
                />
              </label>

              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={unlockOnResolve}
                  onChange={(e) => setUnlockOnResolve(e.target.checked)}
                  className="accent-primary"
                />
                Unlock student account when this decision completes
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="btn btn-outline whitespace-nowrap shrink-0"
                  onClick={() => {
                    setActiveCaseId(null);
                    setCasePhotos(null);
                  }}
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="btn btn-primary whitespace-nowrap shrink-0"
                  data-testid="button-submit-dispute-resolution"
                >
                  <Check size={14} /> {resolution === 'reassign' ? 'Submit for 2-Person Approval' : 'Resolve Case'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

type IntegritySessionAnomaly = {
  sessionId: string;
  courseCode: string;
  department: string;
  lecturerName: string;
  startsAt: string;
  mockLocationCount: number;
  faceMismatchCount: number;
  sharedDeviceCount: number;
  manualOverridesCount: number;
};

type IntegrityLecturerSummary = {
  userId: string;
  fullName: string;
  staffId: string;
  totalMarks: number;
  manualOverrides: number;
  reviewOverrides: number;
  overrideRatePct: number;
};

type IntegrityReopenEvent = {
  id: string;
  courseCode: string;
  lecturerName: string;
  reason: string;
  reopenedAt: string;
};

type IntegrityResponse = {
  sessionAnomalies: IntegritySessionAnomaly[];
  overrideByLecturer: IntegrityLecturerSummary[];
  reopenLog: IntegrityReopenEvent[];
};

type MergeCoursesResponse = {
  sessionsMigrated: number;
  rosterRowsMoved: number;
  classesArchived: number;
  message: string;
};

export function AdminIntegrityTab({ requireReauth }: { requireReauth: RequireReauthFn }) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [mergeSource, setMergeSource] = useState('');
  const [mergeTarget, setMergeTarget] = useState('');
  const [mergeResult, setMergeResult] = useState<{
    sessionsMigrated: number;
    rosterRowsMoved: number;
    classesArchived: number;
    message: string;
  } | null>(null);

  const integrityQuery = useQuery({
    queryKey: ['admin-integrity'],
    queryFn: () => customFetch<IntegrityResponse>('/api/admin/integrity'),
  });

  const mergeCourseMutation = useMutation({
    mutationFn: (body: { sourceCourseCode: string; targetCourseCode: string; reauthToken: string }) =>
      customFetch<MergeCoursesResponse>('/api/admin/courses/merge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Reauth': body.reauthToken,
        },
        body: JSON.stringify({
          sourceCourseCode: body.sourceCourseCode,
          targetCourseCode: body.targetCourseCode,
        }),
      }),
    onSuccess: (data) => {
      setMergeResult(data);
      setMergeSource('');
      setMergeTarget('');
      qc.invalidateQueries({ queryKey: ['admin-integrity'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      qc.invalidateQueries({ queryKey: ['admin-audit'] });
      toast({ title: 'Course codes merged', description: data.message });
    },
    onError: (err) => {
      toast({
        title: 'Merge failed',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    },
  });

  const anomalies = integrityQuery.data?.sessionAnomalies ?? [];
  const overrides = integrityQuery.data?.overrideByLecturer ?? [];
  const reopenLog = integrityQuery.data?.reopenLog ?? [];
  const hasIntegrityData = Boolean(integrityQuery.data);
  const retryButton = (
    <button
      type="button"
      onClick={() => void integrityQuery.refetch()}
      className="btn btn-outline mt-3 !px-3 !py-1.5 !text-xs"
    >
      Retry
    </button>
  );

  return (
    <div className="space-y-6" data-testid="section-admin-integrity">
      {integrityQuery.isError && hasIntegrityData && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900" role="status">
          The latest integrity refresh failed. Showing the most recently loaded data.
          {retryButton}
        </div>
      )}
      <div className="surface overflow-hidden">
        <div className="border-b px-6 py-4">
          <div className="eyebrow">Session-Level Integrity Signals</div>
          <h2 className="mt-1 font-serif text-lg font-bold">Anomaly Summaries by Session &amp; Lecturer</h2>
          <p className="text-xs text-muted-foreground">
            Aggregated by session and lecturer only — zero individual student names or profiles are exposed.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-muted/40 font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-5 py-3">Course &amp; Department</th>
                <th className="px-5 py-3">Lecturer</th>
                <th className="px-5 py-3">Session Date</th>
                <th className="px-5 py-3">Mock / Geo Outside</th>
                <th className="px-5 py-3">Face Mismatches</th>
                <th className="px-5 py-3">Shared Devices</th>
                <th className="px-5 py-3">Manual Overrides</th>
              </tr>
            </thead>
            <tbody className="divide-y font-mono tabular-nums">
              {integrityQuery.isLoading && !hasIntegrityData ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-muted-foreground" role="status">
                    Loading integrity summaries…
                  </td>
                </tr>
              ) : integrityQuery.isError && !hasIntegrityData ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-destructive" role="alert">
                    Could not load integrity summaries.
                    <div>{retryButton}</div>
                  </td>
                </tr>
              ) : anomalies.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-muted-foreground">
                    No attendance sessions are available for integrity review yet.
                  </td>
                </tr>
              ) : anomalies.map((row) => (
                <tr key={row.sessionId} className="hover:bg-muted/20">
                  <td className="px-5 py-3.5 font-sans">
                    <strong className="font-bold">{row.courseCode}</strong>
                    <div className="text-[11px] text-muted-foreground">{row.department}</div>
                  </td>
                  <td className="px-5 py-3.5 font-sans">{row.lecturerName}</td>
                  <td className="px-5 py-3.5 text-muted-foreground">{new Date(row.startsAt).toLocaleDateString()}</td>
                  <td className={`px-5 py-3.5 ${row.mockLocationCount > 0 ? 'font-bold text-amber-700' : 'text-muted-foreground'}`}>
                    {row.mockLocationCount}
                  </td>
                  <td className={`px-5 py-3.5 ${row.faceMismatchCount > 0 ? 'font-bold text-rose-700' : 'text-muted-foreground'}`}>
                    {row.faceMismatchCount}
                  </td>
                  <td className="px-5 py-3.5 text-muted-foreground">{row.sharedDeviceCount}</td>
                  <td className="px-5 py-3.5">{row.manualOverridesCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="surface overflow-hidden">
          <div className="border-b px-5 py-4">
            <h3 className="font-serif text-base font-bold">Override Statistics per Lecturer</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted/40 font-semibold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-5 py-3">Lecturer</th>
                  <th className="px-5 py-3">Manual</th>
                  <th className="px-5 py-3">Reviewed</th>
                  <th className="px-5 py-3">Override %</th>
                </tr>
              </thead>
              <tbody className="divide-y tabular-nums">
                {integrityQuery.isLoading && !hasIntegrityData ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-8 text-center text-muted-foreground" role="status">
                      Loading lecturer statistics…
                    </td>
                  </tr>
                ) : integrityQuery.isError && !hasIntegrityData ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-8 text-center text-destructive" role="alert">
                      Could not load lecturer statistics.
                      <div>{retryButton}</div>
                    </td>
                  </tr>
                ) : overrides.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-8 text-center text-muted-foreground">
                      No lecturer attendance records are available yet.
                    </td>
                  </tr>
                ) : overrides.map((o) => (
                  <tr key={o.userId}>
                    <td className="px-5 py-3">
                      <div className="font-semibold">{o.fullName}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">{o.staffId}</div>
                    </td>
                    <td className="px-5 py-3 font-mono">{o.manualOverrides}</td>
                    <td className="px-5 py-3 font-mono">{o.reviewOverrides}</td>
                    <td className={`px-5 py-3 font-mono font-bold ${o.overrideRatePct >= 20 ? 'text-amber-700' : 'text-foreground'}`}>
                      {o.overrideRatePct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="surface overflow-hidden">
          <div className="border-b px-5 py-4">
            <h3 className="flex items-center gap-2 font-serif text-base font-bold">
              <ShieldAlert size={16} className="text-amber-700" /> Finalised Session Reopen Log
            </h3>
          </div>
          <div className="divide-y">
            {integrityQuery.isLoading && !hasIntegrityData ? (
              <div className="p-6 text-xs text-muted-foreground" role="status">
                Loading reopened-session history…
              </div>
            ) : integrityQuery.isError && !hasIntegrityData ? (
              <div className="p-6 text-xs text-destructive" role="alert">
                Could not load reopened-session history.
                <div>{retryButton}</div>
              </div>
            ) : reopenLog.length === 0 ? (
              <div className="p-6 text-xs text-muted-foreground">No finalised sessions have been reopened.</div>
            ) : (
              reopenLog.map((r) => (
                <div key={r.id} className="px-5 py-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      {r.courseCode} · {r.lecturerName}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                      {new Date(r.reopenedAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-muted-foreground">Reason: “{r.reason}”</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="surface overflow-hidden" data-testid="section-merge-courses">
        <div className="border-b px-6 py-4">
          <div className="flex items-center gap-2">
            <GitMerge size={16} className="text-amber-700" />
            <h2 className="font-serif text-lg font-bold">Merge Duplicate Course Codes (I5)</h2>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Use for a duplicate code in the same lecturer, department, programme, level, semester, and academic year.
            The target code must identify one active class. Sessions and unique roster entries move to the target;
            the source class is archived.
          </p>
        </div>
        <div className="p-6 space-y-4">
          {mergeResult && (
            <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs">
              <Check size={15} className="mt-0.5 shrink-0 text-emerald-700" />
              <div>
                <p className="font-semibold text-emerald-800">{mergeResult.message}</p>
                <p className="mt-1 text-emerald-700">
                  {mergeResult.classesArchived} class(es) archived · {mergeResult.sessionsMigrated} sessions migrated ·{' '}
                  {mergeResult.rosterRowsMoved} roster rows moved
                </p>
              </div>
              <button type="button" onClick={() => setMergeResult(null)} className="ml-auto text-emerald-500 hover:text-emerald-700">
                <X size={14} />
              </button>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr_auto]">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Source (duplicate to remove)
              </label>
              <input
                type="text"
                placeholder="e.g. CS305"
                value={mergeSource}
                onChange={(e) => setMergeSource(e.target.value.toUpperCase())}
                className="input w-full font-mono uppercase"
                data-testid="input-merge-source"
              />
            </div>
            <div className="flex items-end pb-0.5">
              <span className="text-muted-foreground">→</span>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Target (keep this code)
              </label>
              <input
                type="text"
                placeholder="e.g. CS 305"
                value={mergeTarget}
                onChange={(e) => setMergeTarget(e.target.value.toUpperCase())}
                className="input w-full font-mono uppercase"
                data-testid="input-merge-target"
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                disabled={!mergeSource.trim() || !mergeTarget.trim() || mergeCourseMutation.isPending}
                onClick={() => requireReauth(
                  `Merge ${mergeSource.trim()} into ${mergeTarget.trim()} and move its sessions and roster`,
                  (reauthToken) => mergeCourseMutation.mutate({
                    sourceCourseCode: mergeSource.trim(),
                    targetCourseCode: mergeTarget.trim(),
                    reauthToken,
                  }),
                )}
                className="btn btn-primary whitespace-nowrap !px-5"
                data-testid="btn-merge-courses"
              >
                {mergeCourseMutation.isPending ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <GitMerge size={14} />
                )}
                Merge Courses
              </button>
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Create a backup in Security &amp; Audit before using this action. It also requires administrator
            re-authentication; ambiguous matches and matches across departments or terms are rejected.
          </p>
        </div>
      </div>
    </div>
  );
}
