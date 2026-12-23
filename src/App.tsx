import { Suspense, createContext, lazy, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MutationCache, QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Route, Switch, Redirect, Link, useLocation, Router as WouterRouter } from 'wouter';
import { QRCodeSVG } from 'qrcode.react';
import {
  Activity, Archive, ArchiveRestore, ArrowLeft, ArrowRight, ArrowUpRight, Ban, BarChart3, Bell, BookOpen, ChevronsUpDown,
  CalendarDays, Check, CheckCircle2, Clock3, Copy, Download, Edit3, ExternalLink, Eye, EyeOff, FileSpreadsheet, FileText,
  GraduationCap, LayoutDashboard, LoaderCircle, LogOut, MapPin, Maximize2, Megaphone, Menu, Minimize2, Moon, Pin, PinOff, Plus, Printer, QrCode, Radio,
  RotateCcw, Search, Send, Settings, ShieldCheck, Smartphone, Sun, Trash2, UserPlus, Users, X,
  AlertTriangle, ClipboardList, RefreshCw,
} from 'lucide-react';
import {
  getGetAttendanceOverviewQueryKey, getGetClassQueryKey,
  getGetClassRosterQueryKey, getGetReviewQueueQueryKey,
  getGetSessionCodeQueryKey, getGetSessionQueryKey, getListClassesQueryKey,
  getListClassSessionsQueryKey, useCloseSession, useCreateClass,
  useCreateManualMark, useCreateSession, useDecideAttendanceRecord, useFinalizeSession,
  useGetAttendanceActivity, useGetAttendanceOverview, useGetClass,
  useGetClassRoster, useGetReviewQueue, useGetSession, useGetSessionCode, useListClasses,
  useListClassSessions, useUpdateClass,
} from '@workspace/api-client-react';
import type { AttendanceRecord, ClassItem, SessionInput } from '@workspace/api-client-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { ApiError, customFetch } from '@/api-client-react/custom-fetch';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { toast as dispatchToast, useToast } from '@/hooks/use-toast';
import {
  confirmLecturerPasswordReset, downloadApiFile, lecturerKeys, loginUnified, logoutUnified,
  requestLecturerPasswordReset, resendTwoFactor, useAcademicTerms, useAllClasses, useAllSessions, useBulkDecideRecords, useCancelSession, useClassAnnouncements, useCopyClass, useCreateClassAnnouncement, useExtendSession,
  useLearnedAcademic, useLearnedCourses, useLearnedDepartments, useLearnedLocations,
  lecturerRegistrationDepartmentsKey, useLearnedProgrammeRecords, useLecturerNotifications,
  useLecturerProfile, useOpenSession, useRegisterLecturer, useRegistrationDepartments, useReopenSession, useSessionActivity, useSubmitReferenceRequest,
  useSessionLiveEvents, useVerifyLecturerRegistration, verifyTwoFactor,
} from '@/lib/lecturerApi';
import { getStudentPhotoUrl } from '@/lib/studentPhotos';
import { exportClassRosterPdf, exportSessionSheetPdf } from '@/lib/reportPdf';
import { LocationPinPicker, type LocationPinValue } from '@/components/lecturer/LocationPinPicker';
import { RemoveStudentModal, RosterImportModal, SingleStudentModal } from '@/components/lecturer/RosterTools';
import { IdentityCheckTab } from '@/components/lecturer/IdentityCheckTab';
import { SessionsPageContent } from '@/components/lecturer/SessionsPage';
import { SettingsPageContent } from '@/components/lecturer/SettingsPage';
import { ReportCardEnhanced, ReportsControls } from '@/components/lecturer/ReportsSection';
import { HistoryPageContent } from '@/components/lecturer/HistoryPage';
import { ReviewQueuePanel } from '@/components/lecturer/ReviewQueuePanel';
import { SessionActivityTimeline } from '@/components/lecturer/SessionActivityTimeline';
import { SessionProgressChart } from '@/components/lecturer/SessionProgressChart';
const StudentCheckinPage = lazy(() =>
  import('@/components/student/StudentCheckinPage').then((m) => ({ default: m.StudentCheckinPage })),
);
import {
  AdminAuthProvider,
  AdminGuard,
  AdminPortal,
  setMemoryAuthToken,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_USER_ID,
  useAdminAuth,
} from '@/components/admin/AdminPortal';
import NotFound from '@/pages/not-found';
import './index.css';

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      if (
        mutation.options.onError ||
        mutation.options.meta?.suppressActionErrorToast === true
      ) {
        return;
      }

      const description =
        error instanceof Error && error.message.trim()
          ? error.message
          : 'Please try again. If the problem continues, contact support.';
      dispatchToast({
        title: 'Action could not be completed',
        description,
        variant: 'destructive',
      });
    },
  }),
});
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

interface AppUser {
  id: string;
  fullName: string;
  firstName: string;
  primaryEmailAddress: { emailAddress: string };
}

interface AppAuthValue {
  isSignedIn: boolean;
  isAuthReady: boolean;
  authRestoreError: string | null;
  user: AppUser | null;
  setUser: (user: AppUser | null) => void;
  signOut: () => void;
  signIn: () => void;
  retryAuthRestore: () => void;
}

const AppAuthContext = createContext<AppAuthValue>({
  isSignedIn: false,
  isAuthReady: false,
  authRestoreError: null,
  user: null,
  setUser: () => { },
  signOut: () => { },
  signIn: () => { },
  retryAuthRestore: () => { },
});

export function useUser() {
  return useContext(AppAuthContext);
}

export function useClerk() {
  const ctx = useContext(AppAuthContext);
  return {
    signOut: ctx.signOut,
    addListener: () => () => { },
  };
}

export function Show({ when, children }: { when: 'signed-in' | 'signed-out'; children: ReactNode }) {
  const { isAuthReady, isSignedIn } = useUser();
  if (!isAuthReady) return null;
  if (when === 'signed-in' && isSignedIn) return <>{children}</>;
  if (when === 'signed-out' && !isSignedIn) return <>{children}</>;
  return null;
}

function AuthErrorNotice({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div
      className="mb-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/90 p-3.5 text-rose-950 shadow-sm dark:border-rose-900/70 dark:bg-rose-950/30 dark:text-rose-100"
      role="alert"
      aria-live="assertive"
      data-testid="auth-error"
    >
      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300">
        <AlertTriangle size={17} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">We couldn’t complete that</p>
        <p className="mt-0.5 text-sm leading-5 text-rose-800 dark:text-rose-200">{message}</p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded-md p-1 text-rose-600 transition hover:bg-rose-100 hover:text-rose-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:text-rose-300 dark:hover:bg-rose-900/50 dark:hover:text-rose-100"
        aria-label="Dismiss error message"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

function getAuthErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const data = error.data;
    if (data && typeof data === 'object' && 'error' in data) {
      const message = data.error;
      if (typeof message === 'string' && message.trim()) return message;
    }
    return error.status >= 500
      ? 'The service is temporarily unavailable. Please try again.'
      : fallback;
  }
  if (error instanceof TypeError) {
    return 'Could not connect to Rollcallgo. Check your connection and try again.';
  }
  return fallback;
}

function SignInPage() {
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const { signIn, setUser } = useUser();
  const { adminSignIn } = useAdminAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [twoFactorAccountType, setTwoFactorAccountType] = useState<'admin' | 'lecturer' | null>(null);
  const [twoFactorEmailHint, setTwoFactorEmailHint] = useState('');
  const [challengeExpiresAt, setChallengeExpiresAt] = useState<number | null>(null);
  const [resendAvailableAt, setResendAvailableAt] = useState<number | null>(null);
  const [twoFactorNotice, setTwoFactorNotice] = useState('');
  const [clockNow, setClockNow] = useState(Date.now());
  const [resetMode, setResetMode] = useState<'request' | 'confirm' | null>(null);
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetSuccessMsg, setResetSuccessMsg] = useState('');

  const handleAuthSuccess = (res: Awaited<ReturnType<typeof loginUnified>>) => {
    if ('challengeId' in res) {
      setChallengeId(res.challengeId);
      setTwoFactorAccountType(res.accountType);
      setTwoFactorEmailHint(res.emailHint ?? email);
      setChallengeExpiresAt(res.expiresAt ? Date.parse(res.expiresAt) : null);
      setResendAvailableAt(res.resendAvailableAt ? Date.parse(res.resendAvailableAt) : null);
      setClockNow(Date.now());
      setTwoFactorCode('');
      setFormError('');
      setTwoFactorNotice('');
      return;
    }

    qc.invalidateQueries({ queryKey: ['auth-status'] });
    if (res.accountType === 'admin') {
      if (
        res.user.role !== 'super_admin' ||
        res.user.id !== SUPER_ADMIN_USER_ID ||
        res.user.email.toLowerCase() !== SUPER_ADMIN_EMAIL
      ) {
        setFormError('Only the Super Admin account can access the administrator portal.');
        return;
      }
      adminSignIn(
        {
          id: res.user.id,
          fullName: res.user.fullName,
          email: res.user.email,
          role: 'super_admin',
          departments: res.user.departments,
        },
        res.token,
        res.sessionTimeoutMinutes,
      );
      setLocation('/admin/dashboard');
      return;
    }

    window.localStorage.removeItem('rollcallgo-admin-session');
    setMemoryAuthToken(null);
    setUser({
      id: res.user.id,
      fullName: res.user.fullName,
      firstName: res.user.fullName.split(/\s+/)[0] || 'Lecturer',
      primaryEmailAddress: { emailAddress: res.user.email },
    });
    signIn();
    qc.invalidateQueries({ queryKey: lecturerKeys.profile });
    setLocation('/app');
  };

  const loginMutation = useMutation({
    mutationFn: loginUnified,
    onSuccess: handleAuthSuccess,
    onError: (err) => {
      setFormError(getAuthErrorMessage(err, 'Unable to sign in. Please try again.'));
    },
  });

  const verifyMutation = useMutation({
    mutationFn: verifyTwoFactor,
    onSuccess: handleAuthSuccess,
    onError: (err) => {
      setFormError(getAuthErrorMessage(err, 'We could not verify that code. Check it and try again.'));
    },
  });

  const resendMutation = useMutation({
    mutationFn: resendTwoFactor,
    onSuccess: (result) => {
      setTwoFactorEmailHint(result.emailHint);
      setChallengeExpiresAt(Date.parse(result.expiresAt));
      setResendAvailableAt(Date.parse(result.resendAvailableAt));
      setClockNow(Date.now());
      setTwoFactorCode('');
      setFormError('');
      setTwoFactorNotice('A new verification code has been sent.');
    },
    onError: (err) => {
      setFormError(getAuthErrorMessage(err, 'Unable to resend the verification code.'));
    },
  });

  const resetRequestMutation = useMutation({
    mutationFn: requestLecturerPasswordReset,
    onSuccess: (result) => {
      setFormError('');
      setResetMode('confirm');
      setResetCode(result.previewResetCode ?? '');
      setResetSuccessMsg(
        result.previewResetCode
          ? `Development reset code: ${result.previewResetCode}`
          : result.message,
      );
    },
    onError: (err) => {
      setFormError(getAuthErrorMessage(err, 'Unable to send the password reset code. Please try again.'));
    },
  });

  const resetConfirmMutation = useMutation({
    mutationFn: confirmLecturerPasswordReset,
    onSuccess: () => {
      setFormError('');
      setPassword(resetNewPassword);
      setResetSuccessMsg('Password updated. Sign in with your new password below.');
      setResetMode(null);
      setResetCode('');
      setResetNewPassword('');
    },
    onError: (err) => {
      setFormError(getAuthErrorMessage(err, 'Could not verify the reset code. Check it and try again.'));
    },
  });

  const isBusy =
    loginMutation.isPending ||
    verifyMutation.isPending ||
    resendMutation.isPending ||
    resetRequestMutation.isPending ||
    resetConfirmMutation.isPending;
  const codeRemainingSeconds = challengeExpiresAt
    ? Math.max(0, Math.ceil((challengeExpiresAt - clockNow) / 1000))
    : null;
  const resendRemainingSeconds = resendAvailableAt
    ? Math.max(0, Math.ceil((resendAvailableAt - clockNow) / 1000))
    : null;

  useEffect(() => {
    if (!challengeId) return undefined;
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [challengeId]);

  const handleSignIn = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (challengeId) {
      if (!twoFactorCode.trim()) {
        setFormError('Enter your 6-digit verification code.');
        return;
      }
      verifyMutation.mutate({ challengeId, code: twoFactorCode.trim() });
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setFormError('Enter your email address.');
      return;
    }

    if (!password) {
      setFormError('Enter your password.');
      return;
    }

    loginMutation.mutate({
      email: trimmedEmail,
      password,
      accountType: 'auto',
    });
  };

  return (
    <AuthFrame>
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <h1 className="font-serif text-4xl font-semibold tracking-[-0.045em] text-[#15171a]">Welcome back</h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            Sign in with your email address and password
          </p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Good to see you again. Your workspace opens automatically after sign-in.
          </p>
        </div>


        {resetSuccessMsg && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/20 p-3 text-xs text-emerald-900 dark:text-emerald-200 mb-4">
            {resetSuccessMsg}
          </div>
        )}

        {formError && (
          <AuthErrorNotice message={formError} onDismiss={() => setFormError('')} />
        )}

        {challengeId ? (
          <form onSubmit={handleSignIn} className="space-y-4">
            <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50 p-3 text-sm text-gray-900 dark:text-gray-100">
              {twoFactorAccountType === 'lecturer'
                ? <>We sent a sign-in code to <strong>{twoFactorEmailHint}</strong>.</>
                : <>A verification challenge was issued for <strong>{twoFactorEmailHint}</strong>.</>}
              {codeRemainingSeconds !== null && (
                <p className="mt-2 text-xs text-gray-600 dark:text-gray-400" aria-live="polite">
                  {codeRemainingSeconds > 0
                    ? `Code expires in ${Math.floor(codeRemainingSeconds / 60)}:${String(codeRemainingSeconds % 60).padStart(2, '0')}.`
                    : 'This code has expired. Sign in again to request a new one.'}
                </p>
              )}
            </div>
            {twoFactorNotice && (
              <p className="text-sm text-gray-700 dark:text-gray-300" role="status">{twoFactorNotice}</p>
            )}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">6-digit verification code</label>
              <input
                className="field font-mono text-center tracking-widest"
                value={twoFactorCode}
                onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                data-testid="input-signin-2fa"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setChallengeId(null);
                  setTwoFactorAccountType(null);
                  setTwoFactorEmailHint('');
                  setChallengeExpiresAt(null);
                  setResendAvailableAt(null);
                  setTwoFactorCode('');
                  setFormError('');
                  setTwoFactorNotice('');
                }}
                className="btn btn-outline flex-1"
              >
                Back to sign in
              </button>
              <button
                type="submit"
                disabled={isBusy || codeRemainingSeconds === 0}
                className="btn flex-1 rounded-xl bg-[#151515] py-3 text-white hover:bg-[#2b2b2b] disabled:pointer-events-none disabled:opacity-50"
                data-testid="button-verify-2fa-submit"
              >
                {isBusy ? <LoaderCircle size={15} className="animate-spin" /> : null}
                Verify & Sign in
              </button>
            </div>
            {twoFactorAccountType === 'lecturer' && (
              <button
                type="button"
                onClick={() => resendMutation.mutate({ challengeId })}
                disabled={isBusy || !resendRemainingSeconds || codeRemainingSeconds === 0}
                className="w-full text-sm font-medium text-gray-700 underline decoration-gray-400 underline-offset-4 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-300"
                data-testid="button-resend-signin-2fa"
              >
                {resendMutation.isPending
                  ? 'Sending a new code...'
                  : resendRemainingSeconds
                    ? `Resend code in ${resendRemainingSeconds}s`
                    : 'Resend code'}
              </button>
            )}
          </form>
        ) : (
          <form onSubmit={handleSignIn} className="auth-form space-y-3">
            {resetMode ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50 p-3 text-xs text-gray-600 dark:text-gray-400">
                  {resetMode === 'request'
                    ? 'Enter your registered email address to request a 6-digit password reset code.'
                    : 'Enter the 6-digit reset code and choose a new password (6+ characters).'}
                </div>

                {resetMode === 'request' ? (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Email address</label>
                      <input
                        className="field"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        required
                        data-testid="input-reset-email"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setResetMode(null);
                          setFormError('');
                        }}
                        className="btn btn-outline flex-1"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || !email.trim()}
                        onClick={() => {
                          setFormError('');
                          resetRequestMutation.mutate(email.trim());
                        }}
                        className="btn btn-primary flex-1"
                        data-testid="button-send-reset-code"
                      >
                        {resetRequestMutation.isPending ? <LoaderCircle size={15} className="animate-spin" /> : null}
                        Send reset code
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">6-digit reset code</label>
                      <input
                        className="field font-mono text-center tracking-widest"
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        maxLength={6}
                        placeholder="123456"
                        data-testid="input-reset-code"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">New password (6+ characters)</label>
                      <input
                        className="field"
                        type="password"
                        value={resetNewPassword}
                        onChange={(e) => setResetNewPassword(e.target.value)}
                        placeholder="Enter new password"
                        data-testid="input-reset-new-password"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setResetMode(null);
                          setFormError('');
                        }}
                        className="btn btn-outline flex-1"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || !resetCode.trim() || resetNewPassword.length < 6}
                        onClick={() => {
                          setFormError('');
                          resetConfirmMutation.mutate({
                            email: email.trim(),
                            code: resetCode.trim(),
                            newPassword: resetNewPassword,
                          });
                        }}
                        className="btn btn-primary flex-1"
                        data-testid="button-confirm-reset-password"
                      >
                        {resetConfirmMutation.isPending ? <LoaderCircle size={15} className="animate-spin" /> : null}
                        Update password
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Email Address</label>
                  <input
                    className="field"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    required
                    data-testid="input-signin-email"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setFormError('');
                        setResetSuccessMsg('');
                        setResetMode('request');
                      }}
                      className="text-xs font-semibold text-[#171717] hover:underline cursor-pointer"
                      data-testid="button-forgot-password"
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      className="field pr-10"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      required
                      data-testid="input-signin-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="remember"
                    className="rounded border-gray-300"
                  />
                  <label htmlFor="remember" className="text-sm text-gray-600 dark:text-gray-400">
                    Remember me
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="btn w-full rounded-xl bg-[#151515] py-3 text-white hover:bg-[#2b2b2b]"
                  data-testid="button-sign-in-submit"
                >
                  {isBusy ? <LoaderCircle size={15} className="animate-spin" /> : null}
                  Sign In
                  <ArrowRight size={15} />
                </button>
              </>
            )}
          </form>
        )}

        {!challengeId && (
          <div className="mt-6 border-t border-gray-200 dark:border-gray-700 pt-4">
            <p className="pt-2 text-center text-sm text-gray-600 dark:text-gray-400">
              New lecturer?{' '}
              <Link href="/sign-up" className="font-semibold text-[#171717] hover:underline">
                Create your account
              </Link>
            </p>
          </div>
        )}
      </div>
    </AuthFrame>
  );

}

