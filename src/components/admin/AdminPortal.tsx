import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  Building2,
  Check,
  Cpu,
  Edit3,
  History,
  LogOut,
  Menu,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Terminal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ApiError, customFetch, setAuthTokenGetter } from '@/api-client-react/custom-fetch';
import {
  lecturerKeys,
  lecturerRegistrationDepartmentsKey,
  logoutUnified,
} from '@/lib/lecturerApi';
import { useToast } from '@/hooks/use-toast';
import { AdminReauthModal, useAdminReauth } from './AdminReauthModal';
import { AdminReferenceTab } from './AdminReferenceTab';
import { AdminDisputesTab, AdminIntegrityTab, AdminLecturersTab } from './AdminOperationsTabs';
import { AdminReportsTab, AdminSecurityTab, AdminSettingsTab } from './AdminGovernanceTabs';

export interface AdminUser {
  id: string;
  fullName: string;
  email: string;
  role: 'super_admin';
  departments?: string[];
}

interface AdminSystemLog {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'auth';
  category: string;
  message: string;
  details: Record<string, unknown>;
}

interface AdminReferenceRequestNotice {
  id: string;
  type: 'course' | 'location';
  lecturerName: string;
  departmentName?: string;
  courseCode?: string;
  courseTitle?: string;
  locationName?: string;
  status: 'pending' | 'approved' | 'rejected';
}

export const SUPER_ADMIN_USER_ID = 'admin_super_1';
export const SUPER_ADMIN_EMAIL = 'admin@school.edu.gh';

interface AdminAuthValue {
  isAdminAuthReady: boolean;
  isAdminSignedIn: boolean;
  adminAuthError: string | null;
  adminUser: AdminUser | null;
  adminToken: string | null;
  sessionTimeoutMinutes: number;
  adminSignIn: (user: AdminUser, token: string, timeoutMinutes?: number) => void;
  adminSignOut: () => void;
  retryAdminSession: () => void;
}

export interface DepartmentReferenceItem {
  id: string;
  name: string;
  code: string;
  active: boolean;
  classesCount: number;
  studentsCount: number;
  lecturersCount: number;
  createdAt: string;
  updatedAt: string;
}

const AdminAuthContext = createContext<AdminAuthValue>({
  isAdminAuthReady: false,
  isAdminSignedIn: false,
  adminAuthError: null,
  adminUser: null,
  adminToken: null,
  sessionTimeoutMinutes: 30,
  adminSignIn: () => {},
  adminSignOut: () => {},
  retryAdminSession: () => {},
});

export function useAdminAuth() {
  return useContext(AdminAuthContext);
}

let memoryAuthToken: string | null = null;

