import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  BookOpen,
  Download,
  LayoutDashboard,
  LogOut,
  Search,
  Send,
  Settings,
  Users,
} from 'lucide-react';
import { adminAuthFetch, auth, logOut, signInWithGoogle } from '../lib/firebase.ts';
import type { AdminProfileDTO, PublicPost } from '../types/api.ts';
import {
  ADMIN_STATUS_OPTIONS,
  ALL_LGAS,
  DEPARTMENT_NAMES,
  ROLE_LABELS,
  STATUS_LABELS,
  ZONES,
  type ApplicationStatus,
} from '../shared/constants.ts';
import { AdminApplicantDrawer } from '../components/admin/AdminApplicantDrawer.tsx';
import { AdminQuestionBankTab } from '../components/admin/AdminQuestionBankTab.tsx';
import { AdminSettingsTab } from '../components/admin/AdminSettingsTab.tsx';
import { AdminAcceptanceTab } from '../components/admin/AdminAcceptanceTab.tsx';

type AdminTab = 'overview' | 'applicants' | 'acceptance' | 'questions' | 'settings';

interface OverviewData {
  totals: {
    applicants: number;
    submitted: number;
    pendingWrittenCount: number;
    shortlisted: number;
    appointed: number;
    tabFlaggedCount: number;
    vacantPostsCount: number;
    draftQuestions: number;
    approvedQuestions: number;
  };
  statusCounts: Record<string, number>;
  postBreakdown: Array<{
    id: number;
    code: string;
    name: string;
    department: string;
    departmentName: string;
    isOpen: boolean;
    applicationLimit: number | null;
    total: number;
    vacant: boolean;
  }>;
  zoneBreakdown: Array<{
    code: string;
    name: string;
    total: number;
    lgas: Array<{ name: string; total: number }>;
  }>;
}

interface ApplicantSummary {
  id: number;
  volunteerNumber: string;
  fullName: string;
  gender: 'male' | 'female';
  whatsapp: string;
  nyscCode: string;
  lga: string;
  zoneCode: string;
  firstChoicePostName: string;
  firstChoiceDepartment: string;
  status: ApplicationStatus;
  submittedAt: string | null;
  assessment: {
    objectiveTotal: number;
    writtenScore: number | null;
    totalScore: number | null;
    tabSwitchCount: number;
  } | null;
}

interface AdminDashboardProps {
  posts: PublicPost[];
}