function SignUpPage() {
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const { signIn, setUser } = useUser();
  const learnedDepts = useRegistrationDepartments();
  const register = useRegisterLecturer();
  const verifyRegistration = useVerifyLecturerRegistration();

  const [staffId, setStaffId] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegistrationPassword, setShowRegistrationPassword] = useState(false);
  const [showRegistrationPasswordConfirmation, setShowRegistrationPasswordConfirmation] = useState(false);
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [departmentSearch, setDepartmentSearch] = useState('');
  const [departmentMenuOpen, setDepartmentMenuOpen] = useState(false);
  const [challengeId, setChallengeId] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [previewVerificationCode, setPreviewVerificationCode] = useState('');
  const [formError, setFormError] = useState('');
  const [agreeToTerms, setAgreeToTerms] = useState(false);

  const availableDepartments = learnedDepts.data?.items ?? [];
  const allowedStaffDomains = learnedDepts.data?.allowedDomains ?? [];
  const allowPersonalEmails = learnedDepts.data?.allowPersonalEmails ?? false;
  const emailDomain = email.trim().toLowerCase().split('@')[1] ?? '';
  const emailDomainError =
    !allowPersonalEmails &&
      emailDomain &&
      allowedStaffDomains.length > 0 &&
      !allowedStaffDomains.some((domain) => domain.toLowerCase() === emailDomain)
      ? `Use an approved institutional email domain: ${allowedStaffDomains.map((domain) => `@${domain}`).join(', ')}.`
      : '';
  const matchingDepartments = availableDepartments.filter((department) =>
    department.toLowerCase().includes(departmentSearch.trim().toLowerCase()),
  );

  const addDepartment = (department: string) => {
    if (department) {
      setSelectedDepartments((previous) =>
        previous.includes(department) ? previous : [...previous, department],
      );
    }
  };

  const removeDepartment = (department: string) => {
    setSelectedDepartments((previous) => previous.filter((item) => item !== department));
  };

  const handleRegister = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (learnedDepts.isError) {
      setFormError('Could not load active departments. Please try again.');
      return;
    }
    if (!staffId.trim()) {
      setFormError('Enter your staff ID.');
      return;
    }
    if (selectedDepartments.length === 0) {
      setFormError('Select at least one active department from the institutional list.');
      return;
    }
    if (emailDomainError) {
      setFormError(emailDomainError);
      return;
    }

    if (password.trim().length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }
    if (password.trim() !== confirmPassword.trim()) {
      setFormError('Passwords do not match.');
      return;
    }

    register.mutate(
      {
        staffId: staffId.trim(),
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        departments: selectedDepartments,
        password: password.trim(),
      },
      {
        onSuccess: (challenge) => {
          setChallengeId(challenge.challengeId);
          setPreviewVerificationCode(challenge.previewVerificationCode ?? '');
          setVerificationCode('');
        },
        onError: (err) => {
          setFormError(getAuthErrorMessage(err, 'Could not begin lecturer registration. Please try again.'));
        },
      },
    );
  };

  const handleVerifyRegistration = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    verifyRegistration.mutate(
      { challengeId, code: verificationCode.trim() },
      {
        onSuccess: (result) => {
          qc.invalidateQueries({ queryKey: lecturerKeys.profile });
          qc.invalidateQueries({ queryKey: lecturerKeys.lists('departments') });
          setUser({
            id: result.user.id,
            fullName: result.user.fullName,
            firstName: result.user.fullName.split(/\s+/)[0] || 'Lecturer',
            primaryEmailAddress: { emailAddress: result.user.email },
          });
          signIn();
          setLocation('/app');
        },
        onError: (err) => {
          setFormError(getAuthErrorMessage(err, 'Could not verify your email address. Check the code and try again.'));
        },
      },
    );
  };

  return (
    <AuthFrame>
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <h1 className="font-serif text-4xl font-semibold tracking-[-0.045em] text-[#15171a]">
            {challengeId ? 'Verify your email' : 'Create an account'}
          </h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            {challengeId
              ? `Enter the 6-digit code sent to ${email}.`
              : 'Set up your lecturer profile and start managing attendance.'}
          </p>
        </div>

        {formError && (
          <AuthErrorNotice message={formError} onDismiss={() => setFormError('')} />
        )}

        {challengeId ? (
          <form onSubmit={handleVerifyRegistration} className="auth-form space-y-3">
            {previewVerificationCode && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" role="status">
                Development verification code: <strong>{previewVerificationCode}</strong>
              </p>
            )}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1" htmlFor="registration-code">
                Verification code
              </label>
              <input
                id="registration-code"
                className="field"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="Enter your 6-digit code"
                required
                data-testid="input-register-verification-code"
              />
            </div>
            <button
              type="submit"
              disabled={verifyRegistration.isPending || verificationCode.length !== 6}
              className="btn w-full rounded-xl bg-[#151515] py-3 text-white hover:bg-[#2b2b2b]"
            >
              {verifyRegistration.isPending ? <LoaderCircle size={15} className="animate-spin" /> : null}
              Verify email <ArrowRight size={15} />
            </button>
            <button
              type="button"
              onClick={() => {
                setChallengeId('');
                setPreviewVerificationCode('');
                setVerificationCode('');
              }}
              disabled={verifyRegistration.isPending}
              className="w-full py-2 text-sm font-medium text-gray-600 hover:text-gray-900"
            >
              Back to account details
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="auth-form space-y-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1" htmlFor="register-staff-id">
                Staff ID
              </label>
              <input
                id="register-staff-id"
                className="field"
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
                placeholder="Your institutional staff ID"
                autoComplete="username"
                required
                data-testid="input-register-staff-id"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1" htmlFor="register-fullname">
                Full Name
              </label>
              <input
                id="register-fullname"
                className="field"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                autoComplete="name"
                required
                data-testid="input-register-fullname"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1" htmlFor="register-email">
                {allowPersonalEmails ? 'Email Address' : 'Institutional Email Address'}
              </label>
              <input
                id="register-email"
                className="field"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFormError('');
                }}
                placeholder={
                  allowPersonalEmails
                    ? 'name@example.com'
                    : allowedStaffDomains.length === 1
                      ? `name@${allowedStaffDomains[0]}`
                      : 'name@your-institution.edu'
                }
                autoComplete="email"
                aria-invalid={Boolean(emailDomainError)}
                aria-describedby="register-email-domain-hint"
                required
                data-testid="input-register-email"
              />
              <p
                id="register-email-domain-hint"
                className={`mt-1 text-xs ${emailDomainError ? 'text-red-600' : 'text-gray-500'}`}
                aria-live="polite"
              >
                {emailDomainError ||
                  (allowPersonalEmails
                    ? 'Any valid email address is accepted. You must verify access before your account is created.'
                    : allowedStaffDomains.length > 0
                      ? `Use an approved staff email domain: ${allowedStaffDomains.map((domain) => `@${domain}`).join(', ')}.`
                      : 'Use your email address.')}
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1" htmlFor="register-phone">
                Phone Number
              </label>
              <input
                id="register-phone"
                className="field"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Your phone number"
                autoComplete="tel"
                required
                data-testid="input-register-phone"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1" htmlFor="register-password">
                Password (at least 6 characters)
              </label>
              <div className="relative">
                <input
                  id="register-password"
                  className="field pr-11"
                  type={showRegistrationPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Set a sign-in password"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  data-testid="input-register-password"
                />
                <button
                  type="button"
                  onClick={() => setShowRegistrationPassword((visible) => !visible)}
                  className="absolute inset-y-0 right-3 flex items-center text-gray-500 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b88937]"
                  aria-label={showRegistrationPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showRegistrationPassword}
                  data-testid="button-toggle-register-password"
                >
                  {showRegistrationPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>
            <div>
              <label
                className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1"
                htmlFor="register-confirm-password"
              >
                Confirm Password
              </label>
              <div className="relative">
                <input
                  id="register-confirm-password"
                  className="field pr-11"
                  type={showRegistrationPasswordConfirmation ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Enter your password again"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  aria-invalid={Boolean(confirmPassword) && password.trim() !== confirmPassword.trim()}
                  aria-describedby="register-password-confirmation"
                  data-testid="input-register-password-confirm"
                />
                <button
                  type="button"
                  onClick={() => setShowRegistrationPasswordConfirmation((visible) => !visible)}
                  className="absolute inset-y-0 right-3 flex items-center text-gray-500 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b88937]"
                  aria-label={showRegistrationPasswordConfirmation ? 'Hide confirmation password' : 'Show confirmation password'}
                  aria-pressed={showRegistrationPasswordConfirmation}
                  data-testid="button-toggle-register-password-confirm"
                >
                  {showRegistrationPasswordConfirmation ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              <p
                id="register-password-confirmation"
                className={`mt-1 text-xs ${confirmPassword && password.trim() !== confirmPassword.trim()
                  ? 'text-red-600'
                  : 'text-gray-500'
                  }`}
                aria-live="polite"
              >
                {confirmPassword && password.trim() !== confirmPassword.trim()
                  ? 'Passwords do not match.'
                  : 'Re-enter your password to confirm it.'}
              </p>
            </div>
            <div>
              <label
                htmlFor="register-departments"
                className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                Department(s)
              </label>
              {learnedDepts.isPending ? (
                <p className="text-sm text-gray-500">Loading active departments...</p>
              ) : learnedDepts.isError ? (
                <div className="space-y-2" role="alert" data-testid="register-departments-error">
                  <p className="text-sm text-red-600">
                    Could not load active departments.
                    {learnedDepts.error instanceof Error ? ` ${learnedDepts.error.message}` : ' Check your connection and try again.'}
                  </p>
                  <button
                    type="button"
                    disabled={learnedDepts.isFetching}
                    onClick={() => {
                      setFormError('');
                      void learnedDepts.refetch();
                    }}
                    className="text-sm font-semibold text-[#171717] underline underline-offset-2 disabled:opacity-50"
                    data-testid="button-retry-register-departments"
                  >
                    {learnedDepts.isFetching ? 'Retrying…' : 'Retry loading departments'}
                  </button>
                </div>
              ) : availableDepartments.length === 0 ? (
                <p className="text-sm text-gray-500" role="status">
                  No active departments are available. Ask the administrator to add and activate a department.
                </p>
              ) : (
                <>
                  <Popover
                    open={departmentMenuOpen}
                    onOpenChange={(open) => {
                      setDepartmentMenuOpen(open);
                      if (!open) setDepartmentSearch('');
                    }}
                  >
                    <PopoverTrigger asChild>
                      <button
                        id="register-departments"
                        type="button"
                        className="field flex items-center justify-between gap-3 text-left focus-visible:ring-2 focus-visible:ring-[#b88937]"
                        aria-label="Select departments you teach"
                        data-testid="select-register-departments"
                      >
                        <span className="min-w-0 truncate font-medium">
                          {selectedDepartments.length === 0
                            ? 'Select departments you teach'
                            : selectedDepartments.length === 1
                              ? selectedDepartments[0]
                              : `${selectedDepartments.length} departments selected`}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {selectedDepartments.length > 0 && (
                            <span className="rounded-full bg-[#f3ead7] px-2 py-0.5 text-xs font-semibold text-[#72571f]">
                              {selectedDepartments.length}
                            </span>
                          )}
                          <ChevronsUpDown size={16} className="text-gray-500" aria-hidden="true" />
                        </span>
                      </button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      sideOffset={6}
                      className="z-[70] overflow-hidden rounded-xl border border-gray-200 bg-white p-0 shadow-xl"
                      style={{ width: 'var(--radix-popover-trigger-width)' }}
                    >
                      <div className="border-b border-gray-100 p-3">
                        <div className="relative">
                          <Search
                            size={15}
                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                            aria-hidden="true"
                          />
                          <input
                            type="search"
                            className="h-10 w-full rounded-lg border border-gray-200 bg-gray-50 pl-9 pr-3 text-sm text-gray-800 outline-none transition placeholder:text-gray-400 focus:border-[#b88937] focus:ring-2 focus:ring-[#b88937]/15"
                            value={departmentSearch}
                            onChange={(event) => setDepartmentSearch(event.target.value)}
                            placeholder="Search departments"
                            aria-label="Search departments"
                          />
                        </div>
                        <p className="mt-2 px-1 text-xs text-gray-500">
                          Select every department you teach.
                        </p>
                      </div>
                      <div
                        role="group"
                        aria-label="Available departments"
                        className="max-h-56 overflow-y-auto p-2"
                      >
                        {matchingDepartments.length > 0 ? (
                          matchingDepartments.map((department) => {
                            const isSelected = selectedDepartments.includes(department);
                            return (
                              <button
                                key={department}
                                type="button"
                                role="checkbox"
                                aria-checked={isSelected}
                                onClick={() =>
                                  isSelected
                                    ? removeDepartment(department)
                                    : addDepartment(department)
                                }
                                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b88937] ${isSelected
                                  ? 'bg-[#fbf7ee] text-[#29251d]'
                                  : 'text-gray-700 hover:bg-gray-50'
                                  }`}
                              >
                                <span
                                  className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${isSelected
                                    ? 'border-[#171717] bg-[#171717] text-white'
                                    : 'border-gray-300 bg-white'
                                    }`}
                                  aria-hidden="true"
                                >
                                  {isSelected && <Check size={12} strokeWidth={3} />}
                                </span>
                                <span className="min-w-0 flex-1 truncate">{department}</span>
                                {isSelected && (
                                  <span className="text-xs font-medium text-[#8a6c2d]">Selected</span>
                                )}
                              </button>
                            );
                          })
                        ) : (
                          <p className="px-3 py-6 text-center text-sm text-gray-500">
                            No matches for: {departmentSearch.trim()}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center justify-between border-t border-gray-100 px-3 py-2.5">
                        <span className="text-xs text-gray-500">
                          {selectedDepartments.length} selected
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedDepartments([])}
                          disabled={selectedDepartments.length === 0}
                          className="text-xs font-semibold text-[#72571f] transition hover:text-[#171717] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Clear selection
                        </button>
                      </div>
                    </PopoverContent>
                  </Popover>
                  {selectedDepartments.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-2" aria-label="Selected departments">
                      {selectedDepartments.map((department) => (
                        <li
                          key={department}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#eadfc7] bg-[#fbf7ee] py-1 pl-3 pr-1 text-xs font-medium text-[#51462f]"
                        >
                          <span>{department}</span>
                          <button
                            type="button"
                            onClick={() => removeDepartment(department)}
                            className="grid h-6 w-6 place-items-center rounded-full text-[#72571f] transition hover:bg-[#eee3cc] hover:text-[#171717] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b88937]"
                            aria-label={`Remove ${department}`}
                          >
                            <X size={13} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-1 text-xs text-gray-500">
                    Select every department you teach.
                  </p>
                </>
              )}
            </div>
            <div className="flex items-start gap-2">
              <input
                type="checkbox"
                id="terms"
                checked={agreeToTerms}
                onChange={(e) => setAgreeToTerms(e.target.checked)}
                className="mt-0.5 rounded border-gray-300"
                required
              />
              <label htmlFor="terms" className="text-sm text-gray-600 dark:text-gray-400">
                I agree to the <Link href="#" className="text-[#171717] hover:underline">Terms & Privacy Policy</Link>
              </label>
            </div>
            <button
              type="submit"
              disabled={
                register.isPending ||
                !agreeToTerms ||
                learnedDepts.isPending ||
                availableDepartments.length === 0 ||
                Boolean(emailDomainError) ||
                password.trim().length < 6 ||
                password.trim() !== confirmPassword.trim()
              }
              className="btn w-full rounded-xl bg-[#151515] py-3 text-white hover:bg-[#2b2b2b]"
              data-testid="button-register-submit"
            >
              {register.isPending ? <LoaderCircle size={15} className="animate-spin" /> : null}
              Continue to email verification <ArrowRight size={15} />
            </button>
          </form>
        )}

        <div className="mt-6 border-t border-gray-200 dark:border-gray-700 pt-4">
          <p className="mt-4 text-center text-sm text-gray-600 dark:text-gray-400">
            Already registered?{' '}
            <Link href="/sign-in" className="font-semibold text-[#171717] hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </AuthFrame>
  );
}

function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <main className="auth-shell bg-white text-[#15171a]">
      <div className="auth-layout">
        <aside className="auth-image-panel relative isolate flex overflow-hidden bg-[#111d32]">
          <img
            src="/lecture-hall.jpg"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-[#101729]/65 via-[#101729]/45 to-[#101729]/75" />
          <div aria-hidden="true" className="auth-ambient-glow" />
          <Link href="/" className="relative z-10 inline-flex w-fit items-center gap-3" aria-label="Rollcallgo home">
            <img src="/attendiq-mark.png" alt="" className="h-11 w-11 object-contain" />
            <span className="text-xl font-extrabold tracking-[-0.04em] text-white">Rollcallgo</span>
          </Link>
          <div className="auth-promo relative z-10 max-w-lg">
            <div className="auth-promo-kicker">Attendance, in sync</div>
            <h2 className="font-serif text-3xl font-semibold leading-tight tracking-[-0.04em] text-white sm:text-4xl">
              Attendance that keeps every <span className="auth-promo-highlight">class in focus.</span>
            </h2>
            <p className="mt-4 max-w-md text-sm leading-6 text-white/75 sm:text-base sm:leading-7">
              Run class check-ins, review uncertain records, and leave the final attendance decision with lecturers.
            </p>
          </div>
          <div className="auth-feature-row">
            <div className="auth-feature">
              <span className="auth-feature-icon"><Radio size={17} aria-hidden="true" /></span>
              <span>
                <strong>Live check-ins</strong>
                <small>Simple class entry</small>
              </span>
            </div>
            <div className="auth-feature">
              <span className="auth-feature-icon"><ShieldCheck size={17} aria-hidden="true" /></span>
              <span>
                <strong>Lecturer-led</strong>
                <small>People make the final call</small>
              </span>
            </div>
          </div>
        </aside>
        <section className="auth-content flex min-w-0 items-center justify-center">
          <div className="w-full max-w-[500px]">
            {children}
          </div>
        </section>
      </div>
    </main>
  );
}

function Mark({ light = false }: { light?: boolean }) {
  return (
    <span className={`grid h-9 w-9 place-items-center rounded-xl ${light ? 'bg-accent text-sidebar' : 'bg-primary text-primary-foreground'}`}>
      <GraduationCap size={19} strokeWidth={2.1} />
    </span>
  );
}

function Home() {
  useEffect(() => {
    const revealElements = document.querySelectorAll<HTMLElement>('.home-reveal');
    if (!('IntersectionObserver' in window)) {
      revealElements.forEach((element) => element.classList.add('is-visible'));
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    revealElements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  const workflow = [
    {
      icon: QrCode,
      title: 'Prepare the session',
      description: 'Organize your classes and roster, then open a session with a rotating check-in code.',
    },
    {
      icon: ShieldCheck,
      title: 'Review each record',
      description: 'See check-ins that need attention, assess the available context, and record your decision.',
    },
    {
      icon: BarChart3,
      title: 'Understand attendance',
      description: 'Follow class participation over time and prepare clear records for reporting.',
    },
  ];

  return (
    <main className="min-h-[100dvh] overflow-hidden bg-[#f8f7f3] text-[#19253a]">
      <header className="relative z-30 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-3.5 sm:px-8 lg:px-10">
          <Link href="/" className="flex items-center gap-2.5" aria-label="Rollcallgo home">
            <img src="/attendiq-mark.png" alt="" className="h-11 w-11 object-contain" />
            <span className="font-serif text-xl font-extrabold tracking-[-0.05em]">Rollcallgo</span>
          </Link>
          <nav aria-label="Homepage navigation" className="hidden items-center gap-5 md:flex">
            <Link
              href="/sign-up"
              className="text-sm font-semibold text-[#17243d] transition hover:text-[#263b5d] hover:underline"
              data-testid="link-home-register"
            >
              Create account
            </Link>
            <Link
              href="/sign-in"
              className="inline-flex items-center gap-2 rounded-lg bg-[#17243d] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#263b5d]"
              data-testid="link-sign-up"
            >
              Get started <ArrowRight size={16} />
            </Link>
          </nav>
          <div className="flex items-center gap-3 md:hidden">
            <Link
              href="/sign-up"
              className="text-xs font-semibold text-[#17243d] hover:underline"
            >
              Create account
            </Link>
            <Link
              href="/sign-in"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#17243d] px-3.5 py-2.5 text-xs font-bold text-white"
              data-testid="link-sign-up-mobile"
            >
              Get started <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </header>

      <section className="relative isolate flex min-h-[620px] items-center overflow-hidden bg-[#15233a] sm:min-h-[680px]">
        <img
          src="/lecture-hall.jpg"
          alt=""
          aria-hidden="true"
          className="home-hero-photo absolute inset-0 h-full w-full object-cover object-[center_55%]"
        />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-[#101b30]/82 via-[#14223a]/55 to-[#14223a]/15" />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#101b30]/35 via-transparent to-transparent" />
        <div className="relative mx-auto grid w-full max-w-7xl items-center px-5 py-20 sm:px-8 lg:grid-cols-[1.1fr_.9fr] lg:px-10 lg:py-24">
          <div className="home-reveal max-w-3xl">
            <h1 className="mt-5 font-serif text-5xl font-extrabold leading-[1.02] tracking-[-0.055em] text-white sm:text-6xl lg:text-[74px]">
              Make every lecture count.
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-white/80 sm:text-lg sm:leading-8">
              Rollcallgo gives lecturers one clear place to run class check-ins, review uncertain attendance, and keep dependable records for every course.
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                href="/sign-in"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#f0b640] px-6 py-3 text-sm font-extrabold text-[#18243a] transition hover:bg-[#ffd16d]"
                data-testid="link-get-started"
              >
                Get started <ArrowRight size={17} />
              </Link>
              <a href="#how-it-works" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-white/35 px-6 py-3 text-sm font-bold text-white transition hover:bg-white/10">
                Explore the workflow
              </a>
            </div>
          </div>
          <div className="home-reveal home-hero-benefits lg:pl-8">
            <div className="border-l border-white/30 pl-8">
              <article className="flex gap-4 border-b border-white/20 py-6">
                <QrCode size={24} strokeWidth={1.7} className="mt-1 shrink-0 text-[#f0b640]" aria-hidden="true" />
                <div>
                  <h2 className="text-lg font-bold text-white">Organized class check-ins</h2>
                  <p className="mt-1.5 max-w-sm text-sm leading-6 text-white/70">Open a session and keep student check-ins connected to the right class.</p>
                </div>
              </article>
              <article className="flex gap-4 border-b border-white/20 py-6">
                <ShieldCheck size={24} strokeWidth={1.7} className="mt-1 shrink-0 text-[#f0b640]" aria-hidden="true" />
                <div>
                  <h2 className="text-lg font-bold text-white">Lecturer-led decisions</h2>
                  <p className="mt-1.5 max-w-sm text-sm leading-6 text-white/70">Review uncertain records with context before attendance is finalized.</p>
                </div>
              </article>
              <article className="flex gap-4 py-6">
                <BarChart3 size={24} strokeWidth={1.7} className="mt-1 shrink-0 text-[#f0b640]" aria-hidden="true" />
                <div>
                  <h2 className="text-lg font-bold text-white">Clear course reporting</h2>
                  <p className="mt-1.5 max-w-sm text-sm leading-6 text-white/70">Keep session history and attendance summaries together.</p>
                </div>
              </article>
            </div>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="scroll-mt-8 bg-white px-5 py-16 sm:px-8 sm:py-20 lg:px-10">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-3xl home-reveal">
            <h2 className="font-serif text-3xl font-extrabold leading-tight tracking-[-0.045em] text-[#19253a] sm:text-4xl">
              From class check-in to a record you can trust.
            </h2>
            <p className="mt-4 max-w-2xl text-base leading-7 text-[#68738a]">
              Replace scattered attendance steps with a lecturer-led process that keeps students, class sessions, and decisions connected.
            </p>
          </div>
          <div className="mt-12 grid gap-9 border-t border-[#e8e8e3] pt-9 md:grid-cols-3 md:gap-8">
            {workflow.map(({ icon: Icon, title, description }) => (
              <article className="home-reveal flex gap-4" key={title}>
                <Icon size={25} strokeWidth={1.8} className="mt-0.5 shrink-0 text-[#bd841f]" aria-hidden="true" />
                <div>
                  <h3 className="text-lg font-bold tracking-[-0.02em] text-[#19253a]">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[#68738a]">{description}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="review" className="scroll-mt-8 border-y border-[#e7e5df] bg-[#f1efe9] px-5 py-16 sm:px-8 sm:py-20 lg:px-10">
        <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[.85fr_1.15fr] lg:items-center lg:gap-20">
          <div className="home-reveal">
            <h2 className="font-serif text-3xl font-extrabold leading-tight tracking-[-0.045em] text-[#19253a] sm:text-4xl">
              Technology supports the record. Lecturers remain in control.
            </h2>
          </div>
          <div className="home-reveal">
            <p className="text-base leading-7 text-[#5e697d]">
              Check-in signals help organize the work, not make the final call. Rollcallgo brings exceptions forward with context so lecturers can verify attendance and record clear decisions.
            </p>
            <div className="mt-7 grid gap-4 sm:grid-cols-2">
              <div className="flex items-start gap-3">
                <ShieldCheck size={20} className="mt-0.5 shrink-0 text-[#bd841f]" aria-hidden="true" />
                <p className="text-sm leading-6 text-[#34415d]">Review uncertain records before they become final attendance marks.</p>
              </div>
              <div className="flex items-start gap-3">
                <FileText size={20} className="mt-0.5 shrink-0 text-[#bd841f]" aria-hidden="true" />
                <p className="text-sm leading-6 text-[#34415d]">Keep session history and reporting connected to your classes.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#17243d] px-5 py-14 text-white sm:px-8 sm:py-16 lg:px-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-2xl font-extrabold tracking-[-0.035em] sm:text-3xl">Bring your attendance workflow together.</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/70">Sign in to manage your classes, run sessions, and review attendance.</p>
          </div>
          <Link href="/sign-in" className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#f0b640] px-6 py-3 text-sm font-extrabold text-[#18243a] transition hover:bg-[#ffd16d]">
            Get started <ArrowRight size={17} />
          </Link>
        </div>
      </section>

      <footer className="bg-[#111d32] px-5 py-10 text-white sm:px-8 lg:px-10">
        <div className="mx-auto max-w-7xl">
          <div className="grid gap-7 md:grid-cols-[1fr_1.2fr_1.2fr] md:items-start">
            <Link href="/" className="flex items-center gap-3" aria-label="Rollcallgo home">
              <img src="/attendiq-mark.png" alt="" className="h-10 w-10 object-contain" />
              <span>
                <strong className="block text-lg font-extrabold tracking-[-0.04em]">Rollcallgo</strong>
                <span className="mt-0.5 block text-xs text-white/60">Attendance management</span>
              </span>
            </Link>
            <p className="max-w-sm text-sm leading-6 text-white/70">
              One workspace for class check-ins, attendance review, lecturer access, and course reporting.
            </p>
            <p className="max-w-sm text-sm leading-6 text-white/70">
              Lecturers manage classes and attendance. Administrators oversee lecturer access, academic lists, and audit records.
            </p>
          </div>
          <div className="mt-8 flex flex-col gap-3 border-t border-white/15 pt-5 text-xs text-white/55 sm:flex-row sm:items-center sm:justify-between">
            <span>© {new Date().getFullYear()} Rollcallgo. All rights reserved.</span>
          </div>
        </div>
      </footer>
    </main>
  );
}

const navItems = [
  { href: '/app', title: 'Overview', icon: LayoutDashboard },
  { href: '/classes', title: 'Classes', icon: BookOpen },
  { href: '/history', title: 'History', icon: Archive },
  { href: '/sessions', title: 'Sessions', icon: Radio },
  { href: '/reports', title: 'Reports', icon: BarChart3 },
  { href: '/settings', title: 'Settings', icon: Settings },
];

export function Shell({ children, title }: { children: ReactNode; title: string }) {
  const [location, setLocation] = useLocation();
  const [open, setOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { user } = useUser();
  const { signOut } = useClerk();
  const profile = useLecturerProfile();
  const displayName = profile.data?.fullName || user?.fullName || user?.primaryEmailAddress?.emailAddress || 'Lecturer';

  return (
    <div className="lecturer-workspace flex min-h-[100dvh] bg-[#f5f7fb] text-[#1f2937]">
      <aside className={`lecturer-sidebar fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[#e8ebf2] bg-[#f8f9fc] px-3 py-4 shadow-xl transition-[width,transform] duration-300 ease-in-out md:translate-x-0 md:shadow-none ${open ? 'translate-x-0' : '-translate-x-full'} ${sidebarCollapsed ? 'md:w-[76px]' : 'md:w-[256px]'} w-[256px]`}>
        <div className={`flex items-center justify-between pb-4 ${sidebarCollapsed ? 'md:justify-center' : 'md:justify-start'}`}>
          <Link href="/app" className={`flex min-w-0 items-center ${sidebarCollapsed ? 'md:justify-center' : 'gap-2.5'}`} onClick={() => setOpen(false)}>
            <img
              src="/rollcallgo-logo.png"
              alt=""
              className="h-10 w-auto max-w-[42px] object-contain"
            />
            <strong className={`lecturer-brand-name truncate text-sm font-bold text-[#252b37] ${sidebarCollapsed ? 'md:hidden' : ''}`}>
              Rollcallgo
            </strong>
          </Link>
          <button
            type="button"
            className="rounded-lg p-1 text-[#697386] hover:bg-[#eceff5] md:hidden"
            onClick={() => setOpen(false)}
            aria-label="Close lecturer navigation"
          >
            <X size={16} />
          </button>
        </div>
        <div className="mt-2 border-t border-[#edf0f5] pt-3" />
        <nav className="flex-1 space-y-1.5 overflow-y-auto">
          {navItems.map(({ href, title: label, icon: Icon }) => {
            const active =
              location === href ||
              (href === '/classes' && location.startsWith('/classes/')) ||
              (href === '/history' && location.startsWith('/history/')) ||
              (href === '/sessions' && location.startsWith('/sessions/'));
            return (
              <Link
                key={href}
                href={href}
                data-testid={`nav-${label.toLowerCase()}`}
                onClick={() => setOpen(false)}
                title={sidebarCollapsed ? label : undefined}
                className={`lecturer-nav-link flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${active
                  ? 'bg-gradient-to-br from-[#6558d9] to-[#8b7cf6] text-white shadow-[0_8px_18px_rgba(101,88,217,.18)]'
                  : 'text-[#8b93a3] hover:bg-[#eef1f7] hover:text-[#6558d9]'
                  } ${sidebarCollapsed ? 'md:w-12 md:justify-center md:px-0 md:mx-auto' : 'md:justify-start'}`}
              >
                <Icon size={17} />
                <span className={sidebarCollapsed ? 'lecturer-nav-label md:hidden' : 'lecturer-nav-label'}>{label}</span>
              </Link>
            );
          })}
        </nav>
        {!sidebarCollapsed && (
          <div className="mt-3 rounded-xl border border-[#edf0f5] bg-white p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#252b37]">
              <ShieldCheck size={15} className="text-[#6558d9]" /> Lecturer workspace
            </div>
            <p className="mt-2 text-[11px] leading-5 text-[#8b93a3]">
              Lecturer-reviewed attendance with an audit trail.
            </p>
          </div>
        )}
        <div className="mt-auto border-t border-[#edf0f5] pt-3">
          <button
            className={`flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[#8b93a3] transition hover:bg-[#eef1f7] hover:text-[#252b37] ${sidebarCollapsed ? 'md:w-12 md:justify-center md:px-0 md:mx-auto' : ''}`}
            aria-label="Sign out"
            data-testid="button-sign-out"
            title={sidebarCollapsed ? 'Sign out' : undefined}
            onClick={() => {
              void logoutUnified();
              signOut();
              setLocation('/');
            }}
          >
            <LogOut size={16} />
            <span className={sidebarCollapsed ? 'md:hidden' : ''}>Sign out</span>
          </button>
        </div>
      </aside>
      {open && <button className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setOpen(false)} aria-label="Close navigation overlay" />}
      <div className={`lecturer-main flex min-h-[100dvh] w-full min-w-0 overflow-x-hidden flex-1 flex-col transition-[padding] duration-300 ${sidebarCollapsed ? 'md:pl-[76px]' : 'md:pl-[256px]'}`}>
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[#edf0f5] bg-white/95 px-4 backdrop-blur-md sm:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              className="shrink-0 rounded-lg p-2 text-[#697386] transition hover:bg-[#eef1f7] hover:text-[#252b37]"
              onClick={() => {
                if (window.matchMedia('(max-width: 767px)').matches) {
                  setOpen((isOpen) => !isOpen);
                } else {
                  setSidebarCollapsed((collapsed) => !collapsed);
                }
              }}
              aria-label="Toggle lecturer navigation"
              data-testid="button-open-navigation"
              title="Toggle navigation"
            >
              <Menu size={18} />
            </button>
            <span className="truncate font-serif text-base font-bold text-[#252b37] sm:text-lg">{title}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2.5 text-xs text-[#697386] sm:gap-3">
            <span className="hidden sm:inline">Lecturer</span>
            <Link href="/settings" className="grid h-9 w-9 place-items-center rounded-full bg-[#e8ebf5] text-xs font-bold text-[#6558d9]" aria-label="Open lecturer settings">
              {displayName.charAt(0).toUpperCase()}
            </Link>
            <span className="hidden font-semibold text-[#252b37] lg:inline">{displayName}</span>
          </div>
        </header>
        <main className="flex-1 space-y-6 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

function Guard({ children }: { children: ReactNode }) {
  const { isAuthReady, isSignedIn, authRestoreError, retryAuthRestore } = useUser();
  if (!isAuthReady || authRestoreError) {
    return <AuthRestoreStatus error={authRestoreError} retry={retryAuthRestore} />;
  }
  return isSignedIn ? <>{children}</> : <Redirect to="/" />;
}

function AuthRestoreStatus({
  error,
  retry,
}: {
  error: string | null;
  retry: () => void;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-background p-6">
      <div className="surface w-full max-w-md space-y-4 p-6 text-center" role={error ? 'alert' : 'status'}>
        {error ? (
          <>
            <p className="text-sm text-muted-foreground">{error}</p>
            <button type="button" className="btn btn-primary" onClick={retry}>Try again</button>
          </>
        ) : (
          <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle size={16} className="animate-spin" /> Checking your Rollcallgo session…
          </p>
        )}
      </div>
    </main>
  );
}

function PageHeading({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <div className="eyebrow mb-3">{eyebrow}</div>
        <h1 className="font-serif text-3xl font-extrabold tracking-[-.04em] sm:text-4xl">{title}</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {action}
    </div>
  );
}

function LoadingBlock({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-label="Loading">
      <div className="h-5 w-44 animate-pulse rounded bg-muted" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/70" />
      ))}
    </div>
  );
}

function ErrorState({ retry }: { retry: () => void }) {
  return (
    <div className="surface flex flex-col items-start gap-3 p-6">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-destructive/10 text-destructive"><AlertTriangle size={19} /></span>
      <div>
        <h3 className="font-bold">We couldn’t load this view</h3>
        <p className="mt-1 text-sm text-muted-foreground">Check your connection, then try again.</p>
      </div>
      <button className="btn btn-outline" onClick={retry} data-testid="button-retry"><RefreshCw size={15} /> Try again</button>
    </div>
  );
}

function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="surface flex flex-col items-center px-5 py-12 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-secondary text-primary"><ClipboardList size={21} /></span>
      <h3 className="mt-4 font-bold">{title}</h3>
      <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

function StatCard({ label, value, note, icon: Icon, accent }: { label: string; value: string | number; note: string; icon: typeof Users; accent?: boolean }) {
  return (
    <div className="surface p-5">
      <div className="flex items-start justify-between">
        <span className="eyebrow">{label}</span>
        <span className={`grid h-9 w-9 place-items-center rounded-xl ${accent ? 'bg-accent/30 text-foreground' : 'bg-secondary text-primary'}`}>
          <Icon size={17} />
        </span>
      </div>
      <div className="mt-4 font-serif text-3xl font-extrabold tracking-tight" data-testid={`value-${label.toLowerCase().replaceAll(' ', '-')}`}>{value}</div>
      <div className="mt-1 text-xs text-muted-foreground">{note}</div>
    </div>
  );
}

function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: string }) {
  const cls = tone === 'good'
    ? 'bg-emerald-50 text-emerald-800'
    : tone === 'warn'
      ? 'bg-amber-50 text-amber-800'
      : tone === 'bad'
        ? 'bg-red-50 text-red-800'
        : 'bg-secondary text-muted-foreground';
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${cls}`}>{children}</span>;
}

function formatDate(value?: string | Date | null) {
  if (!value) return 'No session yet';
  return new Intl.DateTimeFormat('en-GH', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

function formatTermRange(startsOn?: string | null, endsOn?: string | null) {
  if (!startsOn || !endsOn) return null;
  const formatter = new Intl.DateTimeFormat('en-GH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return `${formatter.format(new Date(`${startsOn}T12:00:00`))} – ${formatter.format(new Date(`${endsOn}T12:00:00`))}`;
}

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      tone={
        status === 'open'
          ? 'good'
          : status === 'cancelled'
            ? 'bad'
            : status === 'finalized'
              ? 'neutral'
              : status === 'closed'
                ? 'warn'
                : 'neutral'
      }
    >
      {status.replace('_', ' ')}
    </Badge>
  );
}

function Dashboard() {
  const { user } = useUser();
  const lecturerProfile = useLecturerProfile();
  const overview = useGetAttendanceOverview({ query: { refetchInterval: 15_000 } });
  const activity = useGetAttendanceActivity({ query: { refetchInterval: 30_000 } });
  const notifications = useLecturerNotifications(30_000);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  if (overview.isLoading) return <Shell title="Overview"><LoadingBlock /></Shell>;
  if (overview.isError) return <Shell title="Overview"><ErrorState retry={() => overview.refetch()} /></Shell>;
  const data = overview.data;
  const attendanceWeeks = data?.attendanceByWeek.filter((week) => week.expected > 0) ?? [];
  const displayName =
    lecturerProfile.data?.fullName ||
    user?.fullName ||
    user?.primaryEmailAddress?.emailAddress ||
    'Lecturer';
  const greeting =
    now.getHours() < 12 ? 'morning' : now.getHours() < 17 ? 'afternoon' : 'evening';
  const dateTimeLabel = new Intl.DateTimeFormat('en-GH', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(now);

  return (
    <Shell title="Overview">
      <PageHeading
        eyebrow="Your teaching day"
        title={`Good ${greeting}, ${displayName}.`}
        subtitle="Welcome to Rollcallgo. Here’s your teaching overview, active sessions and the marks that need your attention."
        action={<Link href="/classes" className="btn btn-primary" data-testid="button-manage-classes"><BookOpen size={16} /> Manage classes</Link>}
      />
      <div className="-mt-5 flex items-center gap-2 text-sm text-muted-foreground" data-testid="lecturer-dashboard-datetime">
        <CalendarDays size={15} aria-hidden="true" />
        <time dateTime={now.toISOString()}>{dateTimeLabel}</time>
      </div>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Classes', data?.classCount ?? 0, 'Teaching this semester', BookOpen, false],
          ['Students', data?.rosterCount ?? 0, 'Across your class rosters', Users, false],
          ['Sessions this week', data?.sessionsThisWeek ?? 0, 'Attendance sessions', CalendarDays, false],
          ['Review queue', data?.reviewCount ?? 0, 'Marks awaiting a decision', Activity, true],
        ].map(([l, v, n, I, a]) => (
          <StatCard key={String(l)} label={String(l)} value={v as number} note={String(n)} icon={I as typeof Users} accent={Boolean(a)} />
        ))}
      </section>
      <div className="mt-6 grid gap-5 xl:grid-cols-[1.45fr_.8fr]">
        <section className="surface overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div>
              <div className="eyebrow">Live now</div>
              <h2 className="mt-1 font-bold">Active sessions</h2>
            </div>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> Refreshes every 15 seconds
            </span>
          </div>
          {data?.activeSessions?.length ? (
            <div className="divide-y">
              {data.activeSessions.map(s => (
                <Link
                  href={`/sessions/${s.id}`}
                  key={s.id}
                  data-testid={`link-session-${s.id}`}
                  className="flex flex-col gap-3 px-5 py-4 transition hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-1 grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary"><Radio size={17} /></span>
                    <div>
                      <div className="font-semibold">{s.topic}</div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>{s.venue}</span>
                        <span>{formatDate(s.startsAt)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 pl-12 sm:pl-0">
                    <div className="text-right">
                      <div className="font-mono text-sm font-bold">{s.checkedInCount}<span className="text-muted-foreground"> / {s.rosterCount}</span></div>
                      <div className="text-[10px] text-muted-foreground">checked in</div>
                    </div>
                    {s.reviewCount > 0 && <Badge tone="warn">{s.reviewCount} review</Badge>}
                    <ArrowRight size={15} className="text-muted-foreground" />
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="p-5">
              <EmptyState
                title="No active sessions"
                body="Start a session from a class when you are ready to take attendance."
                action={<Link href="/classes" className="btn btn-primary">Open classes <ArrowRight size={15} /></Link>}
              />
            </div>
          )}
        </section>
        <section className="surface p-5">
          <div className="flex items-center justify-between">
            <div>
              <div className="eyebrow">Attendance pulse</div>
              <h2 className="mt-1 font-bold">Class average</h2>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/30"><BarChart3 size={17} /></span>
          </div>
          {data?.attendanceRate == null ? (
            <p className="mt-7 text-sm text-muted-foreground">
              {data?.rosterCount
                ? 'Attendance data will appear after a session is finalized.'
                : 'Add students to a class roster, then finalize attendance to see your class averages and weekly trends.'}
            </p>
          ) : (
            <div className="mt-7 flex items-end gap-2">
              <strong className="font-serif text-5xl tracking-tight">{data.attendanceRate}<span className="text-2xl">%</span></strong>
              <span className="mb-2 text-xs text-muted-foreground">overall attendance</span>
            </div>
          )}
          {attendanceWeeks.length ? (
            <div className="mt-5 flex h-32 items-end gap-2 border-b border-border pb-2">
              {attendanceWeeks.map((w) => {
                const height = Math.round((w.attended / w.expected) * 100);
                return (
                  <div key={w.week} className="group flex flex-1 flex-col items-center gap-2">
                    <div
                      className="relative w-full rounded-t-md bg-primary/80 transition-all group-hover:bg-primary"
                      style={{ height: `${height}%` }}
                      title={`${w.week}: ${w.attended} of ${w.expected}`}
                    />
                    <span className="font-mono text-[9px] text-muted-foreground">{w.week}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-5 grid h-32 place-items-center rounded-lg border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
              No finalized sessions in the recent weeks.
            </div>
          )}
          <div className="mt-4 flex justify-between text-[11px] text-muted-foreground">
            <span>Weekly attendance</span>
            <span>Recent weeks</span>
          </div>
        </section>
      </div>
      <div className="mt-6 grid gap-5 xl:grid-cols-2">
        <section className="surface overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div>
              <div className="eyebrow">Action needed</div>
              <h2 className="mt-1 font-bold">Alerts & notifications</h2>
            </div>
            <Bell size={17} className="text-muted-foreground" />
          </div>
          {notifications.isLoading ? (
            <div className="p-5"><LoadingBlock rows={2} /></div>
          ) : notifications.isError ? (
            <div className="p-5"><ErrorState retry={() => notifications.refetch()} /></div>
          ) : notifications.data?.length ? (
            <div className="divide-y">
              {notifications.data.slice(0, 6).map((n) => (
                <Link
                  key={n.id}
                  href={n.href}
                  data-testid={`notification-${n.id}`}
                  className="flex items-start justify-between gap-3 px-5 py-3.5 transition hover:bg-muted/35"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.tone === 'warning'
                        ? 'bg-amber-500'
                        : n.tone === 'success'
                          ? 'bg-emerald-600'
                          : 'bg-slate-400'
                        }`}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">{n.title}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{n.detail}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                    <time>{formatDate(n.createdAt)}</time>
                    <ArrowRight size={13} />
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="p-5 text-sm text-muted-foreground">
              You are up to date — no unfinalised sessions, open disputes, or pending requests.
            </p>
          )}
        </section>

        <section className="surface">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div>
              <div className="eyebrow">Recent activity</div>
              <h2 className="mt-1 font-bold">A reliable audit trail</h2>
            </div>
            <Activity size={17} className="text-muted-foreground" />
          </div>
          {activity.isLoading ? (
            <div className="p-5"><LoadingBlock rows={2} /></div>
          ) : activity.isError ? (
            <div className="p-5"><ErrorState retry={() => activity.refetch()} /></div>
          ) : activity.data?.length ? (
            <div className="divide-y">
              {activity.data.slice(0, 5).map(a => (
                <div key={a.id} data-testid={`activity-${a.id}`} className="flex gap-3 px-5 py-3.5">
                  <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${a.tone === 'success' ? 'bg-primary' : a.tone === 'warning' ? 'bg-amber-500' : 'bg-slate-400'}`} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold">{a.action}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{a.detail}</div>
                  </div>
                  <time className="shrink-0 text-[10px] text-muted-foreground">{formatDate(a.occurredAt)}</time>
                </div>
              ))}
            </div>
          ) : (
            <p className="p-5 text-sm text-muted-foreground">Activity will appear here as you manage sessions.</p>
          )}
        </section>
      </div>

      <div className="surface mt-5 flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div>
          <div className="eyebrow">Accountable by design</div>
          <h2 className="mt-2 font-serif text-2xl font-bold">A decision is only useful when its story is clear.</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">
            Review uncertain marks, capture reasons for manual attendance and finalise each class session when the record is ready.
          </p>
        </div>
        <Link href="/reports" className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-primary whitespace-nowrap" data-testid="link-dashboard-reports">
          View attendance reports <ArrowRight size={15} />
        </Link>
      </div>
    </Shell>
  );
}

function ClassesPage() {
  const { toast } = useToast();
  const [showArchived, setShowArchived] = useState(false);
  const list = useAllClasses(true);
  const allSessions = useAllSessions(true);
  const learnedDepts = useLearnedDepartments();
  const learnedProgRecords = useLearnedProgrammeRecords();
  const learnedCourses = useLearnedCourses();
  const lecturerProfile = useLecturerProfile();
  const learnedAcademic = useLearnedAcademic();
  const academicTerms = useAcademicTerms();
  const submitRefRequest = useSubmitReferenceRequest();
  const qc = useQueryClient();
  const create = useCreateClass();
  const [show, setShow] = useState(false);
  const [search, setSearch] = useState('');

  const [department, setDepartment] = useState('');
  const [programme, setProgramme] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [level, setLevel] = useState<number>(300);
  const [academicTermId, setAcademicTermId] = useState('');

  const [requestCourseOpen, setRequestCourseOpen] = useState(false);
  const [reqCourseCode, setReqCourseCode] = useState('');
  const [reqCourseTitle, setReqCourseTitle] = useState('');
  const [reqCourseNote, setReqCourseNote] = useState('');

  const activeDepartments = (learnedDepts.data ?? []).filter((department) =>
    lecturerProfile.data?.departments.some(
      (allowed) => allowed.trim().toLowerCase() === department.trim().toLowerCase(),
    ),
  );
  const filteredProgrammes = (learnedProgRecords.data ?? []).filter(
    (p) => !department || p.departmentName === department,
  );
  const filteredCourses = (learnedCourses.data ?? []).filter((c) => {
    if (department && c.department !== department) return false;
    if (!programme) return true;
    return c.programmeNames?.includes(programme) || c.programme === programme;
  });

  useEffect(() => {
    if (!show) return;
    if (!department && activeDepartments.length > 0) {
      setDepartment(activeDepartments[0]);
    }
  }, [show, department, activeDepartments]);

  useEffect(() => {
    if (!show || !department) return;
    const validProg = filteredProgrammes.some((p) => p.name === programme);
    if (!validProg) {
      setProgramme(filteredProgrammes[0]?.name ?? '');
    }
  }, [show, department, programme, filteredProgrammes]);

  useEffect(() => {
    if (!show || !programme) return;
    const match = filteredCourses.find((c) => c.courseCode === courseCode);
    if (!match) {
      const first = filteredCourses[0];
      if (first) {
        setCourseCode(first.courseCode);
        setCourseTitle(first.courseTitle);
        if (first.level) setLevel(first.level);
      } else {
        setCourseCode('');
        setCourseTitle('');
      }
    }
  }, [show, programme, courseCode, filteredCourses]);

  useEffect(() => {
    if (!learnedAcademic.data) return;
    if (learnedAcademic.data.levels.length && !learnedAcademic.data.levels.includes(level)) {
      setLevel(learnedAcademic.data.levels[0]);
    }
  }, [learnedAcademic.data]);

  useEffect(() => {
    if (!academicTermId && academicTerms.data?.length) {
      setAcademicTermId(academicTerms.data[0].id);
    }
  }, [academicTermId, academicTerms.data]);

  const handleSelectCourse = (code: string) => {
    setCourseCode(code);
    const match = filteredCourses.find((c) => c.courseCode === code);
    if (match) {
      setCourseTitle(match.courseTitle);
      if (match.level) setLevel(match.level);
    } else {
      setCourseTitle('');
    }
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!department || !programme || !courseCode || !courseTitle || !academicTermId) return;
    create.mutate(
      {
        data: {
          department: department.trim(),
          programme: programme.trim(),
          level: Number(level),
          courseCode: courseCode.trim(),
          courseTitle: courseTitle.trim(),
          academicTermId,
        },
      },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getListClassesQueryKey() });
          qc.invalidateQueries({ queryKey: lecturerKeys.classesFiltered(false) });
          qc.invalidateQueries({ queryKey: lecturerKeys.classesFiltered(true) });
          qc.invalidateQueries({ queryKey: getGetAttendanceOverviewQueryKey() });
          setShow(false);
          setRequestCourseOpen(false);
          setCourseCode('');
          setCourseTitle('');
        },
      },
    );
  };

  const handleRequestMissingCourse = () => {
    if (!reqCourseCode.trim() || !reqCourseTitle.trim()) {
      toast({
        title: 'Course details required',
        description: 'Enter both the missing course code and course title.',
        variant: 'destructive',
      });
      return;
    }
    submitRefRequest.mutate(
      {
        type: 'course',
        departmentName: department || activeDepartments[0],
        programmeName: programme,
        level,
        courseCode: reqCourseCode.trim(),
        courseTitle: reqCourseTitle.trim(),
        note: reqCourseNote.trim() || undefined,
      },
      {
        onSuccess: (result) => {
          toast({
            title: 'Course request submitted',
            description: `Saved in the Admin Requests Inbox. ${result.emailDeliveryStatus === 'sent'
              ? 'Email notices were sent to you and the Super Admin.'
              : result.emailDeliveryError ?? 'Email notifications could not be sent.'}`,
          });
          setRequestCourseOpen(false);
          setReqCourseCode('');
          setReqCourseTitle('');
          setReqCourseNote('');
        },
        onError: (err) => {
          toast({
            title: 'Could not submit request',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'destructive',
          });
        },
      },
    );
  };

  const classes = (list.data || []).filter((c) => {
    const matchArchive = showArchived ? Boolean(c.archived) : !c.archived;
    const matchSearch = `${c.courseCode} ${c.courseTitle} ${c.programme}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return matchArchive && matchSearch;
  });

  const allLoadedClasses = list.data || [];
  const activeClassCount = allLoadedClasses.filter((c) => !c.archived).length;
  const totalOnRosters = allLoadedClasses
    .filter((c) => !c.archived)
    .reduce((sum, c) => sum + c.rosterCount, 0);
  const activeClassIds = new Set(allLoadedClasses.filter((item) => !item.archived).map((item) => item.id));
  const openSessionsCount = (allSessions.data || []).filter(
    (session) => session.status === 'open' && activeClassIds.has(session.classId),
  ).length;

  const levelsList = learnedAcademic.data?.levels ?? [100, 200, 300, 400];
  return (
    <Shell title="Classes">
      <PageHeading
        eyebrow="Your teaching"
        title="Classes"
        subtitle="Keep course rosters and attendance sessions together, semester by semester."
        action={
          <button className="btn btn-primary" onClick={() => setShow(true)} data-testid="button-create-class">
            <Plus size={16} /> Add a class
          </button>
        }
      />
      <section className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="surface flex items-center justify-between px-5 py-4 tabular-nums">
          <div>
            <div className="eyebrow">Classes</div>
            <div className="mt-1 font-serif text-2xl font-extrabold">{activeClassCount}</div>
            <div className="text-xs text-muted-foreground">Active this semester</div>
          </div>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-secondary text-primary">
            <BookOpen size={17} />
          </span>
        </div>
        <div className="surface flex items-center justify-between px-5 py-4 tabular-nums">
          <div>
            <div className="eyebrow">On rosters</div>
            <div className="mt-1 font-serif text-2xl font-extrabold">{totalOnRosters}</div>
            <div className="text-xs text-muted-foreground">Enrolled across active classes</div>
          </div>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-secondary text-primary">
            <Users size={17} />
          </span>
        </div>
        <div className="surface flex items-center justify-between px-5 py-4 tabular-nums">
          <div>
            <div className="eyebrow">Sessions open</div>
            <div className="mt-1 font-serif text-2xl font-extrabold">{openSessionsCount}</div>
            <div className="text-xs text-muted-foreground">Live check-in rooms</div>
          </div>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/30 text-foreground">
            <Radio size={17} />
          </span>
        </div>
      </section>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            className="field pl-9"
            placeholder="Search class, course code, or programme"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-testid="input-search-classes"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg border bg-card p-1">
            <button
              type="button"
              onClick={() => setShowArchived(false)}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition cursor-pointer ${!showArchived ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              data-testid="filter-classes-active"
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setShowArchived(true)}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition cursor-pointer ${showArchived ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              data-testid="filter-classes-archived"
            >
              Archived
            </button>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums" data-testid="text-class-count">
            {classes.length} {classes.length === 1 ? 'class' : 'classes'}
          </span>
        </div>
      </div>
      {list.isLoading ? (
        <LoadingBlock rows={5} />
      ) : list.isError ? (
        <ErrorState retry={() => list.refetch()} />
      ) : classes.length === 0 ? (
        <EmptyState
          title={showArchived ? 'No archived classes' : search ? 'No matching classes' : 'Your class list starts here'}
          body={
            showArchived
              ? 'Classes you archive at the end of a semester appear here.'
              : search
                ? 'Try a different course code or programme.'
                : 'Add the courses you teach to build a roster and run attendance sessions.'
          }
          action={
            !search &&
            !showArchived && (
              <button className="btn btn-primary" onClick={() => setShow(true)} data-testid="button-empty-add-class">
                <Plus size={15} /> Add a class
              </button>
            )
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {classes.map((c, i) => (
            <ClassCard
              key={c.id}
              item={c}
              index={i}
              hasFinalizedSessions={(allSessions.data ?? []).some(
                (session) => session.classId === c.id && session.status === 'finalized',
              )}
            />
          ))}
        </div>
      )}
      {show && (
        <Modal title="Add a class" close={() => setShow(false)}>
          <form className="space-y-4" onSubmit={submit}>
            {lecturerProfile.isError && (
              <p className="text-sm text-destructive" role="alert">
                Could not load your department access.{' '}
                <button
                  type="button"
                  className="font-semibold underline"
                  onClick={() => lecturerProfile.refetch()}
                >
                  Retry
                </button>
              </p>
            )}
            {!lecturerProfile.isLoading &&
              !lecturerProfile.isError &&
              activeDepartments.length === 0 && (
                <p className="text-sm text-muted-foreground" role="status">
                  Select at least one department in Settings before creating a class.
                </p>
              )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-foreground">
                Department
                <select
                  className="field mt-1.5"
                  name="department"
                  value={department}
                  onChange={(e) => {
                    setDepartment(e.target.value);
                    setProgramme('');
                    setCourseCode('');
                    setCourseTitle('');
                  }}
                  required
                  data-testid="input-department"
                >
                  {activeDepartments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-foreground">
                Programme
                <select
                  className="field mt-1.5"
                  name="programme"
                  value={programme}
                  onChange={(e) => {
                    setProgramme(e.target.value);
                    setCourseCode('');
                    setCourseTitle('');
                  }}
                  required
                  data-testid="input-programme"
                >
                  {filteredProgrammes.length === 0 ? (
                    <option value="">No active programmes in department</option>
                  ) : (
                    filteredProgrammes.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name}
                      </option>
                    ))
                  )}
                </select>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-foreground">
                Course (filtered by programme)
                <select
                  className="field mt-1.5"
                  name="courseCode"
                  value={courseCode}
                  onChange={(e) => handleSelectCourse(e.target.value)}
                  required
                  data-testid="input-courseCode"
                >
                  {filteredCourses.length === 0 ? (
                    <option value="">No courses listed for this programme</option>
                  ) : (
                    filteredCourses.map((c) => (
                      <option key={c.courseCode} value={c.courseCode}>
                        {c.courseCode} — {c.courseTitle}
                      </option>
                    ))
                  )}
                </select>
              </label>
              <label className="block text-xs font-semibold text-foreground">
                Course title
                <input
                  className="field mt-1.5 bg-muted/40"
                  name="courseTitle"
                  value={courseTitle}
                  readOnly
                  placeholder="Auto-filled from selected course"
                  required
                  data-testid="input-courseTitle"
                />
              </label>
            </div>

            <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2 text-xs">
              <span className="text-muted-foreground">Can&apos;t find your course on the institutional list?</span>
              <button
                type="button"
                onClick={() => setRequestCourseOpen((prev) => !prev)}
                className="font-semibold text-primary underline cursor-pointer whitespace-nowrap"
                data-testid="button-toggle-request-course"
              >
                {requestCourseOpen ? 'Close request' : 'Request missing course'}
              </button>
            </div>

            {requestCourseOpen && (
              <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-foreground">Request missing course for admin approval</div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    className="field"
                    placeholder="Course code (e.g. CS 412)"
                    value={reqCourseCode}
                    onChange={(e) => setReqCourseCode(e.target.value)}
                  />
                  <input
                    className="field"
                    placeholder="Course title"
                    value={reqCourseTitle}
                    onChange={(e) => setReqCourseTitle(e.target.value)}
                  />
                </div>
                <input
                  className="field"
                  placeholder="Optional note for admin (e.g. taught in Level 400)"
                  value={reqCourseNote}
                  onChange={(e) => setReqCourseNote(e.target.value)}
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={submitRefRequest.isPending}
                    onClick={handleRequestMissingCourse}
                    className="btn btn-primary !py-1.5 !px-3 text-xs"
                  >
                    {submitRefRequest.isPending ? 'Sending…' : 'Send request to Admin'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-foreground">
                Level
                <select
                  className="field mt-1.5"
                  name="level"
                  value={level}
                  onChange={(e) => setLevel(Number(e.target.value))}
                  required
                  data-testid="input-level"
                >
                  {levelsList.map((lv) => (
                    <option key={lv} value={lv}>
                      Level {lv}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-foreground">
                Semester and academic year
                <select
                  className="field mt-1.5"
                  name="academicTermId"
                  value={academicTermId}
                  onChange={(e) => setAcademicTermId(e.target.value)}
                  required
                  data-testid="input-academic-term"
                >
                  <option value="" disabled>Select an admin-configured semester</option>
                  {(academicTerms.data ?? []).map((term) => (
                    <option key={term.id} value={term.id}>
                      {term.name} · {term.academicYear} ({term.startsOn} – {term.endsOn})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {academicTerms.isError && (
              <p className="text-sm text-destructive" role="alert">
                Could not load semesters.{' '}
                <button type="button" className="font-semibold underline" onClick={() => academicTerms.refetch()}>
                  Retry
                </button>
              </p>
            )}
            {!academicTerms.isLoading && !academicTerms.isError && !academicTerms.data?.length && (
              <p className="text-sm text-muted-foreground" role="status">
                The administrator must create a current or upcoming semester before you can add classes.
              </p>
            )}
            {create.isError && <InlineError text="We couldn’t create this class. Check the details and try again." />}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn btn-outline" onClick={() => setShow(false)} data-testid="button-cancel-create-class">
                Cancel
              </button>
              <button
                disabled={create.isPending || !courseCode || !programme || !academicTermId || !academicTerms.data?.length}
                className="btn btn-primary"
                data-testid="button-submit-create-class"
              >
                {create.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Plus size={15} />} Create class
              </button>
            </div>
          </form>
        </Modal>
      )}
    </Shell>
  );
}

function ClassCard({
  item: c,
  index,
  hasFinalizedSessions,
}: {
  item: ClassItem;
  index: number;
  hasFinalizedSessions: boolean;
}) {
  const termRange = formatTermRange(c.termStartsOn, c.termEndsOn);

  return (
    <Link
      href={`/classes/${c.id}`}
      data-testid={`card-class-${c.id}`}
      className={`surface group p-5 transition hover:-translate-y-0.5 hover:border-primary/40 rise-in stagger-${Math.min(index % 4, 3)}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="eyebrow">{c.department}</div>
          <h2 className="mt-2 truncate font-serif text-xl font-extrabold">{c.courseTitle}</h2>
          <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{c.programme}</p>
        </div>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary transition group-hover:bg-primary group-hover:text-white">
          <ArrowUpRight size={18} />
        </span>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>Level {c.level}</span>
        <span>·</span>
        <span>{c.semester} · {c.academicYear}</span>
        {termRange && (
          <>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <CalendarDays size={12} aria-hidden="true" />
              {termRange}
            </span>
          </>
        )}
        {c.archived && <span className="font-semibold text-amber-700">· Archived</span>}
      </div>
      <div className="mt-5 grid grid-cols-3 border-t pt-4 tabular-nums">
        <div>
          <div className="font-mono text-lg font-bold">{c.rosterCount}</div>
          <div className="text-[10px] text-muted-foreground">students</div>
        </div>
        <div>
          <div className="font-mono text-lg font-bold">
            {!hasFinalizedSessions || c.averageAttendance === null ? '—' : `${c.averageAttendance}%`}
          </div>
          <div className="text-[10px] text-muted-foreground">
            {!hasFinalizedSessions || c.averageAttendance === null ? 'no finalized data' : 'avg attendance'}
          </div>
        </div>
        <div>
          <div className="font-mono text-xs font-bold">{formatDate(c.lastSessionAt)}</div>
          <div className="mt-1 text-[10px] text-muted-foreground">last session</div>
        </div>
      </div>
    </Link>
  );
}

function Field({
  label, name, placeholder, type = 'text', required = false, min, max, defaultValue,
}: {
  label: string; name: string; placeholder?: string; type?: string; required?: boolean; min?: string; max?: string; defaultValue?: string;
}) {
  return (
    <label className="block text-xs font-semibold text-foreground">
      {label}
      <input
        className="field mt-1.5"
        name={name}
        type={type}
        placeholder={placeholder}
        required={required}
        min={min}
        max={max}
        defaultValue={defaultValue}
        data-testid={`input-${name}`}
      />
    </label>
  );
}

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#182630]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-5"
      onMouseDown={e => { if (e.target === e.currentTarget) close(); }}
    >
      <section className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl border bg-card p-5 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-serif text-xl font-extrabold">{title}</h2>
          <button className="rounded-lg p-2 hover:bg-muted cursor-pointer" onClick={close} aria-label="Close" data-testid="button-close-modal">
            <X size={17} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function InlineError({ text }: { text: string }) {
  return <div className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive" role="alert">{text}</div>;
}

function ClassPage({ classId }: { classId: string }) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const detail = useGetClass(classId);
  const roster = useGetClassRoster(classId);
  const sessions = useListClassSessions(classId, { query: { queryKey: getListClassSessionsQueryKey(classId) } });
  const learnedLocations = useLearnedLocations();
  const learnedAcademic = useLearnedAcademic();
  const academicTerms = useAcademicTerms();
  const learnedDepts = useLearnedDepartments();
  const learnedProgRecords = useLearnedProgrammeRecords();
  const learnedCourses = useLearnedCourses();
  const submitRefRequest = useSubmitReferenceRequest();
  const createSession = useCreateSession();
  const openSession = useOpenSession();
  const cancelSession = useCancelSession();
  const classAnnouncements = useClassAnnouncements(classId);
  const createAnnouncement = useCreateClassAnnouncement();
  const updateClass = useUpdateClass();
  const copyClass = useCopyClass();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<'roster' | 'identity' | 'sessions' | 'announcements' | 'reports'>('roster');
  const [reportThreshold, setReportThreshold] = useState(75);
  const [createOpen, setCreateOpen] = useState(false);
  const [scheduleLectureOpen, setScheduleLectureOpen] = useState(false);
  const [scheduleTopic, setScheduleTopic] = useState('');
  const [scheduleStartsAt, setScheduleStartsAt] = useState('');
  const [scheduleEndsAt, setScheduleEndsAt] = useState('');
  const [scheduleNote, setScheduleNote] = useState('');
  const [scheduleNotifyStudents, setScheduleNotifyStudents] = useState(true);
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [announceTitle, setAnnounceTitle] = useState('');
  const [announceMessage, setAnnounceMessage] = useState('');
  const [announceCategory, setAnnounceCategory] = useState<'general' | 'schedule_update' | 'attendance_alert'>('general');
  const [announceSessionId, setAnnounceSessionId] = useState('');
  const [announceSendEmail, setAnnounceSendEmail] = useState(true);
  const [cancelTargetSessionId, setCancelTargetSessionId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelSendEmail, setCancelSendEmail] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const [studentModal, setStudentModal] = useState<{ open: boolean; target?: typeof roster.data extends { rows: Array<infer R> } ? R | null : never }>({ open: false });
  const [removeTarget, setRemoveTarget] = useState<NonNullable<typeof roster.data>['rows'][number] | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyAcademicTermId, setCopyAcademicTermId] = useState('');
  const [copyIncludeRoster, setCopyIncludeRoster] = useState(true);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  const [venueInput, setVenueInput] = useState('');
  const [radiusM, setRadiusM] = useState(100);
  const [requestLocOpen, setRequestLocOpen] = useState(false);
  const [reqLocName, setReqLocName] = useState('');
  const [reqLocBuilding, setReqLocBuilding] = useState('');
  const [reqLocNote, setReqLocNote] = useState('');
  const [pinState, setPinState] = useState<LocationPinValue>({
    lat: 4.9016,
    lng: -1.7831,
    accuracyM: 25,
    pinMoved: false,
    locationSkipped: false,
  });

  const policyDefaults = learnedAcademic.data?.defaults;
  const maxRadiusAllowed = policyDefaults?.maxRadiusM ?? 500;
  const defaultRadiusPolicy = policyDefaults?.defaultRadiusM ?? 100;
  const allowStaticCodes = policyDefaults?.allowStaticCodes !== false;
  const allowLateStatus = policyDefaults?.allowLateStatus !== false;
  const rotatingCodeSeconds = policyDefaults?.rotatingCodeSeconds ?? 45;

  useEffect(() => {
    if (policyDefaults?.attendanceThresholdPct) {
      setReportThreshold(policyDefaults.attendanceThresholdPct);
    }
    if (policyDefaults?.defaultRadiusM) {
      setRadiusM(Math.min(policyDefaults.defaultRadiusM, policyDefaults.maxRadiusM || 500));
    }
  }, [policyDefaults?.attendanceThresholdPct, policyDefaults?.defaultRadiusM, policyDefaults?.maxRadiusM]);

  useEffect(() => {
    const locs = learnedLocations.data ?? [];
    if (!venueInput && locs.length > 0) {
      const first = locs[0];
      setVenueInput(first.name);
      if (first.lat != null && first.lng != null) {
        setRadiusM(Math.min(first.radiusM || defaultRadiusPolicy, maxRadiusAllowed));
        setPinState({
          lat: first.lat,
          lng: first.lng,
          accuracyM: 20,
          pinMoved: false,
          locationSkipped: false,
        });
      }
    }
  }, [learnedLocations.data, venueInput, defaultRadiusPolicy, maxRadiusAllowed]);

  const handleVenueChange = (val: string) => {
    setVenueInput(val);
    const match = (learnedLocations.data ?? []).find(
      (loc) => loc.name.toLowerCase() === val.trim().toLowerCase(),
    );
    if (match && match.lat != null && match.lng != null) {
      setRadiusM(Math.min(match.radiusM || defaultRadiusPolicy, maxRadiusAllowed));
      setPinState({
        lat: match.lat,
        lng: match.lng,
        accuracyM: 20,
        pinMoved: false,
        locationSkipped: false,
      });
    }
  };

  const handleRequestMissingLocation = () => {
    if (!reqLocName.trim()) {
      toast({
        title: 'Location name required',
        description: 'Enter the missing room or lecture theatre name.',
        variant: 'destructive',
      });
      return;
    }
    submitRefRequest.mutate(
      {
        type: 'location',
        departmentName: detail.data?.classroom.department,
        locationName: reqLocName.trim(),
        building: reqLocBuilding.trim() || undefined,
        note: reqLocNote.trim() || undefined,
      },
      {
        onSuccess: (result) => {
          toast({
            title: 'Location request submitted',
            description: `Saved in the Admin Requests Inbox. ${result.emailDeliveryStatus === 'sent'
              ? 'Email notices were sent to you and the Super Admin.'
              : result.emailDeliveryError ?? 'Email notifications could not be sent.'}`,
          });
          setRequestLocOpen(false);
          setReqLocName('');
          setReqLocBuilding('');
          setReqLocNote('');
        },
        onError: (err) => {
          toast({
            title: 'Could not submit request',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'destructive',
          });
        },
      },
    );
  };

  const newSession = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const starts = new Date(String(f.get('startsAt')));
    const endsRaw = String(f.get('endsAt') || '');
    const ends = endsRaw ? new Date(endsRaw) : new Date(starts.getTime() + 90 * 60000);
    const lateRaw = String(f.get('lateAfterMinutes') || '').trim();

    const data: SessionInput = {
      topic: String(f.get('topic')),
      startsAt: starts.toISOString(),
      endsAt: ends.toISOString(),
      lateAfterMinutes: lateRaw ? Number(lateRaw) : null,
      venue: venueInput.trim(),
      expectedStudents: Number(f.get('expectedStudents')),
      codeMode: String(f.get('codeMode')) as SessionInput['codeMode'],
      radiusM,
      location: pinState,
      openImmediately: f.get('openImmediately') === 'on',
    };

    createSession.mutate(
      { classId, data },
      {
        onSuccess: (session) => {
          qc.invalidateQueries({ queryKey: getListClassSessionsQueryKey(classId) });
          qc.invalidateQueries({ queryKey: getGetAttendanceOverviewQueryKey() });
          qc.invalidateQueries({ queryKey: lecturerKeys.allSessions });
          qc.invalidateQueries({ queryKey: lecturerKeys.lists('locations') });
          if (session.warnings?.includes('LOW_ACCURACY')) {
            toast({
              title: 'Low GPS accuracy recorded',
              description: 'Check-ins will be monitored with relaxed geofence review.',
            });
          }
          setCreateOpen(false);
          setLocation(`/sessions/${session.id}`);
        },
      },
    );
  };

  const submitEditClass = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    updateClass.mutate(
      {
        classId,
        data: {
          courseCode: String(f.get('courseCode')),
          courseTitle: String(f.get('courseTitle')),
          department: String(f.get('department')),
          programme: String(f.get('programme')),
          level: Number(f.get('level')),
        },
      },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getGetClassQueryKey(classId) });
          qc.invalidateQueries({ queryKey: lecturerKeys.classesFiltered(false) });
          qc.invalidateQueries({ queryKey: lecturerKeys.classesFiltered(true) });
          setEditOpen(false);
          toast({ title: 'Class updated' });
        },
      },
    );
  };

  const toggleArchiveClass = () => {
    if (!detail.data) return;
    const nextArchived = !detail.data.classroom.archived;
    updateClass.mutate(
      { classId, data: { archived: nextArchived } },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getGetClassQueryKey(classId) });
          qc.invalidateQueries({ queryKey: lecturerKeys.classesFiltered(false) });
          qc.invalidateQueries({ queryKey: lecturerKeys.classesFiltered(true) });
          qc.invalidateQueries({ queryKey: getGetAttendanceOverviewQueryKey() });
          setArchiveConfirmOpen(false);
          toast({
            title: nextArchived ? 'Class archived' : 'Class restored',
            description: nextArchived
              ? 'Moved to your Archived classes filter.'
              : 'Returned to your Active classes list.',
          });
        },
      },
    );
  };

  if (detail.isLoading) return <Shell title="Class details"><LoadingBlock rows={5} /></Shell>;
  if (detail.isError || !detail.data) return <Shell title="Class details"><ErrorState retry={() => detail.refetch()} /></Shell>;

  const c = detail.data.classroom;
  const termHasEnded = Boolean(c.termEndsOn && new Date().toISOString().slice(0, 10) > c.termEndsOn);
  const toLocalInput = (d: Date) =>
    new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const defaultLocalStart = toLocalInput(new Date());
  const defaultLocalEnd = toLocalInput(new Date(Date.now() + 90 * 60000));

  const openScheduleLectureModal = () => {
    const start = new Date();
    start.setDate(start.getDate() + 1);
    start.setHours(10, 0, 0, 0);
    const end = new Date(start.getTime() + 90 * 60000);
    setScheduleTopic('');
    setScheduleStartsAt(toLocalInput(start));
    setScheduleEndsAt(toLocalInput(end));
    setScheduleNote('');
    setScheduleNotifyStudents(true);
    setScheduleLectureOpen(true);
  };

  const submitScheduleLecture = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const starts = new Date(scheduleStartsAt);
    const ends = scheduleEndsAt ? new Date(scheduleEndsAt) : new Date(starts.getTime() + 90 * 60000);
    const data = {
      topic: scheduleTopic.trim(),
      startsAt: starts.toISOString(),
      endsAt: ends.toISOString(),
      lateAfterMinutes: null,
      venue: venueInput.trim(),
      expectedStudents: Math.max(1, roster.data?.rosterCount ?? c.rosterCount ?? 1),
      codeMode: 'rotating' as const,
      radiusM,
      location: pinState,
      openImmediately: false,
      notifyStudents: scheduleNotifyStudents,
      lectureNote: scheduleNote.trim() || undefined,
    } as SessionInput;

    createSession.mutate(
      { classId, data },
      {
        onSuccess: (session) => {
          qc.invalidateQueries({ queryKey: getListClassSessionsQueryKey(classId) });
          qc.invalidateQueries({ queryKey: getGetAttendanceOverviewQueryKey() });
          qc.invalidateQueries({ queryKey: lecturerKeys.allSessions });
          qc.invalidateQueries({ queryKey: ['lecturer', 'class-announcements', classId] });
          setScheduleLectureOpen(false);
          setActiveTab('sessions');
          toast({
            title: 'Upcoming lecture scheduled',
            description: scheduleNotifyStudents
              ? `${session.topic} added for ${formatDate(session.startsAt)} and students notified.`
              : `${session.topic} added to the course schedule.`,
          });
        },
      },
    );
  };

  const openCopyModal = () => {
    const targetTerm = academicTerms.data?.find((term) => term.id !== c.academicTermId);
    if (!targetTerm) {
      toast({
        title: 'No target semester available',
        description: 'Ask the administrator to configure the next semester before copying this class.',
      });
      return;
    }
    setCopyAcademicTermId(targetTerm.id);
    setCopyIncludeRoster(true);
    setCopyOpen(true);
  };

  const handleCopyClass = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    copyClass.mutate(
      {
        classId,
        academicTermId: copyAcademicTermId,
        includeRoster: copyIncludeRoster,
      },
      {
        onSuccess: (copied) => {
          qc.invalidateQueries({ queryKey: lecturerKeys.classesFiltered(false) });
          qc.invalidateQueries({ queryKey: lecturerKeys.classesFiltered(true) });
          qc.invalidateQueries({ queryKey: getGetAttendanceOverviewQueryKey() });
          setCopyOpen(false);
          toast({
            title: 'Class copied to new semester',
            description: `${copied.courseTitle} created for ${copied.semester} · ${copied.academicYear}.`,
          });
          setLocation(`/classes/${copied.id}`);
        },
        onError: (err) => {
          toast({
            title: 'Could not copy class',
            description: err instanceof Error ? err.message : 'Check the target semester and academic year.',
            variant: 'destructive',
          });
        },
      },
    );
  };

  return (
    <Shell title="Class details">
      <Link href="/classes" className="mb-5 inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft size={14} /> All classes
      </Link>
      <PageHeading
        eyebrow={`${c.department} · ${c.programme}`}
        title={c.courseTitle}
        subtitle={`${c.semester} · ${c.academicYear} · Level ${c.level}${c.termStartsOn && c.termEndsOn ? ` · ${c.termStartsOn} – ${c.termEndsOn}` : ''}${c.archived ? ' · History' : ''}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-outline !px-3 whitespace-nowrap shrink-0"
              onClick={openCopyModal}
              data-testid="button-copy-class"
            >
              <Copy size={15} /> Copy to new semester
            </button>
            {!c.archived && (
              <button
                type="button"
                className="btn btn-outline !px-3 whitespace-nowrap shrink-0"
                onClick={() => setEditOpen(true)}
                data-testid="button-edit-class"
              >
                <Edit3 size={15} /> Edit class
              </button>
            )}
            {!c.editingLocked && (
              <button
                type="button"
                className="btn btn-outline !px-3 whitespace-nowrap shrink-0"
                onClick={() => setArchiveConfirmOpen(true)}
                data-testid="button-archive-class"
              >
                {c.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                {c.archived ? 'Restore' : 'Archive'}
              </button>
            )}
            {!c.archived && !termHasEnded && (
              <>
                <button
                  type="button"
                  className="btn btn-outline whitespace-nowrap shrink-0"
                  onClick={() => setAnnounceOpen(true)}
                  data-testid="button-send-announcement"
                >
                  <Megaphone size={15} /> Send announcement
                </button>
                <button
                  type="button"
                  className="btn btn-outline whitespace-nowrap shrink-0"
                  onClick={openScheduleLectureModal}
                  data-testid="button-schedule-lecture"
                >
                  <CalendarDays size={15} /> Schedule lecture
                </button>
                <button className="btn btn-primary whitespace-nowrap shrink-0" onClick={() => setCreateOpen(true)} data-testid="button-start-session">
                  <Radio size={15} /> Start attendance
                </button>
              </>
            )}
          </div>
        }
      />

      {c.editingLocked && (
        <div className="surface mb-5 border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-950" role="status">
          This semester has ended. Class and attendance records are read-only; an administrator must reopen the semester for corrections. Reports and history remain available.
        </div>
      )}
      {!c.editingLocked && termHasEnded && (
        <div className="surface mb-5 border-sky-200 bg-sky-50/70 px-4 py-3 text-sm text-sky-950" role="status">
          This semester is reopened for corrections. New sessions cannot be scheduled; existing attendance history remains available.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Class roster" value={roster.data?.rosterCount ?? c.rosterCount} note="Enrolled students" icon={Users} />
        <StatCard label="Registered" value={roster.data?.registeredCount ?? c.registeredCount} note="Linked to an account" icon={CheckCircle2} />
        <StatCard label="Face enrolled" value={roster.data?.faceEnrolledCount ?? c.faceEnrolledCount} note="Biometric registration completed" icon={ShieldCheck} />
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div className="flex max-w-full gap-1 overflow-x-auto rounded-lg border bg-card p-1">
          {(
            [
              ['roster', 'Roster'],
              ['identity', 'Identity check'],
              ['sessions', 'Lectures & sessions'],
              ['announcements', `Announcements${classAnnouncements.data?.length ? ` (${classAnnouncements.data.length})` : ''}`],
              ['reports', 'Reports'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${activeTab === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              data-testid={`tab-class-${key}`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">
          Average attendance:{' '}
          <b className="font-mono text-foreground">
            {sessions.isLoading
              ? 'Loading…'
              : sessions.isError
                ? 'Unavailable'
                : sessions.data?.some((session) => session.status === 'finalized')
                  ? c.averageAttendance === null
                    ? 'No finalized data'
                    : `${c.averageAttendance}%`
                  : 'No finalized data'}
          </b>
        </span>
      </div>

      {activeTab === 'roster' && (
        <section className="surface mt-5 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
            <div>
              <div className="eyebrow">Class roster</div>
              <h2 className="mt-1 font-bold">Students</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-outline !px-3"
                onClick={async () => {
                  try {
                    setExportingExcel(true);
                    const safeName = c.courseTitle.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
                    await downloadApiFile(
                      `/api/classes/${c.id}/roster/export`,
                      `${safeName}-roster-attendance.xlsx`,
                    );
                  } catch {
                    toast({
                      title: 'Export failed',
                      description: 'Could not export the roster workbook. Please try again.',
                      variant: 'destructive',
                    });
                  } finally {
                    setExportingExcel(false);
                  }
                }}
                disabled={!roster.data?.rows.length || exportingExcel}
                data-testid="button-export-class-excel"
              >
                <FileSpreadsheet size={15} /> {exportingExcel ? 'Exporting…' : 'Export to Excel'}
              </button>
              <button
                type="button"
                className="btn btn-outline !px-3"
                onClick={() => exportClassRosterPdf(c, roster.data?.rows ?? [])}
                disabled={!roster.data?.rows.length}
                data-testid="button-print-student-list"
              >
                <Printer size={15} /> Print Student List
              </button>
              {!c.archived && (
                <>
                  <button className="btn btn-outline !px-3" onClick={() => setImportOpen(true)} data-testid="button-import-roster">
                    <Download size={15} /> Import roster
                  </button>
                  <button
                    className="btn btn-primary !px-3"
                    onClick={() => setStudentModal({ open: true, target: null })}
                    data-testid="button-add-student"
                  >
                    <UserPlus size={15} /> Add student
                  </button>
                </>
              )}
            </div>
          </div>
          {roster.isLoading ? (
            <div className="p-5"><LoadingBlock rows={4} /></div>
          ) : roster.isError ? (
            <div className="p-5"><ErrorState retry={() => roster.refetch()} /></div>
          ) : roster.data?.rows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px]">
                <thead>
                  <tr className="table-head border-b text-left">
                    <th className="px-5 py-3">Student</th>
                    <th className="px-3 py-3">Index number</th>
                    <th className="px-3 py-3">Phone number</th>
                    <th className="px-3 py-3">Status</th>
                    {!c.archived && <th className="px-5 py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {roster.data.rows.map((r) => {
                    const isActive = r.linkStatus === 'matched';
                    return (
                      <tr key={r.id} data-testid={`row-student-${r.id}`} className="text-sm">
                        <td className="px-5 py-3.5">
                          <div className="font-semibold">{r.fullName}</div>
                          <div className="mt-0.5 text-xs text-muted-foreground">{r.email}</div>
                        </td>
                        <td className="px-3 py-3.5 font-mono text-xs">{r.indexNumber}</td>
                        <td className="px-3 py-3.5">
                          <span className="text-xs text-muted-foreground">{r.phone || '—'}</span>
                        </td>
                        <td className="px-3 py-3.5">
                          <Badge tone={isActive ? 'good' : 'warn'}>{isActive ? 'Active' : 'Inactive'}</Badge>
                        </td>
                        {!c.archived && (
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setStudentModal({ open: true, target: r })}
                                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                                title="Edit student"
                                data-testid={`button-edit-student-${r.indexNumber}`}
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setRemoveTarget(r)}
                                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive cursor-pointer"
                                title="Remove student"
                                data-testid={`button-remove-student-${r.indexNumber}`}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-5">
              <EmptyState
                title="No students on the roster"
                body={c.archived
                  ? 'This archived class has no saved roster records.'
                  : 'Import a class list or add students individually to prepare for attendance.'}
                action={
                  !c.archived && (
                    <button className="btn btn-primary" onClick={() => setImportOpen(true)} data-testid="button-empty-import-roster">
                      <Download size={15} /> Import roster
                    </button>
                  )
                }
              />
            </div>
          )}
        </section>
      )}

      {activeTab === 'identity' && (
        <div className="mt-5">
          <IdentityCheckTab classId={classId} readOnly={c.archived} />
        </div>
      )}

      {activeTab === 'sessions' && (
        <section className="surface mt-5 overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div>
              <div className="eyebrow">Class history</div>
              <h2 className="mt-1 font-bold">Attendance sessions</h2>
            </div>
            <CalendarDays size={17} className="text-muted-foreground" />
          </div>
          {sessions.isLoading ? (
            <div className="p-5"><LoadingBlock rows={3} /></div>
          ) : sessions.isError ? (
            <div className="p-5"><ErrorState retry={() => sessions.refetch()} /></div>
          ) : sessions.data?.length ? (
            <div className="divide-y">
              {sessions.data.map((s) => (
                <div key={s.id} className="px-5 py-4 hover:bg-muted/30">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <Link href={`/sessions/${s.id}`} data-testid={`link-class-session-${s.id}`} className="min-w-0 flex-1">
                      <div className="font-semibold hover:text-primary">{s.topic}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {formatDate(s.startsAt)} — {formatDate(s.endsAt)} · {s.venue}
                      </div>
                      {s.status === 'cancelled' && s.cancelReason && (
                        <div className="mt-1.5 text-xs font-medium text-rose-700">
                          Cancelled: {s.cancelReason}
                        </div>
                      )}
                    </Link>
                    <div className="flex flex-wrap items-center gap-2">
                      {s.status === 'scheduled' && !c.archived && !termHasEnded && (
                        <button
                          type="button"
                          disabled={openSession.isPending}
                          className="rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
                          onClick={() =>
                            openSession.mutate(s.id, {
                              onSuccess: () => {
                                qc.invalidateQueries({ queryKey: getListClassSessionsQueryKey(classId) });
                                qc.invalidateQueries({ queryKey: lecturerKeys.allSessions });
                                setLocation(`/sessions/${s.id}`);
                              },
                            })
                          }
                          data-testid={`button-open-attendance-${s.id}`}
                        >
                          Open attendance
                        </button>
                      )}
                      {(s.status === 'scheduled' || s.status === 'open') && !c.archived && !termHasEnded && (
                        <button
                          type="button"
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                          onClick={() => {
                            setCancelTargetSessionId(s.id);
                            setCancelReason('');
                            setCancelSendEmail(true);
                          }}
                          data-testid={`button-cancel-session-${s.id}`}
                        >
                          Cancel lecture
                        </button>
                      )}
                      <StatusBadge status={s.status} />
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs tabular-nums">
                    <span className="text-muted-foreground">
                      {s.status === 'cancelled'
                        ? 'Does not count toward required sessions'
                        : s.status === 'scheduled'
                          ? 'Upcoming lecture · Attendance check-in not opened yet'
                          : `${s.checkedInCount} of ${s.rosterCount} checked in`}
                    </span>
                    {s.reviewCount > 0 && <Badge tone="warn">{s.reviewCount} review</Badge>}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-5">
              <EmptyState title="No lectures or sessions yet" body="Schedule an upcoming lecture to notify students ahead of time, or start attendance right now." />
            </div>
          )}
        </section>
      )}

      {activeTab === 'announcements' && (
        <section className="surface mt-5 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
            <div>
              <div className="eyebrow">Student messaging</div>
              <h2 className="mt-1 font-bold">Course announcements & lecture alerts</h2>
            </div>
            {!c.archived && !termHasEnded && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setAnnounceOpen(true)}
                data-testid="button-tab-send-announcement"
              >
                <Send size={15} /> Send announcement
              </button>
            )}
          </div>
          {classAnnouncements.isLoading ? (
            <div className="p-5"><LoadingBlock rows={3} /></div>
          ) : classAnnouncements.isError ? (
            <div className="p-5"><ErrorState retry={() => classAnnouncements.refetch()} /></div>
          ) : classAnnouncements.data?.length ? (
            <div className="divide-y">
              {classAnnouncements.data.map((item) => (
                <div key={item.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{item.title}</span>
                        <Badge
                          tone={
                            item.category === 'cancelled'
                              ? 'bad'
                              : item.category === 'attendance_open' || item.category === 'attendance_alert'
                                ? 'warn'
                                : 'neutral'
                          }
                        >
                          {item.category.replace('_', ' ')}
                        </Badge>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                        {item.message}
                      </p>
                      {item.sessionTopic && (
                        <div className="mt-2 inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1 text-xs text-foreground">
                          <CalendarDays size={13} className="text-primary" />
                          Linked lecture: {item.sessionTopic}
                          {item.sessionStartsAt ? ` (${formatDate(item.sessionStartsAt)})` : ''}
                        </div>
                      )}
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      <div>{formatDate(item.createdAt)}</div>
                      <div className="mt-1">
                        {item.sendEmail
                          ? `In-app + Email (${item.sentEmailCount} sent)`
                          : 'In-app notice only'}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-5">
              <EmptyState
                title="No announcements yet"
                body="Send a message to notify students on this course via both in-app notifications and email."
              />
            </div>
          )}
        </section>
      )}

      {activeTab === 'reports' && (
        <div className="mt-5 space-y-4">
          <div className="surface flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div>
              <div className="eyebrow">Course analytics</div>
              <h2 className="mt-1 font-bold">{c.courseTitle} attendance summary</h2>
            </div>
            <ReportsControls threshold={reportThreshold} onThresholdChange={setReportThreshold} />
          </div>
          <ReportCardEnhanced item={c} threshold={reportThreshold} />
        </div>
      )}

      {createOpen && (
        <Modal title="Start attendance session" close={() => setCreateOpen(false)}>
          <form onSubmit={newSession} className="space-y-4">
            <p className="text-xs leading-5 text-muted-foreground">
              Launch a real-time QR &amp; biometric attendance session now, or uncheck &ldquo;Open attendance immediately&rdquo; to queue the attendance window for later.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border bg-muted/30 px-3.5 py-2.5 text-xs tabular-nums">
              <span>
                Roster: <b className="font-mono">{roster.data?.rosterCount ?? c.rosterCount}</b>
              </span>
              <span className="text-muted-foreground">·</span>
              <span>
                Registered: <b className="font-mono">{roster.data?.registeredCount ?? c.registeredCount}</b>
              </span>
              <span className="text-muted-foreground">·</span>
              <span>
                Face-enrolled: <b className="font-mono">{roster.data?.faceEnrolledCount ?? c.faceEnrolledCount}</b>
              </span>
            </div>
            <Field label="Session topic" name="topic" placeholder="Week 6 · Routing Protocols" required />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Start time" name="startsAt" type="datetime-local" defaultValue={defaultLocalStart} required />
              <Field label="End time" name="endsAt" type="datetime-local" defaultValue={defaultLocalEnd} required />
            </div>
            <div className={`grid gap-3 ${allowLateStatus ? 'sm:grid-cols-2' : ''}`}>
              <label className="block text-xs font-semibold text-foreground">
                Venue / lecture hall (admin-managed)
                <select
                  className="field mt-1.5"
                  name="venue"
                  value={venueInput}
                  onChange={(e) => handleVenueChange(e.target.value)}
                  required
                  data-testid="input-venue"
                >
                  {(learnedLocations.data ?? []).length === 0 ? (
                    <option value="">No approved venues available</option>
                  ) : (
                    (learnedLocations.data ?? []).map((loc) => (
                      <option key={loc.name} value={loc.name}>
                        {loc.name}{loc.building ? ` · ${loc.building}` : ''}
                      </option>
                    ))
                  )}
                </select>
              </label>
              {allowLateStatus && (
                <Field
                  label="Late cut-off (minutes after start, optional)"
                  name="lateAfterMinutes"
                  type="number"
                  min="5"
                  max="180"
                  placeholder={String(policyDefaults?.lateAfterMinutesDefault ?? 20)}
                />
              )}
            </div>

            <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2 text-xs">
              <span className="text-muted-foreground">Room missing? Request an admin-approved venue name.</span>
              <button
                type="button"
                onClick={() => setRequestLocOpen((prev) => !prev)}
                className="font-semibold text-primary underline cursor-pointer whitespace-nowrap"
                data-testid="button-toggle-request-location"
              >
                {requestLocOpen ? 'Close request' : 'Request missing location'}
              </button>
            </div>

            {requestLocOpen && (
              <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-foreground">Request missing venue name</div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    className="field"
                    placeholder="Location name (e.g. Engineering Block 4)"
                    value={reqLocName}
                    onChange={(e) => setReqLocName(e.target.value)}
                  />
                  <input
                    className="field"
                    placeholder="Building (optional)"
                    value={reqLocBuilding}
                    onChange={(e) => setReqLocBuilding(e.target.value)}
                  />
                </div>
                <input
                  className="field"
                  placeholder="Optional note for admin"
                  value={reqLocNote}
                  onChange={(e) => setReqLocNote(e.target.value)}
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={submitRefRequest.isPending}
                    onClick={handleRequestMissingLocation}
                    className="btn btn-primary !py-1.5 !px-3 text-xs"
                  >
                    {submitRefRequest.isPending ? 'Sending…' : 'Send request to Admin'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Expected students" name="expectedStudents" type="number" min="1" defaultValue={String(Math.max(1, c.rosterCount))} required />
              <label className="block text-xs font-semibold">
                Geofence radius (max {maxRadiusAllowed} m)
                <select
                  name="radiusM"
                  className="field mt-1.5"
                  value={radiusM}
                  onChange={(e) => setRadiusM(Number(e.target.value))}
                  data-testid="select-radius"
                >
                  {[50, 100, 150, 200, 300, 500]
                    .filter((v) => v <= maxRadiusAllowed)
                    .map((v) => {
                      const presetLabel =
                        v === 50
                          ? 'Classroom'
                          : v === 100
                            ? 'Building'
                            : v === 300
                              ? 'Campus'
                              : v === 500
                                ? 'Campus Max'
                                : '';
                      return (
                        <option key={v} value={v}>
                          {v} m{presetLabel ? ` (${presetLabel})` : ''}
                          {v === defaultRadiusPolicy ? ' · Policy default' : ''}
                        </option>
                      );
                    })}
                </select>
              </label>
            </div>

            <LocationPinPicker value={pinState} radiusM={radiusM} onChange={setPinState} />

            <label className="flex items-start gap-3 rounded-lg border bg-muted/35 p-3 text-xs">
              <input name="openImmediately" type="checkbox" defaultChecked className="mt-0.5 accent-primary" />
              <span>
                <b>Open attendance immediately</b>
                <span className="mt-1 block text-muted-foreground">Display the live rotating QR and typed check-in code right away (uncheck to schedule this attendance window for later).</span>
              </span>
            </label>
            <label className="block text-xs font-semibold">
              Check-in code behavior
              <select name="codeMode" className="field mt-1.5">
                <option value="rotating">Rotating code ({rotatingCodeSeconds}s refresh — recommended)</option>
                {allowStaticCodes && <option value="static">Static code (lower security)</option>}
              </select>
            </label>
            {createSession.isError && <InlineError text="Couldn’t start this session. Please check the details." />}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-outline" onClick={() => setCreateOpen(false)}>Cancel</button>
              <button className="btn btn-primary" disabled={createSession.isPending || !venueInput} data-testid="button-confirm-start-session">
                {createSession.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Radio size={15} />} Create attendance session
              </button>
            </div>
          </form>
        </Modal>
      )}

      {editOpen && (
        <Modal title="Edit class details" close={() => setEditOpen(false)}>
          <form onSubmit={submitEditClass} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">
                Course code (institutional catalog)
                <select className="field mt-1.5" name="courseCode" defaultValue={c.courseCode} required>
                  {Array.from(
                    new Set([c.courseCode, ...(learnedCourses.data ?? []).map((item) => item.courseCode)]),
                  ).map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold">
                Course title
                <select className="field mt-1.5" name="courseTitle" defaultValue={c.courseTitle} required>
                  {Array.from(
                    new Set([c.courseTitle, ...(learnedCourses.data ?? []).map((item) => item.courseTitle)]),
                  ).map((title) => (
                    <option key={title} value={title}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">
                Department
                <select className="field mt-1.5" name="department" defaultValue={c.department} required>
                  {Array.from(new Set([c.department, ...(learnedDepts.data ?? [])])).map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold">
                Programme
                <select className="field mt-1.5" name="programme" defaultValue={c.programme} required>
                  {Array.from(
                    new Set([c.programme, ...(learnedProgRecords.data ?? []).map((p) => p.name)]),
                  ).map((prog) => (
                    <option key={prog} value={prog}>
                      {prog}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">
                Level
                <select className="field mt-1.5" name="level" defaultValue={String(c.level)} required>
                  {Array.from(
                    new Set([c.level, ...(learnedAcademic.data?.levels ?? [100, 200, 300, 400])]),
                  )
                    .sort((a, b) => a - b)
                    .map((lv) => (
                      <option key={lv} value={String(lv)}>
                        Level {lv}
                      </option>
                    ))}
                </select>
              </label>
              <label className="block text-xs font-semibold">
                Semester and academic year
                <input className="field mt-1.5" value={`${c.semester} · ${c.academicYear}`} readOnly />
              </label>
              <p className="self-end pb-3 text-xs text-muted-foreground">
                Semester assignment is managed by the administrator and cannot be changed after class creation.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn btn-outline" onClick={() => setEditOpen(false)}>Cancel</button>
              <button type="submit" disabled={updateClass.isPending} className="btn btn-primary" data-testid="button-save-edit-class">
                {updateClass.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Check size={15} />} Save changes
              </button>
            </div>
          </form>
        </Modal>
      )}

      {archiveConfirmOpen && (
        <Modal title={c.archived ? 'Restore class?' : 'Archive class?'} close={() => setArchiveConfirmOpen(false)}>
          <p className="text-sm leading-6 text-muted-foreground">
            {c.archived
              ? `Restore ${c.courseTitle} to your active teaching workspace.`
              : `Archive ${c.courseTitle}. Past sessions and attendance reports remain preserved in read-only history.`}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn btn-outline" onClick={() => setArchiveConfirmOpen(false)}>Cancel</button>
            <button
              type="button"
              disabled={updateClass.isPending}
              onClick={toggleArchiveClass}
              className="btn btn-primary"
              data-testid="button-confirm-archive-class"
            >
              {updateClass.isPending ? 'Saving…' : c.archived ? 'Restore class' : 'Archive class'}
            </button>
          </div>
        </Modal>
      )}

      {copyOpen && (
        <Modal title="Copy class to new semester" close={() => setCopyOpen(false)}>
          <form onSubmit={handleCopyClass} className="space-y-4">
            <p className="text-xs leading-5 text-muted-foreground">
              Create a new offering of <strong>{c.courseTitle}</strong> using the same programme and level.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold sm:col-span-2">
                Target semester and academic year
                <select
                  className="field mt-1.5"
                  value={copyAcademicTermId}
                  onChange={(e) => setCopyAcademicTermId(e.target.value)}
                  required
                  data-testid="select-copy-academic-term"
                >
                  <option value="" disabled>Select semester</option>
                  {(academicTerms.data ?? [])
                    .filter((term) => term.id !== c.academicTermId)
                    .map((term) => (
                      <option key={term.id} value={term.id}>
                        {term.name} · {term.academicYear} ({term.startsOn} – {term.endsOn})
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <label className="flex items-start gap-3 rounded-lg border bg-muted/35 p-3 text-xs">
              <input
                type="checkbox"
                checked={copyIncludeRoster}
                onChange={(e) => setCopyIncludeRoster(e.target.checked)}
                className="mt-0.5 accent-primary"
                data-testid="checkbox-copy-include-roster"
              />
              <span>
                <b>Carry over class roster ({roster.data?.rosterCount ?? c.rosterCount} students)</b>
                <span className="mt-1 block text-muted-foreground">
                  Copies enrolled student entries into the new semester class without duplicating past sessions.
                </span>
              </span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn btn-outline" onClick={() => setCopyOpen(false)}>Cancel</button>
              <button
                type="submit"
                disabled={copyClass.isPending || !copyAcademicTermId}
                className="btn btn-primary"
                data-testid="button-confirm-copy-class"
              >
                {copyClass.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Copy size={15} />}
                Copy class
              </button>
            </div>
          </form>
        </Modal>
      )}

      {importOpen && <RosterImportModal classId={classId} onClose={() => setImportOpen(false)} />}
      {studentModal.open && (
        <SingleStudentModal
          classId={classId}
          existing={studentModal.target}
          onClose={() => setStudentModal({ open: false })}
        />
      )}
      {removeTarget && (
        <RemoveStudentModal
          classId={classId}
          student={removeTarget}
          onClose={() => setRemoveTarget(null)}
        />
      )}

      {announceOpen && (
        <Modal title={`Send announcement · ${c.courseCode}`} close={() => setAnnounceOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createAnnouncement.mutate(
                {
                  classId,
                  title: announceTitle,
                  message: announceMessage,
                  category: announceCategory,
                  sessionId: announceSessionId || null,
                  sendEmail: announceSendEmail,
                },
                {
                  onSuccess: (res) => {
                    qc.invalidateQueries({ queryKey: ['lecturer', 'class-announcements', classId] });
                    setAnnounceOpen(false);
                    setAnnounceTitle('');
                    setAnnounceMessage('');
                    setAnnounceSessionId('');
                    toast({
                      title: 'Announcement sent to course students',
                      description: announceSendEmail
                        ? `Delivered in-app and via email (${res.sentEmailCount} emailed).`
                        : 'Delivered to student in-app notifications.',
                    });
                  },
                },
              );
            }}
            className="space-y-4"
          >
            <label className="block text-xs font-semibold">
              Headline
              <input
                className="field mt-1.5"
                name="title"
                value={announceTitle}
                onChange={(e) => setAnnounceTitle(e.target.value)}
                placeholder="e.g. Room moved to Auditorium B or Bring lab manual"
                minLength={2}
                maxLength={160}
                required
                data-testid="input-announcement-title"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">
                Category
                <select
                  className="field mt-1.5"
                  value={announceCategory}
                  onChange={(e) =>
                    setAnnounceCategory(e.target.value as 'general' | 'schedule_update' | 'attendance_alert')
                  }
                  data-testid="select-announcement-category"
                >
                  <option value="general">General announcement</option>
                  <option value="schedule_update">Schedule / venue update</option>
                  <option value="attendance_alert">Attendance alert</option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                Link to a lecture session (optional)
                <select
                  className="field mt-1.5"
                  value={announceSessionId}
                  onChange={(e) => setAnnounceSessionId(e.target.value)}
                  data-testid="select-announcement-session"
                >
                  <option value="">General course message</option>
                  {(sessions.data ?? []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.topic} ({item.status})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block text-xs font-semibold">
              Message to students
              <textarea
                className="field mt-1.5 min-h-28"
                value={announceMessage}
                onChange={(e) => setAnnounceMessage(e.target.value)}
                placeholder="Write clearly for all enrolled students on this course..."
                minLength={3}
                maxLength={2000}
                required
                data-testid="input-announcement-message"
              />
            </label>
            <label className="flex items-start gap-3 rounded-lg border bg-muted/35 p-3 text-xs">
              <input
                type="checkbox"
                checked={announceSendEmail}
                onChange={(e) => setAnnounceSendEmail(e.target.checked)}
                className="mt-0.5 accent-primary"
                data-testid="checkbox-announcement-email"
              />
              <span>
                <b>Also send email to enrolled students</b>
                <span className="mt-1 block text-muted-foreground">
                  Students always receive an in-app notification; keep this checked to email their university inbox too.
                </span>
              </span>
            </label>
            {createAnnouncement.isError && <InlineError text="Could not send course announcement." />}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-outline" onClick={() => setAnnounceOpen(false)}>Cancel</button>
              <button
                type="submit"
                disabled={createAnnouncement.isPending}
                className="btn btn-primary"
                data-testid="button-confirm-send-announcement"
              >
                {createAnnouncement.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Send size={15} />}
                Send message
              </button>
            </div>
          </form>
        </Modal>
      )}

      {cancelTargetSessionId && (
        <Modal title="Cancel scheduled lecture" close={() => setCancelTargetSessionId(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              cancelSession.mutate(
                {
                  sessionId: cancelTargetSessionId,
                  reason: cancelReason,
                  notifyStudents: true,
                  sendEmail: cancelSendEmail,
                },
                {
                  onSuccess: () => {
                    qc.invalidateQueries({ queryKey: getListClassSessionsQueryKey(classId) });
                    qc.invalidateQueries({ queryKey: getGetAttendanceOverviewQueryKey() });
                    qc.invalidateQueries({ queryKey: lecturerKeys.allSessions });
                    qc.invalidateQueries({ queryKey: ['lecturer', 'class-announcements', classId] });
                    setCancelTargetSessionId(null);
                    setCancelReason('');
                    toast({
                      title: 'Lecture cancelled',
                      description: 'Students on this course have been notified and the lecture is excluded from attendance percentage.',
                    });
                  },
                },
              );
            }}
            className="space-y-4"
          >
            <p className="text-xs leading-5 text-muted-foreground">
              Cancelling marks this lecture as cancelled and removes it from attendance requirement calculations. Enrolled students see the cancellation reason in-app.
            </p>
            <label className="block text-xs font-semibold">
              Reason for cancellation
              <textarea
                className="field mt-1.5 min-h-24"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Faculty seminar conflict; makeup session will be scheduled on Thursday."
                minLength={3}
                maxLength={500}
                required
                data-testid="input-cancel-lecture-reason"
              />
            </label>
            <label className="flex items-start gap-3 rounded-lg border bg-muted/35 p-3 text-xs">
              <input
                type="checkbox"
                checked={cancelSendEmail}
                onChange={(e) => setCancelSendEmail(e.target.checked)}
                className="mt-0.5 accent-primary"
              />
              <span>
                <b>Send cancellation email & push notice</b>
                <span className="mt-1 block text-muted-foreground">
                  Posts a cancellation notice in-app and emails all enrolled students immediately.
                </span>
              </span>
            </label>
            {cancelSession.isError && <InlineError text="Could not cancel this lecture session." />}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-outline" onClick={() => setCancelTargetSessionId(null)}>Keep lecture</button>
              <button
                type="submit"
                disabled={cancelSession.isPending}
                className="btn bg-rose-600 text-white hover:bg-rose-700"
                data-testid="button-confirm-cancel-lecture"
              >
                {cancelSession.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Ban size={15} />}
                Cancel lecture
              </button>
            </div>
          </form>
        </Modal>
      )}

      {scheduleLectureOpen && (
        <Modal title="Schedule upcoming lecture" close={() => setScheduleLectureOpen(false)}>
          <form onSubmit={submitScheduleLecture} className="space-y-4">
            <p className="text-xs leading-5 text-muted-foreground">
              Let enrolled students know ahead of time when and where your next class meets. Attendance check-in stays closed until you open it on class day.
            </p>
            <label className="block text-xs font-semibold">
              Lecture topic
              <input
                className="field mt-1.5"
                value={scheduleTopic}
                onChange={(e) => setScheduleTopic(e.target.value)}
                placeholder="e.g. Week 7 · Network Routing & Protocols"
                minLength={2}
                maxLength={160}
                required
                data-testid="input-schedule-lecture-topic"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">
                Lecture start
                <input
                  type="datetime-local"
                  className="field mt-1.5"
                  value={scheduleStartsAt}
                  onChange={(e) => setScheduleStartsAt(e.target.value)}
                  required
                  data-testid="input-schedule-lecture-start"
                />
              </label>
              <label className="block text-xs font-semibold">
                Lecture end
                <input
                  type="datetime-local"
                  className="field mt-1.5"
                  value={scheduleEndsAt}
                  onChange={(e) => setScheduleEndsAt(e.target.value)}
                  required
                  data-testid="input-schedule-lecture-end"
                />
              </label>
            </div>
            <label className="block text-xs font-semibold text-foreground">
              Venue / lecture hall
              <select
                className="field mt-1.5"
                value={venueInput}
                onChange={(e) => handleVenueChange(e.target.value)}
                required
                data-testid="select-schedule-lecture-venue"
              >
                {(learnedLocations.data ?? []).length === 0 ? (
                  <option value="">No approved venues available</option>
                ) : (
                  (learnedLocations.data ?? []).map((loc) => (
                    <option key={loc.name} value={loc.name}>
                      {loc.name}{loc.building ? ` · ${loc.building}` : ''}
                    </option>
                  ))
                )}
              </select>
            </label>
            <label className="block text-xs font-semibold">
              Note for students (optional)
              <textarea
                className="field mt-1.5 min-h-20"
                value={scheduleNote}
                onChange={(e) => setScheduleNote(e.target.value)}
                placeholder="e.g. Read Chapter 4 before class or bring your laptop."
                maxLength={500}
                data-testid="input-schedule-lecture-note"
              />
            </label>
            <label className="flex items-start gap-3 rounded-lg border bg-muted/35 p-3 text-xs">
              <input
                type="checkbox"
                checked={scheduleNotifyStudents}
                onChange={(e) => setScheduleNotifyStudents(e.target.checked)}
                className="mt-0.5 accent-primary"
                data-testid="checkbox-schedule-notify-students"
              />
              <span>
                <b>Notify enrolled students (in-app &amp; email)</b>
                <span className="mt-1 block text-muted-foreground">
                  Posts the lecture onto students’ weekly schedule and sends an email reminder.
                </span>
              </span>
            </label>
            {createSession.isError && <InlineError text="Could not schedule this lecture. Check start/end times and venue." />}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-outline" onClick={() => setScheduleLectureOpen(false)}>Cancel</button>
              <button
                type="submit"
                disabled={createSession.isPending || !venueInput}
                className="btn btn-primary"
                data-testid="button-confirm-schedule-lecture"
              >
                {createSession.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <CalendarDays size={15} />}
                Schedule lecture
              </button>
            </div>
          </form>
        </Modal>
      )}
    </Shell>
  );
}

function SessionPage({ sessionId }: { sessionId: string }) {
  const { toast } = useToast();
  const liveConnected = useSessionLiveEvents(sessionId);
  const detail = useGetSession(sessionId, {
    query: {
      queryKey: getGetSessionQueryKey(sessionId),
      refetchInterval: liveConnected ? false : 10000,
    },
  });
  const code = useGetSessionCode(sessionId, {
    query: {
      queryKey: getGetSessionCodeQueryKey(sessionId),
      enabled: detail.data?.session.status === 'open',
      refetchInterval: 5000,
    },
  });
  const review = useGetReviewQueue(sessionId, {
    query: {
      queryKey: getGetReviewQueueQueryKey(sessionId),
      refetchInterval: liveConnected ? false : 10000,
    },
  });
  const activity = useSessionActivity(
    sessionId,
    liveConnected ? false : detail.data?.session.status === 'open' ? 10000 : undefined,
  );
  const openSession = useOpenSession();
  const extendSession = useExtendSession();
  const closeSession = useCloseSession();
  const reopenSession = useReopenSession();
  const cancelSession = useCancelSession();
  const createAnnouncement = useCreateClassAnnouncement();
  const finalize = useFinalizeSession();
  const manual = useCreateManualMark();
  const decide = useDecideAttendanceRecord();
  const bulkDecide = useBulkDecideRecords();
  const qc = useQueryClient();

  const [manualOpen, setManualOpen] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmFinalize, setConfirmFinalize] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelSendEmail, setCancelSendEmail] = useState(true);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifyTitle, setNotifyTitle] = useState('');
  const [notifyMessage, setNotifyMessage] = useState('');
  const [notifyCategory, setNotifyCategory] = useState<'general' | 'schedule_update' | 'attendance_alert'>('attendance_alert');
  const [notifySendEmail, setNotifySendEmail] = useState(true);
  const [projectorFullscreen, setProjectorFullscreen] = useState(false);
  const [projectorPinned, setProjectorPinned] = useState(false);
  const [qrMode, setQrMode] = useState<'url' | 'payload'>('payload');
  const [qrSize, setQrSize] = useState<'normal' | 'large'>('normal');
  const [projectorTheme, setProjectorTheme] = useState<'dark' | 'light'>('dark');
  const [selectedRecordIds, setSelectedRecordIds] = useState<string[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [exportingFormat, setExportingFormat] = useState<'xlsx' | 'csv' | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  // Screen Wake Lock API to prevent projector display from sleeping during lecture
  useEffect(() => {
    let wakeLockSentinel: { release: () => Promise<void> } | null = null;
    if (projectorFullscreen && 'wakeLock' in navigator) {
      (navigator as unknown as { wakeLock: { request: (type: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock
        .request('screen')
        .then((lock) => {
          wakeLockSentinel = lock;
        })
        .catch(() => {
          // Ignore wake lock denials
        });
    }
    return () => {
      if (wakeLockSentinel) {
        wakeLockSentinel.release().catch(() => { });
      }
    };
  }, [projectorFullscreen]);

  useEffect(() => {
    const serverSeconds = code.data?.rotatesInSeconds ?? 0;
    setSecondsLeft(serverSeconds);
  }, [code.data?.code, code.data?.rotatesInSeconds]);

  const refetchCode = code.refetch;
  const isFetchingCode = code.isFetching;
  useEffect(() => {
    if (detail.data?.session.status !== 'open' || detail.data?.session.codeMode !== 'rotating') {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (!isFetchingCode) {
            void refetchCode();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [detail.data?.session.status, detail.data?.session.codeMode, isFetchingCode, refetchCode]);

  const formatCountdown = (sec: number) => {
    const clamped = Math.max(0, sec);
    const mins = Math.floor(clamped / 60);
    const rem = clamped % 60;
    return `${mins}:${String(rem).padStart(2, '0')}`;
  };

  const refresh = () => {
    qc.invalidateQueries({ queryKey: getGetSessionQueryKey(sessionId) });
    qc.invalidateQueries({ queryKey: getGetReviewQueueQueryKey(sessionId) });
    qc.invalidateQueries({ queryKey: getGetSessionCodeQueryKey(sessionId) });
    qc.invalidateQueries({ queryKey: getGetAttendanceOverviewQueryKey() });
    qc.invalidateQueries({ queryKey: lecturerKeys.allSessions });
    qc.invalidateQueries({ queryKey: lecturerKeys.sessionActivity(sessionId) });
  };

  if (detail.isLoading) return <Shell title="Live attendance"><LoadingBlock rows={6} /></Shell>;
  if (detail.isError || !detail.data) return <Shell title="Live attendance"><ErrorState retry={() => detail.refetch()} /></Shell>;

  const { session: s, records } = detail.data;
  const searchQuery = studentSearch.trim().toLowerCase();
  const filteredRecords = searchQuery
    ? records.filter(
      (r) =>
        r.studentName.toLowerCase().includes(searchQuery) ||
        r.indexNumber.toLowerCase().includes(searchQuery),
    )
    : records;

  const activeSelectedIds =
    s.status === 'finalized'
      ? []
      : selectedRecordIds.filter((id) => records.some((r) => r.id === id));
  const allFilteredSelected =
    filteredRecords.length > 0 && filteredRecords.every((r) => activeSelectedIds.includes(r.id));
  const someFilteredSelected =
    filteredRecords.some((r) => activeSelectedIds.includes(r.id)) && !allFilteredSelected;

  const toggleSelectAll = () => {
    const visibleIds = filteredRecords.map((r) => r.id);
    if (allFilteredSelected) {
      setSelectedRecordIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedRecordIds((prev) => [...new Set([...prev, ...visibleIds])]);
    }
  };

  const toggleSelectRow = (recordId: string) => {
    setSelectedRecordIds((prev) =>
      prev.includes(recordId) ? prev.filter((id) => id !== recordId) : [...prev, recordId],
    );
  };

  const handleBulkDecision = (status: 'present' | 'absent') => {
    if (!activeSelectedIds.length) return;
    bulkDecide.mutate(
      { sessionId, recordIds: activeSelectedIds, status },
      {
        onSuccess: (res) => {
          setSelectedRecordIds([]);
          refresh();
          toast({
            title: `Marked ${res.updatedCount} ${res.updatedCount === 1 ? 'student' : 'students'} ${status}`,
          });
        },
        onError: () => {
          toast({
            title: 'Bulk update failed',
            description: 'Could not update selected records. Please try again.',
            variant: 'destructive',
          });
        },
      },
    );
  };

  const decideRecord = (record: AttendanceRecord, status: 'present' | 'absent' | 'excused', note?: string) =>
    decide.mutate({ recordId: record.id, data: { status, note: note ?? record.note ?? 'Reviewed by lecturer' } }, { onSuccess: refresh });

  const manualSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    manual.mutate(
      {
        sessionId,
        data: {
          indexNumber: String(f.get('indexNumber')),
          status: String(f.get('status')) as 'present' | 'absent' | 'excused',
          reason: String(f.get('reason')),
        },
      },
      {
        onSuccess: () => {
          refresh();
          setManualOpen(false);
        },
      },
    );
  };

  const handleExtend = (minutes: number) => {
    extendSession.mutate(
      { sessionId, minutes },
      {
        onSuccess: () => {
          refresh();
          toast({ title: `Session extended by ${minutes} minutes` });
        },
      },
    );
  };

  const handleReopen = (e: FormEvent) => {
    e.preventDefault();
    reopenSession.mutate(
      { sessionId, reason: reopenReason.trim() },
      {
        onSuccess: () => {
          refresh();
          setReopenOpen(false);
          setReopenReason('');
          toast({ title: 'Session reopened', description: 'Check-in and mark reviews are active again.' });
        },
      },
    );
  };

  const copySessionLink = async () => {
    const shareUrl = `${window.location.origin}${basePath}/check-in?session=${s.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast({
        title: 'Student session link copied',
        description: 'Carries the session ID only — no check-in code included.',
      });
    } catch {
      toast({ title: 'Student session link ready', description: shareUrl });
    }
  };

  const quickAttendanceUrl = `${window.location.origin}${basePath}/check-in?session=${s.id}`;

  const activeQrValue =
    qrMode === 'url'
      ? quickAttendanceUrl
      : (code.data?.qrPayload || code.data?.code || quickAttendanceUrl);

  const downloadQrSvg = (svgId: string, filename: string) => {
    const svgEl = document.getElementById(svgId);
    if (!svgEl) {
      toast({ title: 'QR code graphic not found', variant: 'destructive' });
      return;
    }
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svgEl);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast({ title: 'QR Code downloaded', description: `Saved ${filename}` });
  };

  const copyQuickScanLink = async () => {
    try {
      await navigator.clipboard.writeText(quickAttendanceUrl);
      toast({
        title: 'Student check-in link copied',
        description: 'The link contains no check-in code; students must enter the current projector code.',
      });
    } catch {
      toast({ title: 'Student check-in link ready', description: quickAttendanceUrl });
    }
  };

  const triggerExport = async (format: 'xlsx' | 'csv') => {
    try {
      setExportingFormat(format);
      await downloadApiFile(
        `/api/sessions/${sessionId}/export?format=${format}`,
        `session-${sessionId.slice(0, 8)}-attendance.${format}`,
      );
    } catch {
      toast({ title: 'Export failed', description: 'Could not download session sheet.', variant: 'destructive' });
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <Shell title="Live attendance">
      <Link href={`/classes/${s.classId}`} className="mb-5 inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft size={14} /> Back to class
      </Link>
      <PageHeading
        eyebrow={`${s.venue} · Session ${s.id.slice(0, 8).toUpperCase()} · ${formatDate(s.startsAt)} — ${formatDate(s.endsAt)}`}
        title={s.topic}
        subtitle="Review the roster, resolve uncertain marks, project check-in codes and finalize the record."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {s.status === 'scheduled' && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={openSession.isPending}
                onClick={() => openSession.mutate(sessionId, { onSuccess: refresh })}
                data-testid="button-open-session"
              >
                <Radio size={15} /> {openSession.isPending ? 'Opening…' : 'Open check-in'}
              </button>
            )}
            {(s.status === 'open' || s.status === 'closed') && (
              <button className="btn btn-outline" onClick={() => setManualOpen(true)} data-testid="button-manual-mark">
                <Plus size={15} /> Manual mark
              </button>
            )}
            {(s.status === 'open' || s.status === 'scheduled') && (
              <button
                type="button"
                className="btn btn-outline"
                disabled={extendSession.isPending}
                onClick={() => handleExtend(15)}
                data-testid="button-extend-session"
              >
                <Clock3 size={15} /> +15m
              </button>
            )}
            {s.status === 'open' && (
              <button
                className="btn btn-outline"
                onClick={() => setConfirmClose(true)}
                data-testid="button-close-session"
              >
                Close check-in
              </button>
            )}
            {s.status === 'closed' && (
              <button className="btn btn-primary" onClick={() => setConfirmFinalize(true)} data-testid="button-finalize-session">
                Finalize session <Check size={15} />
              </button>
            )}
            {(s.status === 'scheduled' || s.status === 'open') && (
              <button
                type="button"
                className="btn border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                onClick={() => {
                  setCancelReason('');
                  setCancelSendEmail(true);
                  setCancelOpen(true);
                }}
                data-testid="button-cancel-session"
              >
                <Ban size={15} /> Cancel lecture
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setNotifyTitle('');
                setNotifyMessage('');
                setNotifyCategory(s.status === 'open' ? 'attendance_alert' : 'schedule_update');
                setNotifySendEmail(true);
                setNotifyOpen(true);
              }}
              data-testid="button-notify-class"
            >
              <Megaphone size={15} /> Notify class
            </button>
            {(s.status === 'closed' || s.status === 'finalized') && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setReopenOpen(true)}
                data-testid="button-reopen-session"
              >
                <RotateCcw size={15} /> Reopen
              </button>
            )}
            <StatusBadge status={s.status} />
          </div>
        }
      />

      {s.status === 'cancelled' && (
        <div className="surface mb-5 border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900" role="status">
          <strong>This lecture was cancelled.</strong>{' '}
          {s.cancelReason ? `Reason: ${s.cancelReason}` : 'Enrolled students have been notified.'}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Checked in"
          value={s.checkedInCount}
          note={`of ${s.rosterCount} rostered · ${s.registeredCount ?? s.rosterCount} registered · ${s.faceEnrolledCount ?? 0} face-enrolled`}
          icon={Users}
        />
        <StatCard label="Needs review" value={s.reviewCount} note="Lecturer decision required" icon={Activity} accent />
        <StatCard
          label="Expected"
          value={s.expectedStudents}
          note={s.locationSkipped ? 'Geofence skipped' : `Geofence backup: ${s.radiusM} m`}
          icon={CalendarDays}
        />
        <StatCard
          label="Session Activity"
          value={activity.data?.length ?? 0}
          note="Live audit events recorded"
          icon={Clock3}
        />
      </div>

      <div className="mt-5">
        <SessionProgressChart session={s} records={records} />
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[1fr_.42fr]">
        <section className="surface overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
            <div>
              <div className="eyebrow">Attendance record</div>
              <h2 className="mt-1 font-bold">Session roster</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => exportSessionSheetPdf(s, records)}
                className="btn btn-outline !px-2.5 !py-1.5 !text-xs whitespace-nowrap shrink-0"
                data-testid="button-export-session-pdf"
              >
                <FileText size={13} /> PDF
              </button>
              <button
                type="button"
                disabled={exportingFormat === 'xlsx'}
                onClick={() => void triggerExport('xlsx')}
                className="btn btn-outline !px-2.5 !py-1.5 !text-xs whitespace-nowrap shrink-0"
                data-testid="button-export-session-xlsx"
              >
                <FileSpreadsheet size={13} /> {exportingFormat === 'xlsx' ? 'Exporting…' : 'Excel'}
              </button>
              <button
                type="button"
                disabled={exportingFormat === 'csv'}
                onClick={() => void triggerExport('csv')}
                className="btn btn-outline !px-2.5 !py-1.5 !text-xs whitespace-nowrap shrink-0"
                data-testid="button-export-session-csv"
              >
                <Download size={13} /> {exportingFormat === 'csv' ? 'Downloading…' : 'Download Attendance CSV'}
              </button>
            </div>
          </div>
          {records.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/20 px-5 py-3">
              <div className="relative w-full sm:max-w-xs">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  className="field !py-1.5 pl-9 pr-8 !text-xs"
                  placeholder="Search student name or index…"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  data-testid="input-search-session-students"
                />
                {studentSearch && (
                  <button
                    type="button"
                    onClick={() => setStudentSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                    data-testid="button-clear-session-search"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <span className="text-xs text-muted-foreground tabular-nums" data-testid="text-session-roster-count">
                {searchQuery
                  ? `Showing ${filteredRecords.length} of ${records.length} students`
                  : `${records.length} ${records.length === 1 ? 'student' : 'students'}`}
              </span>
            </div>
          )}
          {records.length > 0 && activeSelectedIds.length > 0 && s.status !== 'finalized' && (
            <div
              className="flex flex-wrap items-center justify-between gap-3 border-b bg-primary/5 px-5 py-3"
              data-testid="bulk-selection-bar"
            >
              <div className="flex items-center gap-3 text-xs font-semibold">
                <span className="font-mono tabular-nums" data-testid="text-bulk-selected-count">
                  {activeSelectedIds.length} selected
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedRecordIds([])}
                  className="text-muted-foreground underline hover:text-foreground cursor-pointer"
                  data-testid="button-bulk-clear"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={bulkDecide.isPending}
                  onClick={() => handleBulkDecision('present')}
                  className="btn btn-primary !px-3 !py-1.5 !text-xs whitespace-nowrap"
                  data-testid="button-bulk-mark-present"
                >
                  {bulkDecide.isPending ? <LoaderCircle size={13} className="animate-spin" /> : <Check size={13} />}
                  Mark Present
                </button>
                <button
                  type="button"
                  disabled={bulkDecide.isPending}
                  onClick={() => handleBulkDecision('absent')}
                  className="btn btn-outline !px-3 !py-1.5 !text-xs whitespace-nowrap"
                  data-testid="button-bulk-mark-absent"
                >
                  <X size={13} /> Mark Absent
                </button>
              </div>
            </div>
          )}
          {records.length ? (
            filteredRecords.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px]">
                  <thead>
                    <tr className="table-head border-b text-left">
                      {s.status !== 'finalized' && (
                        <th className="w-10 pl-5 pr-2 py-3">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-border accent-primary cursor-pointer"
                            checked={allFilteredSelected}
                            ref={(el) => {
                              if (el) {
                                el.indeterminate = someFilteredSelected;
                              }
                            }}
                            onChange={toggleSelectAll}
                            aria-label="Select all visible students"
                            data-testid="checkbox-select-all-records"
                          />
                        </th>
                      )}
                      <th className={s.status !== 'finalized' ? 'px-3 py-3' : 'px-5 py-3'}>Student</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3">Match</th>
                      <th className="px-3 py-3">Marked</th>
                      <th className="px-3 py-3">Flags & Notes</th>
                      <th className="px-5 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredRecords.map((r) => {
                      const isChecked = activeSelectedIds.includes(r.id);
                      const photoSrc = getStudentPhotoUrl(r.photoKey ?? r.portraitKey);
                      const contactParts = [r.studentEmail, r.studentPhone].filter(Boolean);
                      const scoreNum = r.faceScore != null ? Number(r.faceScore) : NaN;
                      return (
                        <tr
                          key={r.id}
                          data-testid={`row-record-${r.id}`}
                          className={isChecked ? 'bg-primary/[0.03]' : undefined}
                        >
                          {s.status !== 'finalized' && (
                            <td className="w-10 pl-5 pr-2 py-3">
                              <input
                                type="checkbox"
                                className="h-4 w-4 rounded border-border accent-primary cursor-pointer"
                                checked={isChecked}
                                onChange={() => toggleSelectRow(r.id)}
                                aria-label={`Select ${r.studentName}`}
                                data-testid={`checkbox-record-${r.id}`}
                              />
                            </td>
                          )}
                          <td className={s.status !== 'finalized' ? 'px-3 py-3' : 'px-5 py-3'}>
                            <div className="flex items-center gap-2.5">
                              {photoSrc ? (
                                <img
                                  src={photoSrc}
                                  alt={r.studentName}
                                  className="h-9 w-9 shrink-0 rounded-lg border object-cover"
                                />
                              ) : (
                                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border bg-muted text-xs font-bold text-muted-foreground">
                                  {r.studentName.slice(0, 1).toUpperCase()}
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="text-sm font-semibold">{r.studentName}</div>
                                <div className="font-mono text-[10px] text-muted-foreground">{r.indexNumber}</div>
                                {contactParts.length > 0 && (
                                  <div className="truncate text-[11px] text-muted-foreground">
                                    {contactParts.join(' · ')}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <Badge tone={r.status === 'present' ? 'good' : r.status === 'needs_review' ? 'warn' : r.status === 'absent' ? 'bad' : 'neutral'}>
                              {r.status.replace('_', ' ')}
                            </Badge>
                            {s.lateAfterMinutes != null &&
                              r.status === 'present' &&
                              r.markedAt != null &&
                              new Date(r.markedAt).getTime() - new Date(s.startsAt).getTime() > s.lateAfterMinutes * 60000 && (
                                <span className="ml-1.5 inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                  Late
                                </span>
                              )}
                            {r.markedManually && <span className="ml-1.5 text-[10px] text-muted-foreground">manual</span>}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs tabular-nums">
                            {!Number.isNaN(scoreNum) && scoreNum > 0 ? `${Math.round(scoreNum * 100)}%` : '—'}
                          </td>
                          <td className="px-3 py-3 text-xs text-muted-foreground">{r.markedAt ? formatDate(r.markedAt) : '—'}</td>
                          <td className="px-3 py-3 text-xs text-muted-foreground">
                            {r.flags.length > 0 && (
                              <div className="mb-1 flex flex-wrap gap-1">
                                {r.flags.map((flag) => (
                                  <span key={flag} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                                    {flag}
                                  </span>
                                ))}
                              </div>
                            )}
                            <span>{r.note || (r.flags.length ? '' : '—')}</span>
                          </td>
                          <td className="px-5 py-3">
                            {s.status !== 'finalized' ? (
                              <div className="flex flex-wrap gap-1">
                                <button
                                  title="Confirm present"
                                  className="rounded-md border px-2 py-1 text-[10px] font-semibold hover:bg-primary/10 cursor-pointer"
                                  onClick={() => decideRecord(r, 'present')}
                                  data-testid={`button-review-present-${r.id}`}
                                >
                                  Present
                                </button>
                                <button
                                  title="Mark absent"
                                  className="rounded-md border px-2 py-1 text-[10px] font-semibold hover:bg-muted cursor-pointer"
                                  onClick={() => decideRecord(r, 'absent')}
                                  data-testid={`button-review-absent-${r.id}`}
                                >
                                  Absent
                                </button>
                                <button
                                  title="Mark excused"
                                  className="rounded-md border px-2 py-1 text-[10px] font-semibold hover:bg-muted cursor-pointer"
                                  onClick={() => decideRecord(r, 'excused')}
                                  data-testid={`button-review-excused-${r.id}`}
                                >
                                  Excused
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">Locked</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-5">
                <EmptyState
                  title="No matching students"
                  body="Try a different student name or index number."
                  action={
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setStudentSearch('')}
                    >
                      Clear search
                    </button>
                  }
                />
              </div>
            )
          ) : (
            <div className="p-5">
              <EmptyState title="No attendance marks yet" body="Once this session opens, check-ins will appear here for lecturer review." />
            </div>
          )}
        </section>

        <aside className="space-y-5">
          <section className="surface p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="eyebrow">Session code & QR</div>
                <h2 className="mt-1 font-bold">Projector display</h2>
              </div>
              <div className="flex items-center gap-1.5">
                {s.status === 'open' && (
                  <>
                    <button
                      type="button"
                      className={`btn !px-2.5 !py-1.5 !text-xs whitespace-nowrap ${projectorPinned ? 'btn-primary' : 'btn-outline'}`}
                      onClick={() => setProjectorPinned((prev) => !prev)}
                      title={projectorPinned ? 'Unpin QR dock from screen' : 'Pin QR dock to screen while working'}
                      data-testid="button-pin-projector"
                    >
                      {projectorPinned ? <PinOff size={13} /> : <Pin size={13} />}
                      {projectorPinned ? 'Pinned' : 'Pin dock'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline !px-2.5 !py-1.5 !text-xs whitespace-nowrap"
                      onClick={() => setProjectorFullscreen(true)}
                      data-testid="button-projector-fullscreen"
                    >
                      <Maximize2 size={13} /> Fullscreen
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="btn btn-outline !px-2.5 !py-1.5 !text-xs whitespace-nowrap"
                  onClick={() => void copySessionLink()}
                  title="Copy student session link (no check-in code)"
                  data-testid="button-share-session-link"
                >
                  <Copy size={13} /> Copy student link
                </button>
              </div>
            </div>
            {s.status !== 'open' ? (
              <p className="mt-4 rounded-lg bg-muted/40 p-3 text-xs leading-5 text-muted-foreground">
                The session is {s.status}, so the check-in code and QR are hidden.
              </p>
            ) : code.isLoading ? (
              <div className="mt-4 h-44 animate-pulse rounded-xl bg-muted" />
            ) : code.isError ? (
              <div className="mt-4"><ErrorState retry={() => code.refetch()} /></div>
            ) : (
              <>
                {/* QR Generation Mode Selector */}
                <div className="mt-4 flex rounded-lg border bg-muted/40 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setQrMode('url')}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 font-medium transition-colors ${qrMode === 'url' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                      }`}
                    data-testid="tab-qr-url"
                  >
                    <Smartphone size={13} /> Camera Quick Scan
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrMode('payload')}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 font-medium transition-colors ${qrMode === 'payload' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                      }`}
                    data-testid="tab-qr-token"
                  >
                    <QrCode size={13} /> Student App Token
                  </button>
                </div>

                <div className="my-4 flex flex-col items-center rounded-xl bg-[#111d32] px-4 py-5 text-center text-white shadow-inner">
                  <div className="relative mb-3 rounded-2xl bg-white p-3.5 shadow-md">
                    <QRCodeSVG
                      id="session-card-qr"
                      value={activeQrValue}
                      size={qrSize === 'large' ? 180 : 144}
                      level="M"
                    />
                  </div>
                  <div className="font-mono text-3xl font-extrabold tracking-[.22em] text-[#f5c556]" data-testid="value-session-code">
                    {code.data?.code || '——'}
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] text-white/70">
                    <span>SESSION · {s.id.slice(0, 8).toUpperCase()}</span>
                    <span>•</span>
                    <span>{qrMode === 'url' ? 'Mobile Camera Scan' : 'App Token'}</span>
                  </div>
                  <div className="mt-2 text-[11px] text-white/80">
                    {qrMode === 'url'
                      ? 'Scan to open check-in, then enter the current projector code'
                      : 'Scan inside the mobile student companion app'}
                  </div>
                </div>

                {/* Quick actions for QR */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => void copyQuickScanLink()}
                    className="btn btn-outline flex-1 !py-1 !text-xs whitespace-nowrap"
                    title="Copy direct web check-in link"
                    data-testid="button-copy-qr-link"
                  >
                    <ExternalLink size={12} /> Copy link
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadQrSvg('session-card-qr', `session-${s.id.slice(0, 8)}-qr.svg`)}
                    className="btn btn-outline flex-1 !py-1 !text-xs whitespace-nowrap"
                    title="Download vector SVG QR code for slides"
                    data-testid="button-download-qr-svg"
                  >
                    <Download size={12} /> Save SVG
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrSize((prev) => (prev === 'normal' ? 'large' : 'normal'))}
                    className="btn btn-outline !px-2.5 !py-1 !text-xs whitespace-nowrap"
                    title="Toggle QR Code size"
                  >
                    {qrSize === 'normal' ? 'Enlarge' : 'Normal'}
                  </button>
                </div>

                <div className="mt-3.5 flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                  <span>{code.data?.mode === 'rotating' ? 'Rotating 45s code' : 'Static code (lower security)'}</span>
                  {code.data?.mode === 'rotating' && (
                    <span className="font-mono font-semibold text-foreground" data-testid="value-code-countdown">
                      {formatCountdown(secondsLeft)} remaining
                    </span>
                  )}
                </div>
                {s.codeMode === 'static' && (
                  <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                    <AlertTriangle size={14} className="shrink-0 text-amber-700" />
                    <span>Static code · Lower security (students outside room may share this code)</span>
                  </div>
                )}
                <p className="mt-3 rounded-lg bg-accent/20 p-3 text-[11px] leading-5">
                  {code.data?.securityNotice}
                </p>
              </>
            )}
          </section>

          <section className="surface p-5">
            <div className="eyebrow">Review queue</div>
            <h2 className="mt-1 font-bold">Needs your decision</h2>
            {review.isLoading ? (
              <div className="mt-4"><LoadingBlock rows={2} /></div>
            ) : review.isError ? (
              <div className="mt-4"><ErrorState retry={() => review.refetch()} /></div>
            ) : (
              <ReviewQueuePanel
                records={review.data ?? []}
                sessionStatus={s.status}
                isPending={decide.isPending}
                onDecide={decideRecord}
              />
            )}
          </section>
        </aside>
      </div>

      <div className="mt-6" id="session-activity">
        <SessionActivityTimeline
          events={activity.data ?? []}
          isLoading={activity.isLoading}
          isError={activity.isError}
          onRetry={() => activity.refetch()}
          sessionTopic={s.topic}
          sessionVenue={s.venue}
        />
      </div>

      {/* Pinned Projector View: Remains visible floating on screen while lecturer reviews roster or activity */}
      {projectorPinned && s.status === 'open' && code.data && !projectorFullscreen && (
        <aside
          aria-label="Pinned Projector View"
          className="fixed bottom-5 right-5 z-40 w-72 sm:w-80 rounded-2xl border-2 border-primary/30 bg-background/95 p-4 shadow-2xl backdrop-blur-md transition-all duration-200 animate-in fade-in slide-in-from-bottom-5"
          data-testid="pinned-projector-dock"
        >
          <div className="flex items-center justify-between pb-2 border-b">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-primary">Live QR Dock</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setProjectorFullscreen(true)}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Expand to Fullscreen"
              >
                <Maximize2 size={14} />
              </button>
              <button
                type="button"
                onClick={() => setProjectorPinned(false)}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Unpin dock"
              >
                <PinOff size={14} />
              </button>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-3">
            <div className="shrink-0 rounded-xl bg-white p-2 shadow-sm border">
              <QRCodeSVG id="dock-qr-svg" value={activeQrValue} size={90} level="M" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] uppercase font-semibold text-muted-foreground">Session Code</div>
              <div className="font-mono text-2xl font-black tracking-widest text-primary leading-tight">
                {code.data.code}
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                <span>{code.data.mode === 'rotating' ? 'Refreshes' : 'Static'}</span>
                {code.data.mode === 'rotating' && (
                  <span className="font-mono font-semibold text-foreground">{formatCountdown(secondsLeft)}</span>
                )}
              </div>
            </div>
          </div>

          {/* Progress bar */}
          <div className="mt-3 pt-2.5 border-t">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Attendance</span>
              <span className="font-semibold text-foreground">{s.checkedInCount} / {s.rosterCount} checked in</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary transition-all duration-300"
                style={{ width: `${Math.min(100, Math.round((s.checkedInCount / Math.max(1, s.rosterCount)) * 100))}%` }}
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => void copyQuickScanLink()}
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <Copy size={11} /> Copy scan link
              </button>
              <button
                type="button"
                onClick={() => downloadQrSvg('dock-qr-svg', `session-${s.id.slice(0, 8)}-dock-qr.svg`)}
                className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
              >
                <Download size={11} /> Save SVG
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Fullscreen Projector Mode */}
      {projectorFullscreen && s.status === 'open' && code.data && (
        <div
          className={`fixed inset-0 z-50 flex flex-col justify-between p-6 sm:p-10 transition-colors duration-200 overflow-y-auto ${projectorTheme === 'dark' ? 'bg-[#141f26] text-white' : 'bg-slate-50 text-slate-900'
            }`}
        >
          {/* Top Control Bar */}
          <div className="flex w-full max-w-6xl mx-auto items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="relative flex h-3 w-3">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
                </span>
                <span className={`font-mono text-xs uppercase tracking-widest font-semibold ${projectorTheme === 'dark' ? 'text-emerald-400' : 'text-emerald-600'}`}>
                  Live Projector Mode · {s.venue}
                </span>
              </div>
              <h2 className="mt-1 font-serif text-2xl font-extrabold sm:text-4xl">{s.topic}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* QR Mode switch in fullscreen */}
              <div className={`flex rounded-lg border p-0.5 text-xs ${projectorTheme === 'dark' ? 'border-white/20 bg-white/10 text-white' : 'border-slate-300 bg-white text-slate-800'}`}>
                <button
                  type="button"
                  onClick={() => setQrMode('url')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${qrMode === 'url'
                    ? (projectorTheme === 'dark' ? 'bg-white/20 text-white' : 'bg-slate-900 text-white')
                    : 'opacity-70 hover:opacity-100'
                    }`}
                >
                  <Smartphone size={13} /> Camera Quick Scan
                </button>
                <button
                  type="button"
                  onClick={() => setQrMode('payload')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${qrMode === 'payload'
                    ? (projectorTheme === 'dark' ? 'bg-white/20 text-white' : 'bg-slate-900 text-white')
                    : 'opacity-70 hover:opacity-100'
                    }`}
                >
                  <QrCode size={13} /> App Token
                </button>
              </div>

              {/* Theme toggle */}
              <button
                type="button"
                onClick={() => setProjectorTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                className={`btn !px-3 !py-2 !text-xs ${projectorTheme === 'dark' ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-slate-200 text-slate-900 hover:bg-slate-300'}`}
                title={projectorTheme === 'dark' ? 'Switch to High Contrast Light' : 'Switch to Dark Mode'}
              >
                {projectorTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              </button>

              {/* Pin to Page & Exit Fullscreen */}
              <button
                type="button"
                onClick={() => {
                  setProjectorPinned(true);
                  setProjectorFullscreen(false);
                }}
                className={`btn !px-3 !py-2 !text-xs ${projectorTheme === 'dark' ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-slate-200 text-slate-900 hover:bg-slate-300'}`}
                title="Pin QR code dock to Session Page and exit fullscreen"
              >
                <Pin size={15} /> Pin to page
              </button>

              {/* Exit Fullscreen */}
              <button
                type="button"
                onClick={() => setProjectorFullscreen(false)}
                className={`btn font-semibold !px-3.5 !py-2 !text-xs ${projectorTheme === 'dark' ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-slate-900 text-white hover:bg-slate-800'}`}
                data-testid="button-exit-projector"
              >
                <Minimize2 size={15} /> Exit projector
              </button>
            </div>
          </div>

          {/* Main Centered Stage */}
          <div className="my-auto flex flex-col items-center justify-center gap-6 py-6 text-center">
            <div className="relative group rounded-3xl bg-white p-6 shadow-2xl ring-8 ring-white/10">
              <QRCodeSVG
                id="fullscreen-projector-qr"
                value={activeQrValue}
                size={280}
                level="M"
              />
            </div>

            <div>
              <div className="text-xs uppercase font-mono tracking-widest opacity-70 mb-1">
                {qrMode === 'url' ? 'Scan QR with phone camera OR enter 6-digit code' : 'Scan in student app'}
              </div>
              <div className={`font-mono text-6xl font-black tracking-[.25em] sm:text-8xl ${projectorTheme === 'dark' ? 'text-[#f5c556]' : 'text-amber-600'}`}>
                {code.data.code}
              </div>
            </div>

            {/* Attendance & Countdown Bar */}
            <div className={`flex flex-wrap items-center justify-center gap-6 rounded-2xl px-6 py-3 text-sm tabular-nums shadow-lg ${projectorTheme === 'dark' ? 'bg-white/5 border border-white/10 text-white/85' : 'bg-white border border-slate-200 text-slate-800'
              }`}>
              <span className="font-mono">
                SESSION ID: <strong className="font-bold">{s.id.slice(0, 8).toUpperCase()}</strong>
              </span>
              <span className="h-4 w-px bg-current opacity-20" />
              <span>
                Checked in: <strong>{s.checkedInCount}</strong> of <strong>{s.rosterCount}</strong> ({Math.min(100, Math.round((s.checkedInCount / Math.max(1, s.rosterCount)) * 100))}%)
              </span>
              <span className="h-4 w-px bg-current opacity-20" />
              {code.data.mode === 'rotating' ? (
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" />
                  </span>
                  <span className="font-mono font-bold">
                    Code refreshes in {formatCountdown(secondsLeft)}
                  </span>
                </div>
              ) : (
                <span className="rounded-md bg-amber-400/20 px-2.5 py-0.5 text-xs font-semibold text-amber-500">
                  Static code · Lower security
                </span>
              )}
            </div>

            {/* Step-by-step student instructions */}
            <div className={`max-w-xl rounded-xl p-4 text-xs leading-relaxed ${projectorTheme === 'dark' ? 'bg-white/5 border border-white/10 text-white/70' : 'bg-white border border-slate-200 text-slate-600'
              }`}>
              <div className="font-bold mb-1 uppercase tracking-wider text-[10px]">How to submit attendance:</div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 text-left sm:text-center">
                <span>1. Point phone camera at QR code</span>
                <span className="hidden sm:inline">→</span>
                <span>2. Open browser and type student index</span>
                <span className="hidden sm:inline">→</span>
                <span>3. Submit to record verified presence</span>
              </div>
            </div>
          </div>

          {/* Bottom Bar */}
          <div className="flex w-full max-w-6xl mx-auto flex-wrap items-center justify-between gap-3 pt-4 border-t border-current/10 text-xs opacity-75">
            <div className="flex items-center gap-4">
              <span>Direct Link: <code className="font-mono">{window.location.origin}{basePath}/check-in?session={s.id.slice(0, 8)}…</code></span>
              <button
                type="button"
                onClick={() => void copyQuickScanLink()}
                className="underline hover:opacity-100"
              >
                Copy link
              </button>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => downloadQrSvg('fullscreen-projector-qr', `session-${s.id.slice(0, 8)}-projector-qr.svg`)}
                className="inline-flex items-center gap-1.5 hover:opacity-100"
              >
                <Download size={13} /> Download SVG for slides
              </button>
              <span>•</span>
              <span>Screen Wake Lock active</span>
            </div>
          </div>
        </div>
      )}

      {manualOpen && (
        <Modal title="Record a manual mark" close={() => setManualOpen(false)}>
          <form onSubmit={manualSubmit} className="space-y-4">
            <Field label="Student index number" name="indexNumber" placeholder="5231007" required />
            <label className="block text-xs font-semibold">
              Attendance decision
              <select className="field mt-1.5" name="status">
                <option value="present">Present</option>
                <option value="absent">Absent</option>
                <option value="excused">Excused</option>
              </select>
            </label>
            <label className="block text-xs font-semibold">
              Reason for manual mark
              <textarea
                className="field mt-1.5 min-h-24"
                name="reason"
                placeholder="Briefly record why this mark is being entered manually (e.g. dead phone battery, verified student ID)."
                minLength={3}
                maxLength={500}
                required
                data-testid="input-manual-reason"
              />
            </label>
            {manual.isError && <InlineError text="Manual mark could not be saved. Verify the index number is on the roster and has no existing mark." />}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-outline" onClick={() => setManualOpen(false)}>Cancel</button>
              <button className="btn btn-primary" disabled={manual.isPending} data-testid="button-submit-manual-mark">
                {manual.isPending ? 'Saving…' : 'Save manual mark'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {confirmClose && (
        <Modal title="Close check-in window?" close={() => setConfirmClose(false)}>
          <p className="text-sm leading-6 text-muted-foreground">
            Closing check-in hides the QR and typed code so new students can no longer submit self check-ins. You can still review flagged records or add manual marks before finalization.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn btn-outline" onClick={() => setConfirmClose(false)}>Keep open</button>
            <button
              type="button"
              disabled={closeSession.isPending}
              onClick={() =>
                closeSession.mutate(
                  { sessionId },
                  {
                    onSuccess: () => {
                      refresh();
                      setConfirmClose(false);
                    },
                  },
                )
              }
              className="btn btn-primary"
              data-testid="button-confirm-close-session"
            >
              {closeSession.isPending ? 'Closing…' : 'Close check-in'}
            </button>
          </div>
        </Modal>
      )}

      {confirmFinalize && (
        <Modal title="Finalize attendance" close={() => setConfirmFinalize(false)}>
          <p className="text-sm leading-6 text-muted-foreground">
            Finalising locks this session’s attendance record and marks any unmarked roster student as Absent.
          </p>
          <div className="mt-4 rounded-lg bg-accent/20 p-3 text-xs">
            Current review queue: <b>{s.reviewCount}</b>. Resolve any uncertain marks first where possible.
          </div>
          {finalize.isError && <div className="mt-3"><InlineError text="The session could not be finalised." /></div>}
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn btn-outline" onClick={() => setConfirmFinalize(false)}>Not yet</button>
            <button
              className="btn btn-primary"
              disabled={finalize.isPending}
              onClick={() => finalize.mutate({ sessionId }, { onSuccess: () => { refresh(); setConfirmFinalize(false); } })}
              data-testid="button-confirm-finalize"
            >
              {finalize.isPending ? 'Finalising…' : 'Finalize session'} <Check size={15} />
            </button>
          </div>
        </Modal>
      )}

      {reopenOpen && (
        <Modal title="Reopen attendance session" close={() => setReopenOpen(false)}>
          <p className="text-xs leading-5 text-muted-foreground">
            Reopening unlocks attendance reviews and extends check-in if needed. Enter a brief reason for the audit log.
          </p>
          <form onSubmit={handleReopen} className="mt-4 space-y-4">
            <label className="block text-xs font-semibold">
              Reason for reopening
              <textarea
                className="field mt-1.5 min-h-24"
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="e.g. Late arrival batch from lab overflow or unresolved review record."
                required
                minLength={3}
                data-testid="input-reopen-reason"
              />
            </label>
            {reopenSession.isError && <InlineError text="Could not reopen this session." />}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-outline" onClick={() => setReopenOpen(false)}>Cancel</button>
              <button type="submit" disabled={reopenSession.isPending} className="btn btn-primary" data-testid="button-confirm-reopen">
                {reopenSession.isPending ? 'Reopening…' : 'Reopen session'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {cancelOpen && (
        <Modal title="Cancel lecture session" close={() => setCancelOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              cancelSession.mutate(
                {
                  sessionId,
                  reason: cancelReason,
                  notifyStudents: true,
                  sendEmail: cancelSendEmail,
                },
                {
                  onSuccess: () => {
                    refresh();
                    qc.invalidateQueries({ queryKey: getListClassSessionsQueryKey(s.classId) });
                    qc.invalidateQueries({ queryKey: ['lecturer', 'class-announcements', s.classId] });
                    setCancelOpen(false);
                    toast({
                      title: 'Lecture cancelled',
                      description: 'Students have been notified and the lecture is excluded from attendance percentage.',
                    });
                  },
                },
              );
            }}
            className="space-y-4"
          >
            <p className="text-xs leading-5 text-muted-foreground">
              Cancelling stops check-in and notifies all students enrolled in this course. Cancelled sessions do not penalize student attendance percentages.
            </p>
            <label className="block text-xs font-semibold">
              Reason for cancellation
              <textarea
                className="field mt-1.5 min-h-24"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Lecturer illness or venue conflict; makeup date TBA."
                minLength={3}
                maxLength={500}
                required
                data-testid="input-session-cancel-reason"
              />
            </label>
            <label className="flex items-start gap-3 rounded-lg border bg-muted/35 p-3 text-xs">
              <input
                type="checkbox"
                checked={cancelSendEmail}
                onChange={(e) => setCancelSendEmail(e.target.checked)}
                className="mt-0.5 accent-primary"
              />
              <span>
                <b>Send cancellation email & push notice</b>
                <span className="mt-1 block text-muted-foreground">
                  Notifies enrolled students in the app and sends email alerts.
                </span>
              </span>
            </label>
            {cancelSession.isError && <InlineError text="Could not cancel this lecture." />}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-outline" onClick={() => setCancelOpen(false)}>Keep lecture</button>
              <button
                type="submit"
                disabled={cancelSession.isPending}
                className="btn bg-rose-600 text-white hover:bg-rose-700"
                data-testid="button-confirm-session-cancel"
              >
                {cancelSession.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Ban size={15} />}
                Cancel lecture
              </button>
            </div>
          </form>
        </Modal>
      )}

      {notifyOpen && (
        <Modal title="Notify students about this lecture" close={() => setNotifyOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createAnnouncement.mutate(
                {
                  classId: s.classId,
                  title: notifyTitle,
                  message: notifyMessage,
                  category: notifyCategory,
                  sessionId: s.id,
                  sendEmail: notifySendEmail,
                },
                {
                  onSuccess: (res) => {
                    qc.invalidateQueries({ queryKey: ['lecturer', 'class-announcements', s.classId] });
                    setNotifyOpen(false);
                    toast({
                      title: 'Students notified',
                      description: notifySendEmail
                        ? `Linked to this session · in-app + ${res.sentEmailCount} email(s) sent.`
                        : 'Linked to this session · delivered in-app.',
                    });
                  },
                },
              );
            }}
            className="space-y-4"
          >
            <label className="block text-xs font-semibold">
              Headline
              <input
                className="field mt-1.5"
                name="notifyTitle"
                value={notifyTitle}
                onChange={(e) => setNotifyTitle(e.target.value)}
                placeholder={`e.g. Check-in open in ${s.venue} or Bring calculator`}
                minLength={2}
                maxLength={160}
                required
                data-testid="input-session-notify-title"
              />
            </label>
            <label className="block text-xs font-semibold">
              Alert category
              <select
                className="field mt-1.5"
                value={notifyCategory}
                onChange={(e) =>
                  setNotifyCategory(e.target.value as 'general' | 'schedule_update' | 'attendance_alert')
                }
              >
                <option value="attendance_alert">Attendance alert</option>
                <option value="schedule_update">Schedule / venue update</option>
                <option value="general">General note</option>
              </select>
            </label>
            <label className="block text-xs font-semibold">
              Message
              <textarea
                className="field mt-1.5 min-h-24"
                value={notifyMessage}
                onChange={(e) => setNotifyMessage(e.target.value)}
                placeholder="Write a clear update linked to this lecture..."
                minLength={3}
                maxLength={2000}
                required
              />
            </label>
            <label className="flex items-start gap-3 rounded-lg border bg-muted/35 p-3 text-xs">
              <input
                type="checkbox"
                checked={notifySendEmail}
                onChange={(e) => setNotifySendEmail(e.target.checked)}
                className="mt-0.5 accent-primary"
              />
              <span>
                <b>Also send email to enrolled students</b>
                <span className="mt-1 block text-muted-foreground">
                  Students can tap this announcement in the app to jump straight to check-in or course details.
                </span>
              </span>
            </label>
            {createAnnouncement.isError && <InlineError text="Could not send lecture notification." />}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-outline" onClick={() => setNotifyOpen(false)}>Cancel</button>
              <button type="submit" disabled={createAnnouncement.isPending} className="btn btn-primary">
                {createAnnouncement.isPending ? <LoaderCircle size={15} className="animate-spin" /> : <Send size={15} />}
                Send alert
              </button>
            </div>
          </form>
        </Modal>
      )}
    </Shell>
  );
}

function SessionsPage() {
  return (
    <Shell title="Sessions">
      <PageHeading
        eyebrow="Live & scheduled"
        title="Attendance sessions"
        subtitle="Jump into an open check-in room, resolve review queues or inspect finalized records across classes."
      />
      <SessionsPageContent />
    </Shell>
  );
}

function SettingsPage() {
  return (
    <Shell title="Settings">
      <PageHeading
        eyebrow="Account"
        title="Lecturer settings"
        subtitle="Manage your lecturer profile, staff ID and teaching departments."
      />
      <SettingsPageContent />
    </Shell>
  );
}

function ReportsPage() {
  const classes = useListClasses();
  const [threshold, setThreshold] = useState(75);
  return (
    <Shell title="Reports">
      <PageHeading
        eyebrow="Patterns worth a closer look"
        title="Attendance reports"
        subtitle="Review student attendance trends, flag those below your threshold and export PDF, Excel or CSV sheets."
        action={<ReportsControls threshold={threshold} onThresholdChange={setThreshold} />}
      />
      {classes.isLoading ? (
        <div className="grid gap-4 xl:grid-cols-2"><LoadingBlock /><LoadingBlock /></div>
      ) : classes.isError ? (
        <ErrorState retry={() => classes.refetch()} />
      ) : classes.data?.length ? (
        <div className="grid gap-5 xl:grid-cols-2">
          {classes.data.map(c => <ReportCardEnhanced key={c.id} item={c} threshold={threshold} />)}
        </div>
      ) : (
        <EmptyState
          title="No class reports yet"
          body="Create a class and record attendance sessions before reports can show patterns."
          action={<Link href="/classes" className="btn btn-primary">Open classes <ArrowRight size={15} /></Link>}
        />
      )}
    </Shell>
  );
}

function HistoryPage() {
  return (
    <Shell title="History">
      <PageHeading
        eyebrow="Past and current records"
        title="Class history"
        subtitle="Find classes by course, programme, department, semester, year, or level, then review their rosters, attendance, and reports."
      />
      <HistoryPageContent />
    </Shell>
  );
}

function Router() {
  const [location] = useLocation();
  const { isAuthReady, isSignedIn, authRestoreError, retryAuthRestore } = useUser();
  const { isAdminAuthReady, isAdminSignedIn } = useAdminAuth();
  const authStatus = <AuthRestoreStatus error={authRestoreError} retry={retryAuthRestore} />;
  return (
    <ErrorBoundary resetKey={location}>
      <Switch>
        <Route path="/">
          {!isAuthReady || !isAdminAuthReady || authRestoreError
            ? authStatus
            : isAdminSignedIn
              ? <Redirect to="/admin/dashboard" />
              : isSignedIn
                ? <Redirect to="/app" />
                : <Home />}
        </Route>
        <Route path="/sign-in/*?" component={SignInPage} />
        <Route path="/sign-up/*?" component={SignUpPage} />
        <Route path="/check-in">
          <Suspense fallback={<div className="p-8 text-center text-sm text-muted-foreground">Loading check-in…</div>}>
            <StudentCheckinPage />
          </Suspense>
        </Route>
        <Route path="/app"><Guard><Dashboard /></Guard></Route>
        <Route path="/classes"><Guard><ClassesPage /></Guard></Route>
        <Route path="/classes/:classId">{(params: { classId?: string } | undefined) => <Guard><ClassPage classId={params ? (params.classId ?? '') : ''} /></Guard>}</Route>
        <Route path="/history"><Guard><HistoryPage /></Guard></Route>
        <Route path="/sessions"><Guard><SessionsPage /></Guard></Route>
        <Route path="/sessions/:sessionId">{(params: { sessionId?: string } | undefined) => <Guard><SessionPage sessionId={params ? (params.sessionId ?? '') : ''} /></Guard>}</Route>
        <Route path="/reports"><Guard><ReportsPage /></Guard></Route>
        <Route path="/settings"><Guard><SettingsPage /></Guard></Route>
        <Route path="/admin/login"><Redirect to="/sign-in" /></Route>
        <Route path="/admin/dashboard">
          <AdminGuard><AdminPortal /></AdminGuard>
        </Route>
        <Route path="/admin">
          <AdminGuard><AdminPortal /></AdminGuard>
        </Route>
        <Route component={NotFound} />
      </Switch>
    </ErrorBoundary>
  );
}

function App() {
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [user, setUser] = useState<AppUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [authRestoreError, setAuthRestoreError] = useState<string | null>(null);
  const [authRestoreAttempt, setAuthRestoreAttempt] = useState(0);
  const authGeneration = useRef(0);

  useEffect(() => {
    let active = true;
    const generation = authGeneration.current;
    setIsAuthReady(false);
    setAuthRestoreError(null);

    void customFetch<{
      user: { id: string; fullName: string; email: string; role?: string };
    }>('/api/auth/me')
      .then(({ user: sessionUser }) => {
        if (!active || generation !== authGeneration.current) return;
        if (sessionUser.role !== 'lecturer') {
          setIsSignedIn(false);
          setUser(null);
          return;
        }
        setUser({
          id: sessionUser.id,
          fullName: sessionUser.fullName,
          firstName: sessionUser.fullName.split(/\s+/)[0] || 'Lecturer',
          primaryEmailAddress: { emailAddress: sessionUser.email },
        });
        setIsSignedIn(true);
      })
      .catch((error: unknown) => {
        if (!active || generation !== authGeneration.current) return;
        if (error instanceof ApiError && error.status === 401) {
          setIsSignedIn(false);
          setUser(null);
          return;
        }
        setAuthRestoreError('We could not verify your saved sign-in session. Check your connection and try again.');
      })
      .finally(() => {
        if (active && generation === authGeneration.current) {
          setIsAuthReady(true);
        }
      });

    return () => {
      active = false;
    };
  }, [authRestoreAttempt]);

  return (
    <TooltipProvider>
      <AppAuthContext.Provider
        value={{
          isSignedIn,
          isAuthReady,
          authRestoreError,
          user,
          setUser,
          signOut: () => {
            authGeneration.current += 1;
            setIsSignedIn(false);
            setUser(null);
            setAuthRestoreError(null);
            setIsAuthReady(true);
          },
          signIn: () => {
            authGeneration.current += 1;
            setIsSignedIn(true);
            setAuthRestoreError(null);
            setIsAuthReady(true);
          },
          retryAuthRestore: () => setAuthRestoreAttempt((attempt) => attempt + 1),
        }}
      >
        <WouterRouter base={basePath}>
          <QueryClientProvider client={queryClient}>
            <AdminAuthProvider>
              <Router />
            </AdminAuthProvider>
          </QueryClientProvider>
        </WouterRouter>
        <Toaster />
      </AppAuthContext.Provider>
    </TooltipProvider>
  );
}

export default App;
