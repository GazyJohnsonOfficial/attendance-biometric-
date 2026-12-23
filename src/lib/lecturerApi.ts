import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getGetReviewQueueQueryKey,
  getGetSessionCodeQueryKey,
  getGetSessionQueryKey,
} from '@workspace/api-client-react';
import { ApiError, customFetch, customFetchResponse } from '@/api-client-react/custom-fetch';
import type {
  ClassItem,
  ClassReport,
  RosterResponse,
  RosterRowInput,
  SessionItem,
} from '@workspace/api-client-react';

export interface LecturerProfile {
  userId: string;
  staffId: string;
  fullName: string;
  email: string;
  phone: string;
  departments: string[];
  reviewStatus: 'not_yet_reviewed' | 'kept' | 'removed' | 'approved' | 'pending' | 'suspended';
  emailVerified: boolean;
}

export interface AcademicTermItem {
  id: string;
  name: string;
  academicYear: string;
  startsOn: string;
  endsOn: string;
  reopened: boolean;
}

export interface RegisterLecturerInput {
  staffId: string;
  fullName: string;
  email: string;
  phone: string;
  departments: string[];
  password: string;
}

export interface EmailDeliverySummary {
  status: 'sent' | 'partial' | 'failed' | 'not_configured' | 'no_recipients';
  sent: number;
  failed: number;
  error?: string;
}

export type RosterResponseWithEmail = RosterResponse & {
  emailDelivery?: EmailDeliverySummary;
};

export interface LecturerRegistrationOptions {
  items: string[];
  allowedDomains: string[];
  allowPersonalEmails: boolean;
}

export interface LecturerRegistrationStartResponse {
  challengeId: string;
  message: string;
  previewVerificationCode?: string;
}

export const lecturerRegistrationDepartmentsKey = ['lecturer-registration-departments'] as const;

export interface AuthStatusResponse {
  hasEnvAdminPasscode: boolean;
  adminPasswordConfigured: boolean;
  previewDemoAvailable: boolean;
}

export interface AuthUserPayload {
  id: string;
  fullName: string;
  email: string;
  role?: 'super_admin' | 'department_admin' | 'lecturer';
  staffId?: string;
  departments?: string[];
}

export interface AuthLoginSuccessResponse {
  requiresTwoFactor?: false;
  token: string;
  accountType: 'lecturer' | 'admin';
  user: AuthUserPayload;
  sessionTimeoutMinutes?: number;
}

export interface AuthTwoFactorResponse {
  requiresTwoFactor: true;
  challengeId: string;
  accountType: 'admin' | 'lecturer';
  emailHint?: string;
  expiresAt?: string;
  resendAvailableAt?: string;
  previewTwoFactorCode?: string;
}

export type AuthLoginResponse = AuthLoginSuccessResponse | AuthTwoFactorResponse;

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return customFetch<AuthStatusResponse>('/api/auth/status');
}