export function AdminDashboard({ posts }: AdminDashboardProps) {
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [adminProfile, setAdminProfile] = useState<AdminProfileDTO | null>(null);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [applicants, setApplicants] = useState<ApplicantSummary[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [selectedApplicantId, setSelectedApplicantId] = useState<number | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterPostId, setFilterPostId] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterZone, setFilterZone] = useState('');
  const [filterLga, setFilterLga] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [minScore, setMinScore] = useState('');
  const [maxScore, setMaxScore] = useState('');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (!user) {
        setAdminProfile(null);
      }
    });
    return unsub;
  }, []);

  const loadProfileAndOverview = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoadingData(true);
    setAuthError('');
    try {
      const meRes = await adminAuthFetch('/api/admin/me');
      const meJson = await meRes.json();
      if (!meRes.ok) {
        setAuthError(meJson.error || 'Access denied.');
        setAdminProfile(null);
        return;
      }
      setAdminProfile(meJson.admin);

      const ovRes = await adminAuthFetch('/api/admin/overview');
      if (ovRes.ok) {
        setOverview(await ovRes.json());
      }
    } catch {
      setAuthError('Network error connecting to the admin server.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  const loadApplicants = useCallback(async () => {
    if (!adminProfile) return;
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('search', search.trim());
    if (filterPostId) qs.set('postId', filterPostId);
    if (filterDept) qs.set('department', filterDept);
    if (filterZone) qs.set('zoneCode', filterZone);
    if (filterLga) qs.set('lga', filterLga);
    if (filterStatus) qs.set('status', filterStatus);
    if (minScore) qs.set('minScore', minScore);
    if (maxScore) qs.set('maxScore', maxScore);

    try {
      const res = await adminAuthFetch(`/api/admin/applicants?${qs.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setApplicants(json.applicants);
      }
    } catch {
      // Non-fatal
    }
  }, [adminProfile, search, filterPostId, filterDept, filterZone, filterLga, filterStatus, minScore, maxScore]);

  useEffect(() => {
    if (fbUser) {
      loadProfileAndOverview();
    }
  }, [fbUser, loadProfileAndOverview]);

  useEffect(() => {
    if (adminProfile && tab === 'applicants') {
      loadApplicants();
    }
  }, [adminProfile, tab, loadApplicants]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch {
      setAuthError('Sign-in was cancelled or blocked. Please try again.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleExportExcel = async () => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('search', search.trim());
    if (filterPostId) qs.set('postId', filterPostId);
    if (filterDept) qs.set('department', filterDept);
    if (filterZone) qs.set('zoneCode', filterZone);
    if (filterLga) qs.set('lga', filterLga);
    if (filterStatus) qs.set('status', filterStatus);
    if (minScore) qs.set('minScore', minScore);
    if (maxScore) qs.set('maxScore', maxScore);

    const res = await adminAuthFetch(`/api/admin/export/excel?${qs.toString()}`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'MCAN-Osun-Volunteers.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!authReady) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center text-sm text-[#43574C]">
        Checking admin session...
      </div>
    );
  }

  if (!fbUser || !adminProfile) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <div className="rounded-2xl border border-[#D7E0D9] bg-white p-8 text-center">
          <p className="text-xs font-semibold text-[#0D6E3F]">MCAN Osun State Chapter</p>
          <h1 className="font-display mt-2 text-2xl font-semibold text-[#0C2217]">
            Admin Review Portal
          </h1>
          <p className="mt-2 text-sm text-[#43574C]">
            Sign in with your authorized Google account to review applicants, score written responses, manage the question bank, and export reports.
          </p>

          {authError && (
            <div className="mt-5 flex items-start gap-2 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-3 text-left text-sm text-[#991B1B]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          {!fbUser ? (
            <button
              type="button"
              disabled={signingIn}
              onClick={handleSignIn}
              className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#0D6E3F] px-6 text-sm font-semibold text-white hover:bg-[#09522E] disabled:opacity-60"
            >
              {signingIn ? 'Opening Sign-In...' : 'Sign in with Google'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => logOut()}
              className="mt-6 inline-flex min-h-[46px] w-full items-center justify-center rounded-xl border border-[#C6D2C9] px-6 text-sm font-semibold text-[#0C2217]"
            >
              Sign out ({fbUser.email})
            </button>
          )}
        </div>
      </div>
    );
  }

  const navTabs: Array<{ key: AdminTab; label: string; icon: typeof LayoutDashboard; show: boolean }> = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard, show: true },
    { key: 'applicants', label: 'Applicants', icon: Users, show: true },
    { key: 'acceptance', label: 'Acceptance', icon: Send, show: true },
    { key: 'questions', label: 'Questions', icon: BookOpen, show: adminProfile.role !== 'zone_coordinator' },
    { key: 'settings', label: 'Settings & Team', icon: Settings, show: adminProfile.role === 'super_admin' },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      {/* Admin Header Strip */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#D7E0D9] pb-4">
        <div>
          <p className="text-xs font-medium text-[#0D6E3F]">
            {ROLE_LABELS[adminProfile.role]}
            {adminProfile.department ? ` · ${DEPARTMENT_NAMES[adminProfile.department]}` : ''}
            {adminProfile.zoneCode ? ` · Zone ${adminProfile.zoneCode}` : ''}
          </p>
          <h1 className="font-display text-2xl font-semibold text-[#0C2217]">
            Admin Dashboard
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-[#43574C] sm:inline">{adminProfile.email}</span>
          <button
            type="button"
            onClick={() => logOut()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C6D2C9] bg-white px-3.5 text-sm font-medium text-[#0C2217] hover:bg-[#EEF5F0]"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {/* Draft Question Warning Banner */}
      {overview && overview.totals.draftQuestions > 0 && adminProfile.role === 'super_admin' && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DAC68A] bg-[#FBF6E8] px-4 py-3 text-sm text-[#78350F]">
          <p>
            <strong>{overview.totals.draftQuestions} drafted questions</strong> are awaiting approval before assessments can go live.
          </p>
          <button
            type="button"
            onClick={() => setTab('questions')}
            className="min-h-[36px] rounded-lg bg-[#0C2217] px-3.5 text-xs font-semibold text-white"
          >
            Review &amp; Approve
          </button>
        </div>
      )}

      {/* Navigation Layout */}
      <div className="grid gap-6 lg:grid-cols-12">
        <aside className="lg:col-span-2">
          <nav className="flex gap-1.5 overflow-x-auto lg:flex-col">
            {navTabs
              .filter((t) => t.show)
              .map((t) => {
                const Icon = t.icon;
                const active = tab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setTab(t.key)}
                    className={`flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-lg px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#0D6E3F] text-white'
                        : 'text-[#43574C] hover:bg-[#EEF5F0] hover:text-[#0C2217]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
          </nav>
        </aside>

        <main className="min-w-0 lg:col-span-10">
          {/* OVERVIEW TAB */}
          {tab === 'overview' && (
            <div className="space-y-6">
              {loadingData && !overview ? (
                <p className="text-sm text-[#43574C]">Loading overview...</p>
              ) : (
                overview && (
                  <>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {[
                        ['Total Applicants', overview.totals.applicants],
                        ['Pending Written Grade', overview.totals.pendingWrittenCount],
                        ['Vacant Posts', overview.totals.vacantPostsCount],
                        ['Approved Questions', overview.totals.approvedQuestions],
                      ].map(([label, val]) => (
                        <div
                          key={label as string}
                          className="rounded-xl border border-[#D7E0D9] bg-white p-4"
                        >
                          <p className="text-xs text-[#43574C]">{label}</p>
                          <p className="mt-1 font-mono text-2xl font-semibold text-[#0C2217] tabular-nums">
                            {val}
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Totals per Post (Vacant Posts Highlighted) */}
                    <section className="rounded-xl border border-[#D7E0D9] bg-white p-5">
                      <h2 className="text-base font-semibold text-[#0C2217]">
                        Totals by Post (Vacant posts highlighted)
                      </h2>
                      <div className="mt-4 overflow-x-auto">
                        <table className="w-full min-w-[480px] text-left text-sm">
                          <thead className="border-b border-[#D7E0D9] text-xs font-semibold text-[#43574C]">
                            <tr>
                              <th className="py-2 pr-3">Post</th>
                              <th className="py-2 pr-3">Department</th>
                              <th className="py-2 pr-3 text-right">Applicants</th>
                              <th className="py-2 text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EEF2EE]">
                            {overview.postBreakdown.map((p) => (
                              <tr key={p.id} className={p.vacant ? 'bg-[#FBF6E8]/70' : ''}>
                                <td className="py-2.5 pr-3 font-medium text-[#0C2217]">{p.name}</td>
                                <td className="py-2.5 pr-3 text-xs text-[#43574C]">
                                  {p.departmentName}
                                </td>
                                <td className="py-2.5 pr-3 text-right font-mono font-semibold tabular-nums text-[#0C2217]">
                                  {p.total}
                                  {p.applicationLimit ? ` / ${p.applicationLimit}` : ''}
                                </td>
                                <td className="py-2.5 text-right text-xs font-semibold">
                                  {p.vacant ? (
                                    <span className="text-[#92400E]">Vacant</span>
                                  ) : p.isOpen ? (
                                    <span className="text-[#0D6E3F]">Active</span>
                                  ) : (
                                    <span className="text-[#991B1B]">Closed</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>

                    {/* Totals per Zone & LGA */}
                    <section className="rounded-xl border border-[#D7E0D9] bg-white p-5">
                      <h2 className="text-base font-semibold text-[#0C2217]">
                        Totals by Zone &amp; 30 LGAs
                      </h2>
                      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {overview.zoneBreakdown.map((z) => (
                          <div key={z.code} className="rounded-xl border border-[#E3EAE4] bg-[#FAFBF9] p-4">
                            <div className="flex items-baseline justify-between border-b border-[#DCE3DD] pb-2">
                              <p className="text-sm font-semibold text-[#0D6E3F]">{z.name}</p>
                              <span className="font-mono text-sm font-semibold text-[#0C2217] tabular-nums">
                                {z.total}
                              </span>
                            </div>
                            <ul className="mt-2.5 space-y-1 text-xs">
                              {z.lgas.map((l) => (
                                <li key={l.name} className="flex justify-between text-[#43574C]">
                                  <span>{l.name}</span>
                                  <span className="font-mono font-medium text-[#0C2217] tabular-nums">
                                    {l.total}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </section>
                  </>
                )
              )}
            </div>
          )}

          {/* APPLICANTS TAB */}
          {tab === 'applicants' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-semibold text-[#0C2217]">Applicants</h2>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0D6E3F] px-4 text-sm font-semibold text-white hover:bg-[#09522E]"
                >
                  <Download className="h-4 w-4" />
                  <span>Export Excel (.xlsx)</span>
                </button>
              </div>

              {/* Search & Filters */}
              <div className="grid gap-2.5 rounded-xl border border-[#D7E0D9] bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="relative sm:col-span-2">
                  <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#43574C]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name, volunteer #, NYSC code, phone..."
                    className="h-10 w-full rounded-lg border border-[#C6D2C9] pl-9 pr-3 text-sm"
                  />
                </div>
                <select
                  value={filterDept}
                  onChange={(e) => setFilterDept(e.target.value)}
                  className="h-10 rounded-lg border border-[#C6D2C9] px-3 text-sm"
                >
                  <option value="">All Departments</option>
                  {Object.entries(DEPARTMENT_NAMES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <select
                  value={filterPostId}
                  onChange={(e) => setFilterPostId(e.target.value)}
                  className="h-10 rounded-lg border border-[#C6D2C9] px-3 text-sm"
                >
                  <option value="">All Posts</option>
                  {posts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={filterZone}
                  onChange={(e) => setFilterZone(e.target.value)}
                  className="h-10 rounded-lg border border-[#C6D2C9] px-3 text-sm"
                >
                  <option value="">All Zones</option>
                  {ZONES.map((z) => (
                    <option key={z.code} value={z.code}>
                      {z.name}
                    </option>
                  ))}
                </select>
                <select
                  value={filterLga}
                  onChange={(e) => setFilterLga(e.target.value)}
                  className="h-10 rounded-lg border border-[#C6D2C9] px-3 text-sm"
                >
                  <option value="">All LGAs</option>
                  {ALL_LGAS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="h-10 rounded-lg border border-[#C6D2C9] px-3 text-sm"
                >
                  <option value="">All Statuses</option>
                  <option value="draft">In progress</option>
                  {ADMIN_STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    placeholder="Min score"
                    value={minScore}
                    onChange={(e) => setMinScore(e.target.value)}
                    className="h-10 w-1/2 rounded-lg border border-[#C6D2C9] px-2.5 text-sm tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    placeholder="Max score"
                    value={maxScore}
                    onChange={(e) => setMaxScore(e.target.value)}
                    className="h-10 w-1/2 rounded-lg border border-[#C6D2C9] px-2.5 text-sm tabular-nums"
                  />
                </div>
              </div>

              {/* Applicants Table */}
              <div className="overflow-x-auto rounded-xl border border-[#D7E0D9] bg-white">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="border-b border-[#D7E0D9] bg-[#FAFBF9] text-xs font-semibold text-[#43574C]">
                    <tr>
                      <th className="px-4 py-3">Volunteer #</th>
                      <th className="px-4 py-3">Applicant</th>
                      <th className="px-4 py-3">Post</th>
                      <th className="px-4 py-3">Zone / LGA</th>
                      <th className="px-4 py-3 text-right">Score</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2EE]">
                    {applicants.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-sm text-[#43574C]">
                          No applicants match your filters yet.
                        </td>
                      </tr>
                    ) : (
                      applicants.map((a) => (
                        <tr
                          key={a.id}
                          onClick={() => setSelectedApplicantId(a.id)}
                          className="cursor-pointer transition-colors hover:bg-[#EEF5F0]/60"
                        >
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0D6E3F] tabular-nums">
                            {a.volunteerNumber}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-[#0C2217]">{a.fullName}</p>
                            <p className="font-mono text-xs text-[#43574C]">{a.nyscCode}</p>
                          </td>
                          <td className="px-4 py-3 text-xs text-[#0C2217]">{a.firstChoicePostName}</td>
                          <td className="px-4 py-3 text-xs text-[#43574C]">
                            Zone {a.zoneCode} · {a.lga}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-[#0C2217]">
                            {a.assessment
                              ? a.assessment.totalScore !== null
                                ? `${a.assessment.totalScore}/100`
                                : `${a.assessment.objectiveTotal}/70`
                              : '—'}
                            {a.assessment && a.assessment.tabSwitchCount > 0 && (
                              <span className="ml-1.5 text-[11px] font-normal text-[#92400E]">
                                ({a.assessment.tabSwitchCount} tab)
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-[#0C2217]">
                            {STATUS_LABELS[a.status] ?? a.status}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ACCEPTANCE TAB */}
          {tab === 'acceptance' && (
            <AdminAcceptanceTab
              adminRole={adminProfile.role}
              onUpdated={() => {
                loadApplicants();
                loadProfileAndOverview();
              }}
            />
          )}

          {/* QUESTION BANK TAB */}
          {tab === 'questions' && (
            <AdminQuestionBankTab
              adminRole={adminProfile.role}
              onChanged={loadProfileAndOverview}
            />
          )}

          {/* SETTINGS TAB */}
          {tab === 'settings' && adminProfile.role === 'super_admin' && <AdminSettingsTab />}
        </main>
      </div>

      {/* Applicant Detail Slide-Over */}
      {selectedApplicantId !== null && (
        <AdminApplicantDrawer
          applicantId={selectedApplicantId}
          adminRole={adminProfile.role}
          onClose={() => setSelectedApplicantId(null)}
          onUpdated={() => {
            loadApplicants();
            loadProfileAndOverview();
          }}
        />
      )}
    </div>
  );
}
