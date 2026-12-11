import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrokerLogo } from '../components/BrokerLogo';
import {
  AlertOctagon,
  BookOpen,
  Briefcase,
  Building2,
  CheckCircle2,
  Database,
  Download,
  FileCheck2,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Power,
  RefreshCw,
  TrendingUp,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import { apiGet, apiSend, asArray, statusColorClass } from '../lib/api';
import { usePageMeta, useYmg, type AdminUserSession } from '../context/YmgContext';
import { PartnershipManagementPanel } from '../components/admin/PartnershipManagementPanel';

type AdminTab =
  | 'overview'
  | 'brokers'
  | 'jurisdictions'
  | 'evidence'
  | 'partnerships'
  | 'commercial'
  | 'reports'
  | 'education'
  | 'data'
  | 'governance';

interface AuthStatus {
  requiresSetup: boolean;
  bootstrapSecretRequired?: boolean;
  bootstrapLocked?: boolean;
  envPasscodeConfigured: boolean;
  hasAdminUsers: boolean;
}

interface GateEvaluation {
  allowed: boolean;
  reasons: string[];
  gates: Array<{ gate: string; passed: boolean; detail: string }>;
}

export function AdminDashboardPage() {
  usePageMeta(
    'Administration Console',
    'Protected governance, research verification, partnership management, and database administration for Your Market Gateway.'
  );

  useEffect(() => {
    const existing = document.querySelector('meta[name="robots"]');
    const meta = existing || document.createElement('meta');
    const prevContent = existing?.getAttribute('content') ?? null;
    meta.setAttribute('name', 'robots');
    meta.setAttribute('content', 'noindex, nofollow, noarchive');
    if (!existing) document.head.appendChild(meta);
    return () => {
      if (!existing && meta.parentNode) {
        meta.parentNode.removeChild(meta);
      } else if (existing && prevContent !== null) {
        existing.setAttribute('content', prevContent);
      }
    };
  }, []);

  const { adminToken, adminUser, setAdminSession } = useYmg();
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Setup / login fields
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [bootstrapSecret, setBootstrapSecret] = useState('');

  // Console state
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  // Loaded data slices
  const [overview, setOverview] = useState<any>(null);
  const [brokers, setBrokers] = useState<any[]>([]);
  const [entities, setEntities] = useState<any[]>([]);
  const [jurisdictions, setJurisdictions] = useState<any[]>([]);
  const [regulators, setRegulators] = useState<any[]>([]);
  const [evidence, setEvidence] = useState<any[]>([]);
  const [affiliates, setAffiliates] = useState<{ programmes: any[]; links: any[] } | null>(null);
  const [activation, setActivation] = useState<any>(null);
  const [reports, setReports] = useState<{ clickBreakdown: any[]; partnerReports: any[] } | null>(null);
  const [articles, setArticles] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);

  // Form states
  const [newBroker, setNewBroker] = useState({
    name: '',
    brand_monogram: '',
    headquarters: '',
    official_website: 'https://',
    overview: '',
    admission_status: 'research_candidate',
    publication_status: 'draft',
  });
  const [newEntity, setNewEntity] = useState({
    broker_id: '',
    legal_name: '',
    jurisdiction_id: '',
    regulator_id: '',
    licence_number: '',
    licence_type: 'Authorised Financial Firm',
    licence_status: 'unverified',
    verification_status: 'unverified',
  });
  const [newJurisdiction, setNewJurisdiction] = useState({
    name: '',
    official_name: '',
    iso2: '',
    iso3: '',
    region: '',
    continent: 'Europe',
    local_currency: 'EUR',
    research_status: 'discovered',
    publication_status: 'draft',
  });
  const [newEvidence, setNewEvidence] = useState({
    entity_type: 'broker_licence',
    broker_id: '',
    jurisdiction_id: '',
    source_url: 'https://',
    source_organisation: '',
    verified_fact: '',
    verification_date: new Date().toISOString().slice(0, 10),
    evidence_status: 'verified',
  });
  const [newArticle, setNewArticle] = useState({
    title: '',
    category: 'Regulation & Safety',
    content_type: 'guide',
    summary: '',
    body_markdown: '',
    reading_time_minutes: 5,
    publication_status: 'draft',
  });
  const [newReport, setNewReport] = useState({
    broker_id: '',
    period_month: new Date().toISOString().slice(0, 7),
    clicks: 0,
    qualified_accounts: 0,
    commission_amount: 0,
    commission_currency: 'GBP',
    source_note: 'Monthly partner statement import',
  });
  const [newAdminUser, setNewAdminUser] = useState({
    email: '',
    displayName: '',
    role: 'researcher',
    password: '',
  });
  const [importJson, setImportJson] = useState(
    JSON.stringify(
      [
        {
          name: 'Ghana',
          official_name: 'Republic of Ghana',
          iso2: 'GH',
          iso3: 'GHA',
          region: 'West Africa',
          continent: 'Africa',
          local_currency: 'GHS',
          research_status: 'discovered',
          publication_status: 'draft',
        },
      ],
      null,
      2
    )
  );
  const [importPreview, setImportPreview] = useState<any>(null);
  const [backupResult, setBackupResult] = useState<any>(null);

  const notify = (type: 'ok' | 'err', text: string) => {
    setBanner({ type, text });
  };

  useEffect(() => {
    apiGet<AuthStatus>('/api/admin/auth/status')
      .then((res) => {
        if (typeof res?.requiresSetup === 'boolean') {
          setAuthStatus(res);
        } else {
          setAuthStatus({ requiresSetup: false, envPasscodeConfigured: false, hasAdminUsers: true });
          notify('err', 'Admin authentication service returned an unexpected response.');
        }
      })
      .catch((err: any) => {
        setAuthStatus({ requiresSetup: false, envPasscodeConfigured: false, hasAdminUsers: true });
        notify('err', err?.message || 'Unable to reach the admin authentication service.');
      });
  }, []);

  const loadTab = useCallback(
    async (tab: AdminTab) => {
      if (!adminToken) return;
      setLoadingData(true);
      try {
        if (tab === 'overview') {
          const data = await apiGet('/api/admin/overview', adminToken);
          setOverview(data);
        } else if (tab === 'brokers') {
          const [bRes, eRes, jRes, rRes] = await Promise.all([
            apiGet<{ brokers?: any[] }>('/api/admin/brokers', adminToken),
            apiGet<{ entities?: any[] }>('/api/admin/entities', adminToken),
            apiGet<{ jurisdictions?: any[] }>('/api/admin/jurisdictions', adminToken),
            apiGet<{ regulators?: any[] }>('/api/public/regulators'),
          ]);
          setBrokers(asArray(bRes?.brokers));
          setEntities(asArray(eRes?.entities));
          setJurisdictions(asArray(jRes?.jurisdictions));
          setRegulators(asArray(rRes?.regulators));
        } else if (tab === 'jurisdictions') {
          const jRes = await apiGet<{ jurisdictions?: any[] }>('/api/admin/jurisdictions', adminToken);
          setJurisdictions(asArray(jRes?.jurisdictions));
        } else if (tab === 'evidence') {
          const [evRes, bRes, jRes] = await Promise.all([
            apiGet<{ evidence?: any[] }>('/api/admin/evidence', adminToken),
            apiGet<{ brokers?: any[] }>('/api/admin/brokers', adminToken),
            apiGet<{ jurisdictions?: any[] }>('/api/admin/jurisdictions', adminToken),
          ]);
          setEvidence(asArray(evRes?.evidence));
          setBrokers(asArray(bRes?.brokers));
          setJurisdictions(asArray(jRes?.jurisdictions));
        } else if (tab === 'commercial') {
          const [affRes, actRes] = await Promise.all([
            apiGet<{ programmes?: any[]; links?: any[] }>('/api/admin/affiliates', adminToken),
            apiGet('/api/admin/activation', adminToken),
          ]);
          setAffiliates({
            programmes: asArray(affRes?.programmes),
            links: asArray(affRes?.links),
          });
          setActivation(actRes);
        } else if (tab === 'reports') {
          const [repRes, bRes] = await Promise.all([
            apiGet<{ clickBreakdown?: any[]; partnerReports?: any[] }>('/api/admin/commercial-reports', adminToken),
            apiGet<{ brokers?: any[] }>('/api/admin/brokers', adminToken),
          ]);
          setReports({
            clickBreakdown: asArray(repRes?.clickBreakdown),
            partnerReports: asArray(repRes?.partnerReports),
          });
          setBrokers(asArray(bRes?.brokers));
        } else if (tab === 'education') {
          const eduRes = await apiGet<{ articles?: any[] }>('/api/admin/education', adminToken);
          setArticles(asArray(eduRes?.articles));
        } else if (tab === 'governance') {
          const tasks: Promise<void>[] = [];
          if (adminUser?.role === 'super_admin') {
            tasks.push(
              apiGet<{ users?: any[] }>('/api/admin/users', adminToken)
                .then((r) => setUsers(asArray(r?.users)))
                .catch(() => {})
            );
          }
          if (adminUser && ['super_admin', 'compliance'].includes(adminUser.role)) {
            tasks.push(
              apiGet<{ logs?: any[] }>('/api/admin/audit-logs', adminToken)
                .then((r) => setAuditLogs(asArray(r?.logs)))
                .catch(() => {})
            );
          }
          if (adminUser && ['super_admin', 'editor', 'compliance'].includes(adminUser.role)) {
            tasks.push(
              apiGet<{ contacts?: any[] }>('/api/admin/contacts', adminToken)
                .then((r) => setContacts(asArray(r?.contacts)))
                .catch(() => {})
            );
          }
          await Promise.all(tasks);
        }
      } catch (err: any) {
        notify('err', err.message || 'Unable to load section (check role permissions).');
      } finally {
        setLoadingData(false);
      }
    },
    [adminToken, adminUser]
  );

  useEffect(() => {
    if (adminToken) {
      loadTab(activeTab);
    }
  }, [adminToken, activeTab, loadTab]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const payload: Record<string, string> = { email, displayName, password };
      if (authStatus?.bootstrapSecretRequired) {
        payload.bootstrapSecret = bootstrapSecret;
      }
      const res = await apiSend<{ token: string; user: AdminUserSession }>(
        '/api/admin/auth/bootstrap',
        'POST',
        payload
      );
      setAdminSession(res.token, res.user);
      setPassword('');
      setBootstrapSecret('');
      setAuthStatus({
        requiresSetup: false,
        bootstrapSecretRequired: false,
        bootstrapLocked: false,
        envPasscodeConfigured: false,
        hasAdminUsers: true,
      });
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await apiSend<{ token: string; user: AdminUserSession }>(
        '/api/admin/auth/login',
        'POST',
        { email, password }
      );
      setAdminSession(res.token, res.user);
      setPassword('');
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      if (adminToken) {
        await apiSend('/api/admin/auth/logout', 'POST', {}, adminToken);
      }
    } catch {
      // Clear local session regardless
    }
    setAdminSession(null, null);
    setBanner(null);
  };

  const handleKillSwitch = async () => {
    if (!adminToken) return;
    try {
      const res = await apiSend<{ message: string }>('/api/admin/activation/kill-switch', 'POST', {}, adminToken);
      notify('ok', res.message);
      await loadTab(activeTab);
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleToggleActivation = async (level: string, targetId: number | string, enabled: boolean) => {
    if (!adminToken) return;
    try {
      await apiSend(
        '/api/admin/activation/toggle',
        'POST',
        { level, targetId, enabled, reason: 'Admin console governance toggle' },
        adminToken
      );
      notify('ok', `Updated ${level} activation control.`);
      await loadTab('commercial');
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleDownloadExport = async (resource: string, format: 'json' | 'csv') => {
    if (!adminToken) return;
    try {
      const res = await fetch(`/api/admin/export/${resource}?format=${format}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Export failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ymg-${resource}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      notify('ok', `Exported ymg-${resource}.${format}.`);
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  // --- UNAUTHENTICATED GATE ---
  if (!adminToken || !adminUser) {
    const isSetup = authStatus?.requiresSetup === true;
    const isBootstrapLocked = authStatus?.bootstrapLocked === true && !authStatus?.hasAdminUsers && !authStatus?.envPasscodeConfigured;

    return (
      <div className="max-w-[540px] mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-[#D7D2C8] p-8">
          <div className="flex items-center gap-2 text-[#1A4B84] mb-3">
            <KeyRound className="w-5 h-5" />
            <span className="text-xs font-mono uppercase tracking-[0.14em]">
              {isBootstrapLocked
                ? 'Initial Setup Protected'
                : isSetup
                ? 'Protected Initial Governance Setup'
                : 'Restricted Access'}
            </span>
          </div>
          <h1 className="font-serif text-3xl text-[#0F1B2D]">
            {isBootstrapLocked
              ? 'Administrator Setup Locked'
              : isSetup
              ? 'Claim Primary Administrator Account'
              : 'YMG Administration Console'}
          </h1>
          <p className="mt-2 text-sm text-[#4A5568] leading-relaxed">
            {isBootstrapLocked
              ? 'Public initial administrator registration is disabled in production. To initialise administrator access, configure the server-side bootstrap secret or master administrator passcode in your Cloudflare Worker secrets, then reload this page.'
              : isSetup
              ? 'No administrator account exists yet. Create the initial Super Admin account to permanently lock first-run setup. Credentials are stored using salted cryptographic password hashing and sessions are kept in active memory only.'
              : 'Sign in with an authorised Topquest Limited administrator account to manage research records, regulatory evidence, and commercial activation controls.'}
          </p>

          {authError && (
            <div className="mt-5 bg-[#FEF2F2] border border-[#F5C2C7] text-[#B42318] px-4 py-3 text-sm">
              {authError}
            </div>
          )}

          {isBootstrapLocked ? (
            <div className="mt-6 bg-[#F8F6F2] border border-[#D7D2C8] p-4 text-xs text-[#334155] space-y-2">
              <p className="font-medium text-[#0F1B2D]">Server-side initialisation required by the site owner.</p>
              <p className="text-[#5B6472]">
                Once the site owner configures the one-time server bootstrap secret and creates the first Super Admin account, initial setup locks permanently.
              </p>
            </div>
          ) : (
            <form onSubmit={isSetup ? handleBootstrap : handleLogin} className="mt-6 space-y-4">
              {isSetup && authStatus?.bootstrapSecretRequired && (
                <div>
                  <label htmlFor="admin-bootstrap-secret" className="block text-xs font-mono uppercase text-[#5B6472] mb-1">
                    Server Bootstrap Secret *
                  </label>
                  <input
                    id="admin-bootstrap-secret"
                    type="password"
                    required
                    value={bootstrapSecret}
                    onChange={(e) => setBootstrapSecret(e.target.value)}
                    placeholder="Enter server bootstrap secret"
                    className="w-full border border-[#D7D2C8] px-3 py-2 text-sm text-[#0F1B2D]"
                  />
                </div>
              )}

              {isSetup && (
                <div>
                  <label htmlFor="admin-name" className="block text-xs font-mono uppercase text-[#5B6472] mb-1">
                    Display Name *
                  </label>
                  <input
                    id="admin-name"
                    type="text"
                    required
                    minLength={2}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Chief Compliance Officer"
                    className="w-full border border-[#D7D2C8] px-3 py-2 text-sm text-[#0F1B2D]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="admin-email" className="block text-xs font-mono uppercase text-[#5B6472] mb-1">
                  Administrator Email {authStatus?.envPasscodeConfigured && !isSetup ? '(optional with master passcode)' : '*'}
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required={isSetup || !authStatus?.envPasscodeConfigured}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@yourmarketgateway.com"
                  className="w-full border border-[#D7D2C8] px-3 py-2 text-sm text-[#0F1B2D]"
                />
              </div>

              <div>
                <label htmlFor="admin-password" className="block text-xs font-mono uppercase text-[#5B6472] mb-1">
                  {isSetup ? 'Password (min 10 characters) *' : 'Password or Master Passcode *'}
                </label>
                <input
                  id="admin-password"
                  type="password"
                  required
                  minLength={isSetup ? 10 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full border border-[#D7D2C8] px-3 py-2 text-sm text-[#0F1B2D]"
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full bg-[#0F1B2D] text-white py-2.5 text-sm font-medium hover:bg-[#1A4B84] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {authLoading ? 'Authenticating...' : isSetup ? 'Create Super Admin & Enter Console' : 'Sign In'}
              </button>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-[#EEEAE2] text-xs text-[#5B6472] flex items-center justify-between">
            <span>All commercial referral links default to OFF.</span>
            <Link to="/" className="text-[#1A4B84] hover:underline">
              Return to site
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // --- AUTHENTICATED CONSOLE ---
  const navItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; roles?: string[] }> = [
    { id: 'overview', label: 'Overview & Quality', icon: LayoutDashboard },
    { id: 'brokers', label: 'Brokers & Entities', icon: Building2 },
    { id: 'jurisdictions', label: 'Jurisdictions', icon: Globe },
    { id: 'evidence', label: 'Evidence Queue', icon: FileCheck2 },
    { id: 'partnerships', label: 'Partnerships & Affiliates', icon: Briefcase, roles: ['super_admin', 'commercial', 'compliance', 'researcher'] },
    { id: 'commercial', label: 'Commercial & 8-Level Controls', icon: Power, roles: ['super_admin', 'compliance', 'commercial'] },
    { id: 'reports', label: 'Commercial Reports', icon: TrendingUp, roles: ['super_admin', 'compliance', 'commercial'] },
    { id: 'education', label: 'Education CMS', icon: BookOpen },
    { id: 'data', label: 'Import, Export & Backups', icon: Database },
    { id: 'governance', label: 'Users, Audit & Inbox', icon: Users, roles: ['super_admin', 'compliance', 'editor'] },
  ];

  const visibleNav = navItems.filter((item) => !item.roles || item.roles.includes(adminUser.role));

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Admin header bar */}
      <div className="bg-white border border-[#D7D2C8] px-6 py-4 flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5B6472]">
            Your Market Gateway · Governance & Research Operations
          </p>
          <h1 className="font-serif text-2xl text-[#0F1B2D]">Administration Console</h1>
        </div>
        <div className="flex flex-wrap items-center gap-5 text-xs font-mono">
          <div className="text-right">
            <p className="text-[#0F1B2D] font-semibold">{adminUser.displayName}</p>
            <p className="text-[#5B6472]">
              {adminUser.email} · ROLE: {adminUser.role.toUpperCase()}
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadTab(activeTab)}
            className="inline-flex items-center gap-1.5 border border-[#D7D2C8] px-3 py-1.5 text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 bg-[#0F1B2D] text-white px-3 py-1.5 hover:bg-[#B42318] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`mb-6 px-4 py-3 border text-sm flex items-center justify-between ${
            banner.type === 'ok'
              ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#146C43]'
              : 'bg-[#FEF2F2] border-[#F5C2C7] text-[#B42318]'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs font-mono underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sidebar */}
        <aside className="lg:col-span-3 bg-white border border-[#E6E2DA] divide-y divide-[#EEEAE2]">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full px-4 py-3 text-left text-sm flex items-center gap-3 transition-colors cursor-pointer ${
                  active ? 'bg-[#0F1B2D] text-white font-medium' : 'text-[#2C3545] hover:bg-[#F9F8F6]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {['super_admin', 'compliance', 'commercial'].includes(adminUser.role) && (
            <div className="p-4 bg-[#FEF2F2]">
              <p className="text-[11px] font-mono uppercase text-[#B42318] font-semibold mb-1.5 flex items-center gap-1.5">
                <AlertOctagon className="w-3.5 h-3.5" /> Emergency Kill Switch
              </p>
              <p className="text-xs text-[#7F1D1D] mb-3 leading-relaxed">
                Immediately disables the global commercial switch, all campaigns, and every referral link.
              </p>
              <button
                type="button"
                onClick={handleKillSwitch}
                className="w-full bg-[#B42318] text-white py-2 text-xs font-mono uppercase tracking-wider hover:bg-[#8E1C13] cursor-pointer"
              >
                Disable All Commercial Links
              </button>
            </div>
          )}
        </aside>

        {/* Main Workspace */}
        <section className="lg:col-span-9 space-y-6">
          {loadingData && <p className="text-xs font-mono text-[#5B6472]">Synchronising database records...</p>}

          {/* 1. OVERVIEW */}
          {activeTab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E6E2DA] p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#EEEAE2]">
                  <div>
                    <h2 className="font-serif text-xl text-[#0F1B2D]">Live Research & Compliance Health</h2>
                    <p className="text-xs text-[#5B6472]">Directly queried from the SQLite relational database.</p>
                  </div>
                  <div className="text-xs font-mono">
                    Affiliate Publication:{' '}
                    <span className="text-[#0F1B2D] font-semibold">PER-BROKER OWNER CONTROLLED</span>
                    {' · '}Managed Live Links: <span className="tabular-nums font-semibold text-[#146C43]">{overview.quality.liveEligibleReferrals}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-5">
                  {[
                    { label: 'Total Brokers', value: overview.quality.discoveredBrokers, sub: `${overview.quality.verifiedBrokers} verified · ${overview.quality.informationalListings} info` },
                    { label: 'Legal Entities', value: overview.quality.legalEntitiesTotal, sub: `${overview.quality.legalEntitiesVerified} verified` },
                    { label: 'Jurisdictions', value: overview.quality.discoveredJurisdictions, sub: `${overview.quality.verifiedJurisdictions} verified · ${overview.quality.restrictedJurisdictions} restricted` },
                    { label: 'Regulatory Authorities', value: overview.quality.regulatorsTotal, sub: 'Official registers linked' },
                    { label: 'Primary Evidence', value: overview.quality.evidenceTotal, sub: `${overview.quality.evidenceGaps} gaps/expiring` },
                    { label: 'Education Articles', value: overview.quality.articlesPublished, sub: `${overview.quality.articlesDraft} draft` },
                    { label: 'Affiliate Programmes', value: overview.quality.affiliateProgrammes, sub: `${overview.quality.referralLinksTotal} links configured` },
                    { label: 'Contact Enquiries', value: overview.quality.unreadContacts, sub: 'Awaiting review' },
                  ].map((m) => (
                    <div key={m.label} className="border-t border-[#E6E2DA] pt-3">
                      <p className="text-[11px] font-mono uppercase text-[#5B6472]">{m.label}</p>
                      <p className="mt-1 font-serif text-3xl text-[#0F1B2D] tabular-nums">{m.value}</p>
                      <p className="mt-0.5 text-xs text-[#5B6472]">{m.sub}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#E6E2DA] p-6">
                <h3 className="font-serif text-lg text-[#0F1B2D] mb-4">Recent Audit Trail</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E6E2DA] font-mono text-[#5B6472] uppercase">
                        <th className="py-2 pr-4">Timestamp</th>
                        <th className="py-2 pr-4">Actor</th>
                        <th className="py-2 pr-4">Action</th>
                        <th className="py-2">Target</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEEAE2]">
                      {(overview.recentAudits || []).map((a: any) => (
                        <tr key={a.id}>
                          <td className="py-2 pr-4 font-mono text-[#5B6472] whitespace-nowrap">{a.created_at}</td>
                          <td className="py-2 pr-4 text-[#0F1B2D]">{a.actor_email} ({a.actor_role})</td>
                          <td className="py-2 pr-4 font-mono text-[#1A4B84]">{a.action}</td>
                          <td className="py-2 text-[#4A5568]">{a.entity_type} #{a.entity_id}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 2. BROKERS & ENTITIES */}
          {activeTab === 'brokers' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E6E2DA] p-6">
                <h2 className="font-serif text-xl text-[#0F1B2D] mb-4">Broker Inventory & Admission Controls</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E6E2DA] font-mono text-[#5B6472] uppercase">
                        <th className="py-2 pr-3">Broker</th>
                        <th className="py-2 pr-3">Entities / Evidence</th>
                        <th className="py-2 pr-3">Admission Tier</th>
                        <th className="py-2">Publication</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEEAE2]">
                      {brokers.map((b) => (
                        <tr key={b.id}>
                          <td className="py-2.5 pr-3">
                            <div className="flex items-center gap-2.5">
                              <BrokerLogo
                                slug={b.slug}
                                name={b.name}
                                monogram={b.brand_monogram}
                                size="xs"
                              />
                              <div>
                                <p className="font-medium text-[#0F1B2D]">{b.name}</p>
                                <p className="text-[11px] text-[#5B6472]">{b.headquarters}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-[#4A5568]">
                            {b.entity_count} entities · {b.evidence_count} evidence
                          </td>
                          <td className="py-2.5 pr-3">
                            <select
                              value={b.admission_status}
                              onChange={async (e) => {
                                try {
                                  await apiSend(
                                    `/api/admin/brokers/${b.id}`,
                                    'PATCH',
                                    { admission_status: e.target.value },
                                    adminToken
                                  );
                                  notify('ok', `Updated admission tier for ${b.name}.`);
                                  loadTab('brokers');
                                } catch (err: any) {
                                  notify('err', err.message);
                                }
                              }}
                              className="border border-[#D7D2C8] bg-white px-2 py-1 text-xs"
                            >
                              <option value="research_candidate">research_candidate</option>
                              <option value="informational_listing">informational_listing</option>
                              <option value="verified_comparison">verified_comparison</option>
                              <option value="commercially_eligible">commercially_eligible</option>
                            </select>
                          </td>
                          <td className="py-2.5">
                            <select
                              value={b.publication_status}
                              onChange={async (e) => {
                                try {
                                  await apiSend(
                                    `/api/admin/brokers/${b.id}`,
                                    'PATCH',
                                    { publication_status: e.target.value },
                                    adminToken
                                  );
                                  notify('ok', `Updated publication status for ${b.name}.`);
                                  loadTab('brokers');
                                } catch (err: any) {
                                  notify('err', err.message);
                                }
                              }}
                              className="border border-[#D7D2C8] bg-white px-2 py-1 text-xs"
                            >
                              <option value="draft">draft</option>
                              <option value="published">published</option>
                              <option value="archived">archived</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Create Broker + Create Entity Forms */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await apiSend('/api/admin/brokers', 'POST', newBroker, adminToken);
                      notify('ok', `Added broker ${newBroker.name} as research candidate.`);
                      setNewBroker({
                        name: '',
                        brand_monogram: '',
                        headquarters: '',
                        official_website: 'https://',
                        overview: '',
                        admission_status: 'research_candidate',
                        publication_status: 'draft',
                      });
                      loadTab('brokers');
                    } catch (err: any) {
                      notify('err', err.message);
                    }
                  }}
                  className="bg-white border border-[#E6E2DA] p-5 space-y-3"
                >
                  <h3 className="font-serif text-lg text-[#0F1B2D]">Add Broker Candidate</h3>
                  <input
                    type="text"
                    required
                    placeholder="Broker Brand Name"
                    value={newBroker.name}
                    onChange={(e) => setNewBroker({ ...newBroker, name: e.target.value })}
                    className="w-full border border-[#D7D2C8] px-3 py-1.5 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      maxLength={3}
                      placeholder="Monogram (e.g. IB)"
                      value={newBroker.brand_monogram}
                      onChange={(e) => setNewBroker({ ...newBroker, brand_monogram: e.target.value })}
                      className="border border-[#D7D2C8] px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Headquarters"
                      value={newBroker.headquarters}
                      onChange={(e) => setNewBroker({ ...newBroker, headquarters: e.target.value })}
                      className="border border-[#D7D2C8] px-3 py-1.5 text-sm"
                    />
                  </div>
                  <input
                    type="url"
                    required
                    placeholder="https://official-broker-domain.com"
                    value={newBroker.official_website}
                    onChange={(e) => setNewBroker({ ...newBroker, official_website: e.target.value })}
                    className="w-full border border-[#D7D2C8] px-3 py-1.5 text-sm"
                  />
                  <textarea
                    required
                    minLength={10}
                    rows={3}
                    placeholder="Factual broker overview..."
                    value={newBroker.overview}
                    onChange={(e) => setNewBroker({ ...newBroker, overview: e.target.value })}
                    className="w-full border border-[#D7D2C8] px-3 py-1.5 text-sm"
                  />
                  <button
                    type="submit"
                    className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase tracking-wider hover:bg-[#1A4B84] cursor-pointer"
                  >
                    Create Broker Record
                  </button>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await apiSend(
                        '/api/admin/entities',
                        'POST',
                        {
                          ...newEntity,
                          broker_id: Number(newEntity.broker_id),
                          jurisdiction_id: Number(newEntity.jurisdiction_id),
                          regulator_id: Number(newEntity.regulator_id),
                        },
                        adminToken
                      );
                      notify('ok', `Added legal entity ${newEntity.legal_name}.`);
                      setNewEntity({
                        broker_id: '',
                        legal_name: '',
                        jurisdiction_id: '',
                        regulator_id: '',
                        licence_number: '',
                        licence_type: 'Authorised Financial Firm',
                        licence_status: 'unverified',
                        verification_status: 'unverified',
                      });
                      loadTab('brokers');
                    } catch (err: any) {
                      notify('err', err.message);
                    }
                  }}
                  className="bg-white border border-[#E6E2DA] p-5 space-y-3"
                >
                  <h3 className="font-serif text-lg text-[#0F1B2D]">Register Legal Entity & Licence</h3>
                  <select
                    required
                    value={newEntity.broker_id}
                    onChange={(e) => setNewEntity({ ...newEntity, broker_id: e.target.value })}
                    className="w-full border border-[#D7D2C8] bg-white px-3 py-1.5 text-sm"
                  >
                    <option value="">Select Broker...</option>
                    {brokers.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="Exact Registered Legal Entity Name"
                    value={newEntity.legal_name}
                    onChange={(e) => setNewEntity({ ...newEntity, legal_name: e.target.value })}
                    className="w-full border border-[#D7D2C8] px-3 py-1.5 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      required
                      value={newEntity.jurisdiction_id}
                      onChange={(e) => setNewEntity({ ...newEntity, jurisdiction_id: e.target.value })}
                      className="border border-[#D7D2C8] bg-white px-2 py-1.5 text-xs"
                    >
                      <option value="">Jurisdiction...</option>
                      {jurisdictions.map((j) => (
                        <option key={j.id} value={j.id}>{j.name} ({j.iso2})</option>
                      ))}
                    </select>
                    <select
                      required
                      value={newEntity.regulator_id}
                      onChange={(e) => setNewEntity({ ...newEntity, regulator_id: e.target.value })}
                      className="border border-[#D7D2C8] bg-white px-2 py-1.5 text-xs"
                    >
                      <option value="">Regulator...</option>
                      {regulators.map((r) => (
                        <option key={r.id} value={r.id}>{r.abbreviation} ({r.jurisdiction_name})</option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Official Licence / FRN No."
                      value={newEntity.licence_number}
                      onChange={(e) => setNewEntity({ ...newEntity, licence_number: e.target.value })}
                      className="border border-[#D7D2C8] px-3 py-1.5 text-sm"
                    />
                    <select
                      value={newEntity.licence_status}
                      onChange={(e) => setNewEntity({ ...newEntity, licence_status: e.target.value })}
                      className="border border-[#D7D2C8] bg-white px-2 py-1.5 text-xs"
                    >
                      <option value="unverified">unverified</option>
                      <option value="active">active</option>
                      <option value="representative_office">representative_office</option>
                      <option value="suspended">suspended</option>
                      <option value="revoked">revoked</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase tracking-wider hover:bg-[#1A4B84] cursor-pointer"
                  >
                    Attach Legal Entity
                  </button>
                </form>
              </div>

              <div className="bg-white border border-[#E6E2DA] p-6">
                <h3 className="font-serif text-lg text-[#0F1B2D] mb-3">
                  Registered Legal Entities ({entities.length})
                </h3>
                <div className="overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E6E2DA] font-mono text-[#5B6472] uppercase">
                        <th className="py-2 pr-3">Broker</th>
                        <th className="py-2 pr-3">Legal Entity</th>
                        <th className="py-2 pr-3">Regulator & Licence</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEEAE2]">
                      {entities.map((ent) => (
                        <tr key={ent.id}>
                          <td className="py-2 pr-3 font-medium text-[#0F1B2D]">{ent.broker_name}</td>
                          <td className="py-2 pr-3 text-[#2C3545]">{ent.legal_name} ({ent.iso2})</td>
                          <td className="py-2 pr-3 font-mono text-[#4A5568]">
                            {ent.regulator_abbr || '—'} · {ent.licence_number || 'Unverified'}
                          </td>
                          <td className={`py-2 font-mono ${statusColorClass(ent.licence_status || ent.verification_status)}`}>
                            {ent.licence_status || ent.verification_status}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 3. JURISDICTIONS */}
          {activeTab === 'jurisdictions' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E6E2DA] p-6">
                <h2 className="font-serif text-xl text-[#0F1B2D] mb-4">
                  Global Jurisdictions ({jurisdictions.length})
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E6E2DA] font-mono text-[#5B6472] uppercase">
                        <th className="py-2 pr-3">Jurisdiction</th>
                        <th className="py-2 pr-3">Continent</th>
                        <th className="py-2 pr-3">Research Status</th>
                        <th className="py-2">Publication</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEEAE2]">
                      {jurisdictions.map((j) => (
                        <tr key={j.id}>
                          <td className="py-2 pr-3 font-medium text-[#0F1B2D]">
                            {j.name} <span className="font-mono text-[#5B6472]">({j.iso2})</span>
                          </td>
                          <td className="py-2 pr-3 text-[#4A5568]">{j.continent}</td>
                          <td className="py-2 pr-3">
                            <select
                              value={j.research_status}
                              onChange={async (e) => {
                                try {
                                  await apiSend(
                                    `/api/admin/jurisdictions/${j.id}`,
                                    'PATCH',
                                    { research_status: e.target.value },
                                    adminToken
                                  );
                                  notify('ok', `Updated ${j.name} research status.`);
                                  loadTab('jurisdictions');
                                } catch (err: any) {
                                  notify('err', err.message);
                                }
                              }}
                              className="border border-[#D7D2C8] bg-white px-2 py-1 text-xs"
                            >
                              <option value="discovered">discovered</option>
                              <option value="research_only">research_only</option>
                              <option value="verified_info">verified_info</option>
                              <option value="verified_brokers">verified_brokers</option>
                              <option value="verified_comparison">verified_comparison</option>
                              <option value="commercial_permitted">commercial_permitted</option>
                              <option value="restricted">restricted</option>
                            </select>
                          </td>
                          <td className="py-2">
                            <select
                              value={j.publication_status}
                              onChange={async (e) => {
                                try {
                                  await apiSend(
                                    `/api/admin/jurisdictions/${j.id}`,
                                    'PATCH',
                                    { publication_status: e.target.value },
                                    adminToken
                                  );
                                  notify('ok', `Updated ${j.name} publication status.`);
                                  loadTab('jurisdictions');
                                } catch (err: any) {
                                  notify('err', err.message);
                                }
                              }}
                              className="border border-[#D7D2C8] bg-white px-2 py-1 text-xs"
                            >
                              <option value="draft">draft</option>
                              <option value="published">published</option>
                              <option value="archived">archived</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiSend('/api/admin/jurisdictions', 'POST', newJurisdiction, adminToken);
                    notify('ok', `Added jurisdiction ${newJurisdiction.name}.`);
                    setNewJurisdiction({
                      name: '',
                      official_name: '',
                      iso2: '',
                      iso3: '',
                      region: '',
                      continent: 'Europe',
                      local_currency: 'EUR',
                      research_status: 'discovered',
                      publication_status: 'draft',
                    });
                    loadTab('jurisdictions');
                  } catch (err: any) {
                    notify('err', err.message);
                  }
                }}
                className="bg-white border border-[#E6E2DA] p-6 space-y-3"
              >
                <h3 className="font-serif text-lg text-[#0F1B2D]">Add Jurisdiction</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Country Name (e.g. Portugal)"
                    value={newJurisdiction.name}
                    onChange={(e) => setNewJurisdiction({ ...newJurisdiction, name: e.target.value })}
                    className="border border-[#D7D2C8] px-3 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Official Name"
                    value={newJurisdiction.official_name}
                    onChange={(e) => setNewJurisdiction({ ...newJurisdiction, official_name: e.target.value })}
                    className="border border-[#D7D2C8] px-3 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Region (e.g. Southern Europe)"
                    value={newJurisdiction.region}
                    onChange={(e) => setNewJurisdiction({ ...newJurisdiction, region: e.target.value })}
                    className="border border-[#D7D2C8] px-3 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    required
                    maxLength={2}
                    placeholder="ISO2 (PT)"
                    value={newJurisdiction.iso2}
                    onChange={(e) => setNewJurisdiction({ ...newJurisdiction, iso2: e.target.value.toUpperCase() })}
                    className="border border-[#D7D2C8] px-3 py-1.5 text-sm font-mono"
                  />
                  <input
                    type="text"
                    required
                    maxLength={3}
                    placeholder="ISO3 (PRT)"
                    value={newJurisdiction.iso3}
                    onChange={(e) => setNewJurisdiction({ ...newJurisdiction, iso3: e.target.value.toUpperCase() })}
                    className="border border-[#D7D2C8] px-3 py-1.5 text-sm font-mono"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Currency (EUR)"
                    value={newJurisdiction.local_currency}
                    onChange={(e) => setNewJurisdiction({ ...newJurisdiction, local_currency: e.target.value.toUpperCase() })}
                    className="border border-[#D7D2C8] px-3 py-1.5 text-sm font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase tracking-wider hover:bg-[#1A4B84] cursor-pointer"
                >
                  Save Jurisdiction
                </button>
              </form>
            </div>
          )}

          {/* 4. EVIDENCE QUEUE */}
          {activeTab === 'evidence' && (
            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiSend(
                      '/api/admin/evidence',
                      'POST',
                      {
                        ...newEvidence,
                        broker_id: newEvidence.broker_id ? Number(newEvidence.broker_id) : null,
                        jurisdiction_id: newEvidence.jurisdiction_id ? Number(newEvidence.jurisdiction_id) : null,
                      },
                      adminToken
                    );
                    notify('ok', 'Primary evidence record logged.');
                    setNewEvidence({
                      entity_type: 'broker_licence',
                      broker_id: '',
                      jurisdiction_id: '',
                      source_url: 'https://',
                      source_organisation: '',
                      verified_fact: '',
                      verification_date: new Date().toISOString().slice(0, 10),
                      evidence_status: 'verified',
                    });
                    loadTab('evidence');
                  } catch (err: any) {
                    notify('err', err.message);
                  }
                }}
                className="bg-white border border-[#E6E2DA] p-6 space-y-3"
              >
                <h2 className="font-serif text-xl text-[#0F1B2D]">Record Primary Evidence</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    value={newEvidence.broker_id}
                    onChange={(e) => setNewEvidence({ ...newEvidence, broker_id: e.target.value })}
                    className="border border-[#D7D2C8] bg-white px-3 py-1.5 text-sm"
                  >
                    <option value="">Broker (optional)</option>
                    {brokers.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                  <select
                    value={newEvidence.jurisdiction_id}
                    onChange={(e) => setNewEvidence({ ...newEvidence, jurisdiction_id: e.target.value })}
                    className="border border-[#D7D2C8] bg-white px-3 py-1.5 text-sm"
                  >
                    <option value="">Jurisdiction (optional)</option>
                    {jurisdictions.map((j) => (
                      <option key={j.id} value={j.id}>{j.name}</option>
                    ))}
                  </select>
                  <input
                    type="date"
                    required
                    value={newEvidence.verification_date}
                    onChange={(e) => setNewEvidence({ ...newEvidence, verification_date: e.target.value })}
                    className="border border-[#D7D2C8] px-3 py-1.5 text-sm font-mono"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Source Organisation (e.g. Financial Conduct Authority)"
                    value={newEvidence.source_organisation}
                    onChange={(e) => setNewEvidence({ ...newEvidence, source_organisation: e.target.value })}
                    className="border border-[#D7D2C8] px-3 py-1.5 text-sm"
                  />
                  <input
                    type="url"
                    required
                    placeholder="https://register.fca.org.uk/..."
                    value={newEvidence.source_url}
                    onChange={(e) => setNewEvidence({ ...newEvidence, source_url: e.target.value })}
                    className="border border-[#D7D2C8] px-3 py-1.5 text-sm"
                  />
                </div>
                <textarea
                  required
                  minLength={5}
                  rows={2}
                  placeholder="Exact verified fact observed on authoritative source..."
                  value={newEvidence.verified_fact}
                  onChange={(e) => setNewEvidence({ ...newEvidence, verified_fact: e.target.value })}
                  className="w-full border border-[#D7D2C8] px-3 py-1.5 text-sm"
                />
                <button
                  type="submit"
                  className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase tracking-wider hover:bg-[#1A4B84] cursor-pointer"
                >
                  Save Evidence Record
                </button>
              </form>

              <div className="bg-white border border-[#E6E2DA] p-6">
                <h3 className="font-serif text-lg text-[#0F1B2D] mb-4">Evidence Provenance Log ({evidence.length})</h3>
                <div className="divide-y divide-[#EEEAE2]">
                  {evidence.map((ev) => (
                    <div key={ev.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
                      <div className="space-y-1">
                        <p className="font-mono text-[#5B6472]">
                          {ev.source_organisation} · {ev.verification_date}
                          {ev.broker_name ? ` · ${ev.broker_name}` : ''}
                          {ev.jurisdiction_name ? ` · ${ev.jurisdiction_name}` : ''}
                        </p>
                        <p className="text-sm text-[#0F1B2D]">{ev.verified_fact}</p>
                        <a
                          href={ev.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#1A4B84] underline break-all"
                        >
                          {ev.source_url}
                        </a>
                      </div>
                      <select
                        value={ev.evidence_status}
                        onChange={async (e) => {
                          try {
                            await apiSend(
                              `/api/admin/evidence/${ev.id}`,
                              'PATCH',
                              { evidence_status: e.target.value },
                              adminToken
                            );
                            notify('ok', 'Evidence status updated.');
                            loadTab('evidence');
                          } catch (err: any) {
                            notify('err', err.message);
                          }
                        }}
                        className="border border-[#D7D2C8] bg-white px-2 py-1 text-xs shrink-0"
                      >
                        <option value="verified">verified</option>
                        <option value="unverified">unverified</option>
                        <option value="conflicting">conflicting</option>
                        <option value="expired">expired</option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 5. COMMERCIAL & 8-LEVEL ACTIVATION MATRIX */}
          {activeTab === 'commercial' && activation && affiliates && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E6E2DA] p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#EEEAE2]">
                  <div>
                    <h2 className="font-serif text-xl text-[#0F1B2D]">
                      8-Level Commercial Activation Controls
                    </h2>
                    <p className="text-xs text-[#5B6472]">
                      Server-enforced gating: every required level AND all 9 compliance gates must pass before any referral redirect activates.
                    </p>
                  </div>
                </div>

                {/* Global + Category Controls */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-5 border-b border-[#EEEAE2]">
                  {activation.controls.map((c: any) => (
                    <div key={c.id} className="border border-[#E6E2DA] p-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-mono uppercase text-[#5B6472]">
                          Level: {c.scope_type} · {c.scope_key}
                        </p>
                        <p className="text-sm font-medium text-[#0F1B2D]">{c.label}</p>
                        <p className="text-xs text-[#5B6472] mt-0.5">{c.reason || 'Default disabled'}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleActivation(c.scope_type, c.scope_key, c.is_enabled !== 1)}
                        className={`px-3 py-1.5 text-xs font-mono uppercase cursor-pointer border ${
                          c.is_enabled === 1
                            ? 'bg-[#146C43] text-white border-[#146C43]'
                            : 'bg-white text-[#B42318] border-[#D7D2C8] hover:border-[#0F1B2D]'
                        }`}
                      >
                        {c.is_enabled === 1 ? 'ENABLED' : 'DISABLED'}
                      </button>
                    </div>
                  ))}
                </div>

                {/* Scoped toggles: Brokers, Jurisdictions, Products */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-5">
                  <div>
                    <p className="text-xs font-mono uppercase text-[#5B6472] mb-2">Broker Level</p>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {activation.brokers.map((b: any) => (
                        <div key={b.id} className="flex items-center justify-between text-xs border-b border-[#EEEAE2] py-1.5">
                          <span className="text-[#0F1B2D] truncate pr-2">{b.name}</span>
                          <button
                            type="button"
                            onClick={() => handleToggleActivation('broker', b.id, b.commercial_enabled !== 1)}
                            className={`font-mono px-2 py-0.5 cursor-pointer ${
                              b.commercial_enabled === 1 ? 'text-[#146C43] font-semibold' : 'text-[#5B6472]'
                            }`}
                          >
                            {b.commercial_enabled === 1 ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-mono uppercase text-[#5B6472] mb-2">Jurisdiction Level</p>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {activation.jurisdictions.map((j: any) => (
                        <div key={j.id} className="flex items-center justify-between text-xs border-b border-[#EEEAE2] py-1.5">
                          <span className="text-[#0F1B2D] truncate pr-2">{j.name} ({j.iso2})</span>
                          <button
                            type="button"
                            onClick={() => handleToggleActivation('jurisdiction', j.id, j.commercial_enabled !== 1)}
                            className={`font-mono px-2 py-0.5 cursor-pointer ${
                              j.commercial_enabled === 1 ? 'text-[#146C43] font-semibold' : 'text-[#5B6472]'
                            }`}
                          >
                            {j.commercial_enabled === 1 ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-mono uppercase text-[#5B6472] mb-2">Product Level</p>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {activation.products.map((p: any) => (
                        <div key={p.id} className="flex items-center justify-between text-xs border-b border-[#EEEAE2] py-1.5">
                          <span className="text-[#0F1B2D] truncate pr-2">{p.name}</span>
                          <button
                            type="button"
                            onClick={() => handleToggleActivation('product', p.id, p.commercial_enabled !== 1)}
                            className={`font-mono px-2 py-0.5 cursor-pointer ${
                              p.commercial_enabled === 1 ? 'text-[#146C43] font-semibold' : 'text-[#5B6472]'
                            }`}
                          >
                            {p.commercial_enabled === 1 ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Affiliate Programmes */}
              <div className="bg-white border border-[#E6E2DA] p-6">
                <h3 className="font-serif text-lg text-[#0F1B2D] mb-4">
                  Affiliate Programmes ({affiliates.programmes.length})
                </h3>
                <div className="space-y-4">
                  {affiliates.programmes.map((p: any) => (
                    <div key={p.id} className="border border-[#E6E2DA] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div>
                        <p className="font-medium text-sm text-[#0F1B2D]">{p.programme_name}</p>
                        <p className="text-xs text-[#5B6472] font-mono">
                          {p.broker_name} · {p.legal_name || 'Group level'} · Model: {p.commission_model}
                        </p>
                        <p className="text-xs text-[#4A5568] mt-1">{p.promotional_restrictions}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <select
                          value={p.agreement_status}
                          onChange={async (e) => {
                            try {
                              await apiSend(`/api/admin/affiliates/${p.id}`, 'PATCH', { agreement_status: e.target.value }, adminToken);
                              notify('ok', 'Updated affiliate agreement status.');
                              loadTab('commercial');
                            } catch (err: any) {
                              notify('err', err.message);
                            }
                          }}
                          className="border border-[#D7D2C8] bg-white px-2 py-1"
                        >
                          <option value="research_only">Agreement: research_only</option>
                          <option value="pending">Agreement: pending</option>
                          <option value="active">Agreement: active</option>
                          <option value="suspended">Agreement: suspended</option>
                          <option value="expired">Agreement: expired</option>
                        </select>
                        <select
                          value={p.compliance_status}
                          onChange={async (e) => {
                            try {
                              await apiSend(`/api/admin/affiliates/${p.id}`, 'PATCH', { compliance_status: e.target.value }, adminToken);
                              notify('ok', 'Updated compliance approval.');
                              loadTab('commercial');
                            } catch (err: any) {
                              notify('err', err.message);
                            }
                          }}
                          className="border border-[#D7D2C8] bg-white px-2 py-1"
                        >
                          <option value="unreviewed">Compliance: unreviewed</option>
                          <option value="pending">Compliance: pending</option>
                          <option value="approved">Compliance: approved</option>
                          <option value="rejected">Compliance: rejected</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleToggleActivation('campaign', p.id, p.campaign_enabled !== 1)}
                          className={`px-2.5 py-1 font-mono border cursor-pointer ${
                            p.campaign_enabled === 1 ? 'border-[#146C43] text-[#146C43]' : 'border-[#D7D2C8] text-[#5B6472]'
                          }`}
                        >
                          Campaign: {p.campaign_enabled === 1 ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Referral Links + 9-Gate Audit Inspector */}
              <div className="bg-white border border-[#E6E2DA] p-6">
                <h3 className="font-serif text-lg text-[#0F1B2D] mb-4">
                  Referral Links & Server-Side 9-Gate Evaluation ({affiliates.links.length})
                </h3>
                <div className="space-y-5">
                  {affiliates.links.map((link: any) => {
                    const evalResult: GateEvaluation = link.gateEvaluation;
                    return (
                      <div key={link.id} className="border border-[#E6E2DA] p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="font-mono text-xs text-[#1A4B84]">/api/referrals/go/{link.referral_code}</p>
                            <p className="font-medium text-sm text-[#0F1B2D]">
                              {link.broker_name} · {link.legal_name} · {link.jurisdiction_name} ({link.iso2}) · {link.product_name}
                            </p>
                            <p className="text-xs text-[#5B6472] mt-0.5">
                              Category: {link.customer_category} · Logged clicks: <span className="tabular-nums">{link.click_count}</span>
                            </p>
                          </div>
                          <div className="flex items-center gap-2 text-xs">
                            <span className={`font-mono font-semibold ${evalResult.allowed ? 'text-[#146C43]' : 'text-[#B42318]'}`}>
                              {evalResult.allowed ? 'GATE OPEN (302 LIVE)' : 'BLOCKED (403)'}
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await apiSend(
                                    `/api/admin/referral-links/${link.id}`,
                                    'PATCH',
                                    { link_enabled: link.link_enabled !== 1 },
                                    adminToken
                                  );
                                  loadTab('commercial');
                                } catch (err: any) {
                                  notify('err', err.message);
                                }
                              }}
                              className="border border-[#D7D2C8] px-2 py-1 font-mono cursor-pointer"
                            >
                              Link: {link.link_enabled === 1 ? 'ON' : 'OFF'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await apiSend(
                                    `/api/admin/referral-links/${link.id}`,
                                    'PATCH',
                                    { compliance_approved: link.compliance_approved !== 1 },
                                    adminToken
                                  );
                                  loadTab('commercial');
                                } catch (err: any) {
                                  notify('err', err.message);
                                }
                              }}
                              className="border border-[#D7D2C8] px-2 py-1 font-mono cursor-pointer"
                            >
                              Compliance: {link.compliance_approved === 1 ? 'YES' : 'NO'}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-[#EEEAE2]">
                          {evalResult.gates.map((g) => (
                            <div key={g.gate} className="text-[11px] flex items-start gap-1.5">
                              {g.passed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#146C43] shrink-0 mt-0.5" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5 text-[#B42318] shrink-0 mt-0.5" />
                              )}
                              <div>
                                <p className="font-mono text-[#0F1B2D]">{g.gate}</p>
                                <p className="text-[#5B6472]">{g.detail}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 6. COMMERCIAL REPORTS */}
          {activeTab === 'reports' && reports && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E6E2DA] p-6">
                <h2 className="font-serif text-xl text-[#0F1B2D] mb-4">Privacy-Conscious Referral Click Summary</h2>
                {reports.clickBreakdown.length === 0 ? (
                  <p className="text-sm text-[#5B6472]">No managed partner referral clicks recorded yet.</p>
                ) : (
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E6E2DA] font-mono text-[#5B6472] uppercase">
                        <th className="py-2 pr-3">Broker</th>
                        <th className="py-2 pr-3">Jurisdiction</th>
                        <th className="py-2 pr-3">Product</th>
                        <th className="py-2 text-right">Clicks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEEAE2]">
                      {reports.clickBreakdown.map((r, i) => (
                        <tr key={i}>
                          <td className="py-2 pr-3 font-medium text-[#0F1B2D]">{r.broker_name}</td>
                          <td className="py-2 pr-3">{r.jurisdiction_name}</td>
                          <td className="py-2 pr-3">{r.product_name}</td>
                          <td className="py-2 text-right font-mono tabular-nums">{r.clicks}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiSend(
                      '/api/admin/commercial-reports',
                      'POST',
                      { ...newReport, broker_id: Number(newReport.broker_id) },
                      adminToken
                    );
                    notify('ok', 'Partner statement recorded.');
                    loadTab('reports');
                  } catch (err: any) {
                    notify('err', err.message);
                  }
                }}
                className="bg-white border border-[#E6E2DA] p-6 space-y-3"
              >
                <h3 className="font-serif text-lg text-[#0F1B2D]">Record Monthly Partner Statement</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    required
                    value={newReport.broker_id}
                    onChange={(e) => setNewReport({ ...newReport, broker_id: e.target.value })}
                    className="border border-[#D7D2C8] bg-white px-3 py-1.5 text-sm"
                  >
                    <option value="">Select Broker...</option>
                    {brokers.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                  <input
                    type="month"
                    required
                    value={newReport.period_month}
                    onChange={(e) => setNewReport({ ...newReport, period_month: e.target.value })}
                    className="border border-[#D7D2C8] px-3 py-1.5 text-sm font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="Commission Amount"
                    value={newReport.commission_amount}
                    onChange={(e) => setNewReport({ ...newReport, commission_amount: Number(e.target.value) })}
                    className="border border-[#D7D2C8] px-3 py-1.5 text-sm font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase cursor-pointer"
                >
                  Log Statement
                </button>
              </form>
            </div>
          )}

          {/* 7. EDUCATION CMS */}
          {activeTab === 'education' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E6E2DA] p-6">
                <h2 className="font-serif text-xl text-[#0F1B2D] mb-4">Education Articles ({articles.length})</h2>
                <div className="divide-y divide-[#EEEAE2]">
                  {articles.map((a) => (
                    <div key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-[#0F1B2D]">{a.title}</p>
                        <p className="text-xs font-mono text-[#5B6472]">
                          {a.category} · {a.content_type} · /{a.slug}
                        </p>
                      </div>
                      <select
                        value={a.publication_status}
                        onChange={async (e) => {
                          try {
                            await apiSend(
                              `/api/admin/education/${a.id}`,
                              'PATCH',
                              { publication_status: e.target.value },
                              adminToken
                            );
                            notify('ok', `Updated article status to ${e.target.value}.`);
                            loadTab('education');
                          } catch (err: any) {
                            notify('err', err.message);
                          }
                        }}
                        className="border border-[#D7D2C8] bg-white px-2 py-1 text-xs"
                      >
                        <option value="draft">draft</option>
                        <option value="published">published</option>
                        <option value="archived">archived</option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiSend('/api/admin/education', 'POST', newArticle, adminToken);
                    notify('ok', 'Educational article created.');
                    setNewArticle({
                      title: '',
                      category: 'Regulation & Safety',
                      content_type: 'guide',
                      summary: '',
                      body_markdown: '',
                      reading_time_minutes: 5,
                      publication_status: 'draft',
                    });
                    loadTab('education');
                  } catch (err: any) {
                    notify('err', err.message);
                  }
                }}
                className="bg-white border border-[#E6E2DA] p-6 space-y-3"
              >
                <h3 className="font-serif text-lg text-[#0F1B2D]">Publish New Educational Guide</h3>
                <input
                  type="text"
                  required
                  minLength={5}
                  placeholder="Article Title"
                  value={newArticle.title}
                  onChange={(e) => setNewArticle({ ...newArticle, title: e.target.value })}
                  className="w-full border border-[#D7D2C8] px-3 py-1.5 text-sm"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Category"
                    value={newArticle.category}
                    onChange={(e) => setNewArticle({ ...newArticle, category: e.target.value })}
                    className="border border-[#D7D2C8] px-3 py-1.5 text-sm"
                  />
                  <select
                    value={newArticle.content_type}
                    onChange={(e) => setNewArticle({ ...newArticle, content_type: e.target.value })}
                    className="border border-[#D7D2C8] bg-white px-3 py-1.5 text-sm"
                  >
                    <option value="guide">guide</option>
                    <option value="article">article</option>
                    <option value="tutorial">tutorial</option>
                    <option value="protection">protection</option>
                  </select>
                  <select
                    value={newArticle.publication_status}
                    onChange={(e) => setNewArticle({ ...newArticle, publication_status: e.target.value })}
                    className="border border-[#D7D2C8] bg-white px-3 py-1.5 text-sm"
                  >
                    <option value="draft">draft</option>
                    <option value="published">published</option>
                  </select>
                </div>
                <input
                  type="text"
                  required
                  minLength={10}
                  placeholder="Executive Summary"
                  value={newArticle.summary}
                  onChange={(e) => setNewArticle({ ...newArticle, summary: e.target.value })}
                  className="w-full border border-[#D7D2C8] px-3 py-1.5 text-sm"
                />
                <textarea
                  required
                  minLength={20}
                  rows={5}
                  placeholder="Structured article body (use ## headings and - bullet points)..."
                  value={newArticle.body_markdown}
                  onChange={(e) => setNewArticle({ ...newArticle, body_markdown: e.target.value })}
                  className="w-full border border-[#D7D2C8] px-3 py-1.5 text-sm font-mono"
                />
                <button
                  type="submit"
                  className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase cursor-pointer"
                >
                  Save Article
                </button>
              </form>
            </div>
          )}

          {/* 8. IMPORT, EXPORT & BACKUPS */}
          {activeTab === 'data' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E6E2DA] p-6">
                <h2 className="font-serif text-xl text-[#0F1B2D] mb-2">Structured Database Export</h2>
                <p className="text-xs text-[#5B6472] mb-4">
                  Download audited relational datasets in JSON or CSV format for migration, archival, or external review.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {['brokers', 'jurisdictions', 'regulators', 'legal_entities', 'evidence'].map((res) => (
                    <div key={res} className="border border-[#E6E2DA] p-3 flex items-center justify-between">
                      <span className="font-mono text-xs text-[#0F1B2D] uppercase">{res}</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleDownloadExport(res, 'json')}
                          className="text-xs text-[#1A4B84] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3 h-3" /> JSON
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadExport(res, 'csv')}
                          className="text-xs text-[#1A4B84] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3 h-3" /> CSV
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  Jurisdiction Batch Import (Dry-Run & Duplicate Detection)
                </h3>
                <textarea
                  rows={8}
                  value={importJson}
                  onChange={(e) => setImportJson(e.target.value)}
                  className="w-full border border-[#D7D2C8] p-3 text-xs font-mono"
                />
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const records = JSON.parse(importJson);
                        const res = await apiSend('/api/admin/import/jurisdictions', 'POST', { dryRun: true, records }, adminToken);
                        setImportPreview(res);
                        notify('ok', 'Dry-run preview completed.');
                      } catch (err: any) {
                        notify('err', err.message || 'Invalid JSON payload.');
                      }
                    }}
                    className="border border-[#0F1B2D] text-[#0F1B2D] px-4 py-2 text-xs font-mono uppercase inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" /> Preview Dry Run
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const records = JSON.parse(importJson);
                        const res = await apiSend<{ inserted: number; skippedDuplicates: number }>(
                          '/api/admin/import/jurisdictions',
                          'POST',
                          { dryRun: false, records },
                          adminToken
                        );
                        setImportPreview(null);
                        notify('ok', `Imported ${res.inserted} new jurisdiction(s), skipped ${res.skippedDuplicates} duplicate(s).`);
                      } catch (err: any) {
                        notify('err', err.message || 'Import failed.');
                      }
                    }}
                    className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase cursor-pointer"
                  >
                    Execute Import
                  </button>
                </div>

                {importPreview && (
                  <div className="border border-[#E6E2DA] bg-[#F9F8F6] p-4 text-xs font-mono space-y-1">
                    <p className="font-semibold text-[#0F1B2D]">
                      Dry Run Result — Insertable: {importPreview.insertable}
                    </p>
                    {importPreview.preview.map((row: any, idx: number) => (
                      <p key={idx} className={row.status === 'ready_to_insert' ? 'text-[#146C43]' : 'text-[#9A5B13]'}>
                        {row.name} ({row.iso2}) → {row.status}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {adminUser.role === 'super_admin' && (
                <div className="bg-white border border-[#E6E2DA] p-6 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-serif text-lg text-[#0F1B2D]">SQLite Snapshot Backup</h3>
                    <p className="text-xs text-[#5B6472]">
                      Creates a safe, consistent point-in-time SQLite backup file in the server backups directory.
                    </p>
                    {backupResult && (
                      <p className="mt-2 text-xs font-mono text-[#146C43]">
                        Created: {backupResult.filename} ({backupResult.sizeBytes} bytes)
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await apiSend('/api/admin/backup', 'POST', {}, adminToken);
                        setBackupResult(res);
                        notify('ok', 'Database snapshot backup created.');
                      } catch (err: any) {
                        notify('err', err.message);
                      }
                    }}
                    className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase cursor-pointer"
                  >
                    Create Backup Snapshot
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 9. USERS, AUDIT & CONTACTS */}
          {activeTab === 'governance' && (
            <div className="space-y-6">
              {adminUser.role === 'super_admin' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-white border border-[#E6E2DA] p-6">
                    <h2 className="font-serif text-xl text-[#0F1B2D] mb-4">Administrators ({users.length})</h2>
                    <div className="divide-y divide-[#EEEAE2] text-xs">
                      {users.map((u) => (
                        <div key={u.id} className="py-2.5 flex justify-between gap-2">
                          <div>
                            <p className="font-medium text-[#0F1B2D]">{u.display_name}</p>
                            <p className="text-[#5B6472]">{u.email}</p>
                          </div>
                          <span className="font-mono uppercase text-[#1A4B84]">{u.role}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        await apiSend('/api/admin/users', 'POST', newAdminUser, adminToken);
                        notify('ok', `Created ${newAdminUser.role} user ${newAdminUser.email}.`);
                        setNewAdminUser({ email: '', displayName: '', role: 'researcher', password: '' });
                        loadTab('governance');
                      } catch (err: any) {
                        notify('err', err.message);
                      }
                    }}
                    className="bg-white border border-[#E6E2DA] p-6 space-y-3"
                  >
                    <h3 className="font-serif text-lg text-[#0F1B2D]">Provision Role-Based User</h3>
                    <input
                      type="text"
                      required
                      placeholder="Full Name"
                      value={newAdminUser.displayName}
                      onChange={(e) => setNewAdminUser({ ...newAdminUser, displayName: e.target.value })}
                      className="w-full border border-[#D7D2C8] px-3 py-1.5 text-sm"
                    />
                    <input
                      type="email"
                      required
                      placeholder="Email Address"
                      value={newAdminUser.email}
                      onChange={(e) => setNewAdminUser({ ...newAdminUser, email: e.target.value })}
                      className="w-full border border-[#D7D2C8] px-3 py-1.5 text-sm"
                    />
                    <select
                      value={newAdminUser.role}
                      onChange={(e) => setNewAdminUser({ ...newAdminUser, role: e.target.value })}
                      className="w-full border border-[#D7D2C8] bg-white px-3 py-1.5 text-sm"
                    >
                      <option value="researcher">Researcher</option>
                      <option value="editor">Editor</option>
                      <option value="compliance">Compliance Reviewer</option>
                      <option value="commercial">Commercial Manager</option>
                      <option value="super_admin">Super Admin</option>
                    </select>
                    <input
                      type="password"
                      required
                      minLength={10}
                      placeholder="Initial Password (min 10 chars)"
                      value={newAdminUser.password}
                      onChange={(e) => setNewAdminUser({ ...newAdminUser, password: e.target.value })}
                      className="w-full border border-[#D7D2C8] px-3 py-1.5 text-sm"
                    />
                    <button
                      type="submit"
                      className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase cursor-pointer"
                    >
                      Create User
                    </button>
                  </form>
                </div>
              )}

              <div className="bg-white border border-[#E6E2DA] p-6">
                <h3 className="font-serif text-lg text-[#0F1B2D] mb-4">Contact Submissions ({contacts.length})</h3>
                {contacts.length === 0 ? (
                  <p className="text-xs text-[#5B6472]">No public contact enquiries submitted yet.</p>
                ) : (
                  <div className="divide-y divide-[#EEEAE2] text-xs">
                    {contacts.map((c) => (
                      <div key={c.id} className="py-3 space-y-1">
                        <p className="font-medium text-[#0F1B2D]">
                          {c.subject} — {c.name} ({c.email}) {c.country_code ? `[${c.country_code}]` : ''}
                        </p>
                        <p className="text-[#4A5568]">{c.message}</p>
                        <p className="font-mono text-[11px] text-[#5B6472]">{c.created_at}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {auditLogs.length > 0 && (
                <div className="bg-white border border-[#E6E2DA] p-6">
                  <h3 className="font-serif text-lg text-[#0F1B2D] mb-4">Immutable Audit Log</h3>
                  <div className="overflow-x-auto max-h-80 overflow-y-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E6E2DA] font-mono text-[#5B6472] uppercase">
                          <th className="py-2 pr-3">Time</th>
                          <th className="py-2 pr-3">Actor</th>
                          <th className="py-2 pr-3">Action</th>
                          <th className="py-2">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EEEAE2]">
                        {auditLogs.map((l) => (
                          <tr key={l.id}>
                            <td className="py-2 pr-3 font-mono text-[#5B6472] whitespace-nowrap">{l.created_at}</td>
                            <td className="py-2 pr-3">{l.actor_email}</td>
                            <td className="py-2 pr-3 font-mono text-[#1A4B84]">{l.action}</td>
                            <td className="py-2 font-mono text-[11px] text-[#4A5568] break-all">{l.details_json}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'partnerships' && (
            <PartnershipManagementPanel
              adminToken={adminToken}
              adminRole={adminUser.role}
              onNotify={(type, text) => setBanner({ type, text })}
            />
          )}
        </section>
      </div>
    </div>
  );
}
