import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { jsPDF } from 'jspdf';
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  Bell, Check, CheckCircle2, Database, Download, FileText, History, Lock, Megaphone, RefreshCw,
  Save, Search, ShieldCheck, Users, X,
} from 'lucide-react';
import { customFetch } from '@/api-client-react/custom-fetch';
import { downloadApiFile } from '@/lib/lecturerApi';
import { useToast } from '@/hooks/use-toast';

type RequireReauthFn = (label: string, onVerified: (reauthToken: string) => void | Promise<void>) => void;

type AggregateDepartmentRow = {
  department: string;
  classesCount: number;
  sessionsHeld: number;
  avgAttendancePct: number;
  adoptionPct: number;
  disputesOpen: number;
  disputesResolved: number;
};

type AggregateReportData = {
  generatedAt: string;
  overallAvgAttendancePct: number;
  totalSessionsHeld: number;
  totalOpenDisputes: number;
  totalResolvedDisputes: number;
  byDepartment: AggregateDepartmentRow[];
};

export function AdminReportsTab({ requireReauth }: { requireReauth: RequireReauthFn }) {
  const { toast } = useToast();
  const reportsQuery = useQuery({
    queryKey: ['admin-reports'],
    queryFn: () => customFetch<AggregateReportData>('/api/admin/reports'),
  });

  const data = reportsQuery.data;
  const rows = data?.byDepartment ?? [];

  const exportAggregatePdf = () => {
    if (!data) return;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    doc.setFontSize(16);
    doc.text('Institutional Aggregate Attendance Report', 40, 50);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date(data.generatedAt).toLocaleString()} · Aggregate totals only (No Student PII)`, 40, 70);
    const summaryLines = doc.splitTextToSize(
      `Institution Average: ${data.overallAvgAttendancePct}% | Sessions Held: ${data.totalSessionsHeld} | Open / Resolved Disputes: ${data.totalOpenDisputes} / ${data.totalResolvedDisputes}`,
      doc.internal.pageSize.getWidth() - 80,
    );
    doc.text(summaryLines, 40, 90);

    const drawTableHeader = (y: number) => {
      doc.setFont('helvetica', 'bold');
      doc.text('Department', 40, y);
      doc.text('Classes', 220, y);
      doc.text('Sessions Held', 280, y);
      doc.text('Avg %', 370, y);
      doc.text('Adoption %', 420, y);
      doc.text('Disputes (O/R)', 490, y);
      doc.setFont('helvetica', 'normal');
    };
    let y = 110 + summaryLines.length * 12;
    drawTableHeader(y);
    y += 18;

    for (const d of rows) {
      if (y > doc.internal.pageSize.getHeight() - 40) {
        doc.addPage();
        y = 40;
        drawTableHeader(y);
        y += 18;
      }
      doc.text(String(d.department).slice(0, 26), 40, y);
      doc.text(String(d.classesCount), 220, y);
      doc.text(String(d.sessionsHeld), 280, y);
      doc.text(`${d.avgAttendancePct}%`, 370, y);
      doc.text(`${d.adoptionPct}%`, 420, y);
      doc.text(`${d.disputesOpen} / ${d.disputesResolved}`, 490, y);
      y += 20;
    }

    doc.save('institutional-aggregate-report.pdf');
    toast({ title: 'Aggregate PDF exported', description: 'Aggregate totals only; no student details are included.' });
  };

  const retryButton = (
    <button
      type="button"
      onClick={() => void reportsQuery.refetch()}
      className="btn btn-outline ml-2 !px-3 !py-1.5 !text-xs"
    >
      Retry
    </button>
  );

  return (
    <div className="space-y-6" data-testid="section-admin-reports">
      {reportsQuery.isLoading && !data && (
        <div className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground" role="status">
          Loading aggregate attendance reports…
        </div>
      )}
      {reportsQuery.isError && !data && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive" role="alert">
          Could not load aggregate reports. {retryButton}
        </div>
      )}
      {reportsQuery.isError && data && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
          The latest refresh failed. Showing the most recently loaded report. {retryButton}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
        <div className="surface p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Overall Attendance</div>
          <div className="mt-2 font-serif text-3xl font-extrabold">{data ? `${data.overallAvgAttendancePct}%` : '—'}</div>
        </div>
        <div className="surface p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Sessions Held</div>
          <div className="mt-2 font-serif text-3xl font-extrabold">{data?.totalSessionsHeld ?? '—'}</div>
        </div>
        <div className="surface p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Open Disputes</div>
          <div className="mt-2 font-serif text-3xl font-extrabold text-amber-700">{data?.totalOpenDisputes ?? '—'}</div>
        </div>
        <div className="surface p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Resolved Disputes</div>
          <div className="mt-2 font-serif text-3xl font-extrabold text-emerald-700">{data?.totalResolvedDisputes ?? '—'}</div>
        </div>
      </div>

      <div className="surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div>
            <h2 className="font-serif text-lg font-bold">Institution &amp; Department Usage, Adoption &amp; Attendance</h2>
            <p className="text-xs text-muted-foreground">
              Attendance is present, late, or excused check-ins divided by expected students in closed or finalized sessions.
              Lecturer adoption is the share of verified, active lecturers with at least one active class.
              Exports contain aggregate metrics only and require administrator re-authentication.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void reportsQuery.refetch()}
              disabled={reportsQuery.isFetching}
              className="btn btn-outline !px-3 !py-1.5 !text-xs whitespace-nowrap shrink-0"
              aria-label="Refresh aggregate reports"
            >
              <RefreshCw size={13} className={reportsQuery.isFetching ? 'animate-spin' : ''} />
              Refresh
            </button>
            <button
              type="button"
              disabled={!data}
              onClick={() =>
                requireReauth('Export Aggregate Excel Report (.xlsx)', async (reauthToken) => {
                  await downloadApiFile('/api/admin/reports/export?format=xlsx', 'institutional-aggregate-report.xlsx', {
                    'X-Admin-Reauth': reauthToken,
                  });
                  toast({ title: 'Excel report downloaded' });
                })
              }
              className="btn btn-outline !px-3 !py-1.5 !text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
              data-testid="button-export-reports-xlsx"
            >
              <Download size={13} /> Excel (.xlsx)
            </button>
            <button
              type="button"
              disabled={!data}
              onClick={() =>
                requireReauth('Export Aggregate CSV Report', async (reauthToken) => {
                  await downloadApiFile('/api/admin/reports/export?format=csv', 'institutional-aggregate-report.csv', {
                    'X-Admin-Reauth': reauthToken,
                  });
                  toast({ title: 'CSV report downloaded' });
                })
              }
              className="btn btn-outline !px-3 !py-1.5 !text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Download size={13} /> CSV
            </button>
            <button
              type="button"
              disabled={!data}
              onClick={() => requireReauth('Export Aggregate PDF Report', exportAggregatePdf)}
              className="btn btn-primary !px-3 !py-1.5 !text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
              data-testid="button-export-reports-pdf"
            >
              <FileText size={13} /> PDF Report
            </button>
          </div>
        </div>

        <div className="mt-5 h-72 w-full">
          {!data ? (
            <div className="grid h-full place-items-center text-sm text-muted-foreground">
              {reportsQuery.isError ? 'Report chart is unavailable.' : 'Waiting for report data…'}
            </div>
          ) : rows.length === 0 ? (
            <div className="grid h-full place-items-center text-sm text-muted-foreground">
              No active departments are available for reporting.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="department" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="percent" domain={[0, 100]} tick={{ fontSize: 11 }} tickFormatter={(value) => `${value}%`} />
                <YAxis yAxisId="sessions" orientation="right" allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar yAxisId="percent" dataKey="avgAttendancePct" name="Avg Attendance %" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="percent" dataKey="adoptionPct" name="Lecturer Adoption %" fill="#0d9488" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="sessions" dataKey="sessionsHeld" name="Sessions Held" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="mt-6 overflow-x-auto border-t pt-4">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-muted/40 font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">Department</th>
                <th className="px-4 py-2.5">Classes</th>
                <th className="px-4 py-2.5">Sessions Held</th>
                <th className="px-4 py-2.5">Avg Attendance</th>
                <th className="px-4 py-2.5">Lecturer Adoption</th>
                <th className="px-4 py-2.5">Disputes (Open / Resolved)</th>
              </tr>
            </thead>
            <tbody className="divide-y tabular-nums">
              {reportsQuery.isLoading && !data ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground" role="status">
                    Loading department summaries…
                  </td>
                </tr>
              ) : reportsQuery.isError && !data ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-destructive" role="alert">
                    Report rows are unavailable. {retryButton}
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No active departments are available for reporting.
                  </td>
                </tr>
              ) : rows.map((d) => (
                <tr key={d.department}>
                  <td className="px-4 py-3 font-semibold">{d.department}</td>
                  <td className="px-4 py-3 font-mono">{d.classesCount}</td>
                  <td className="px-4 py-3 font-mono">{d.sessionsHeld}</td>
                  <td className="px-4 py-3 font-mono font-bold">{d.avgAttendancePct}%</td>
                  <td className="px-4 py-3 font-mono">{d.adoptionPct}%</td>
                  <td className="px-4 py-3 font-mono">
                    {d.disputesOpen} / {d.disputesResolved}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AdminSettingsTab({
  isSuperAdmin,
  requireReauth,
}: {
  isSuperAdmin: boolean;
  requireReauth: RequireReauthFn;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => customFetch<any>('/api/admin/settings'),
    retry: false,
  });
  const dataRequestsQuery = useQuery({
    queryKey: ['admin-data-requests'],
    queryFn: () => customFetch<any[]>('/api/admin/data-requests'),
    retry: false,
  });
  const announcementsQuery = useQuery({
    queryKey: ['admin-announcements'],
    queryFn: () => customFetch<any[]>('/api/admin/announcements'),
    retry: false,
  });

  const [form, setForm] = useState<any>(null);
  const [reason, setReason] = useState('');
  const [annAudience, setAnnAudience] = useState<'all_lecturers' | 'all_students'>('all_lecturers');
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');

  useEffect(() => {
    if (settingsQuery.data && !form) {
      setForm({
        ...settingsQuery.data,
        allowedStaffDomainsText: (settingsQuery.data.allowedStaffDomains ?? []).join(', '),
        ipAllowListText: (settingsQuery.data.ipAllowList ?? []).join(', '),
      });
    }
  }, [settingsQuery.data, form]);

  const saveSettingsMutation = useMutation({
    mutationFn: ({ payload, reauthToken }: { payload: any; reauthToken: string }) =>
      customFetch<any>('/api/admin/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Reauth': reauthToken,
        },
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['admin-settings'] });
      qc.invalidateQueries({ queryKey: ['admin-approvals'] });
      qc.invalidateQueries({ queryKey: ['admin-audit'] });
      qc.invalidateQueries({ queryKey: ['admin-security-status'] });
      setReason('');
      if (res.pendingTwoPersonApproval) {
        toast({
          title: 'Two-person approval queued',
          description: 'Lowering a security or attendance threshold requires second administrator confirmation.',
        });
      } else {
        toast({
          title: res.reconsentTriggered ? 'Settings saved · Re-consent triggered' : 'Global policy settings saved',
        });
      }
    },
    onError: (err) => {
      toast({ title: 'Could not save settings', description: err instanceof Error ? err.message : '', variant: 'destructive' });
    },
  });

  const dataReqDecisionMutation = useMutation({
    mutationFn: ({ id, decision, reauthToken }: {
      id: string;
      decision: 'fulfilled' | 'rejected';
      reauthToken: string;
    }) =>
      customFetch(`/api/admin/data-requests/${id}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Reauth': reauthToken },
        body: JSON.stringify({ decision }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-data-requests'] });
      qc.invalidateQueries({ queryKey: ['admin-audit'] });
      toast({ title: 'Privacy data request updated' });
    },
    onError: (err) => {
      toast({ title: 'Could not update privacy request', description: err instanceof Error ? err.message : '', variant: 'destructive' });
    },
  });

  const sendAnnouncementMutation = useMutation({
    mutationFn: ({ payload, reauthToken }: {
      payload: { audience: 'all_lecturers' | 'all_students'; title: string; message: string };
      reauthToken: string;
    }) =>
      customFetch<{
        emailDeliveryStatus: string;
        emailSentCount: number;
        emailFailedCount: number;
        emailDeliveryError?: string;
      }>('/api/admin/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Reauth': reauthToken },
        body: JSON.stringify(payload),
      }),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ['admin-announcements'] });
      qc.invalidateQueries({ queryKey: ['admin-audit'] });
      setAnnTitle('');
      setAnnMessage('');
      toast({
        title: 'Announcement posted in-app',
        description:
          result.emailDeliveryStatus === 'sent'
            ? `Email sent to ${result.emailSentCount} recipients.`
            : result.emailDeliveryError ??
              `Email delivery status: ${result.emailDeliveryStatus} (${result.emailSentCount} sent, ${result.emailFailedCount} failed).`,
      });
    },
    onError: (err) => {
      toast({ title: 'Could not send announcement', description: err instanceof Error ? err.message : '', variant: 'destructive' });
    },
  });

  if (settingsQuery.isError && !form) {
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-5 text-sm" role="alert">
        <p className="font-semibold text-destructive">Could not load policy configuration.</p>
        <p className="mt-1 text-muted-foreground">
          Your administrator session may have expired, or the server may be unavailable.
        </p>
        <button
          type="button"
          onClick={() => void settingsQuery.refetch()}
          className="btn btn-outline mt-3 !px-3 !py-1.5 !text-xs"
        >
          Retry
        </button>
      </div>
    );
  }
  if (settingsQuery.isPending || !form) {
    return (
      <div className="p-8 text-xs text-muted-foreground" role="status">
        Loading policy configuration…
      </div>
    );
  }

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      attendanceThresholdPct: Number(form.attendanceThresholdPct),
      defaultRadiusM: Number(form.defaultRadiusM),
      maxRadiusM: Number(form.maxRadiusM),
      rotatingCodeSeconds: Number(form.rotatingCodeSeconds),
      strictGeofence: Boolean(form.strictGeofence),
      allowStaticCodes: Boolean(form.allowStaticCodes),
      sessionGraceBeforeMin: Number(form.sessionGraceBeforeMin),
      sessionGraceAfterMin: Number(form.sessionGraceAfterMin),
      allowLateStatus: Boolean(form.allowLateStatus),
      lateAfterMinutesDefault: Number(form.lateAfterMinutesDefault),
      faceAutoPassMin: Number(form.faceAutoPassMin),
      faceMiddleBandMin: Number(form.faceMiddleBandMin),
      middleBandPolicy: form.middleBandPolicy,
      registrationPhotoRetentionDays: Number(form.registrationPhotoRetentionDays),
      attendancePhotoRetentionDays: Number(form.attendancePhotoRetentionDays),
      purgeSchedule: form.purgeSchedule,
      allowedStaffDomains: String(form.allowedStaffDomainsText)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      allowPersonalStaffEmails: Boolean(form.allowPersonalStaffEmails),
      apiRateLimitPerMin: Number(form.apiRateLimitPerMin),
      ipAllowList: String(form.ipAllowListText)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      failedLoginLockoutAttempts: Number(form.failedLoginLockoutAttempts),
      sessionTimeoutMinutes: Number(form.sessionTimeoutMinutes),
      twoFactorRequiredForAdmins: Boolean(form.twoFactorRequiredForAdmins),
      privacyPolicyVersion: String(form.privacyPolicyVersion),
      privacyPolicyText: String(form.privacyPolicyText),
      consentNoticeText: String(form.consentNoticeText),
      requireReconsentOnUpdate: Boolean(form.requireReconsentOnUpdate),
      emailTemplateInvite: String(form.emailTemplateInvite),
      pushTemplateSessionOpen: String(form.pushTemplateSessionOpen),
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    };

    requireReauth('Update Institutional Policy & Security Thresholds', (reauthToken) => {
      saveSettingsMutation.mutate({ payload, reauthToken });
    });
  };

  return (
    <div className="space-y-6" data-testid="section-admin-settings">
      {settingsQuery.isError && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
          The latest policy refresh failed. Showing the last loaded settings.{' '}
          <button type="button" onClick={() => void settingsQuery.refetch()} className="underline">
            Retry
          </button>
        </div>
      )}
      <form onSubmit={handleSave} className="surface space-y-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div>
            <div className="eyebrow">Institutional Policy Engine</div>
            <h2 className="mt-1 font-serif text-lg font-bold">Defaults, Face Thresholds, Retention &amp; Templates</h2>
            <p className="text-xs text-muted-foreground">
              Changes require re-authentication. Security-weakening changes (such as larger geofences, static codes, longer sessions, or lower thresholds) require a second administrator's approval.
            </p>
          </div>
          {isSuperAdmin && (
            <button type="submit" className="btn btn-primary whitespace-nowrap shrink-0" data-testid="button-save-settings">
              <Save size={14} /> Save Policy Settings
            </button>
          )}
        </div>

        {/* Attendance, Radius & Session Window Defaults */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs font-semibold">
            Attendance threshold (%)
            <input
              type="number"
              className="field mt-1.5 font-mono"
              value={form.attendanceThresholdPct}
              onChange={(e) => setForm({ ...form, attendanceThresholdPct: Number(e.target.value) })}
              disabled={!isSuperAdmin}
              data-testid="input-setting-threshold"
            />
          </label>
          <label className="block text-xs font-semibold">
            Default radius (m)
            <input
              type="number"
              className="field mt-1.5 font-mono"
              value={form.defaultRadiusM}
              onChange={(e) => setForm({ ...form, defaultRadiusM: Number(e.target.value) })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="block text-xs font-semibold">
            Maximum radius (m)
            <input
              type="number"
              className="field mt-1.5 font-mono"
              value={form.maxRadiusM}
              onChange={(e) => setForm({ ...form, maxRadiusM: Number(e.target.value) })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="block text-xs font-semibold">
            Code rotation interval (sec)
            <input
              type="number"
              className="field mt-1.5 font-mono"
              value={form.rotatingCodeSeconds}
              onChange={(e) => setForm({ ...form, rotatingCodeSeconds: Number(e.target.value) })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="block text-xs font-semibold">
            Grace before start (min)
            <input
              type="number"
              className="field mt-1.5 font-mono"
              value={form.sessionGraceBeforeMin}
              onChange={(e) => setForm({ ...form, sessionGraceBeforeMin: Number(e.target.value) })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="block text-xs font-semibold">
            Grace after end (min)
            <input
              type="number"
              className="field mt-1.5 font-mono"
              value={form.sessionGraceAfterMin}
              onChange={(e) => setForm({ ...form, sessionGraceAfterMin: Number(e.target.value) })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="block text-xs font-semibold">
            Default late cut-off (min)
            <input
              type="number"
              className="field mt-1.5 font-mono"
              value={form.lateAfterMinutesDefault}
              onChange={(e) => setForm({ ...form, lateAfterMinutesDefault: Number(e.target.value) })}
              disabled={!isSuperAdmin}
            />
          </label>
          <div className="flex flex-col justify-end gap-2 text-xs">
            <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowLateStatus}
                onChange={(e) => setForm({ ...form, allowLateStatus: e.target.checked })}
                className="accent-primary"
              />
              Allow optional late status
            </label>
            <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowStaticCodes}
                onChange={(e) => setForm({ ...form, allowStaticCodes: e.target.checked })}
                className="accent-primary"
              />
              Allow static fallback codes
            </label>
          </div>
        </div>

        {/* Face-Match Thresholds & Retention */}
        <div className="grid gap-4 border-t pt-5 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block text-xs font-semibold">
            Face auto-pass threshold (0–1)
            <input
              type="number"
              step="0.01"
              className="field mt-1.5 font-mono"
              value={form.faceAutoPassMin}
              onChange={(e) => setForm({ ...form, faceAutoPassMin: Number(e.target.value) })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="block text-xs font-semibold">
            Face middle-band min (0–1)
            <input
              type="number"
              step="0.01"
              className="field mt-1.5 font-mono"
              value={form.faceMiddleBandMin}
              onChange={(e) => setForm({ ...form, faceMiddleBandMin: Number(e.target.value) })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="block text-xs font-semibold">
            Middle-band policy
            <select
              className="field mt-1.5"
              value={form.middleBandPolicy}
              onChange={(e) => setForm({ ...form, middleBandPolicy: e.target.value })}
              disabled={!isSuperAdmin}
            >
              <option value="lecturer_review">Route to Lecturer Review Queue</option>
              <option value="require_recapture">Require Photo Re-capture</option>
              <option value="flag_only">Accept with Audit Flag Only</option>
            </select>
          </label>
          <label className="block text-xs font-semibold">
            Registration photo retention (days)
            <input
              type="number"
              className="field mt-1.5 font-mono"
              value={form.registrationPhotoRetentionDays}
              onChange={(e) => setForm({ ...form, registrationPhotoRetentionDays: Number(e.target.value) })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="block text-xs font-semibold">
            Attendance photo retention (days)
            <input
              type="number"
              className="field mt-1.5 font-mono"
              value={form.attendancePhotoRetentionDays}
              onChange={(e) => setForm({ ...form, attendancePhotoRetentionDays: Number(e.target.value) })}
              disabled={!isSuperAdmin}
            />
          </label>
          <div className="flex items-end gap-2">
            <label className="block flex-1 text-xs font-semibold">
              Purge schedule (not active)
              <select
                className="field mt-1.5"
                value={form.purgeSchedule}
                disabled
              >
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="end_of_semester">End of Semester</option>
              </select>
            </label>
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-3">
            Retention values are saved as policy only. Photo deletion is not connected yet, so no images are removed automatically or by this page.
          </p>
        </div>

        {/* Staff Email Domains, Rate Limits & Versioned Consent / Privacy */}
        <div className="grid gap-4 border-t pt-5 sm:grid-cols-2">
          <label className="block text-xs font-semibold">
            Approved institutional email domains (comma-separated)
            <input
              className="field mt-1.5 font-mono"
              value={form.allowedStaffDomainsText}
              onChange={(e) => setForm({ ...form, allowedStaffDomainsText: e.target.value })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="flex items-start gap-2 text-xs font-semibold">
            <input
              type="checkbox"
              className="mt-1"
              checked={Boolean(form.allowPersonalStaffEmails)}
              onChange={(e) => setForm({ ...form, allowPersonalStaffEmails: e.target.checked })}
              disabled={!isSuperAdmin}
            />
            <span>
              Allow personal email addresses for lecturer signup
              <span className="mt-1 block font-normal text-muted-foreground">
                Email verification is still required. Turn this off to restrict signups to the approved domains above.
              </span>
            </span>
          </label>
          <label className="block text-xs font-semibold">
            API rate limit (requests / min)
            <input
              type="number"
              className="field mt-1.5 font-mono"
              value={form.apiRateLimitPerMin}
              onChange={(e) => setForm({ ...form, apiRateLimitPerMin: Number(e.target.value) })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="block text-xs font-semibold">
            Privacy policy version (triggers re-consent on change)
            <input
              className="field mt-1.5 font-mono"
              value={form.privacyPolicyVersion}
              onChange={(e) => setForm({ ...form, privacyPolicyVersion: e.target.value })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="flex items-end pb-2 text-xs font-medium gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.requireReconsentOnUpdate}
              onChange={(e) => setForm({ ...form, requireReconsentOnUpdate: e.target.checked })}
              className="accent-primary"
            />
            Require fresh student/lecturer re-consent whenever policy version increments
          </label>
          <label className="block text-xs font-semibold">
            Consent notice text
            <textarea
              className="field mt-1.5 min-h-[76px] text-xs"
              value={form.consentNoticeText}
              onChange={(e) => setForm({ ...form, consentNoticeText: e.target.value })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="block text-xs font-semibold">
            Privacy policy text
            <textarea
              className="field mt-1.5 min-h-[76px] text-xs"
              value={form.privacyPolicyText}
              onChange={(e) => setForm({ ...form, privacyPolicyText: e.target.value })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="block text-xs font-semibold">
            Email invite template
            <textarea
              className="field mt-1.5 min-h-[72px] text-xs font-mono"
              value={form.emailTemplateInvite}
              onChange={(e) => setForm({ ...form, emailTemplateInvite: e.target.value })}
              disabled={!isSuperAdmin}
            />
          </label>
          <label className="block text-xs font-semibold">
            Push notification template (session open)
            <textarea
              className="field mt-1.5 min-h-[72px] text-xs font-mono"
              value={form.pushTemplateSessionOpen}
              onChange={(e) => setForm({ ...form, pushTemplateSessionOpen: e.target.value })}
              disabled={!isSuperAdmin}
            />
          </label>
        </div>

        {isSuperAdmin && (
          <div className="flex flex-wrap items-end justify-between gap-3 border-t pt-4">
            <label className="block w-full flex-1 sm:min-w-[240px] text-xs font-semibold">
              Audit reason for policy update (optional)
              <input
                className="field mt-1.5"
                placeholder="e.g. Senate approved retention alignment"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button type="submit" className="btn btn-primary whitespace-nowrap shrink-0">
              <Save size={14} /> Apply Policy Changes
            </button>
          </div>
        )}
      </form>

      {/* Data-Deletion / Data-Access Requests & Announcements */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="surface overflow-hidden">
          <div className="border-b px-5 py-4">
            <h3 className="font-serif text-base font-bold">Data-Deletion &amp; Student Data-Access Requests</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Actions update request status only; they do not export student data or erase records.
            </p>
          </div>
          <div className="divide-y">
            {dataRequestsQuery.isLoading ? (
              <p className="px-5 py-4 text-xs text-muted-foreground" role="status">
                Loading privacy requests…
              </p>
            ) : dataRequestsQuery.isError ? (
              <div className="px-5 py-4 text-xs text-destructive" role="alert">
                Could not load privacy requests.{' '}
                <button type="button" onClick={() => void dataRequestsQuery.refetch()} className="underline">
                  Retry
                </button>
              </div>
            ) : (dataRequestsQuery.data ?? []).length === 0 ? (
              <p className="px-5 py-4 text-xs text-muted-foreground">No privacy requests.</p>
            ) : (dataRequestsQuery.data ?? []).map((dr) => (
              <div key={dr.id} className="flex items-center justify-between gap-3 px-5 py-4 text-xs">
                <div>
                  <div className="font-semibold">
                    {dr.requestType === 'data_access' ? 'Data Access Export' : 'Data Deletion'} ·{' '}
                    <span className="font-mono">{dr.requesterIndex}</span>
                  </div>
                  <div className="text-muted-foreground">
                    {dr.requesterEmail} · {dr.department}
                  </div>
                </div>
                {dr.status === 'pending' ? (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        requireReauth('Review a student privacy request', (reauthToken) =>
                          dataReqDecisionMutation.mutate({ id: dr.id, decision: 'fulfilled', reauthToken }),
                        )
                      }
                      className="btn btn-primary !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                      disabled={dataReqDecisionMutation.isPending}
                    >
                      Mark fulfilled
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        requireReauth('Review a student privacy request', (reauthToken) =>
                          dataReqDecisionMutation.mutate({ id: dr.id, decision: 'rejected', reauthToken }),
                        )
                      }
                      className="btn btn-outline !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                      disabled={dataReqDecisionMutation.isPending}
                    >
                      Reject request
                    </button>
                  </div>
                ) : (
                  <span className={dr.status === 'fulfilled' ? 'font-semibold text-emerald-700' : 'font-semibold text-rose-700'}>
                    {dr.status}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="surface p-5 space-y-4">
          <div className="border-b pb-3">
            <h3 className="flex items-center gap-2 font-serif text-base font-bold">
              <Megaphone size={16} className="text-primary" /> Institutional Announcement Log
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Saved in the admin log only; email and push delivery are not connected.
            </p>
          </div>
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (!annTitle.trim() || !annMessage.trim()) return;
              requireReauth('Save an institutional announcement', (reauthToken) =>
                sendAnnouncementMutation.mutate({
                  payload: {
                    audience: annAudience,
                    title: annTitle.trim(),
                    message: annMessage.trim(),
                  },
                  reauthToken,
                }),
              );
            }}
            className="space-y-3"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">
                Target audience
                <select
                  className="field mt-1.5"
                  value={annAudience}
                  onChange={(e) => setAnnAudience(e.target.value as typeof annAudience)}
                >
                  <option value="all_lecturers">All Lecturers</option>
                  <option value="all_students">All Students</option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                Subject
                <input
                  className="field mt-1.5"
                  placeholder="Announcement title"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  required
                />
              </label>
            </div>
            <textarea
              className="field min-h-[70px] text-xs"
              placeholder="Write institutional announcement…"
              value={annMessage}
              onChange={(e) => setAnnMessage(e.target.value)}
              required
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="btn btn-primary !text-xs whitespace-nowrap shrink-0"
                disabled={!isSuperAdmin || sendAnnouncementMutation.isPending}
              >
                <Bell size={13} /> Save Announcement
              </button>
            </div>
          </form>

          <div className="divide-y border-t pt-3">
            {announcementsQuery.isLoading ? (
              <p className="py-2.5 text-xs text-muted-foreground" role="status">
                Loading announcements…
              </p>
            ) : announcementsQuery.isError ? (
              <p className="py-2.5 text-xs text-destructive" role="alert">
                Could not load announcement history.
              </p>
            ) : (announcementsQuery.data ?? []).length === 0 ? (
              <p className="py-2.5 text-xs text-muted-foreground">No announcements yet.</p>
            ) : (announcementsQuery.data ?? []).slice(0, 4).map((a) => (
              <div key={a.id} className="py-2.5 text-xs">
                <div className="flex items-center justify-between font-semibold">
                  <span>{a.title}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {a.audience === 'all_lecturers' ? 'All Lecturers' : 'All Students'}
                  </span>
                </div>
                <p className="mt-0.5 text-muted-foreground">{a.message}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Email delivery: {a.emailDeliveryStatus ?? 'not recorded'}
                  {typeof a.emailSentCount === 'number' && ` · ${a.emailSentCount} sent`}
                  {typeof a.emailFailedCount === 'number' && ` · ${a.emailFailedCount} failed`}
                </p>
                {a.emailDeliveryError && (
                  <p className="mt-1 text-[11px] text-destructive">{a.emailDeliveryError}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminSecurityTab({
  isSuperAdmin,
  adminEmail,
  requireReauth,
}: {
  isSuperAdmin: boolean;
  adminEmail: string;
  requireReauth: RequireReauthFn;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('');

  const securityQuery = useQuery({
    queryKey: ['admin-security-status'],
    queryFn: () => customFetch<any>('/api/admin/security/status'),
  });
  const approvalsQuery = useQuery({
    queryKey: ['admin-approvals'],
    queryFn: () => customFetch<any[]>('/api/admin/approvals'),
  });
  const auditQuery = useQuery({
    queryKey: ['admin-audit', auditSearch, auditActionFilter],
    queryFn: () =>
      customFetch<any[]>(
        `/api/admin/audit?q=${encodeURIComponent(auditSearch)}&action=${encodeURIComponent(auditActionFilter)}`,
      ),
  });
  const settingsQuery = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => customFetch<any>('/api/admin/settings'),
  });

  const decideApprovalMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      customFetch(`/api/admin/approvals/${id}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['admin-approvals'] });
      qc.invalidateQueries({ queryKey: ['admin-security-status'] });
      qc.invalidateQueries({ queryKey: ['admin-disputes'] });
      qc.invalidateQueries({ queryKey: ['admin-settings'] });
      qc.invalidateQueries({ queryKey: ['admin-audit'] });
      toast({ title: vars.decision === 'approved' ? 'Two-person approval executed' : 'Approval rejected' });
    },
    onError: (err) => {
      toast({ title: 'Decision failed', description: err instanceof Error ? err.message : '', variant: 'destructive' });
    },
  });

  const backupMutation = useMutation({
    mutationFn: () => customFetch('/api/admin/backups/run', { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-security-status'] });
      qc.invalidateQueries({ queryKey: ['admin-audit'] });
      toast({ title: 'Encrypted backup snapshot verified' });
    },
  });

  const toggle2faMutation = useMutation({
    mutationFn: ({ nextEnabled, reauthToken }: { nextEnabled: boolean; reauthToken: string }) =>
      customFetch('/api/admin/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Reauth': reauthToken,
        },
        body: JSON.stringify({
          ...(settingsQuery.data ?? {}),
          twoFactorRequiredForAdmins: nextEnabled,
          reason: nextEnabled ? 'Enabled mandatory 2FA for administrators' : 'Disabled admin 2FA requirement',
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-settings'] });
      qc.invalidateQueries({ queryKey: ['admin-security-status'] });
      qc.invalidateQueries({ queryKey: ['auth-status'] });
      qc.invalidateQueries({ queryKey: ['admin-audit'] });
      toast({ title: 'Admin 2FA policy updated' });
    },
  });

  const security = securityQuery.data;
  const approvals = approvalsQuery.data ?? [];
  const audits = auditQuery.data ?? [];

  return (
    <div className="space-y-6" data-testid="section-admin-security">
      {/* Role & Security Posture */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
        <div className="surface p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Active Admin Role</div>
          <div className="mt-2 font-serif text-xl font-bold">
            Super Admin
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            Scope: {security?.scopedDepartments ? security.scopedDepartments.join(', ') : 'All departments'}
          </div>
        </div>
        <div className="surface p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">2FA Requirement</div>
          <div className="mt-2 font-serif text-xl font-bold">
            {security?.twoFactorRequiredForAdmins ? 'Enforced (6-digit)' : 'Optional / Off'}
          </div>
          {isSuperAdmin && settingsQuery.data && (
            <button
              type="button"
              onClick={() => {
                const nextEnabled = !security?.twoFactorRequiredForAdmins;
                requireReauth(nextEnabled ? 'Enable Mandatory Admin 2FA' : 'Disable Mandatory Admin 2FA', (reauthToken) => {
                  toggle2faMutation.mutate({ nextEnabled, reauthToken });
                });
              }}
              className="mt-2 text-xs font-semibold text-primary hover:underline cursor-pointer"
              data-testid="button-toggle-admin-2fa"
            >
              {security?.twoFactorRequiredForAdmins ? 'Disable 2FA requirement' : 'Enable 2FA for admins'}
            </button>
          )}
        </div>
        <div className="surface p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Session Timeout</div>
          <div className="mt-2 font-serif text-xl font-bold">{security?.sessionTimeoutMinutes ?? 30} min</div>
          <div className="mt-1 text-xs text-muted-foreground">
            Lockout after {security?.failedLoginLockoutAttempts ?? 5} failed attempts
          </div>
        </div>
        <div className="surface p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Two-Person Approvals</div>
          <div className="mt-2 font-serif text-xl font-bold text-amber-700">
            {security?.pendingApprovalsCount ?? 0} pending
          </div>
          <div className="mt-1 text-xs text-muted-foreground">Reassign index &amp; lower threshold</div>
        </div>
      </div>

      {/* Two-Person Approval Queue & Backups */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="surface overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
            <div>
              <h3 className="flex items-center gap-2 font-serif text-base font-bold">
                <Users size={16} className="text-primary" /> Two-Person Approval Queue
              </h3>
              <p className="text-xs text-muted-foreground">Required for reassigning an index number or lowering security thresholds.</p>
            </div>
          </div>
          <p className="border-b px-5 py-3 text-xs text-muted-foreground">
            Approval requires a second independent identity, which this single-admin system does not allow. You cannot approve your own request; you may reject it.
          </p>
          <div className="divide-y">
            {approvals.length === 0 ? (
              <div className="p-6 text-xs text-muted-foreground">No two-person approvals queued.</div>
            ) : (
              approvals.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs">
                  <div className="space-y-1 max-w-md">
                    <div className="font-bold">{a.summary}</div>
                    <div className="text-muted-foreground">
                      Requested by <span className="font-mono">{a.requestedByEmail}</span> · Reason: “{a.reason}”
                    </div>
                  </div>
                  {a.status === 'pending' && isSuperAdmin ? (
                    <div className="flex gap-1.5">
                      {a.requestedByEmail?.toLowerCase() !== adminEmail.toLowerCase() && (
                        <button
                          type="button"
                          onClick={() => decideApprovalMutation.mutate({ id: a.id, decision: 'approved' })}
                          className="btn btn-primary !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                          data-testid={`button-approve-2pa-${a.id}`}
                        >
                          <Check size={12} /> Co-Approve
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => decideApprovalMutation.mutate({ id: a.id, decision: 'rejected' })}
                        className="btn btn-outline !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                      >
                        <X size={12} /> Reject
                      </button>
                    </div>
                  ) : (
                    <span className={a.status === 'approved' ? 'font-semibold text-emerald-700' : 'font-semibold text-rose-700'}>
                      {a.status}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Backup & Restore Status (Super Admin Only) + Login Alerts */}
        <div className="space-y-6">
          {isSuperAdmin && (
            <div className="surface overflow-hidden">
              <div className="flex items-center justify-between border-b px-5 py-4">
                <h3 className="flex items-center gap-2 font-serif text-base font-bold">
                  <Database size={16} className="text-primary" /> Backup &amp; Restore Status
                </h3>
                <button
                  type="button"
                  onClick={() => backupMutation.mutate()}
                  className="btn btn-outline !px-3 !py-1 !text-xs whitespace-nowrap shrink-0"
                  data-testid="button-run-backup"
                >
                  Create Snapshot
                </button>
              </div>
              <div className="divide-y">
                {(security?.backups ?? []).map((b: any) => (
                  <div key={b.id} className="flex items-center justify-between px-5 py-3 text-xs tabular-nums">
                    <div>
                      <div className="font-semibold">{b.label}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {b.sizeKb} KB · {b.triggeredBy}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 size={13} /> {b.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="surface overflow-hidden">
            <div className="border-b px-5 py-4">
              <h3 className="flex items-center gap-2 font-serif text-base font-bold">
                <ShieldCheck size={16} className="text-primary" /> Login &amp; Device Alerts
              </h3>
            </div>
            <div className="divide-y max-h-60 overflow-y-auto">
              {(security?.loginAlerts ?? []).slice(0, 6).map((alert: any) => (
                <div key={alert.id} className="px-5 py-3 text-xs">
                  <div className="font-semibold">{alert.message}</div>
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {new Date(alert.timestamp).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Append-Only Audit Log (Search & Export Only — Never Editable) */}
      <div className="surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
          <div>
            <h3 className="flex items-center gap-2 font-serif text-lg font-bold">
              <History size={17} className="text-primary" /> Append-Only Audit Log
            </h3>
            <p className="text-xs text-muted-foreground">
              Every admin change, photo inspection, and correction is recorded with actor, IP, reason, and before/after values. Read-only.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-52">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                className="field !py-1.5 pl-8 !text-xs"
                placeholder="Search actor, action, reason…"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                data-testid="input-search-audit"
              />
            </div>
            <input
              className="field !py-1.5 !text-xs w-40 font-mono"
              placeholder="Filter action…"
              value={auditActionFilter}
              onChange={(e) => setAuditActionFilter(e.target.value)}
            />
            <button
              type="button"
              onClick={() =>
                requireReauth('Export Append-Only Audit Log (CSV)', async (reauthToken) => {
                  await downloadApiFile('/api/admin/audit/export', 'append-only-audit-log.csv', {
                    'X-Admin-Reauth': reauthToken,
                  });
                  toast({ title: 'Audit log CSV exported' });
                })
              }
              className="btn btn-outline !px-3 !py-1.5 !text-xs whitespace-nowrap shrink-0"
              data-testid="button-export-audit"
            >
              <Lock size={12} /> Export CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-muted/40 font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-5 py-3">Time &amp; IP</th>
                <th className="px-5 py-3">Actor</th>
                <th className="px-5 py-3">Action</th>
                <th className="px-5 py-3">Reason &amp; Before/After Diff</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {audits.map((a) => (
                <tr key={a.id} className="hover:bg-muted/20">
                  <td className="px-5 py-3 align-top font-mono text-[11px] text-muted-foreground tabular-nums">
                    <div>{new Date(a.createdAt).toLocaleString()}</div>
                    <div>IP: {a.ip ?? '127.0.0.1'}</div>
                  </td>
                  <td className="px-5 py-3 align-top">
                    <div className="font-semibold">{a.actorEmail ?? a.actorUserId}</div>
                    <div className="font-mono text-[11px] text-muted-foreground">{a.actorRole ?? 'staff'}</div>
                  </td>
                  <td className="px-5 py-3 align-top font-mono font-bold text-primary">{a.action}</td>
                  <td className="px-5 py-3 align-top space-y-1 text-[11px]">
                    {a.reason && <div className="font-medium text-foreground">Reason: {a.reason}</div>}
                    {(a.before || a.after) && (
                      <div className="font-mono text-muted-foreground break-all">
                        {a.before ? `Before: ${JSON.stringify(a.before)} ` : ''}
                        {a.after ? `→ After: ${JSON.stringify(a.after)}` : ''}
                      </div>
                    )}
                    {!a.before && !a.after && Object.keys(a.details ?? {}).length > 0 && (
                      <div className="font-mono text-muted-foreground break-all">{JSON.stringify(a.details)}</div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