export async function loginUnified(payload: {
  email: string;
  password?: string;
  accountType?: 'auto' | 'lecturer' | 'admin';
  demo?: boolean;
}): Promise<AuthLoginResponse> {
  return customFetch<AuthLoginResponse>('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function verifyTwoFactor(payload: {
  challengeId: string;
  code: string;
}): Promise<AuthLoginSuccessResponse> {
  return customFetch<AuthLoginSuccessResponse>('/api/auth/2fa/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function resendTwoFactor(payload: {
  challengeId: string;
}): Promise<{
  challengeId: string;
  emailHint: string;
  expiresAt: string;
  resendAvailableAt: string;
}> {
  return customFetch('/api/auth/2fa/resend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function claimAdminPassword(payload: {
  email: string;
  password: string;
  fullName?: string;
}): Promise<AuthLoginSuccessResponse> {
  return customFetch<AuthLoginSuccessResponse>('/api/auth/admin/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function logoutUnified(): Promise<void> {
  try {
    await customFetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // Ignore logout network errors when clearing client memory session
  }
}

export async function logoutAllDevices(): Promise<{ success: boolean; revokedSessions: number }> {
  return customFetch<{ success: boolean; revokedSessions: number }>('/api/auth/logout-all', {
    method: 'POST',
  });
}

export async function requestLecturerPasswordReset(email: string): Promise<{
  ok: boolean;
  message: string;
  previewResetCode?: string;
}> {
  return customFetch('/api/auth/lecturer/password-reset/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
}

export async function confirmLecturerPasswordReset(payload: {
  email: string;
  code: string;
  newPassword: string;
}): Promise<{ ok: boolean; revokedSessions: number }> {
  return customFetch('/api/auth/lecturer/password-reset/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export interface LearnedCourse {
  id?: string;
  courseCode: string;
  courseTitle: string;
  department: string;
  programme: string;
  programmeNames?: string[];
  level?: number;
}

export interface LearnedProgrammeRecord {
  id: string;
  name: string;
  code: string;
  departmentId: string;
  departmentName: string;
}

export interface LearnedLocation {
  id?: string;
  name: string;
  building?: string;
  lat: number | null;
  lng: number | null;
  radiusM: number;
}

export interface AcademicReferenceData {
  levels: number[];
  semesters: string[];
  currentAcademicYear: string;
  academicYears: string[];
  updatedAt: string;
  defaults: {
    attendanceThresholdPct: number;
    defaultRadiusM: number;
    maxRadiusM: number;
    allowLateStatus: boolean;
    lateAfterMinutesDefault: number;
    allowStaticCodes: boolean;
    rotatingCodeSeconds: number;
    privacyPolicyVersion: string;
    privacyPolicyText: string;
    consentNoticeText: string;
  };
}

export interface GlobalSessionItem extends SessionItem {
  courseCode: string;
  courseTitle: string;
}

export interface SessionActivityEvent {
  id: string;
  category: 'checkin' | 'manual_override' | 'review' | 'lifecycle';
  title: string;
  description: string;
  occurredAt: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  studentName: string | null;
  indexNumber: string | null;
  status: string | null;
  previousStatus: string | null;
  flags: string[];
  faceScore: string | null;
  distanceM: number | null;
}

export interface LecturerNotificationItem {
  id: string;
  type: 'unfinalised_session' | 'dispute' | 'photo_request' | 'reference_request' | 'announcement';
  title: string;
  detail: string;
  tone: 'warning' | 'success' | 'neutral';
  href: string;
  createdAt: string;
}

export const lecturerKeys = {
  profile: ['/api/lecturer/profile'] as const,
  notifications: ['/api/lecturer/notifications'] as const,
  lists: (type: string) => ['/api/lists', type] as const,
  classesFiltered: (includeArchived: boolean) => ['/api/classes', { includeArchived }] as const,
  allSessions: ['/api/sessions'] as const,
  sessionActivity: (sessionId: string) => ['/api/sessions', sessionId, 'activity'] as const,
  identity: (classId: string) => ['/api/classes', classId, 'identity'] as const,
  reportThreshold: (classId: string, threshold: number) =>
    ['/api/classes', classId, 'reports', 'summary', threshold] as const,
  academicTerms: ['/api/academic-terms'] as const,
};

export function useAcademicTerms() {
  return useQuery({
    queryKey: lecturerKeys.academicTerms,
    queryFn: () => customFetch<AcademicTermItem[]>('/api/academic-terms'),
  });
}

export function useLecturerNotifications(refetchInterval?: number | false) {
  return useQuery({
    queryKey: lecturerKeys.notifications,
    queryFn: () => customFetch<LecturerNotificationItem[]>('/api/lecturer/notifications'),
    refetchInterval,
  });
}

export function useCopyClass() {
  return useMutation({
    meta: { suppressActionErrorToast: true },
    mutationFn: ({
      classId,
      academicTermId,
      includeRoster = true,
    }: {
      classId: string;
      academicTermId: string;
      includeRoster?: boolean;
    }) =>
      customFetch<ClassItem>(`/api/classes/${classId}/copy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ academicTermId, includeRoster }),
      }),
  });
}

export function useLecturerProfile() {
  return useQuery({
    queryKey: lecturerKeys.profile,
    queryFn: () => customFetch<LecturerProfile>('/api/lecturer/profile'),
  });
}

export function useUpdateLecturerProfile() {
  return useMutation({
    meta: { suppressActionErrorToast: true },
    mutationFn: (data: Partial<Omit<LecturerProfile, 'userId' | 'reviewStatus' | 'emailVerified'>>) =>
      customFetch<LecturerProfile>('/api/lecturer/profile', {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
  });
}

export function useRegisterLecturer() {
  return useMutation({
    meta: { suppressActionErrorToast: true },
    mutationFn: (data: RegisterLecturerInput) =>
      customFetch<LecturerRegistrationStartResponse>('/api/lecturer/register', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  });
}

export function useVerifyLecturerRegistration() {
  return useMutation({
    meta: { suppressActionErrorToast: true },
    mutationFn: (data: { challengeId: string; code: string }) =>
      customFetch<AuthLoginSuccessResponse>('/api/lecturer/register/verify', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  });
}

export function useRegistrationDepartments() {
  return useQuery({
    queryKey: lecturerRegistrationDepartmentsKey,
    queryFn: () =>
      customFetch<LecturerRegistrationOptions>('/api/lecturer/register/departments'),
    retry: (failureCount, error) =>
      !(error instanceof ApiError && error.status < 500) && failureCount < 2,
  });
}

export function useLearnedDepartments() {
  return useQuery({
    queryKey: lecturerKeys.lists('departments'),
    queryFn: async () => (await customFetch<{ items: string[] }>('/api/lists/departments')).items,
  });
}

export function useLearnedProgrammes() {
  return useQuery({
    queryKey: lecturerKeys.lists('programmes'),
    queryFn: async () => (await customFetch<{ items: string[] }>('/api/lists/programmes')).items,
  });
}

export function useLearnedProgrammeRecords() {
  return useQuery({
    queryKey: [...lecturerKeys.lists('programmes'), 'records'] as const,
    queryFn: async () =>
      (await customFetch<{ items: string[]; records?: LearnedProgrammeRecord[] }>('/api/lists/programmes'))
        .records ?? [],
  });
}

export function useLearnedCourses() {
  return useQuery({
    queryKey: lecturerKeys.lists('courses'),
    queryFn: async () => (await customFetch<{ items: LearnedCourse[] }>('/api/lists/courses')).items,
  });
}

export function useLearnedLocations() {
  return useQuery({
    queryKey: lecturerKeys.lists('locations'),
    queryFn: async () => (await customFetch<{ items: LearnedLocation[] }>('/api/lists/locations')).items,
  });
}

export function useLearnedAcademic() {
  return useQuery({
    queryKey: lecturerKeys.lists('academic'),
    queryFn: () => customFetch<AcademicReferenceData>('/api/lists/academic'),
  });
}

export interface ReferenceRequestSubmissionResult {
  emailDeliveryStatus: 'sent' | 'partial' | 'failed' | 'not_configured';
  emailSentCount: number;
  emailFailedCount: number;
  emailDeliveryError?: string;
}

export function useSubmitReferenceRequest() {
  return useMutation({
    meta: { suppressActionErrorToast: true },
    mutationFn: (payload: {
      type: 'course' | 'location';
      departmentName?: string;
      programmeName?: string;
      level?: number;
      courseCode?: string;
      courseTitle?: string;
      locationName?: string;
      building?: string;
      note?: string;
    }) =>
      customFetch<ReferenceRequestSubmissionResult>('/api/lists/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
  });
}

export function useAllClasses(includeArchived: boolean) {
  return useQuery({
    queryKey: lecturerKeys.classesFiltered(includeArchived),
    queryFn: () =>
      customFetch<ClassItem[]>(
        includeArchived ? '/api/classes?includeArchived=true' : '/api/classes',
      ),
  });
}

export function useAllSessions(includeArchived = false) {
  return useQuery({
    queryKey: includeArchived
      ? [...lecturerKeys.allSessions, { includeArchived }]
      : lecturerKeys.allSessions,
    queryFn: () =>
      customFetch<GlobalSessionItem[]>(
        includeArchived ? '/api/sessions?includeArchived=true' : '/api/sessions',
      ),
  });
}

export function useClassIdentity(classId: string, enabled: boolean) {
  return useQuery({
    queryKey: lecturerKeys.identity(classId),
    queryFn: () => customFetch<RosterResponse>(`/api/classes/${classId}/identity`),
    enabled,
  });
}

export function useStudentPortrait(
  classId: string,
  indexNumber: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: [...lecturerKeys.identity(classId), 'portrait', indexNumber],
    queryFn: async () => {
      try {
        return await customFetch<Blob>(
          `/api/classes/${classId}/students/${encodeURIComponent(indexNumber)}/portrait`,
          { responseType: 'blob' },
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    enabled,
    gcTime: 0,
  });
}

export function useAddStudent() {
  return useMutation({
    meta: { suppressActionErrorToast: true },
    mutationFn: ({
      classId,
      data,
    }: {
      classId: string;
      data: { fullName: string; indexNumber: string; email: string; phone?: string | null };
    }) =>
      customFetch<RosterResponseWithEmail>(`/api/classes/${classId}/students`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  });
}

export function useCommitRoster() {
  return useMutation({
    mutationFn: ({
      classId,
      rows,
    }: {
      classId: string;
      rows: RosterRowInput[];
    }) =>
      customFetch<RosterResponseWithEmail>(`/api/classes/${classId}/roster/commit`, {
        method: 'POST',
        body: JSON.stringify({ rows }),
      }),
  });
}

export function useUpdateStudent() {
  return useMutation({
    meta: { suppressActionErrorToast: true },
    mutationFn: ({
      classId,
      indexNumber,
      data,
    }: {
      classId: string;
      indexNumber: string;
      data: { fullName?: string; email?: string; phone?: string | null };
    }) =>
      customFetch<RosterResponse>(
        `/api/classes/${classId}/students/${encodeURIComponent(indexNumber)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(data),
        },
      ),
  });
}

export function useRemoveStudent() {
  return useMutation({
    mutationFn: ({ classId, indexNumber }: { classId: string; indexNumber: string }) =>
      customFetch<RosterResponse>(
        `/api/classes/${classId}/students/${encodeURIComponent(indexNumber)}`,
        { method: 'DELETE' },
      ),
  });
}

export function useOpenSession() {
  return useMutation({
    mutationFn: (sessionId: string) =>
      customFetch<SessionItem>(`/api/sessions/${sessionId}/open`, { method: 'POST' }),
  });
}

export function useExtendSession() {
  return useMutation({
    mutationFn: ({ sessionId, minutes }: { sessionId: string; minutes: number }) =>
      customFetch<SessionItem>(`/api/sessions/${sessionId}/extend`, {
        method: 'POST',
        body: JSON.stringify({ minutes }),
      }),
  });
}

export function useReopenSession() {
  return useMutation({
    mutationFn: ({ sessionId, reason }: { sessionId: string; reason: string }) =>
      customFetch<SessionItem>(`/api/sessions/${sessionId}/reopen`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
  });
}

export interface CourseAnnouncementItem {
  id: string;
  classId: string;
  sessionId?: string | null;
  lecturerUserId: string;
  category: 'general' | 'schedule_update' | 'attendance_alert' | 'attendance_open' | 'cancelled' | string;
  title: string;
  message: string;
  sendEmail: boolean;
  sentEmailCount: number;
  failedEmailCount: number;
  emailStatus: string;
  createdAt: string;
  sessionTopic?: string | null;
  sessionStartsAt?: string | null;
  sessionStatus?: string | null;
}

export function useCancelSession() {
  return useMutation({
    mutationFn: ({
      sessionId,
      reason,
      notifyStudents = true,
      sendEmail = true,
    }: {
      sessionId: string;
      reason: string;
      notifyStudents?: boolean;
      sendEmail?: boolean;
    }) =>
      customFetch<SessionItem & { warnings?: string[] }>(`/api/sessions/${sessionId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason, notifyStudents, sendEmail }),
      }),
  });
}

export function useClassAnnouncements(classId: string) {
  return useQuery({
    queryKey: ['lecturer', 'class-announcements', classId] as const,
    queryFn: () => customFetch<CourseAnnouncementItem[]>(`/api/classes/${classId}/announcements`),
    enabled: Boolean(classId),
  });
}

export function useCreateClassAnnouncement() {
  return useMutation({
    mutationFn: ({
      classId,
      title,
      message,
      category = 'general',
      sessionId = null,
      sendEmail = true,
    }: {
      classId: string;
      title: string;
      message: string;
      category?: 'general' | 'schedule_update' | 'attendance_alert';
      sessionId?: string | null;
      sendEmail?: boolean;
    }) =>
      customFetch<CourseAnnouncementItem & { emailDelivery?: EmailDeliverySummary }>(
        `/api/classes/${classId}/announcements`,
        {
          method: 'POST',
          body: JSON.stringify({ title, message, category, sessionId, sendEmail }),
        },
      ),
  });
}

export function useClassReportThreshold(classId: string, threshold: number) {
  return useQuery({
    queryKey: lecturerKeys.reportThreshold(classId, threshold),
    queryFn: () =>
      customFetch<ClassReport>(
        `/api/classes/${classId}/reports/summary?threshold=${encodeURIComponent(threshold)}`,
      ),
  });
}

export function useSessionActivity(
  sessionId: string,
  refetchInterval?: number | false,
) {
  return useQuery({
    queryKey: lecturerKeys.sessionActivity(sessionId),
    queryFn: () => customFetch<SessionActivityEvent[]>(`/api/sessions/${sessionId}/activity`),
    enabled: Boolean(sessionId),
    refetchInterval,
  });
}

export function useSessionLiveEvents(sessionId: string, enabled = true): boolean {
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled || !sessionId) {
      setConnected(false);
      return undefined;
    }

    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    let hasLoggedError = false;

    const invalidateSessionQueries = () => {
      void queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(sessionId) });
      void queryClient.invalidateQueries({ queryKey: getGetSessionCodeQueryKey(sessionId) });
      void queryClient.invalidateQueries({ queryKey: getGetReviewQueueQueryKey(sessionId) });
      void queryClient.invalidateQueries({ queryKey: lecturerKeys.sessionActivity(sessionId) });
    };

    const connect = async () => {
      while (active) {
        controller = new AbortController();
        try {
          const response = await customFetchResponse(
            `/api/sessions/${sessionId}/live`,
            {
              headers: { Accept: 'text/event-stream' },
              signal: controller.signal,
            },
          );
          if (!response.ok) {
            throw new Error(`Session live updates returned HTTP ${response.status}.`);
          }
          if (!response.body) {
            throw new Error('Session live updates are unavailable in this browser.');
          }

          setConnected(true);
          hasLoggedError = false;
          invalidateSessionQueries();

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          while (active) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            let boundary = buffer.search(/\r?\n\r?\n/);
            while (boundary !== -1) {
              const event = buffer.slice(0, boundary);
              const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/)?.[0] ?? '\n\n';
              buffer = buffer.slice(boundary + separator.length);
              if (/^event:\s*refresh\s*$/m.test(event)) {
                invalidateSessionQueries();
              }
              boundary = buffer.search(/\r?\n\r?\n/);
            }
          }
        } catch (error) {
          if (active && !controller?.signal.aborted && !hasLoggedError) {
            console.error('Session live updates disconnected; polling fallback remains active.', error);
            hasLoggedError = true;
          }
        } finally {
          if (active) setConnected(false);
        }

        if (active) {
          await new Promise<void>((resolve) => {
            reconnectTimer = setTimeout(resolve, 3000);
          });
        }
      }
    };

    void connect();
    return () => {
      active = false;
      controller?.abort();
      if (reconnectTimer) clearTimeout(reconnectTimer);
    };
  }, [enabled, queryClient, sessionId]);

  return connected;
}

export interface BulkDecideRecordsInput {
  sessionId: string;
  recordIds: string[];
  status: 'present' | 'absent';
  note?: string;
}

export function bulkDecideRecords({
  sessionId,
  recordIds,
  status,
  note,
}: BulkDecideRecordsInput) {
  return customFetch<{ updatedCount: number }>(`/api/sessions/${sessionId}/bulk-decision`, {
    method: 'POST',
    body: JSON.stringify({ recordIds, status, note }),
  });
}

export function useBulkDecideRecords() {
  return useMutation({
    meta: { suppressActionErrorToast: true },
    mutationFn: bulkDecideRecords,
  });
}

export async function downloadApiFile(
  url: string,
  fallbackFilename: string,
  extraHeaders?: Record<string, string>,
): Promise<void> {
  const blob = await customFetch<Blob>(url, {
    responseType: 'blob',
    headers: extraHeaders,
  });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fallbackFilename;
  link.click();
  URL.revokeObjectURL(objectUrl);
}