export function setMemoryAuthToken(token: string | null) {
  memoryAuthToken = token;
  setAuthTokenGetter(token ? () => memoryAuthToken : null);
}

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [isAdminAuthReady, setIsAdminAuthReady] = useState(false);
  const [isAdminSignedIn, setIsAdminSignedIn] = useState(false);
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState(30);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const authGeneration = useRef(0);

  const adminSignOut = useCallback(() => {
    void logoutUnified();
    authGeneration.current += 1;
    setMemoryAuthToken(null);
    window.localStorage.removeItem('rollcallgo-admin-session');
    setAdminAuthError(null);
    setAdminToken(null);
    setAdminUser(null);
    setIsAdminSignedIn(false);
    setIsAdminAuthReady(true);
  }, []);

  useEffect(() => {
    let active = true;
    const generation = authGeneration.current;
    const clearStoredSession = () => {
      window.localStorage.removeItem('rollcallgo-admin-session');
      setMemoryAuthToken(null);
      setAdminToken(null);
      setAdminUser(null);
      setIsAdminSignedIn(false);
    };

    setIsAdminAuthReady(false);
    setAdminAuthError(null);
    const stored = window.localStorage.getItem('rollcallgo-admin-session');
    if (!stored) {
      clearStoredSession();
      setIsAdminAuthReady(true);
      return () => {
        active = false;
      };
    }

    try {
      const parsed = JSON.parse(stored) as {
        token: string;
        user: { id: string; fullName: string; email: string; role: string; departments?: string[] };
        sessionTimeoutMinutes?: number;
      };
      if (
        typeof parsed.token !== 'string' ||
        !parsed.token ||
        !parsed.user ||
        typeof parsed.user.email !== 'string' ||
        parsed.user.role !== 'super_admin' ||
        parsed.user.id !== SUPER_ADMIN_USER_ID ||
        parsed.user.email.toLowerCase() !== SUPER_ADMIN_EMAIL
      ) {
        clearStoredSession();
        setIsAdminAuthReady(true);
        return () => {
          active = false;
        };
      }

      setMemoryAuthToken(parsed.token);
      setAdminToken(parsed.token);
      if (parsed.sessionTimeoutMinutes) setSessionTimeoutMinutes(parsed.sessionTimeoutMinutes);
      void customFetch<{
        user: { id: string; fullName: string; email: string; role: string; departments?: string[] };
      }>('/api/auth/me')
        .then((response) => {
          if (!active || generation !== authGeneration.current) return;
          if (
            response.user.role !== 'super_admin' ||
            response.user.id !== SUPER_ADMIN_USER_ID ||
            response.user.email.toLowerCase() !== SUPER_ADMIN_EMAIL
          ) {
            clearStoredSession();
            return;
          }
          const verifiedAdmin: AdminUser = { ...response.user, role: 'super_admin' };
          setAdminUser(verifiedAdmin);
          setAdminAuthError(null);
          setIsAdminSignedIn(true);
          window.localStorage.setItem('rollcallgo-admin-session', JSON.stringify({
            token: parsed.token,
            user: verifiedAdmin,
            sessionTimeoutMinutes: parsed.sessionTimeoutMinutes,
          }));
        })
        .catch((error: unknown) => {
          if (!active || generation !== authGeneration.current) return;
          if (error instanceof ApiError && error.status === 401) {
            clearStoredSession();
            return;
          }
          setAdminAuthError(
            'We could not verify your administrator session. Check your connection and try again.',
          );
        })
        .finally(() => {
          if (active && generation === authGeneration.current) {
            setIsAdminAuthReady(true);
          }
        });
    } catch {
      clearStoredSession();
      setIsAdminAuthReady(true);
    }

    return () => {
      active = false;
    };
  }, [restoreAttempt]);

  const retryAdminSession = useCallback(() => {
    setRestoreAttempt((attempt) => attempt + 1);
  }, []);

  // Automatic short-session logout timer
  useEffect(() => {
    if (!isAdminSignedIn) return undefined;
    const ms = Math.max(5, sessionTimeoutMinutes) * 60_000;
    const timer = window.setTimeout(() => {
      adminSignOut();
    }, ms);
    return () => window.clearTimeout(timer);
  }, [isAdminSignedIn, sessionTimeoutMinutes, adminSignOut]);

  return (
    <AdminAuthContext.Provider
      value={{
        isAdminSignedIn,
        isAdminAuthReady,
        adminAuthError,
        adminUser,
        adminToken,
        sessionTimeoutMinutes,
        adminSignIn: (u, token, timeoutMinutes) => {
          authGeneration.current += 1;
          setMemoryAuthToken(token);
          setAdminToken(token);
          setAdminUser(u);
          setAdminAuthError(null);
          if (timeoutMinutes) setSessionTimeoutMinutes(timeoutMinutes);
          window.localStorage.setItem('rollcallgo-admin-session', JSON.stringify({
            token,
            user: u,
            sessionTimeoutMinutes: timeoutMinutes ?? 30,
          }));
          setIsAdminSignedIn(true);
          setIsAdminAuthReady(true);
        },
        adminSignOut,
        retryAdminSession,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function AdminGuard({ children }: { children: ReactNode }) {
  const {
    isAdminAuthReady,
    isAdminSignedIn,
    adminAuthError,
    retryAdminSession,
  } = useAdminAuth();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (isAdminAuthReady && !isAdminSignedIn && !adminAuthError) {
      setLocation('/sign-in');
    }
  }, [isAdminAuthReady, isAdminSignedIn, adminAuthError, setLocation]);

  if (!isAdminSignedIn) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#f7f8fb] px-4">
        <div className="w-full max-w-sm rounded-2xl border border-[#e5e8ef] bg-white p-7 text-center shadow-sm">
          {!isAdminAuthReady ? (
            <>
              <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-[#f0b640]/15 text-[#9a6b0a]">
                <RefreshCw size={20} className="animate-spin" />
              </div>
              <h2 className="mt-4 text-base font-bold text-[#252b37]">Checking your session</h2>
              <p className="mt-1 text-sm text-[#697386]">Please wait while we securely restore your administrator access.</p>
            </>
          ) : adminAuthError ? (
            <>
              <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-red-50 text-red-600">
                <AlertTriangle size={21} />
              </div>
              <h2 className="mt-4 text-base font-bold text-[#252b37]">Could not verify your session</h2>
              <p className="mt-2 text-sm leading-6 text-[#697386]" role="alert">{adminAuthError}</p>
              <button
                type="button"
                className="btn btn-primary mt-5 w-full"
                onClick={retryAdminSession}
                data-testid="button-retry-admin-session"
              >
                Try again
              </button>
              <button
                type="button"
                className="mt-3 text-sm font-semibold text-[#252b37] underline-offset-4 hover:underline"
                onClick={() => setLocation('/sign-in')}
              >
                Go to sign in
              </button>
            </>
          ) : (
            <>
              <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-[#f0b640]/15 text-[#9a6b0a]">
                <RefreshCw size={20} className="animate-spin" />
              </div>
              <h2 className="mt-4 text-base font-bold text-[#252b37]">Opening Rollcallgo</h2>
              <p className="mt-1 text-sm text-[#697386]">Taking you to administrator sign-in.</p>
            </>
          )}
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

export function AdminPortal() {
  const { adminUser, sessionTimeoutMinutes, adminSignOut } = useAdminAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { pendingReauth, closeReauth, requireReauth } = useAdminReauth();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  type AdminTabKey =
    | 'overview'
    | 'departments'
    | 'reference'
    | 'lecturers'
    | 'disputes'
    | 'integrity'
    | 'reports'
    | 'settings'
    | 'security'
    | 'logs';
  const validTabs: AdminTabKey[] = [
    'overview',
    'departments',
    'reference',
    'lecturers',
    'disputes',
    'integrity',
    'reports',
    'settings',
    'security',
    'logs',
  ];
  const [activeTab, setActiveTabState] = useState<AdminTabKey>(() => {
    const param = new URLSearchParams(window.location.search).get('tab');
    return param && validTabs.includes(param as AdminTabKey) ? (param as AdminTabKey) : 'overview';
  });
  const setActiveTab = (tab: AdminTabKey) => {
    setActiveTabState(tab);
    const url = new URL(window.location.href);
    if (tab === 'overview') {
      url.searchParams.delete('tab');
    } else {
      url.searchParams.set('tab', tab);
    }
    window.history.replaceState(null, '', url.pathname + url.search);
  };

  // Departments tab state
  const [deptSearch, setDeptSearch] = useState('');
  const [deptStatusFilter, setDeptStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptCode, setNewDeptCode] = useState('');
  const [deptFormError, setDeptFormError] = useState('');
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [editDeptName, setEditDeptName] = useState('');
  const [editDeptCode, setEditDeptCode] = useState('');
  const [confirmDeactivateDeptId, setConfirmDeactivateDeptId] = useState<string | null>(null);
  const [confirmDeleteDeptId, setConfirmDeleteDeptId] = useState<string | null>(null);

  // Overview sub-view state
  const [oversightView, setOversightView] = useState<'breakdown' | 'classes' | 'sessions' | 'flags'>('breakdown');

  // System logs filter
  const [logLevelFilter, setLogLevelFilter] = useState<'all' | 'auth' | 'warn' | 'error' | 'info'>('all');

  const isSuperAdmin = adminUser?.role === 'super_admin';
  const notifiedReferenceRequestIds = useRef<Set<string> | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => customFetch<any>('/api/admin/overview'),
    refetchInterval: 10000,
  });

  const departmentsQuery = useQuery<DepartmentReferenceItem[]>({
    queryKey: ['admin-reference-departments'],
    queryFn: () => customFetch<DepartmentReferenceItem[]>('/api/admin/reference/departments'),
  });

  const referenceRequestsQuery = useQuery<AdminReferenceRequestNotice[]>({
    queryKey: ['admin-reference-requests'],
    queryFn: () => customFetch<AdminReferenceRequestNotice[]>('/api/admin/reference/requests'),
    enabled: isSuperAdmin,
    refetchInterval: isSuperAdmin ? 10000 : false,
  });

  useEffect(() => {
    const requests = referenceRequestsQuery.data;
    if (!isSuperAdmin || !requests) return;

    if (!notifiedReferenceRequestIds.current) {
      let storedIds: unknown;
      try {
        storedIds = JSON.parse(
          window.localStorage.getItem('rollcallgo-admin-notified-reference-requests') ?? '[]',
        );
      } catch {
        storedIds = [];
      }
      notifiedReferenceRequestIds.current = new Set(
        Array.isArray(storedIds)
          ? storedIds.filter((id): id is string => typeof id === 'string')
          : [],
      );
    }

    const seenIds = notifiedReferenceRequestIds.current;
    const newRequests = requests.filter(
      (request) => request.status === 'pending' && !seenIds.has(request.id),
    );
    for (const request of newRequests) seenIds.add(request.id);
    if (newRequests.length === 0) return;

    const first = newRequests[0];
    if (!first) return;
    const requestedItem = first.type === 'course'
      ? `${first.courseCode ?? ''} ${first.courseTitle ?? ''}`.trim()
      : first.locationName ?? 'a location';
    toast({
      title: newRequests.length === 1
        ? 'New lecturer request'
        : `${newRequests.length} new lecturer requests`,
      description: `${first.lecturerName} requested ${requestedItem}` +
        `${first.departmentName ? ` · ${first.departmentName}` : ''}. Check Academic Setup → Requests Inbox.`,
    });

    try {
      window.localStorage.setItem(
        'rollcallgo-admin-notified-reference-requests',
        JSON.stringify(Array.from(seenIds).slice(-300)),
      );
    } catch {
      // The current page still tracks notified IDs if browser storage is unavailable.
    }
  }, [isSuperAdmin, referenceRequestsQuery.data, toast]);

  const systemLogsQuery = useQuery({
    queryKey: ['admin-system-logs'],
    queryFn: () => customFetch<AdminSystemLog[]>('/api/admin/system-logs'),
    refetchInterval: activeTab === 'logs' ? 5000 : false,
  });

  const invalidateDepartmentQueries = () => {
    qc.invalidateQueries({ queryKey: ['admin-reference-departments'] });
    qc.invalidateQueries({ queryKey: ['admin-overview'] });
    qc.invalidateQueries({ queryKey: ['admin-audit'] });
    qc.invalidateQueries({ queryKey: ['admin-lecturers'] });
    qc.invalidateQueries({ queryKey: lecturerKeys.lists('departments') });
    qc.invalidateQueries({ queryKey: lecturerRegistrationDepartmentsKey });
  };

  const createDepartmentMutation = useMutation({
    mutationFn: (payload: { name: string; code?: string }) =>
      customFetch<DepartmentReferenceItem>('/api/admin/reference/departments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    onSuccess: (created) => {
      invalidateDepartmentQueries();
      setNewDeptName('');
      setNewDeptCode('');
      setDeptFormError('');
      toast({
        title: `Department "${created.name}" added`,
        description: `Code ${created.code} is now active for lecturer registration and class setup.`,
      });
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Could not add department.';
      setDeptFormError(message);
      toast({ title: 'Failed to add department', description: message, variant: 'destructive' });
    },
  });

  const updateDepartmentMutation = useMutation({
    mutationFn: ({
      departmentId,
      data,
    }: {
      departmentId: string;
      data: { name?: string; code?: string; active?: boolean };
    }) =>
      customFetch<DepartmentReferenceItem>(`/api/admin/reference/departments/${departmentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    onSuccess: (updated, vars) => {
      invalidateDepartmentQueries();
      setEditingDeptId(null);
      setConfirmDeactivateDeptId(null);
      if (vars.data.active === false) {
        toast({
          title: `Department "${updated.name}" deactivated`,
          description: 'Preserved in past classes and reports, hidden from new setup lists.',
        });
      } else if (vars.data.active === true) {
        toast({
          title: `Department "${updated.name}" reactivated`,
          description: 'Now available again for new classes and lecturer profiles.',
        });
      } else {
        toast({ title: `Department "${updated.name}" updated` });
      }
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Could not update department.';
      toast({ title: 'Update failed', description: message, variant: 'destructive' });
    },
  });

  const deleteDepartmentMutation = useMutation({
    mutationFn: (departmentId: string) =>
      customFetch(`/api/admin/reference/departments/${departmentId}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidateDepartmentQueries();
      setConfirmDeleteDeptId(null);
      toast({ title: 'Department deleted' });
    },
    onError: (err) => {
      setConfirmDeleteDeptId(null);
      toast({
        title: 'Cannot delete department',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    },
  });

  const overview = overviewQuery.data;
  const departments = departmentsQuery.data ?? [];
  const allSystemLogs = systemLogsQuery.data ?? [];
  const systemLogs = allSystemLogs.filter(
    (l) => logLevelFilter === 'all' || l.level === logLevelFilter,
  );

  const activeDeptCount = departments.filter((d) => d.active).length;
  const inactiveDeptCount = departments.length - activeDeptCount;
  const totalDeptClasses = departments.reduce((sum, d) => sum + d.classesCount, 0);

  const filteredDepartments = departments.filter((dept) => {
    const matchesStatus =
      deptStatusFilter === 'all' ||
      (deptStatusFilter === 'active' && dept.active) ||
      (deptStatusFilter === 'inactive' && !dept.active);
    const q = deptSearch.trim().toLowerCase();
    const matchesQuery =
      !q || dept.name.toLowerCase().includes(q) || dept.code.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const handleAddDepartment = (e: FormEvent) => {
    e.preventDefault();
    setDeptFormError('');
    const trimmedName = newDeptName.trim();
    const trimmedCode = newDeptCode.trim();
    if (trimmedName.length < 2) {
      setDeptFormError('Enter a department name of at least 2 characters.');
      return;
    }
    createDepartmentMutation.mutate({
      name: trimmedName,
      ...(trimmedCode ? { code: trimmedCode } : {}),
    });
  };

  const startEditingDept = (dept: DepartmentReferenceItem) => {
    setEditingDeptId(dept.id);
    setEditDeptName(dept.name);
    setEditDeptCode(dept.code);
    setConfirmDeactivateDeptId(null);
  };

  const saveEditingDept = (e: FormEvent, deptId: string) => {
    e.preventDefault();
    const trimmedName = editDeptName.trim();
    const trimmedCode = editDeptCode.trim();
    if (trimmedName.length < 2 || trimmedCode.length < 2) {
      toast({
        title: 'Invalid department details',
        description: 'Both name and code must be at least 2 characters.',
        variant: 'destructive',
      });
      return;
    }
    updateDepartmentMutation.mutate({
      departmentId: deptId,
      data: { name: trimmedName, code: trimmedCode },
    });
  };

  const tabTitles: Record<typeof activeTab, string> = {
    overview: 'System Oversight Dashboard',
    departments: 'Department Management',
    reference: 'Academic Catalog',
    lecturers: 'Lecturer Management & Activity',
    disputes: 'Identity Disputes & Support Queue',
    integrity: 'Attendance Integrity & Anomalies',
    reports: 'Institutional Aggregate Reports',
    settings: 'Settings, Privacy & Announcements',
    security: 'Admin Security, Approvals & Audit Log',
    logs: 'Server Activity & Error Logs',
  };

  return (
    <div className="min-h-[100dvh] bg-[#f5f7fb] text-[#1f2937] flex">
      {/* Admin Sidebar */}
      <aside
        className={`admin-sidebar fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[#e8ebf2] bg-[#f8f9fc] px-3 py-4 shadow-xl transition-[width,transform] duration-300 ease-in-out md:translate-x-0 md:shadow-none ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } ${sidebarCollapsed ? 'md:w-[76px]' : 'md:w-[256px]'} w-[256px]`}
      >
        <div className={`flex items-center justify-between pb-4 ${sidebarCollapsed ? 'md:justify-center' : 'md:justify-start'}`}>
          <div className={`flex min-w-0 items-center ${sidebarCollapsed ? 'md:justify-center' : 'gap-2.5'}`}>
            <img
              src="/rollcallgo-logo.png"
              alt="Rollcallgo"
              className={`h-10 w-auto max-w-[42px] object-contain ${sidebarCollapsed ? 'md:max-w-[42px]' : ''}`}
            />
            <span className={`admin-brand-name text-sm font-bold text-[#252b37] ${sidebarCollapsed ? 'md:hidden' : ''}`}>
              Rollcallgo
            </span>
          </div>
          <button
            type="button"
            className="rounded-lg p-1 text-[#697386] hover:bg-[#eceff5] md:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close admin sidebar"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-2 border-t border-[#edf0f5] pt-3" />
        <nav className="space-y-4 overflow-y-auto flex-1 pr-0.5">
          {[
            {
              group: 'Oversight',
              items: [
                { key: 'overview', label: 'System Overview', icon: Activity },
                { key: 'reports', label: 'Aggregate Reports', icon: BarChart3 },
              ],
            },
            {
              group: 'Catalog & People',
              items: [
                { key: 'departments', label: `Departments (${departments.length})`, icon: Building2 },
                { key: 'reference', label: 'Academic Catalog', icon: BookOpen },
                { key: 'lecturers', label: 'Lecturer Management', icon: Users },
              ],
            },
            {
              group: 'Trust & Governance',
              items: [
                { key: 'disputes', label: 'Disputes & Support', icon: ShieldAlert },
                { key: 'integrity', label: 'Attendance Integrity', icon: Cpu },
                { key: 'security', label: 'Security & Audit Log', icon: History },
              ],
            },
            {
              group: 'System',
              items: [
                { key: 'settings', label: 'Settings & Policy', icon: Sliders },
                { key: 'logs', label: 'Server System Logs', icon: Terminal },
              ],
            },
          ].map(({ group, items }) => (
            <div key={group} className="space-y-1">
              {!sidebarCollapsed && (
                <div className="px-3 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[#98a0ae]">
                  {group}
                </div>
              )}
              {items.map(({ key, label, icon: Icon }) => {
                const active = activeTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    title={label}
                    onClick={() => {
                      setActiveTab(key as AdminTabKey);
                      setSidebarOpen(false);
                    }}
                    className={`admin-nav-button flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-gradient-to-br from-[#6558d9] to-[#8b7cf6] text-white shadow-[0_8px_18px_rgba(101,88,217,.18)]'
                        : 'text-[#8b93a3] hover:bg-[#eef1f7] hover:text-[#6558d9]'
                    } ${sidebarCollapsed ? 'md:w-12 md:justify-center md:px-0 md:mx-auto' : 'md:justify-start'}`}
                    data-testid={`admin-nav-${key}`}
                  >
                    <Icon size={17} />
                    <span className={`admin-nav-label ${sidebarCollapsed ? 'md:hidden' : ''}`}>{label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="mt-auto border-t border-[#edf0f5] pt-3">
          <div className="admin-return-link">
            <button
              type="button"
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[#8b93a3] transition hover:bg-[#eef1f7] hover:text-[#252b37] ${
                sidebarCollapsed ? 'md:w-12 md:justify-center md:px-0 md:mx-auto' : ''
              }`}
              onClick={() => {
                adminSignOut();
                setLocation('/sign-in');
              }}
              title="Logout"
              data-testid="button-admin-signout"
            >
              <LogOut size={16} />
              <span className={sidebarCollapsed ? 'md:hidden' : ''}>Logout</span>
            </button>
          </div>
        </div>
      </aside>

      {sidebarOpen && (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar overlay"
        />
      )}

      {/* Main Content Area */}
      <div
        className={`admin-main flex-1 min-w-0 overflow-x-hidden flex flex-col min-h-[100dvh] w-full transition-[padding] duration-300 ${
          sidebarCollapsed ? 'md:pl-[76px]' : 'md:pl-[256px]'
        }`}
      >
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[#edf0f5] bg-white/95 px-4 sm:px-8 backdrop-blur-md">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              className="shrink-0 rounded-lg p-2 hover:bg-muted"
              onClick={() => {
                if (window.matchMedia('(max-width: 767px)').matches) {
                  setSidebarOpen((open) => !open);
                } else {
                  setSidebarCollapsed((collapsed) => !collapsed);
                }
              }}
              aria-label="Open admin navigation"
            >
              <Menu size={18} />
            </button>
            <span className="truncate font-serif text-base sm:text-lg font-bold text-[#252b37]">
              {activeTab === 'overview' ? 'Dashboard' : tabTitles[activeTab]}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2.5 text-xs text-[#697386]">
            <span className="hidden sm:inline">
              Administrator
            </span>
            <div className="h-9 w-9 rounded-full bg-gradient-to-br from-[#f3c9a8] to-[#9e6546] p-[2px]">
              <div className="grid h-full w-full place-items-center rounded-full bg-white text-xs font-bold text-[#6558d9]">
                {(adminUser?.fullName ?? 'A').charAt(0)}
              </div>
            </div>
            <span className="hidden font-semibold text-[#252b37] lg:inline">{adminUser?.fullName}</span>
          </div>
        </header>

        <main className="p-4 sm:p-6 lg:p-8 space-y-6 flex-1">
          {/* TAB 1: SYSTEM OVERSIGHT */}
          {activeTab === 'overview' && (
            <div className="space-y-6" data-testid="section-admin-overview">
              <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 tabular-nums">
                {[
                  {
                    label: 'Active Departments',
                    value: activeDeptCount,
                    note: `${departments.length} total configured`,
                    icon: Building2,
                    gradient: 'from-[#6558d9] to-[#8b7cf6]',
                  },
                  {
                    label: 'Total Lecturers',
                    value: overview?.totalLecturers ?? 0,
                    note: `${overview?.totalClasses ?? 0} classes across institution`,
                    icon: Users,
                    gradient: 'from-[#4f46e5] to-[#6366f1]',
                  },
                  {
                    label: 'Sessions Today',
                    value: overview?.sessionsToday ?? 0,
                    note: `${overview?.openSessions ?? 0} currently open`,
                    icon: Activity,
                    gradient: 'from-[#0d9488] to-[#14b8a6]',
                  },
                  {
                    label: 'Check-ins Today',
                    value: overview?.checkInsToday ?? 0,
                    note: `${overview?.openDisputesCount ?? 0} open disputes`,
                    icon: BarChart3,
                    gradient: 'from-[#334155] to-[#475569]',
                  },
                ].map(({ label, value, note, icon: Icon, gradient }) => (
                  <div
                    key={label}
                    className={`group relative min-h-[112px] overflow-hidden rounded-2xl bg-gradient-to-br ${gradient} px-5 py-5 text-white shadow-[0_12px_30px_rgba(80,104,160,.16)]`}
                  >
                    <div className="absolute right-[-18px] top-[-26px] h-24 w-24 rounded-full bg-white/10 transition-transform duration-500 group-hover:scale-125" />
                    <div className="relative flex h-full items-center gap-4">
                      <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/20 bg-white/15">
                        <Icon size={24} strokeWidth={1.8} />
                      </div>
                      <div>
                        <div className="text-sm font-medium text-white/85">{label}</div>
                        <div className="mt-1 text-3xl font-extrabold tracking-tight">{value}</div>
                        <div className="mt-0.5 text-[11px] text-white/75">{note}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {((referenceRequestsQuery.data?.filter((r) => r.status === 'pending').length ?? 0) > 0 ||
                (overview?.openDisputesCount ?? 0) > 0 ||
                (overview?.unfinalisedLecturerFlags?.length ?? 0) > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 px-5 py-3.5 text-xs">
                  <div className="flex flex-wrap items-center gap-3 font-medium text-amber-950">
                    <AlertTriangle size={16} className="text-amber-600 shrink-0" />
                    <span>Needs attention:</span>
                    {(referenceRequestsQuery.data?.filter((r) => r.status === 'pending').length ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('reference')}
                        className="rounded-full bg-white px-2.5 py-1 font-semibold text-amber-900 shadow-sm hover:bg-amber-100 cursor-pointer"
                      >
                        {referenceRequestsQuery.data?.filter((r) => r.status === 'pending').length} pending catalog request(s)
                      </button>
                    )}
                    {(overview?.openDisputesCount ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('disputes')}
                        className="rounded-full bg-white px-2.5 py-1 font-semibold text-amber-900 shadow-sm hover:bg-amber-100 cursor-pointer"
                      >
                        {overview?.openDisputesCount} open dispute(s)
                      </button>
                    )}
                    {(overview?.unfinalisedLecturerFlags?.length ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => setOversightView('flags')}
                        className="rounded-full bg-white px-2.5 py-1 font-semibold text-amber-900 shadow-sm hover:bg-amber-100 cursor-pointer"
                      >
                        {overview?.unfinalisedLecturerFlags?.length} lecturer(s) with unfinalised sessions
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Oversight Sub-navigation */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: 'breakdown', label: 'Department & Programme Breakdown' },
                  { key: 'classes', label: `All Classes Metadata (${overview?.allClassesMeta?.length ?? 0})` },
                  { key: 'sessions', label: `All Sessions Metadata (${overview?.allSessionsMeta?.length ?? 0})` },
                  {
                    key: 'flags',
                    label: `Open & Unfinalised Flags (${
                      (overview?.openSessionFlags?.length ?? 0) + (overview?.unfinalisedLecturerFlags?.length ?? 0)
                    })`,
                  },
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setOversightView(item.key as typeof oversightView)}
                    className={`rounded-full border px-3 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                      oversightView === item.key
                        ? 'border-[#6558d9] bg-[#6558d9] text-white shadow-[0_6px_16px_rgba(101,88,217,.16)]'
                        : 'border-[#e8ebf2] bg-white text-[#7a8292] hover:border-[#d9ddeb] hover:text-[#4f5870]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {oversightView === 'breakdown' && (
                <div className="space-y-6">
                  <div className="rounded-2xl border border-[#edf0f5] bg-white p-6 shadow-[0_10px_30px_rgba(45,55,72,.06)]">
                    <h3 className="font-serif text-base font-bold text-[#252b37]">Department Usage, Attendance &amp; Adoption</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Active classes, sessions held, average attendance, and lecturer adoption by department.
                    </p>
                    <div className="mt-5 h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={overview?.departmentStats ?? []}>
                          <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                          <XAxis dataKey="department" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Legend />
                          <Bar dataKey="classesCount" name="Active Classes" fill="#6558d9" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="sessionsCount" name="Sessions Held" fill="#0d9488" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="averageAttendancePct" name="Avg Attendance %" fill="#d97706" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="surface overflow-hidden">
                    <div className="border-b px-6 py-4">
                      <h3 className="font-serif text-base font-bold">Breakdown by Programme</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b bg-muted/40 font-semibold uppercase tracking-wider text-muted-foreground">
                          <tr>
                            <th className="px-5 py-3">Programme</th>
                            <th className="px-5 py-3">Department</th>
                            <th className="px-5 py-3">Classes</th>
                            <th className="px-5 py-3">Sessions Held</th>
                            <th className="px-5 py-3">Avg Attendance</th>
                            <th className="px-5 py-3">Active Lecturers</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y tabular-nums">
                          {(overview?.programmeStats ?? []).length === 0 ? (
                            <tr>
                              <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                                No programmes configured yet. Add one in Academic Catalog.
                              </td>
                            </tr>
                          ) : (
                            (overview?.programmeStats ?? []).map((p: any) => (
                              <tr key={p.programme}>
                                <td className="px-5 py-3 font-semibold">{p.programme}</td>
                                <td className="px-5 py-3 text-muted-foreground">{p.department}</td>
                                <td className="px-5 py-3 font-mono">{p.classesCount}</td>
                                <td className="px-5 py-3 font-mono">{p.sessionsCount}</td>
                                <td className="px-5 py-3 font-mono font-bold">{p.averageAttendancePct}%</td>
                                <td className="px-5 py-3 font-mono">{p.activeLecturersCount}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {oversightView === 'classes' && (
                <div className="surface overflow-hidden">
                  <div className="border-b px-6 py-4">
                    <h3 className="font-serif text-base font-bold">All Classes Across Institution (Metadata Only)</h3>
                    <p className="text-xs text-muted-foreground">Rosters, student names, and photos are never exposed in oversight.</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b bg-muted/40 font-semibold uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-5 py-3">Course</th>
                          <th className="px-5 py-3">Department &amp; Programme</th>
                          <th className="px-5 py-3">Lecturer</th>
                          <th className="px-5 py-3">Term</th>
                          <th className="px-5 py-3">Counts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y tabular-nums">
                        {(overview?.allClassesMeta ?? []).length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-5 py-8 text-center text-muted-foreground">
                              No classes created across the institution yet.
                            </td>
                          </tr>
                        ) : (
                          (overview?.allClassesMeta ?? []).map((c: any) => (
                            <tr key={c.id}>
                              <td className="px-5 py-3">
                                <div className="font-mono font-bold">{c.courseCode}</div>
                                <div className="text-muted-foreground">{c.courseTitle}</div>
                              </td>
                              <td className="px-5 py-3">
                                <div>{c.department}</div>
                                <div className="text-muted-foreground">{c.programme} · L{c.level}</div>
                              </td>
                              <td className="px-5 py-3 font-semibold">{c.lecturerName}</td>
                              <td className="px-5 py-3 text-muted-foreground">{c.semester}</td>
                              <td className="px-5 py-3 font-mono">
                                {c.rosterCount} enrolled · {c.sessionsCount} sessions
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {oversightView === 'sessions' && (
                <div className="surface overflow-hidden">
                  <div className="border-b px-6 py-4">
                    <h3 className="font-serif text-base font-bold">All Sessions Across Institution (Metadata Only)</h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b bg-muted/40 font-semibold uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-5 py-3">Course</th>
                          <th className="px-5 py-3">Lecturer</th>
                          <th className="px-5 py-3">Location &amp; Time</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3">Aggregate Counts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y tabular-nums">
                        {(overview?.allSessionsMeta ?? []).length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-5 py-8 text-center text-muted-foreground">
                              No attendance sessions have been recorded yet.
                            </td>
                          </tr>
                        ) : (
                          (overview?.allSessionsMeta ?? []).map((s: any) => (
                            <tr key={s.id}>
                              <td className="px-5 py-3">
                                <div className="font-mono font-bold">{s.courseCode}</div>
                                <div className="text-muted-foreground">{s.department}</div>
                              </td>
                              <td className="px-5 py-3 font-semibold">{s.lecturerName}</td>
                              <td className="px-5 py-3">
                                <div>{s.location}</div>
                                <div className="font-mono text-[11px] text-muted-foreground">
                                  {new Date(s.startsAt).toLocaleString()}
                                </div>
                              </td>
                              <td className="px-5 py-3 font-semibold capitalize">{s.status}</td>
                              <td className="px-5 py-3 font-mono">
                                {s.checkedInCount} / {s.expectedCount} checked in
                                {s.needsReviewCount > 0 ? ` · ${s.needsReviewCount} review` : ''}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {oversightView === 'flags' && (
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="surface overflow-hidden">
                    <div className="border-b px-5 py-4">
                      <h3 className="flex items-center gap-2 font-serif text-base font-bold">
                        <AlertTriangle size={16} className="text-amber-700" /> Sessions Left Open / Overdue
                      </h3>
                    </div>
                    <div className="divide-y">
                      {(overview?.openSessionFlags ?? []).length === 0 ? (
                        <div className="p-6 text-xs text-muted-foreground">No overdue or unclosed sessions flagged.</div>
                      ) : (
                        (overview?.openSessionFlags ?? []).map((s: any) => (
                          <div key={s.id} className="px-5 py-3.5 text-xs">
                            <div className="flex items-center justify-between font-semibold">
                              <span>
                                {s.courseCode} · {s.lecturerName}
                              </span>
                              <span className="font-mono uppercase text-amber-700">{s.status}</span>
                            </div>
                            <div className="mt-1 font-mono text-[11px] text-muted-foreground">
                              {s.location} · Ended {new Date(s.endsAt).toLocaleString()}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="surface overflow-hidden">
                    <div className="border-b px-5 py-4">
                      <h3 className="flex items-center gap-2 font-serif text-base font-bold">
                        <AlertTriangle size={16} className="text-rose-700" /> Lecturers With Unfinalised Sessions
                      </h3>
                    </div>
                    <div className="divide-y">
                      {(overview?.unfinalisedLecturerFlags ?? []).length === 0 ? (
                        <div className="p-6 text-xs text-muted-foreground">All lecturers have finalised past sessions.</div>
                      ) : (
                        (overview?.unfinalisedLecturerFlags ?? []).map((l: any) => (
                          <div key={l.userId} className="flex items-center justify-between px-5 py-3.5 text-xs tabular-nums">
                            <div>
                              <div className="font-semibold">
                                {l.fullName} ({l.staffId})
                              </div>
                              <div className="text-muted-foreground">
                                {l.unfinalisedCount} unfinalised of {l.totalSessions} session(s)
                              </div>
                            </div>
                            {l.neverFinalised && (
                              <span className="font-semibold text-rose-700">Never finalised</span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DEPARTMENTS */}
          {activeTab === 'departments' && (
            <div className="space-y-6" data-testid="section-admin-departments">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
                <div className="surface p-5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Total Departments</div>
                  <div className="mt-2 font-serif text-3xl font-extrabold" data-testid="value-total-departments">
                    {departments.length}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">Master reference list</div>
                </div>
                <div className="surface p-5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-emerald-800">Active</div>
                  <div className="mt-2 font-serif text-3xl font-extrabold text-emerald-700" data-testid="value-active-departments">
                    {activeDeptCount}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">Visible for new classes &amp; sign-up</div>
                </div>
                <div className="surface p-5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-amber-800">Deactivated</div>
                  <div className="mt-2 font-serif text-3xl font-extrabold text-amber-700" data-testid="value-inactive-departments">
                    {inactiveDeptCount}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">Preserved for historical reports</div>
                </div>
                <div className="surface p-5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Linked Classes</div>
                  <div className="mt-2 font-serif text-3xl font-extrabold text-primary">{totalDeptClasses}</div>
                  <div className="mt-1 text-xs text-muted-foreground">Across all departments</div>
                </div>
              </div>

              <div className="surface p-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
                  <div>
                    <div className="eyebrow">Reference data ownership</div>
                    <h2 className="mt-1 font-serif text-lg font-bold">Add a department</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Departments are deactivated rather than deleted so past classes and attendance reports retain their official names.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => departmentsQuery.refetch()}
                    className="btn btn-outline !px-3 !py-1.5 !text-xs whitespace-nowrap shrink-0"
                    disabled={departmentsQuery.isFetching}
                  >
                    <RefreshCw size={13} className={departmentsQuery.isFetching ? 'animate-spin' : ''} />
                    Refresh
                  </button>
                </div>

                {!isSuperAdmin ? (
                  <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                    Super Administrator role is required to add, edit, or deactivate reference departments.
                  </div>
                ) : (
                  <form onSubmit={handleAddDepartment} className="mt-5 grid gap-3 sm:grid-cols-[1fr_.45fr_auto] sm:items-end">
                    <label className="block text-xs font-semibold">
                      Department name
                      <input
                        className="field mt-1.5"
                        placeholder="e.g. Biomedical Engineering"
                        value={newDeptName}
                        onChange={(e) => setNewDeptName(e.target.value)}
                        required
                        minLength={2}
                        maxLength={120}
                        data-testid="input-new-department-name"
                      />
                    </label>
                    <label className="block text-xs font-semibold">
                      Department code (optional)
                      <input
                        className="field mt-1.5 font-mono uppercase"
                        placeholder="e.g. BME"
                        value={newDeptCode}
                        onChange={(e) => setNewDeptCode(e.target.value.toUpperCase())}
                        maxLength={16}
                        data-testid="input-new-department-code"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={createDepartmentMutation.isPending}
                      className="btn btn-primary whitespace-nowrap shrink-0"
                      data-testid="button-add-department"
                    >
                      <Plus size={15} />
                      {createDepartmentMutation.isPending ? 'Adding…' : 'Add department'}
                    </button>
                  </form>
                )}

                {deptFormError && (
                  <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
                    {deptFormError}
                  </p>
                )}
              </div>

              <div className="surface overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
                  <div>
                    <h2 className="font-serif text-lg font-bold">Departments Directory</h2>
                    <p className="text-xs text-muted-foreground">
                      Edit names or codes, or deactivate departments that are no longer offered.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-lg border bg-muted/40 p-1 text-xs">
                      {(['all', 'active', 'inactive'] as const).map((statusKey) => (
                        <button
                          key={statusKey}
                          type="button"
                          onClick={() => setDeptStatusFilter(statusKey)}
                          className={`rounded-md px-2.5 py-1 font-semibold capitalize transition whitespace-nowrap shrink-0 cursor-pointer ${
                            deptStatusFilter === statusKey
                              ? 'bg-background text-foreground shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                          data-testid={`filter-dept-${statusKey}`}
                        >
                          {statusKey === 'inactive' ? 'Deactivated' : statusKey}
                        </button>
                      ))}
                    </div>
                    <div className="relative w-full sm:w-56">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <input
                        className="field !py-1.5 pl-8 pr-3 !text-xs"
                        placeholder="Search name or code…"
                        value={deptSearch}
                        onChange={(e) => setDeptSearch(e.target.value)}
                        data-testid="input-search-departments"
                      />
                    </div>
                  </div>
                </div>

                {departmentsQuery.isLoading ? (
                  <div className="p-8 text-center text-xs text-muted-foreground">Loading departments…</div>
                ) : departmentsQuery.isError ? (
                  <div className="p-8 text-center text-xs text-destructive">
                    Could not load departments.{' '}
                    <button type="button" className="underline" onClick={() => departmentsQuery.refetch()}>
                      Retry
                    </button>
                  </div>
                ) : filteredDepartments.length === 0 ? (
                  <div className="p-8 text-center text-xs text-muted-foreground">No departments match the current filter.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b bg-muted/40 font-semibold text-muted-foreground uppercase tracking-wider">
                        <tr>
                          <th className="px-6 py-3">Department</th>
                          <th className="px-6 py-3">Code</th>
                          <th className="px-6 py-3">Linked Activity</th>
                          <th className="px-6 py-3">Status</th>
                          <th className="px-6 py-3">Last Updated</th>
                          <th className="px-6 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {filteredDepartments.map((dept) => {
                          const isEditing = editingDeptId === dept.id;
                          const isConfirmingDeactivate = confirmDeactivateDeptId === dept.id;

                          return (
                            <tr
                              key={dept.id}
                              className={`hover:bg-muted/30 ${!dept.active ? 'bg-muted/20 opacity-85' : ''}`}
                              data-testid={`row-department-${dept.id}`}
                            >
                              <td className="px-6 py-4">
                                {isEditing ? (
                                  <form id={`edit-dept-form-${dept.id}`} onSubmit={(e) => saveEditingDept(e, dept.id)}>
                                    <input
                                      className="field !py-1 !text-xs"
                                      value={editDeptName}
                                      onChange={(e) => setEditDeptName(e.target.value)}
                                      minLength={2}
                                      maxLength={120}
                                      required
                                      aria-label="Edit department name"
                                      data-testid={`input-edit-dept-name-${dept.id}`}
                                    />
                                  </form>
                                ) : (
                                  <div className="font-bold text-foreground">{dept.name}</div>
                                )}
                              </td>
                              <td className="px-6 py-4">
                                {isEditing ? (
                                  <input
                                    form={`edit-dept-form-${dept.id}`}
                                    className="field !py-1 !text-xs font-mono uppercase w-24"
                                    value={editDeptCode}
                                    onChange={(e) => setEditDeptCode(e.target.value.toUpperCase())}
                                    minLength={2}
                                    maxLength={16}
                                    required
                                    aria-label="Edit department code"
                                    data-testid={`input-edit-dept-code-${dept.id}`}
                                  />
                                ) : (
                                  <span className="font-mono text-[11px] font-bold text-foreground">{dept.code}</span>
                                )}
                              </td>
                              <td className="px-6 py-4 font-mono text-[11px] text-muted-foreground tabular-nums">
                                {dept.classesCount} classes · {dept.lecturersCount} lecturers · {dept.studentsCount} students
                              </td>
                              <td className="px-6 py-4">
                                <span
                                  className={`text-xs font-semibold ${
                                    dept.active ? 'text-emerald-700' : 'text-muted-foreground'
                                  }`}
                                  data-testid={`status-dept-${dept.id}`}
                                >
                                  {dept.active ? 'Active' : 'Deactivated'}
                                </span>
                              </td>
                              <td className="px-6 py-4 font-mono text-[11px] text-muted-foreground tabular-nums">
                                {new Date(dept.updatedAt).toLocaleDateString()}
                              </td>
                              <td className="px-6 py-4 text-right">
                                {isSuperAdmin && (
                                  <div className="flex items-center justify-end gap-1.5">
                                    {isEditing ? (
                                      <>
                                        <button
                                          type="submit"
                                          form={`edit-dept-form-${dept.id}`}
                                          disabled={updateDepartmentMutation.isPending}
                                          className="btn btn-primary !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                                          data-testid={`button-save-dept-${dept.id}`}
                                        >
                                          <Check size={13} /> Save
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setEditingDeptId(null)}
                                          className="btn btn-outline !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                                          data-testid={`button-cancel-edit-dept-${dept.id}`}
                                        >
                                          <X size={13} /> Cancel
                                        </button>
                                      </>
                                    ) : isConfirmingDeactivate ? (
                                      <>
                                        <button
                                          type="button"
                                          disabled={updateDepartmentMutation.isPending}
                                          onClick={() =>
                                            updateDepartmentMutation.mutate({
                                              departmentId: dept.id,
                                              data: { active: false },
                                            })
                                          }
                                          className="btn !bg-rose-600 !text-white hover:!bg-rose-700 !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                                          data-testid={`button-confirm-deactivate-dept-${dept.id}`}
                                        >
                                          Confirm deactivate
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeactivateDeptId(null)}
                                          className="btn btn-outline !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                                        >
                                          Cancel
                                        </button>
                                      </>
                                    ) : (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => startEditingDept(dept)}
                                          className="btn btn-outline !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                                          data-testid={`button-edit-dept-${dept.id}`}
                                        >
                                          <Edit3 size={13} /> Edit
                                        </button>
                                        {dept.active ? (
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeactivateDeptId(dept.id)}
                                            className="btn btn-outline !px-2.5 !py-1 !text-xs text-rose-700 hover:bg-rose-50 whitespace-nowrap shrink-0"
                                            data-testid={`button-deactivate-dept-${dept.id}`}
                                          >
                                            <Power size={13} /> Deactivate
                                          </button>
                                        ) : (
                                          <button
                                            type="button"
                                            disabled={updateDepartmentMutation.isPending}
                                            onClick={() =>
                                              updateDepartmentMutation.mutate({
                                                departmentId: dept.id,
                                                data: { active: true },
                                              })
                                            }
                                            className="btn btn-outline !px-2.5 !py-1 !text-xs text-emerald-700 hover:bg-emerald-50 whitespace-nowrap shrink-0"
                                            data-testid={`button-reactivate-dept-${dept.id}`}
                                          >
                                            <RotateCcw size={13} /> Reactivate
                                          </button>
                                        )}
                                        {confirmDeleteDeptId === dept.id ? (
                                          <>
                                            <button
                                              type="button"
                                              disabled={deleteDepartmentMutation.isPending}
                                              onClick={() => deleteDepartmentMutation.mutate(dept.id)}
                                              className="btn !bg-rose-600 !text-white hover:!bg-rose-700 !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                                              data-testid={`button-confirm-delete-dept-${dept.id}`}
                                            >
                                              Confirm delete
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteDeptId(null)}
                                              className="btn btn-outline !px-2.5 !py-1 !text-xs whitespace-nowrap shrink-0"
                                            >
                                              Cancel
                                            </button>
                                          </>
                                        ) : (
                                          <button
                                            type="button"
                                            disabled={deleteDepartmentMutation.isPending}
                                            onClick={() => {
                                              setConfirmDeactivateDeptId(null);
                                              setConfirmDeleteDeptId(dept.id);
                                            }}
                                            className="btn btn-outline !px-2.5 !py-1 !text-xs text-rose-700 hover:bg-rose-50 whitespace-nowrap shrink-0"
                                            data-testid={`button-delete-dept-${dept.id}`}
                                          >
                                            <Trash2 size={13} /> Delete
                                          </button>
                                        )}
                                      </>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: REFERENCE DATA */}
          {activeTab === 'reference' && (
            <AdminReferenceTab
              isSuperAdmin={isSuperAdmin}
              departments={departments}
              requireReauth={requireReauth}
            />
          )}

          {/* TAB 4: LECTURERS */}
          {activeTab === 'lecturers' && (
            <AdminLecturersTab departments={departments} requireReauth={requireReauth} />
          )}

          {/* TAB 5: IDENTITY DISPUTES & SUPPORT */}
          {activeTab === 'disputes' && <AdminDisputesTab requireReauth={requireReauth} />}

          {/* TAB 6: ATTENDANCE INTEGRITY */}
          {activeTab === 'integrity' && <AdminIntegrityTab requireReauth={requireReauth} />}

          {/* TAB 7: AGGREGATE REPORTS */}
          {activeTab === 'reports' && <AdminReportsTab requireReauth={requireReauth} />}

          {/* TAB 8: SETTINGS & POLICY */}
          {activeTab === 'settings' && (
            <AdminSettingsTab isSuperAdmin={isSuperAdmin} requireReauth={requireReauth} />
          )}

          {/* TAB 9: SECURITY, 2PA & APPEND-ONLY AUDIT LOG */}
          {activeTab === 'security' && (
            <AdminSecurityTab
              isSuperAdmin={isSuperAdmin}
              adminEmail={adminUser?.email ?? ''}
              requireReauth={requireReauth}
            />
          )}

          {/* TAB 10: SERVER SYSTEM LOGS */}
          {activeTab === 'logs' && (
            <div className="surface overflow-hidden" data-testid="section-admin-logs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
                <div>
                  <h2 className="font-serif text-lg font-bold flex items-center gap-2">
                    <Terminal size={18} className="text-primary" /> Server Activity &amp; Error Logs
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Application events and API server errors. Refreshes every 5 seconds and retains the latest 200 entries.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    className="field !py-1.5 !text-xs w-36"
                    value={logLevelFilter}
                    onChange={(e) => setLogLevelFilter(e.target.value as typeof logLevelFilter)}
                  >
                    <option value="all">All levels</option>
                    <option value="auth">Auth &amp; Security</option>
                    <option value="warn">Warnings</option>
                    <option value="error">Errors</option>
                    <option value="info">Info</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => systemLogsQuery.refetch()}
                    disabled={systemLogsQuery.isFetching}
                    className="btn btn-outline !px-3 !py-1.5 !text-xs whitespace-nowrap shrink-0"
                  >
                    <RefreshCw size={13} className={systemLogsQuery.isFetching ? 'animate-spin' : ''} />
                    {systemLogsQuery.isFetching ? 'Refreshing…' : 'Refresh'}
                  </button>
                </div>
              </div>
              <div className="divide-y font-mono text-xs">
                {systemLogsQuery.isPending ? (
                  <div className="p-5 text-muted-foreground" role="status">Loading system logs…</div>
                ) : systemLogsQuery.isError ? (
                  <div className="space-y-2 p-5 text-sm" role="alert">
                    <p className="font-semibold text-destructive">Could not load system logs.</p>
                    <p className="text-muted-foreground">
                      {systemLogsQuery.error instanceof Error
                        ? systemLogsQuery.error.message
                        : 'Check your connection and try again.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => systemLogsQuery.refetch()}
                      className="btn btn-outline !px-3 !py-1.5 !text-xs"
                    >
                      Retry
                    </button>
                  </div>
                ) : systemLogs.length === 0 ? (
                  <div className="p-5 text-muted-foreground" role="status">
                    {allSystemLogs.length === 0
                      ? 'No server logs have been recorded yet.'
                      : 'No entries match this level. Choose All levels to see the other logs.'}
                  </div>
                ) : systemLogs.map((log) => (
                  <div key={log.id} className="p-4 sm:p-5 hover:bg-muted/20 transition">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`uppercase font-bold ${
                            log.level === 'error'
                              ? 'text-rose-700'
                              : log.level === 'warn'
                                ? 'text-amber-700'
                                : log.level === 'auth'
                                  ? 'text-primary'
                                  : 'text-muted-foreground'
                          }`}
                        >
                          [{log.level}]
                        </span>
                        <span className="text-muted-foreground">{log.category}</span>
                      </div>
                      <time className="text-[11px] text-muted-foreground tabular-nums">
                        {new Date(log.timestamp).toLocaleString()}
                      </time>
                    </div>
                    <div className="mt-1.5 font-sans text-xs font-semibold text-foreground">{log.message}</div>
                    {log.category === 'api' && (
                      <div className="mt-1 font-mono text-[11px] text-muted-foreground">
                        {String(log.details.method ?? '')} {String(log.details.path ?? '')}
                        {log.details.statusCode ? ` · HTTP ${log.details.statusCode}` : ''}
                        {log.details.errorName ? ` · ${String(log.details.errorName)}` : ''}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      <AdminReauthModal request={pendingReauth} onClose={closeReauth} />
    </div>
  );
}
