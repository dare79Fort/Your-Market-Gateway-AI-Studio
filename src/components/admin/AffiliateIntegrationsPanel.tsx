import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  KeyRound,
  Plug,
  Radio,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
  Webhook,
} from 'lucide-react';
import { apiGet, apiSend, asArray } from '../../lib/api';
import type {
  AffiliateSyncRunRecord,
  AffiliateWebhookEventRecord,
  BrokerApiDiscoveryRecord,
  CellxpertBrokerOverviewItem,
  ExternalApiScope,
  ExternalApiTokenSummary,
  ProviderConnectionRecord,
} from '../../../shared/integrations/types';
import { CellxpertPostbacksTab } from './CellxpertPostbacksTab';

interface Props {
  adminToken: string;
  adminRole: string;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

type SubTab = 'providers' | 'cellxpert' | 'discovery' | 'assistant' | 'imports';

const AVAILABILITY_STYLES: Record<string, string> = {
  confirmed: 'bg-[#ECFDF3] text-[#146C43] border-[#A7F3D0]',
  potentially_available: 'bg-[#EFF6FF] text-[#1A4B84] border-[#BFDBFE]',
  awaiting_broker_confirmation: 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE68A]',
  not_publicly_documented: 'bg-[#F3F4F6] text-[#4B5563] border-[#E5E7EB]',
  confirmed_unavailable: 'bg-[#FEF2F2] text-[#B42318] border-[#FECACA]',
};

const CONNECTION_STYLES: Record<string, string> = {
  connected: 'bg-[#ECFDF3] text-[#146C43] border-[#A7F3D0]',
  awaiting_confirmation: 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE68A]',
  not_configured: 'bg-[#F3F4F6] text-[#4B5563] border-[#E5E7EB]',
  error: 'bg-[#FEF2F2] text-[#B42318] border-[#FECACA]',
  disabled: 'bg-[#F3F4F6] text-[#6B7280] border-[#D1D5DB]',
};

const SAMPLE_CSV = `broker_slug,metric_date,reporting_currency,clicks,registrations,qualified_conversions,ftd_count,cpa_commission,pending_commission,approved_commission,paid_commission,external_record_id,notes
ic-markets,2026-04-01,USD,45,6,2,2,500,0,500,0,icm-2026-04-01-stmt,Monthly portal CSV export`;

const SAMPLE_EMAIL_JSON = JSON.stringify(
  {
    sourceSubject: 'Monthly Partner Commission Statement — April 2026',
    sourceDate: '2026-04-10',
    records: [
      {
        broker_slug: 'blueberry-markets',
        metric_date: '2026-04-10',
        reporting_currency: 'AUD',
        clicks: 28,
        registrations: 4,
        ftd_count: 1,
        cpa_commission: 400,
        approved_commission: 400,
        external_record_id: 'bb-email-2026-04-10',
      },
    ],
    payouts: [
      {
        broker_slug: 'blueberry-markets',
        payout_date: '2026-04-10',
        reporting_currency: 'AUD',
        amount: 400,
        status: 'paid',
        payment_method: 'Bank transfer',
        reference_code: 'BB-PAY-202604',
      },
    ],
  },
  null,
  2
);

function parseJsonStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function AffiliateIntegrationsPanel({ adminToken, adminRole, onNotify }: Props) {
  const [subTab, setSubTab] = useState<SubTab>('providers');
  const [loading, setLoading] = useState(false);
  const [providers, setProviders] = useState<ProviderConnectionRecord[]>([]);
  const [discovery, setDiscovery] = useState<BrokerApiDiscoveryRecord[]>([]);
  const [syncRuns, setSyncRuns] = useState<AffiliateSyncRunRecord[]>([]);
  const [webhookEvents, setWebhookEvents] = useState<AffiliateWebhookEventRecord[]>([]);
  const [tokens, setTokens] = useState<ExternalApiTokenSummary[]>([]);
  const [cellxpertBrokers, setCellxpertBrokers] = useState<CellxpertBrokerOverviewItem[]>([]);
  const [availableBrokers, setAvailableBrokers] = useState<Array<{ slug: string; name: string }>>([]);

  // Provider editing / actions
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [editingProvider, setEditingProvider] = useState<string | null>(null);
  const [providerForm, setProviderForm] = useState({
    base_url: '',
    schedule_interval_minutes: 360,
    outstanding_requirements: '',
  });

  // Broker API discovery filter & inline edit
  const [discoverySearch, setDiscoverySearch] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('all');
  const [editingDiscoverySlug, setEditingDiscoverySlug] = useState<string | null>(null);
  const [discoveryForm, setDiscoveryForm] = useState({
    api_availability: 'awaiting_broker_confirmation',
    connection_status: 'not_configured',
    api_docs_url: '',
    supporting_evidence: '',
    outstanding_enquiries: '',
  });

  // External Assistant API token form
  const [tokenName, setTokenName] = useState('ChatGPT Partnership Assistant');
  const [tokenScopes, setTokenScopes] = useState<ExternalApiScope[]>([
    'partnerships:read',
    'partnerships:write',
    'partnerships:draft_links',
  ]);
  const [tokenExpiryDays, setTokenExpiryDays] = useState<string>('90');
  const [createdPlaintextToken, setCreatedPlaintextToken] = useState<string | null>(null);

  // CSV & Email imports
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [csvDefaultBroker, setCsvDefaultBroker] = useState('');
  const [emailJsonText, setEmailJsonText] = useState(SAMPLE_EMAIL_JSON);
  const [importSummary, setImportSummary] = useState<string | null>(null);

  const canManage = ['super_admin', 'commercial'].includes(adminRole);
  const canEditDiscovery = ['super_admin', 'commercial', 'researcher'].includes(adminRole);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiGet<{
        providers?: ProviderConnectionRecord[];
        brokerApiDiscovery?: BrokerApiDiscoveryRecord[];
        syncRuns?: AffiliateSyncRunRecord[];
        webhookEvents?: AffiliateWebhookEventRecord[];
        externalTokens?: ExternalApiTokenSummary[];
        cellxpertBrokers?: CellxpertBrokerOverviewItem[];
        availableBrokers?: Array<{ slug: string; name: string }>;
      }>('/api/admin/integrations/overview', adminToken);
      setProviders(asArray(data?.providers));
      setDiscovery(asArray(data?.brokerApiDiscovery));
      setSyncRuns(asArray(data?.syncRuns));
      setWebhookEvents(asArray(data?.webhookEvents));
      setTokens(asArray(data?.externalTokens));
      setCellxpertBrokers(asArray(data?.cellxpertBrokers));
      setAvailableBrokers(asArray(data?.availableBrokers));
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to load Affiliate Integrations data.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onNotify]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify('ok', `${label} copied to clipboard.`);
    } catch {
      onNotify('err', `Could not copy ${label} automatically; please copy it manually.`);
    }
  };

  const handleTestProvider = async (providerKey: string) => {
    setBusyKey(`test:${providerKey}`);
    try {
      const res = await apiSend<{ ok?: boolean; message?: string; mode?: string }>(
        `/api/admin/integrations/providers/${providerKey}/test`,
        'POST',
        {},
        adminToken
      );
      onNotify(res.ok ? 'ok' : 'err', `${providerKey}: ${res.message || 'Connection test finished.'}`);
      await loadOverview();
    } catch (err: any) {
      onNotify('err', err?.message || `Connection test failed for ${providerKey}.`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSyncProvider = async (providerKey: string) => {
    setBusyKey(`sync:${providerKey}`);
    try {
      const res = await apiSend<{
        ok?: boolean;
        recordsFetched?: number;
        recordsUpserted?: number;
        duplicatesSkipped?: number;
        error?: string;
        summaryNote?: string;
      }>(`/api/admin/integrations/providers/${providerKey}/sync`, 'POST', {}, adminToken);
      onNotify(
        'ok',
        `${providerKey}: ${res.summaryNote || `Fetched ${res.recordsFetched ?? 0}, upserted ${res.recordsUpserted ?? 0}, skipped ${res.duplicatesSkipped ?? 0} duplicates.`}`
      );
      await loadOverview();
    } catch (err: any) {
      onNotify('err', err?.message || `Sync failed for ${providerKey}.`);
      await loadOverview();
    } finally {
      setBusyKey(null);
    }
  };

  const handleSyncAllEnabled = async () => {
    setBusyKey('sync-all');
    try {
      const res = await apiSend<{
        checked: number;
        executed: number;
        succeeded: number;
        failed: number;
        skipped: number;
      }>('/api/admin/integrations/sync-all', 'POST', { forceAllEnabled: true }, adminToken);
      onNotify(
        res.failed > 0 ? 'err' : 'ok',
        `Synchronisation cycle complete: ${res.executed} executed (${res.succeeded} succeeded, ${res.failed} failed, ${res.skipped} skipped).`
      );
      await loadOverview();
    } catch (err: any) {
      onNotify('err', err?.message || 'Batch synchronisation failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleProviderField = async (
    providerKey: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusyKey(`patch:${providerKey}`);
    try {
      await apiSend(`/api/admin/integrations/providers/${providerKey}`, 'PATCH', payload, adminToken);
      onNotify('ok', successMsg);
      await loadOverview();
    } catch (err: any) {
      onNotify('err', err?.message || 'Unable to update provider setting.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tokenScopes.length === 0) {
      onNotify('err', 'Select at least one API scope.');
      return;
    }
    setBusyKey('create-token');
    try {
      const daysNum = tokenExpiryDays.trim() ? Number(tokenExpiryDays) : null;
      const res = await apiSend<{ token: string; name: string }>(
        '/api/admin/integrations/assistant-tokens',
        'POST',
        { name: tokenName, scopes: tokenScopes, expires_in_days: daysNum },
        adminToken
      );
      setCreatedPlaintextToken(res.token);
      onNotify('ok', `API key created for "${res.name}". Copy it now — it will not be shown again.`);
      await loadOverview();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to create external API token.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRevokeToken = async (id: number, name: string) => {
    setBusyKey(`revoke:${id}`);
    try {
      await apiSend(`/api/admin/integrations/assistant-tokens/${id}`, 'DELETE', undefined, adminToken);
      onNotify('ok', `Revoked API key "${name}".`);
      await loadOverview();
    } catch (err: any) {
      onNotify('err', err?.message || 'Failed to revoke API key.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('import-csv');
    setImportSummary(null);
    try {
      const res = await apiSend<{
        recordsFetched: number;
        recordsUpserted: number;
        duplicatesSkipped: number;
        unmatchedBrokers?: string[];
        parseErrors?: string[];
      }>(
        '/api/admin/integrations/import/csv',
        'POST',
        { csvText, defaultBrokerSlug: csvDefaultBroker || undefined },
        adminToken
      );
      const summary = `CSV imported: ${res.recordsFetched} parsed, ${res.recordsUpserted} stored, ${res.duplicatesSkipped} duplicates skipped.${
        res.unmatchedBrokers?.length ? ` Unmatched brokers: ${res.unmatchedBrokers.join(', ')}.` : ''
      }`;
      setImportSummary(summary);
      onNotify('ok', summary);
      await loadOverview();
    } catch (err: any) {
      onNotify('err', err?.message || 'CSV import failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleEmailImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('import-email');
    setImportSummary(null);
    try {
      const parsed = JSON.parse(emailJsonText);
      const res = await apiSend<{
        recordsFetched: number;
        recordsUpserted: number;
        duplicatesSkipped: number;
        unmatchedBrokers?: string[];
      }>('/api/admin/integrations/import/email', 'POST', parsed, adminToken);
      const summary = `Email report imported: ${res.recordsFetched} records/payouts parsed, ${res.recordsUpserted} stored, ${res.duplicatesSkipped} duplicates skipped.`;
      setImportSummary(summary);
      onNotify('ok', summary);
      await loadOverview();
    } catch (err: any) {
      onNotify('err', err?.message || 'Structured email report import failed (verify JSON format).');
    } finally {
      setBusyKey(null);
    }
  };

  const filteredDiscovery = discovery.filter((row) => {
    if (availabilityFilter !== 'all' && row.api_availability !== availabilityFilter) return false;
    if (!discoverySearch.trim()) return true;
    const q = discoverySearch.toLowerCase();
    return (
      row.broker_name.toLowerCase().includes(q) ||
      row.broker_slug.toLowerCase().includes(q) ||
      row.affiliate_tech_provider.toLowerCase().includes(q)
    );
  });

  const openApiUrl = `${window.location.origin}/api/external/v1/openapi.json`;
  const webhookBaseUrl = `${window.location.origin}/api/integrations/webhooks/{providerKey}`;

  return (
    <div className="space-y-6">
      {/* Header & Summary Strip */}
      <div className="bg-white border border-[#E6E2DA] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#EEEAE2]">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5B6472]">
              Universal Affiliate Integration &amp; Automation Hub
            </p>
            <h2 className="mt-1 font-serif text-2xl text-[#0F1B2D]">Affiliate Integrations &amp; External API</h2>
            <p className="mt-1 text-xs text-[#5B6472] max-w-2xl">
              Manage broker affiliate APIs, signed S2S postbacks, scheduled synchronisation, CSV/email imports, and
              scoped API keys for authorised external assistants such as ChatGPT. All credentials remain strictly
              server-side in Cloudflare Worker Secrets.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadOverview()}
              disabled={loading}
              className="border border-[#D7D2C8] bg-white px-3 py-1.5 text-xs font-mono text-[#0F1B2D] hover:bg-[#F9F8F6] flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            {canManage && (
              <button
                type="button"
                onClick={handleSyncAllEnabled}
                disabled={busyKey === 'sync-all'}
                className="bg-[#0F1B2D] text-white px-3.5 py-1.5 text-xs font-mono uppercase tracking-wider hover:bg-[#1A2B44] cursor-pointer disabled:opacity-50"
              >
                {busyKey === 'sync-all' ? 'Syncing...' : 'Sync Enabled Providers'}
              </button>
            )}
          </div>
        </div>

        {/* KPI Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
          <div className="border-t border-[#E6E2DA] pt-2.5">
            <p className="text-[11px] font-mono uppercase text-[#5B6472]">Provider Adapters</p>
            <p className="font-serif text-2xl text-[#0F1B2D] tabular-nums">{providers.length}</p>
            <p className="text-[11px] text-[#5B6472]">
              {providers.filter((p) => p.connection_status === 'connected').length} ready / connected
            </p>
          </div>
          <div className="border-t border-[#E6E2DA] pt-2.5">
            <p className="text-[11px] font-mono uppercase text-[#5B6472]">Priority Broker API Audit</p>
            <p className="font-serif text-2xl text-[#0F1B2D] tabular-nums">{discovery.length}</p>
            <p className="text-[11px] text-[#5B6472]">
              {discovery.filter((d) => d.api_availability === 'confirmed').length} confirmed ·{' '}
              {discovery.filter((d) => d.api_availability === 'potentially_available').length} potential
            </p>
          </div>
          <div className="border-t border-[#E6E2DA] pt-2.5">
            <p className="text-[11px] font-mono uppercase text-[#5B6472]">External Assistant Keys</p>
            <p className="font-serif text-2xl text-[#0F1B2D] tabular-nums">
              {tokens.filter((t) => t.is_active === 1).length}
            </p>
            <p className="text-[11px] text-[#5B6472]">Scoped SHA-256 hashed tokens</p>
          </div>
          <div className="border-t border-[#E6E2DA] pt-2.5">
            <p className="text-[11px] font-mono uppercase text-[#5B6472]">Recent Sync &amp; Webhook Runs</p>
            <p className="font-serif text-2xl text-[#0F1B2D] tabular-nums">
              {syncRuns.length + webhookEvents.length}
            </p>
            <p className="text-[11px] text-[#5B6472]">Cron schedule: every 6h (free tier)</p>
          </div>
        </div>

        {/* Sub-tab selector */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-[#EEEAE2] pt-4">
          {(
            [
              { id: 'providers', label: 'Provider Connections & Sync', icon: Plug },
              { id: 'cellxpert', label: `Cellxpert S2S Postbacks (${cellxpertBrokers.length})`, icon: Radio },
              { id: 'discovery', label: `Broker API Discovery (${discovery.length})`, icon: Database },
              { id: 'assistant', label: 'External Assistant API (ChatGPT)', icon: Bot },
              { id: 'imports', label: 'CSV & Email Report Imports', icon: Upload },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3.5 py-2 text-xs font-mono uppercase tracking-wider flex items-center gap-1.5 border cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#0F1B2D] text-white border-[#0F1B2D]'
                    : 'bg-[#FAF9F7] text-[#2C3545] border-[#E6E2DA] hover:bg-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* SUB-TAB 1: PROVIDER CONNECTIONS & SYNC HISTORY */}
      {subTab === 'providers' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg text-[#0F1B2D]">Universal Affiliate Provider Adapters</h3>
                <p className="text-xs text-[#5B6472]">
                  Missing credentials always display Not Configured / Awaiting Confirmation. Set secrets via{' '}
                  <code className="font-mono bg-[#F4F2ED] px-1">npx wrangler secret put &lt;NAME&gt;</code> — never in
                  code or database rows.
                </p>
              </div>
              <span className="text-[11px] font-mono text-[#5B6472]">
                Webhook URL pattern: <code className="bg-[#F4F2ED] px-1.5 py-0.5">{webhookBaseUrl}</code>
              </span>
            </div>

            <div className="divide-y divide-[#EEEAE2]">
              {providers.map((p) => {
                const caps = parseJsonStringArray(p.capabilities_json);
                const secrets = p.configured_secrets || [];
                const isEditing = editingProvider === p.provider_key;

                return (
                  <div key={p.provider_key} className="py-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-sm text-[#0F1B2D]">{p.display_name}</span>
                          <span className="text-[11px] font-mono text-[#5B6472]">({p.provider_key})</span>
                          <span
                            className={`text-[10px] font-mono uppercase px-2 py-0.5 border ${
                              CONNECTION_STYLES[p.connection_status] || CONNECTION_STYLES.not_configured
                            }`}
                          >
                            {p.connection_status.replace(/_/g, ' ')}
                          </span>
                          {p.enabled === 1 && (
                            <span className="text-[10px] font-mono uppercase px-2 py-0.5 bg-[#0F1B2D] text-white">
                              Enabled
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#4A5568]">{p.outstanding_requirements}</p>
                        {caps.length > 0 && (
                          <p className="text-[11px] text-[#5B6472]">
                            <span className="font-mono uppercase text-[#0F1B2D]">Capabilities:</span> {caps.join(' · ')}
                          </p>
                        )}
                        {secrets.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[10px] font-mono uppercase text-[#5B6472]">Server Secrets:</span>
                            {secrets.map((s) => (
                              <span
                                key={s.name}
                                className={`text-[10px] font-mono px-1.5 py-0.5 border ${
                                  s.configured
                                    ? 'bg-[#ECFDF3] text-[#146C43] border-[#A7F3D0]'
                                    : 'bg-[#FAF9F7] text-[#5B6472] border-[#E6E2DA]'
                                }`}
                              >
                                {s.name}: {s.configured ? 'SET' : 'NOT SET'}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-4 text-[11px] font-mono text-[#5B6472] pt-0.5">
                          <span>Last sync: {p.last_synced_at || 'Never'}</span>
                          <span>Last success: {p.last_success_at || 'None'}</span>
                          {p.sync_cursor && <span>Cursor: {p.sync_cursor}</span>}
                          {p.schedule_interval_minutes > 0 && (
                            <span>
                              Schedule: {p.schedule_enabled === 1 ? `Every ${p.schedule_interval_minutes}m` : 'Off'}
                            </span>
                          )}
                        </div>
                        {p.last_error && (
                          <p className="text-xs text-[#B42318] bg-[#FEF2F2] border border-[#FECACA] px-2.5 py-1.5">
                            Last error ({p.consecutive_failures} failure{p.consecutive_failures === 1 ? '' : 's'}):{' '}
                            {p.last_error}
                          </p>
                        )}
                      </div>

                      {canManage && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleTestProvider(p.provider_key)}
                            disabled={busyKey === `test:${p.provider_key}`}
                            className="border border-[#D7D2C8] bg-white px-2.5 py-1 text-[11px] font-mono text-[#0F1B2D] hover:bg-[#F9F8F6] cursor-pointer"
                          >
                            {busyKey === `test:${p.provider_key}` ? 'Testing...' : 'Test Connection'}
                          </button>
                          {!['webhook', 'csv_import', 'email_derived'].includes(p.adapter_type) &&
                            !p.provider_key.startsWith('cellxpert:') && (
                              <button
                                type="button"
                                onClick={() => handleSyncProvider(p.provider_key)}
                                disabled={busyKey === `sync:${p.provider_key}`}
                                className="bg-[#0F1B2D] text-white px-2.5 py-1 text-[11px] font-mono hover:bg-[#1A2B44] cursor-pointer"
                              >
                                {busyKey === `sync:${p.provider_key}` ? 'Syncing...' : 'Sync Now'}
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleProviderField(
                                p.provider_key,
                                { enabled: p.enabled !== 1 },
                                `${p.display_name} ${p.enabled === 1 ? 'disabled' : 'enabled'}.`
                              )
                            }
                            className="border border-[#D7D2C8] bg-white px-2.5 py-1 text-[11px] font-mono text-[#2C3545] hover:bg-[#F9F8F6] cursor-pointer"
                          >
                            {p.enabled === 1 ? 'Disable' : 'Enable'}
                          </button>
                          {!['webhook', 'csv_import', 'email_derived'].includes(p.adapter_type) &&
                            !p.provider_key.startsWith('cellxpert:') && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleProviderField(
                                    p.provider_key,
                                    { schedule_enabled: p.schedule_enabled !== 1 },
                                    `Scheduled sync ${p.schedule_enabled === 1 ? 'paused' : 'enabled'} for ${p.display_name}.`
                                  )
                                }
                                className="border border-[#D7D2C8] bg-white px-2.5 py-1 text-[11px] font-mono text-[#2C3545] hover:bg-[#F9F8F6] cursor-pointer"
                              >
                                {p.schedule_enabled === 1 ? 'Pause Cron' : 'Enable Cron'}
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditing) {
                                setEditingProvider(null);
                              } else {
                                setEditingProvider(p.provider_key);
                                setProviderForm({
                                  base_url: p.base_url || '',
                                  schedule_interval_minutes: p.schedule_interval_minutes || 360,
                                  outstanding_requirements: p.outstanding_requirements || '',
                                });
                              }
                            }}
                            className="border border-[#D7D2C8] bg-white px-2.5 py-1 text-[11px] font-mono text-[#1A4B84] hover:bg-[#F9F8F6] cursor-pointer"
                          >
                            {isEditing ? 'Close' : 'Configure'}
                          </button>
                          {p.consecutive_failures > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleProviderField(
                                  p.provider_key,
                                  { reset_failures: true },
                                  `Cleared error/backoff state for ${p.display_name}.`
                                )
                              }
                              className="border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-mono text-[#B42318] cursor-pointer"
                            >
                              Reset Backoff
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {isEditing && canManage && (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          await handleToggleProviderField(
                            p.provider_key,
                            providerForm,
                            `Saved configuration for ${p.display_name}.`
                          );
                          setEditingProvider(null);
                        }}
                        className="bg-[#FAF9F7] border border-[#E6E2DA] p-4 grid grid-cols-1 md:grid-cols-3 gap-3"
                      >
                        <div>
                          <label className="block text-[11px] font-mono uppercase text-[#5B6472] mb-1">
                            HTTPS Endpoint URL (non-secret)
                          </label>
                          <input
                            type="text"
                            value={providerForm.base_url}
                            onChange={(e) => setProviderForm({ ...providerForm, base_url: e.target.value })}
                            placeholder="https://api.example.com/reporting"
                            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-mono uppercase text-[#5B6472] mb-1">
                            Schedule Interval (minutes)
                          </label>
                          <select
                            value={providerForm.schedule_interval_minutes}
                            onChange={(e) =>
                              setProviderForm({
                                ...providerForm,
                                schedule_interval_minutes: Number(e.target.value),
                              })
                            }
                            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs font-mono"
                          >
                            <option value={360}>Every 6 hours (360m — Free-tier recommended)</option>
                            <option value={720}>Every 12 hours (720m)</option>
                            <option value={1440}>Daily (1440m)</option>
                            <option value={0}>Manual only</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-mono uppercase text-[#5B6472] mb-1">
                            Outstanding Requirements / Notes
                          </label>
                          <input
                            type="text"
                            value={providerForm.outstanding_requirements}
                            onChange={(e) =>
                              setProviderForm({ ...providerForm, outstanding_requirements: e.target.value })
                            }
                            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div className="md:col-span-3 flex justify-end gap-2">
                          <button
                            type="submit"
                            className="bg-[#0F1B2D] text-white px-4 py-1.5 text-xs font-mono uppercase cursor-pointer"
                          >
                            Save Provider Settings
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sync History & Webhook Events */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E6E2DA] p-5">
              <h3 className="font-serif text-base text-[#0F1B2D] flex items-center gap-2 mb-3">
                <Activity className="w-4 h-4 text-[#1A4B84]" /> Recent Synchronisation Runs
              </h3>
              {syncRuns.length === 0 ? (
                <p className="text-xs text-[#5B6472]">No sync runs recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E6E2DA] font-mono text-[10px] uppercase text-[#5B6472]">
                        <th className="py-1.5 pr-2">Provider</th>
                        <th className="py-1.5 pr-2">Status</th>
                        <th className="py-1.5 pr-2">Upserted / Dup</th>
                        <th className="py-1.5">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEEAE2]">
                      {syncRuns.slice(0, 12).map((r) => (
                        <tr key={r.id}>
                          <td className="py-1.5 pr-2 font-mono text-[#0F1B2D]">
                            {r.provider_key}
                            <span className="block text-[10px] text-[#5B6472]">{r.trigger_type}</span>
                          </td>
                          <td className="py-1.5 pr-2">
                            <span
                              className={`text-[10px] font-mono uppercase px-1.5 py-0.5 border ${
                                r.status === 'success'
                                  ? 'bg-[#ECFDF3] text-[#146C43] border-[#A7F3D0]'
                                  : 'bg-[#FEF2F2] text-[#B42318] border-[#FECACA]'
                              }`}
                            >
                              {r.status}
                            </span>
                            {r.error_message && (
                              <span className="block text-[10px] text-[#B42318] mt-0.5 max-w-[200px] truncate">
                                {r.error_message}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 pr-2 font-mono tabular-nums">
                            {r.records_upserted} / {r.duplicates_skipped}
                          </td>
                          <td className="py-1.5 font-mono text-[10px] text-[#5B6472] whitespace-nowrap">
                            {r.started_at}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E6E2DA] p-5">
              <h3 className="font-serif text-base text-[#0F1B2D] flex items-center gap-2 mb-3">
                <Webhook className="w-4 h-4 text-[#1A4B84]" /> Signed Webhook &amp; Postback Events
              </h3>
              {webhookEvents.length === 0 ? (
                <p className="text-xs text-[#5B6472]">
                  No S2S postback events received yet. Endpoint:{' '}
                  <code className="font-mono">POST /api/integrations/webhooks/:providerKey</code>
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E6E2DA] font-mono text-[10px] uppercase text-[#5B6472]">
                        <th className="py-1.5 pr-2">Provider / Event</th>
                        <th className="py-1.5 pr-2">HMAC</th>
                        <th className="py-1.5 pr-2">Status</th>
                        <th className="py-1.5">Received</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEEAE2]">
                      {webhookEvents.slice(0, 12).map((w) => (
                        <tr key={w.id}>
                          <td className="py-1.5 pr-2 font-mono text-[#0F1B2D]">
                            {w.provider_key}
                            <span className="block text-[10px] text-[#5B6472]">{w.external_event_id}</span>
                          </td>
                          <td className="py-1.5 pr-2 font-mono text-[10px]">
                            {w.signature_valid === 1 ? (
                              <span className="text-[#146C43]">VALID</span>
                            ) : (
                              <span className="text-[#B42318]">INVALID</span>
                            )}
                          </td>
                          <td className="py-1.5 pr-2 font-mono text-[10px] uppercase">{w.status}</td>
                          <td className="py-1.5 font-mono text-[10px] text-[#5B6472] whitespace-nowrap">
                            {w.received_at}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 1B: CELLXPERT S2S POSTBACKS */}
      {subTab === 'cellxpert' && (
        <CellxpertPostbacksTab
          adminToken={adminToken}
          canManage={canManage}
          cellxpertBrokers={cellxpertBrokers}
          availableBrokers={availableBrokers}
          onReload={loadOverview}
          onNotify={onNotify}
        />
      )}

      {/* SUB-TAB 2: BROKER API DISCOVERY */}
      {subTab === 'discovery' && (
        <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-serif text-lg text-[#0F1B2D]">
                Priority Broker Affiliate API Discovery Intelligence
              </h3>
              <p className="text-xs text-[#5B6472]">
                Distinguishes genuine Affiliate/Partner Reporting APIs from Trading APIs (MT4/MT5/cTrader/OANDA v20/IG
                Labs). Broker registration &amp; affiliate link activation remain independent of API availability.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="search"
                placeholder="Filter broker or platform..."
                value={discoverySearch}
                onChange={(e) => setDiscoverySearch(e.target.value)}
                className="border border-[#D7D2C8] px-3 py-1.5 text-xs"
              />
              <select
                value={availabilityFilter}
                onChange={(e) => setAvailabilityFilter(e.target.value)}
                className="border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="all">All API Statuses</option>
                <option value="confirmed">Confirmed</option>
                <option value="potentially_available">Potentially Available</option>
                <option value="awaiting_broker_confirmation">Awaiting Broker Confirmation</option>
                <option value="not_publicly_documented">Not Publicly Documented</option>
                <option value="confirmed_unavailable">Confirmed Unavailable</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-[#EEEAE2]">
            {filteredDiscovery.map((d) => {
              const isEditing = editingDiscoverySlug === d.broker_slug;
              return (
                <div key={d.broker_slug} className="py-4 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 max-w-3xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-sm text-[#0F1B2D]">{d.broker_name}</span>
                        <span className="text-[11px] font-mono text-[#5B6472]">{d.broker_slug}</span>
                        <span
                          className={`text-[10px] font-mono uppercase px-2 py-0.5 border ${
                            AVAILABILITY_STYLES[d.api_availability] || AVAILABILITY_STYLES.not_publicly_documented
                          }`}
                        >
                          {d.api_availability.replace(/_/g, ' ')}
                        </span>
                        <span
                          className={`text-[10px] font-mono uppercase px-2 py-0.5 border ${
                            CONNECTION_STYLES[d.connection_status] || CONNECTION_STYLES.not_configured
                          }`}
                        >
                          {d.connection_status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-xs text-[#2C3545]">
                        <span className="font-mono uppercase text-[10px] text-[#5B6472]">Affiliate Tech:</span>{' '}
                        {d.affiliate_tech_provider}
                      </p>
                      <p className="text-xs text-[#4A5568]">
                        <span className="font-mono uppercase text-[10px] text-[#5B6472]">Operations / Auth:</span>{' '}
                        {d.auth_method} — {d.available_api_operations}
                      </p>
                      <p className="text-xs text-[#4A5568]">
                        <span className="font-mono uppercase text-[10px] text-[#5B6472]">Webhooks &amp; Exports:</span>{' '}
                        {d.webhook_postback_availability} · {d.reporting_export_capabilities}
                      </p>
                      {d.trading_api_distinction_note && (
                        <p className="text-[11px] text-[#854D0E] bg-[#FEFCE8] border border-[#FEF08A] px-2.5 py-1">
                          <strong>Trading vs Affiliate API Note:</strong> {d.trading_api_distinction_note}
                        </p>
                      )}
                      {d.outstanding_enquiries && (
                        <p className="text-[11px] text-[#5B6472]">
                          <span className="font-mono uppercase text-[#0F1B2D]">Outstanding Enquiry:</span>{' '}
                          {d.outstanding_enquiries}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {d.api_docs_url && (
                        <a
                          href={d.api_docs_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="border border-[#D7D2C8] px-2.5 py-1 text-[11px] font-mono text-[#1A4B84] hover:bg-[#F9F8F6] flex items-center gap-1"
                        >
                          Docs <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {canEditDiscovery && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingDiscoverySlug(null);
                            } else {
                              setEditingDiscoverySlug(d.broker_slug);
                              setDiscoveryForm({
                                api_availability: d.api_availability,
                                connection_status: d.connection_status,
                                api_docs_url: d.api_docs_url || '',
                                supporting_evidence: d.supporting_evidence || '',
                                outstanding_enquiries: d.outstanding_enquiries || '',
                              });
                            }
                          }}
                          className="border border-[#D7D2C8] px-2.5 py-1 text-[11px] font-mono text-[#0F1B2D] hover:bg-[#F9F8F6] cursor-pointer"
                        >
                          {isEditing ? 'Close' : 'Update Finding'}
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing && canEditDiscovery && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        try {
                          await apiSend(
                            `/api/admin/integrations/discovery/${d.broker_slug}`,
                            'PATCH',
                            discoveryForm,
                            adminToken
                          );
                          onNotify('ok', `Updated API discovery record for ${d.broker_name}.`);
                          setEditingDiscoverySlug(null);
                          await loadOverview();
                        } catch (err: any) {
                          onNotify('err', err?.message || 'Failed to update API discovery record.');
                        }
                      }}
                      className="bg-[#FAF9F7] border border-[#E6E2DA] p-4 grid grid-cols-1 md:grid-cols-2 gap-3"
                    >
                      <div>
                        <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
                          Affiliate API Availability
                        </label>
                        <select
                          value={discoveryForm.api_availability}
                          onChange={(e) => setDiscoveryForm({ ...discoveryForm, api_availability: e.target.value })}
                          className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
                        >
                          <option value="confirmed">confirmed</option>
                          <option value="potentially_available">potentially_available</option>
                          <option value="awaiting_broker_confirmation">awaiting_broker_confirmation</option>
                          <option value="not_publicly_documented">not_publicly_documented</option>
                          <option value="confirmed_unavailable">confirmed_unavailable</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
                          Connection Status
                        </label>
                        <select
                          value={discoveryForm.connection_status}
                          onChange={(e) => setDiscoveryForm({ ...discoveryForm, connection_status: e.target.value })}
                          className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
                        >
                          <option value="not_configured">not_configured</option>
                          <option value="awaiting_confirmation">awaiting_confirmation</option>
                          <option value="connected">connected</option>
                          <option value="error">error</option>
                          <option value="disabled">disabled</option>
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
                          Official Documentation URL (HTTPS)
                        </label>
                        <input
                          type="url"
                          value={discoveryForm.api_docs_url}
                          onChange={(e) => setDiscoveryForm({ ...discoveryForm, api_docs_url: e.target.value })}
                          className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
                          Supporting Evidence
                        </label>
                        <textarea
                          rows={2}
                          value={discoveryForm.supporting_evidence}
                          onChange={(e) => setDiscoveryForm({ ...discoveryForm, supporting_evidence: e.target.value })}
                          className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
                          Outstanding Enquiries
                        </label>
                        <textarea
                          rows={2}
                          value={discoveryForm.outstanding_enquiries}
                          onChange={(e) =>
                            setDiscoveryForm({ ...discoveryForm, outstanding_enquiries: e.target.value })
                          }
                          className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div className="md:col-span-2 flex justify-end">
                        <button
                          type="submit"
                          className="bg-[#0F1B2D] text-white px-4 py-1.5 text-xs font-mono uppercase cursor-pointer"
                        >
                          Save Discovery Update
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: EXTERNAL ASSISTANT API (CHATGPT ACTIONS) */}
      {subTab === 'assistant' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  OpenAPI 3.1.0 Schema &amp; ChatGPT Actions Connection
                </h3>
                <p className="text-xs text-[#5B6472] mt-1 max-w-2xl">
                  Connect ChatGPT Custom GPT Actions (or any authorised assistant) to update broker application status,
                  submission dates, reference numbers, verification status, broker responses, manager contacts, and
                  draft tracking links without manual portal data entry.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copyText(openApiUrl, 'OpenAPI Schema URL')}
                  className="border border-[#D7D2C8] px-3 py-1.5 text-xs font-mono text-[#0F1B2D] hover:bg-[#F9F8F6] flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy OpenAPI URL
                </button>
                <a
                  href={openApiUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-[#0F1B2D] text-white px-3 py-1.5 text-xs font-mono flex items-center gap-1.5 hover:bg-[#1A2B44]"
                >
                  View OpenAPI JSON <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="bg-[#FAF9F7] border border-[#E6E2DA] p-4 text-xs text-[#2C3545] space-y-2">
              <p className="font-mono text-[11px] uppercase text-[#0F1B2D] font-semibold">
                Quick Setup in ChatGPT Custom GPT Actions
              </p>
              <ol className="list-decimal list-inside space-y-1 text-xs">
                <li>Create a scoped API key below (keep at least <code>partnerships:read</code> and <code>partnerships:write</code>).</li>
                <li>In ChatGPT → Configure → Actions → <strong>Import from URL</strong>, paste <code className="font-mono bg-white px-1">{openApiUrl}</code>.</li>
                <li>Under Authentication, select <strong>API Key</strong> → <strong>Bearer</strong>, and paste the generated token.</li>
                <li>
                  Security guarantee: External assistants can store approved tracking links strictly as{' '}
                  <strong>DRAFTS</strong> (<code>link_enabled = 0</code>) and can never auto-publish public links or
                  alter existing IC Markets / Blueberry Markets / Tickmill active links.
                </li>
              </ol>
            </div>
          </div>

          {canManage && (
            <form onSubmit={handleCreateToken} className="bg-white border border-[#E6E2DA] p-6 space-y-4">
              <h3 className="font-serif text-lg text-[#0F1B2D] flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#1A4B84]" /> Generate Scoped External Assistant API Key
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-[#5B6472] mb-1">Assistant Label</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={tokenName}
                    onChange={(e) => setTokenName(e.target.value)}
                    className="w-full border border-[#D7D2C8] px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-[#5B6472] mb-1">
                    Expiry (days, blank = none)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={tokenExpiryDays}
                    onChange={(e) => setTokenExpiryDays(e.target.value)}
                    className="w-full border border-[#D7D2C8] px-3 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-[#5B6472] mb-1">Permitted Scopes</label>
                  <div className="space-y-1">
                    {(
                      [
                        ['partnerships:read', 'Read partnership records'],
                        ['partnerships:write', 'Update applications & batch updates'],
                        ['partnerships:draft_links', 'Save draft tracking links (never live)'],
                      ] as const
                    ).map(([scope, desc]) => (
                      <label key={scope} className="flex items-center gap-2 text-xs text-[#2C3545]">
                        <input
                          type="checkbox"
                          checked={tokenScopes.includes(scope)}
                          onChange={(e) =>
                            setTokenScopes((prev) =>
                              e.target.checked ? Array.from(new Set([...prev, scope])) : prev.filter((s) => s !== scope)
                            )
                          }
                        />
                        <span className="font-mono text-[11px]">{scope}</span>
                        <span className="text-[11px] text-[#5B6472]">({desc})</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              <button
                type="submit"
                disabled={busyKey === 'create-token'}
                className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase tracking-wider cursor-pointer"
              >
                {busyKey === 'create-token' ? 'Generating...' : 'Create Scoped API Key'}
              </button>

              {createdPlaintextToken && (
                <div className="bg-[#ECFDF3] border border-[#A7F3D0] p-4 space-y-2">
                  <p className="text-xs font-semibold text-[#146C43] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> New API Key Generated (One-Time Display)
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="bg-white border border-[#A7F3D0] px-3 py-1.5 text-xs font-mono break-all">
                      {createdPlaintextToken}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText(createdPlaintextToken, 'External API Key')}
                      className="bg-[#146C43] text-white px-3 py-1.5 text-xs font-mono uppercase cursor-pointer"
                    >
                      Copy Key
                    </button>
                  </div>
                  <p className="text-[11px] text-[#146C43]">
                    Store this key securely in your assistant configuration. Only a SHA-256 hash is stored in the YMG
                    database.
                  </p>
                </div>
              )}
            </form>
          )}

          <div className="bg-white border border-[#E6E2DA] p-6">
            <h3 className="font-serif text-lg text-[#0F1B2D] mb-3">Issued External Assistant Keys</h3>
            {tokens.length === 0 ? (
              <p className="text-xs text-[#5B6472]">No external assistant API keys have been issued yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E6E2DA] font-mono text-[10px] uppercase text-[#5B6472]">
                      <th className="py-2 pr-3">Name &amp; Prefix</th>
                      <th className="py-2 pr-3">Scopes</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Last Used</th>
                      <th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEEAE2]">
                    {tokens.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2 pr-3">
                          <span className="font-medium text-[#0F1B2D]">{t.name}</span>
                          <span className="block font-mono text-[11px] text-[#5B6472]">{t.token_prefix}••••</span>
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-[#1A4B84]">{t.scopes.join(', ')}</td>
                        <td className="py-2 pr-3">
                          {t.is_active === 1 ? (
                            <span className="text-[10px] font-mono uppercase px-2 py-0.5 bg-[#ECFDF3] text-[#146C43] border border-[#A7F3D0]">
                              Active
                            </span>
                          ) : (
                            <span className="text-[10px] font-mono uppercase px-2 py-0.5 bg-[#FEF2F2] text-[#B42318] border border-[#FECACA]">
                              Revoked
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-[#5B6472]">{t.last_used_at || 'Never'}</td>
                        <td className="py-2">
                          {t.is_active === 1 && canManage && (
                            <button
                              type="button"
                              onClick={() => handleRevokeToken(t.id, t.name)}
                              disabled={busyKey === `revoke:${t.id}`}
                              className="text-[#B42318] hover:underline font-mono text-[11px] flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: CSV & STRUCTURED EMAIL REPORT IMPORTS */}
      {subTab === 'imports' && (
        <div className="space-y-6">
          {importSummary && (
            <div className="bg-[#ECFDF3] border border-[#A7F3D0] p-4 text-xs text-[#146C43] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{importSummary}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleCsvImport} className="bg-white border border-[#E6E2DA] p-6 space-y-3">
              <h3 className="font-serif text-lg text-[#0F1B2D]">Import Partner CSV Report</h3>
              <p className="text-xs text-[#5B6472]">
                Paste CSV rows exported from IC Partners, Blueberry Partners, Tickmill, or any broker portal. Repeat
                uploads are automatically deduplicated by <code>external_record_id</code>.
              </p>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
                  Optional Default Broker Slug (if omitted in CSV)
                </label>
                <input
                  type="text"
                  placeholder="e.g. ic-markets"
                  value={csvDefaultBroker}
                  onChange={(e) => setCsvDefaultBroker(e.target.value)}
                  className="w-full border border-[#D7D2C8] px-3 py-1.5 text-xs font-mono"
                />
              </div>
              <textarea
                rows={7}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full border border-[#D7D2C8] p-2.5 text-xs font-mono"
              />
              {canManage ? (
                <button
                  type="submit"
                  disabled={busyKey === 'import-csv'}
                  className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase cursor-pointer"
                >
                  {busyKey === 'import-csv' ? 'Importing CSV...' : 'Import CSV Report'}
                </button>
              ) : (
                <p className="text-xs text-[#5B6472] flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5" /> Commercial or Super Admin role required to import reports.
                </p>
              )}
            </form>

            <form onSubmit={handleEmailImport} className="bg-white border border-[#E6E2DA] p-6 space-y-3">
              <h3 className="font-serif text-lg text-[#0F1B2D]">Import Structured Email-Derived Update</h3>
              <p className="text-xs text-[#5B6472]">
                Ingest structured performance metrics and payout records extracted from broker emails or monthly
                partner statements while preserving original reporting currencies.
              </p>
              <textarea
                rows={10}
                value={emailJsonText}
                onChange={(e) => setEmailJsonText(e.target.value)}
                className="w-full border border-[#D7D2C8] p-2.5 text-xs font-mono"
              />
              {canManage && (
                <button
                  type="submit"
                  disabled={busyKey === 'import-email'}
                  className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase cursor-pointer"
                >
                  {busyKey === 'import-email' ? 'Importing...' : 'Import Email Statement JSON'}
                </button>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
