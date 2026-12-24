import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Plus,
  Radio,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiSend } from '../../lib/api';
import type {
  CellxpertBrokerOverviewItem,
  CellxpertCommissionEventMode,
  CellxpertCommissionModel,
  ProviderConnectionStatus,
} from '../../../shared/integrations/types';

interface Props {
  adminToken: string;
  canManage: boolean;
  cellxpertBrokers: CellxpertBrokerOverviewItem[];
  availableBrokers: Array<{ slug: string; name: string }>;
  onReload: () => Promise<void>;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

const CONNECTION_STYLES: Record<string, string> = {
  connected: 'bg-[#ECFDF3] text-[#146C43] border-[#A7F3D0]',
  awaiting_confirmation: 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE68A]',
  not_configured: 'bg-[#F3F4F6] text-[#4B5563] border-[#E5E7EB]',
  error: 'bg-[#FEF2F2] text-[#B42318] border-[#FECACA]',
  disabled: 'bg-[#F3F4F6] text-[#6B7280] border-[#D1D5DB]',
};

const COMMISSION_MODEL_LABELS: Record<CellxpertCommissionModel, string> = {
  cpa_only: 'CPA Only',
  cpa_plus_sub_affiliate: 'CPA + Sub-Affiliate',
  revshare_only: 'RevShare Only',
  hybrid: 'Hybrid (CPA + RevShare)',
};

const COMMISSION_MODE_LABELS: Record<CellxpertCommissionEventMode, string> = {
  audit_only: 'Audit Only (Non-Additive — Default Safe)',
  revshare: 'Indicative RevShare (Requires RevShare/Hybrid Model)',
  cpa_fallback_if_no_qualified_cpa: 'CPA Fallback (Only If No Qualified CPA Exists)',
};

interface EditDraft {
  enabled: boolean;
  connectionStatus: ProviderConnectionStatus;
  affiliateId: string;
  settlementCurrency: string;
  currencyConfirmed: boolean;
  commissionModel: CellxpertCommissionModel;
  subAffiliateRatePercent: string;
  commissionEventMode: CellxpertCommissionEventMode;
  qualifiedCpaRecognizeEarnings: boolean;
  requireTransactionIdForCommission: boolean;
  enabledEvents: {
    lead: boolean;
    registration: boolean;
    ftd: boolean;
    qualified_cpa: boolean;
    commission: boolean;
  };
  allowGet: boolean;
  allowPost: boolean;
  allowedSourceIpsText: string;
  reconciliationMode: 'postback_indicative_reconcile_statements' | 'postback_primary';
  notes: string;
}

function buildDraftFromItem(item: CellxpertBrokerOverviewItem): EditDraft {
  return {
    enabled: item.enabled,
    connectionStatus: item.connectionStatus,
    affiliateId: item.config.affiliateId || '',
    settlementCurrency: item.config.settlementCurrency || '',
    currencyConfirmed: item.config.currencyConfirmed,
    commissionModel: item.config.commissionModel,
    subAffiliateRatePercent:
      item.config.subAffiliateRatePercent === null || item.config.subAffiliateRatePercent === undefined
        ? ''
        : String(item.config.subAffiliateRatePercent),
    commissionEventMode: item.config.commissionEventMode,
    qualifiedCpaRecognizeEarnings: item.config.qualifiedCpaRecognizeEarnings,
    requireTransactionIdForCommission: item.config.requireTransactionIdForCommission,
    enabledEvents: { ...item.config.enabledEvents },
    allowGet: item.config.allowedHttpMethods.includes('GET'),
    allowPost: item.config.allowedHttpMethods.includes('POST'),
    allowedSourceIpsText: item.config.allowedSourceIps.join(', '),
    reconciliationMode: item.config.reconciliationMode,
    notes: item.config.notes || '',
  };
}

function buildBlankDraft(): EditDraft {
  return {
    enabled: true,
    connectionStatus: 'awaiting_confirmation',
    affiliateId: '',
    settlementCurrency: '',
    currencyConfirmed: false,
    commissionModel: 'cpa_only',
    subAffiliateRatePercent: '',
    commissionEventMode: 'audit_only',
    qualifiedCpaRecognizeEarnings: false,
    requireTransactionIdForCommission: true,
    enabledEvents: {
      lead: true,
      registration: true,
      ftd: true,
      qualified_cpa: true,
      commission: true,
    },
    allowGet: true,
    allowPost: true,
    allowedSourceIpsText: '',
    reconciliationMode: 'postback_indicative_reconcile_statements',
    notes: '',
  };
}

export function CellxpertPostbacksTab({
  adminToken,
  canManage,
  cellxpertBrokers,
  availableBrokers,
  onReload,
  onNotify,
}: Props) {
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [savingSlug, setSavingSlug] = useState<string | null>(null);
  const [newBrokerSlug, setNewBrokerSlug] = useState<string>('');
  const [addingNew, setAddingNew] = useState(false);

  const configuredSlugs = new Set(cellxpertBrokers.map((b) => b.brokerSlug));
  const unconfiguredBrokers = availableBrokers.filter((b) => !configuredSlugs.has(b.slug));

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify('ok', `${label} copied to clipboard.`);
    } catch {
      onNotify('err', `Could not copy ${label} automatically; please copy it manually.`);
    }
  };

  const openEdit = (item: CellxpertBrokerOverviewItem) => {
    if (editingSlug === item.brokerSlug) {
      setEditingSlug(null);
      setDraft(null);
      return;
    }
    setAddingNew(false);
    setEditingSlug(item.brokerSlug);
    setDraft(buildDraftFromItem(item));
  };

  const handleSave = async (brokerSlug: string, form: EditDraft) => {
    const methods: Array<'GET' | 'POST'> = [];
    if (form.allowGet) methods.push('GET');
    if (form.allowPost) methods.push('POST');
    if (methods.length === 0) {
      onNotify('err', 'At least one HTTP method (GET or POST) must be enabled.');
      return;
    }

    const currencyTrim = form.settlementCurrency.trim().toUpperCase();
    if (form.currencyConfirmed && !/^[A-Z]{3}$/.test(currencyTrim)) {
      onNotify('err', 'Enter a valid 3-letter ISO currency code (e.g. USD, GBP, EUR) before marking currency confirmed.');
      return;
    }

    const parsedSubRate = form.subAffiliateRatePercent.trim()
      ? Number(form.subAffiliateRatePercent.trim())
      : null;
    if (parsedSubRate !== null && (!Number.isFinite(parsedSubRate) || parsedSubRate < 0 || parsedSubRate > 100)) {
      onNotify('err', 'Sub-affiliate commission rate must be between 0 and 100.');
      return;
    }

    const ips = form.allowedSourceIpsText
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    setSavingSlug(brokerSlug);
    try {
      await apiSend(
        `/api/admin/integrations/cellxpert/${brokerSlug}`,
        'PUT',
        {
          enabled: form.enabled,
          connectionStatus: form.connectionStatus,
          affiliateId: form.affiliateId.trim(),
          settlementCurrency: currencyTrim || null,
          currencyConfirmed: form.currencyConfirmed,
          commissionModel: form.commissionModel,
          subAffiliateRatePercent: parsedSubRate,
          commissionEventMode: form.commissionEventMode,
          qualifiedCpaRecognizeEarnings: form.currencyConfirmed ? form.qualifiedCpaRecognizeEarnings : false,
          requireTransactionIdForCommission: form.requireTransactionIdForCommission,
          enabledEvents: form.enabledEvents,
          allowedHttpMethods: methods,
          allowedSourceIps: ips,
          reconciliationMode: form.reconciliationMode,
          notes: form.notes.trim(),
        },
        adminToken
      );
      onNotify('ok', `Saved Cellxpert S2S postback configuration for ${brokerSlug}.`);
      setEditingSlug(null);
      setAddingNew(false);
      setNewBrokerSlug('');
      setDraft(null);
      await onReload();
    } catch (err: any) {
      onNotify('err', err?.message || `Failed to save Cellxpert configuration for ${brokerSlug}.`);
    } finally {
      setSavingSlug(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Architecture & Safeguards Banner */}
      <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <h3 className="font-serif text-lg text-[#0F1B2D] flex items-center gap-2">
              <Radio className="w-4 h-4 text-[#1A4B84]" /> Universal Cellxpert S2S Postback Integration
            </h3>
            <p className="text-xs text-[#4A5568]">
              Broker-parameterised S2S postback endpoints supporting Lead, Registration, FTD, Qualified CPA, and
              Commission events across BlackBull Markets, Tickmill, Vantage, Eightcap, and future Cellxpert brokers
              without code changes.
            </p>
          </div>

          {canManage && unconfiguredBrokers.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={newBrokerSlug}
                onChange={(e) => setNewBrokerSlug(e.target.value)}
                aria-label="Select broker to add Cellxpert postbacks"
                className="border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="">Add Cellxpert Broker...</option>
                {unconfiguredBrokers.map((b) => (
                  <option key={b.slug} value={b.slug}>
                    {b.name} ({b.slug})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!newBrokerSlug}
                onClick={() => {
                  if (!newBrokerSlug) return;
                  setEditingSlug(null);
                  setAddingNew(true);
                  setDraft(buildBlankDraft());
                }}
                className="bg-[#0F1B2D] text-white px-3 py-1.5 text-xs font-mono uppercase tracking-wider hover:bg-[#1A2B44] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Configure Broker
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] bg-[#FAF9F7] border border-[#E6E2DA] p-3.5 text-[#2C3545]">
          <div className="flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-[#146C43] shrink-0 mt-0.5" />
            <div>
              <strong className="font-mono uppercase text-[10px] text-[#0F1B2D] block">
                Separate Persistent Secrets
              </strong>
              Each broker uses its own <code className="font-mono">YMG_CELLXPERT_POSTBACK_TOKEN_&lt;BROKER&gt;</code>{' '}
              (with optional <code className="font-mono">_PREVIOUS</code> rotation token). Raw{' '}
              <code className="font-mono">leadid</code>, <code className="font-mono">userid</code>, and{' '}
              <code className="font-mono">afp</code> are HMAC-hashed with a separate persistent{' '}
              <code className="font-mono">YMG_POSTBACK_ID_HASH_SECRET</code> and never stored in plaintext.
            </div>
          </div>
          <div className="flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-[#854D0E] shrink-0 mt-0.5" />
            <div>
              <strong className="font-mono uppercase text-[10px] text-[#0F1B2D] block">
                Currency &amp; Commission Safeguards
              </strong>
              Unconfirmed currencies are never guessed as USD. <code className="font-mono">lead</code> never inflates
              registrations, <code className="font-mono">ftd</code> never inflates Qualified CPA, and{' '}
              <code className="font-mono">commission</code> defaults to non-additive{' '}
              <code className="font-mono">audit_only</code>.
            </div>
          </div>
          <div className="flex items-start gap-2">
            <KeyRound className="w-4 h-4 text-[#1A4B84] shrink-0 mt-0.5" />
            <div>
              <strong className="font-mono uppercase text-[10px] text-[#0F1B2D] block">
                Zero Double Counting
              </strong>
              Postback earnings are recorded as indicative pending amounts only. When authoritative API, CSV, or email
              statements are imported for the same broker and date, overlapping postback rows are automatically
              suppressed from consolidated totals.
            </div>
          </div>
        </div>

        {/* Add New Broker Form */}
        {addingNew && newBrokerSlug && draft && canManage && (
          <div className="border border-[#1A4B84] bg-[#F8FAFC] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-serif text-base text-[#0F1B2D]">
                New Cellxpert Postback Configuration:{' '}
                <span className="font-mono text-sm text-[#1A4B84]">{newBrokerSlug}</span>
              </h4>
              <button
                type="button"
                onClick={() => {
                  setAddingNew(false);
                  setDraft(null);
                }}
                className="text-xs font-mono text-[#5B6472] hover:text-[#0F1B2D] cursor-pointer"
              >
                Cancel
              </button>
            </div>
            <CellxpertConfigForm
              draft={draft}
              onChange={setDraft}
              saving={savingSlug === newBrokerSlug}
              onSubmit={() => handleSave(newBrokerSlug, draft)}
            />
          </div>
        )}
      </div>

      {/* Configured Cellxpert Broker Cards */}
      {cellxpertBrokers.map((item) => {
        const isEditing = editingSlug === item.brokerSlug && draft !== null;
        const secretCommands = [
          `npx wrangler secret put ${item.secrets.authTokenEnvVar}`,
          `npx wrangler secret put ${item.secrets.idHashSecretEnvVar}`,
        ].join('\n');

        return (
          <div key={item.brokerSlug} className="bg-white border border-[#E6E2DA] p-6 space-y-5">
            {/* Broker Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EEEAE2] pb-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-serif text-xl text-[#0F1B2D]">{item.brokerName}</h4>
                  <span className="text-[11px] font-mono text-[#5B6472]">({item.providerKey})</span>
                  <span
                    className={`text-[10px] font-mono uppercase px-2 py-0.5 border ${
                      CONNECTION_STYLES[item.connectionStatus] || CONNECTION_STYLES.not_configured
                    }`}
                  >
                    {item.connectionStatus.replace(/_/g, ' ')}
                  </span>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 border border-[#D7D2C8] bg-[#FAF9F7] text-[#0F1B2D]">
                    {COMMISSION_MODEL_LABELS[item.config.commissionModel]}
                    {item.config.subAffiliateRatePercent !== null
                      ? ` (${item.config.subAffiliateRatePercent}% sub-aff)`
                      : ''}
                  </span>
                  <span
                    className={`text-[10px] font-mono uppercase px-2 py-0.5 border ${
                      item.config.currencyConfirmed && item.config.settlementCurrency
                        ? 'bg-[#ECFDF3] text-[#146C43] border-[#A7F3D0]'
                        : 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE68A]'
                    }`}
                  >
                    Currency:{' '}
                    {item.config.currencyConfirmed && item.config.settlementCurrency
                      ? `${item.config.settlementCurrency} (Confirmed)`
                      : 'Unconfirmed (Earnings Held)'}
                  </span>
                </div>

                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-mono text-[#4A5568]">
                  <span>
                    Affiliate ID: <strong className="text-[#0F1B2D]">{item.config.affiliateId || 'Not set'}</strong>
                  </span>
                  <span>
                    Endpoint: <code className="bg-[#F4F2ED] px-1">{item.endpointPath}</code>
                  </span>
                  <span>Methods: {item.config.allowedHttpMethods.join(', ')}</span>
                  <span>
                    Commission Event: <strong className="text-[#0F1B2D]">{item.config.commissionEventMode}</strong>
                  </span>
                  <span>
                    IP Allowlist:{' '}
                    {item.config.allowedSourceIps.length > 0
                      ? `${item.config.allowedSourceIps.length} IP(s)`
                      : 'Open (Authenticated)'}
                  </span>
                </div>

                {item.config.notes && <p className="text-xs text-[#5B6472] max-w-3xl">{item.config.notes}</p>}
              </div>

              {canManage && (
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  className={`px-3.5 py-1.5 text-xs font-mono uppercase tracking-wider border cursor-pointer ${
                    isEditing
                      ? 'bg-[#FAF9F7] text-[#0F1B2D] border-[#0F1B2D]'
                      : 'bg-[#0F1B2D] text-white border-[#0F1B2D] hover:bg-[#1A2B44]'
                  }`}
                >
                  {isEditing ? 'Close Configuration' : 'Configure Settings'}
                </button>
              )}
            </div>

            {/* Secret Readiness & Event Telemetry */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-[#FAF9F7] border border-[#E6E2DA] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono uppercase text-[#0F1B2D] font-semibold">
                    Server Secret Readiness (Values Never Exposed)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(secretCommands, 'Wrangler secret commands')}
                    className="text-[10px] font-mono text-[#1A4B84] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" /> Copy wrangler commands
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 border ${
                      item.secrets.authTokenConfigured
                        ? 'bg-[#ECFDF3] text-[#146C43] border-[#A7F3D0]'
                        : 'bg-[#FEF2F2] text-[#B42318] border-[#FECACA]'
                    }`}
                  >
                    {item.secrets.authTokenEnvVar}: {item.secrets.authTokenConfigured ? 'SET' : 'MISSING'}
                  </span>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 border ${
                      item.secrets.idHashSecretConfigured
                        ? 'bg-[#ECFDF3] text-[#146C43] border-[#A7F3D0]'
                        : 'bg-[#FEF2F2] text-[#B42318] border-[#FECACA]'
                    }`}
                  >
                    {item.secrets.idHashSecretEnvVar}: {item.secrets.idHashSecretConfigured ? 'SET' : 'MISSING'}
                  </span>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 border ${
                      item.secrets.authTokenPreviousConfigured
                        ? 'bg-[#EFF6FF] text-[#1A4B84] border-[#BFDBFE]'
                        : 'bg-white text-[#5B6472] border-[#E6E2DA]'
                    }`}
                  >
                    {item.secrets.authTokenPreviousEnvVar}:{' '}
                    {item.secrets.authTokenPreviousConfigured ? 'ROTATION ACTIVE' : 'OPTIONAL'}
                  </span>
                </div>
                <p className="text-[11px] text-[#5B6472]">
                  {item.secrets.liveReady ? (
                    <span className="text-[#146C43] inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Live secrets present — endpoint ready to authenticate
                      postbacks.
                    </span>
                  ) : (
                    <span>
                      Fail-closed active (HTTP 503) until both required Cloudflare Worker Secrets are configured.
                    </span>
                  )}
                </p>
              </div>

              <div className="bg-[#FAF9F7] border border-[#E6E2DA] p-4 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase text-[#0F1B2D] font-semibold">
                  <span>Postback Event Telemetry</span>
                  <span className="font-normal text-[#5B6472]">
                    Last event: {item.eventStats.lastReceivedAt || 'None yet'}
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center font-mono">
                  {[
                    { label: 'Leads', val: item.eventStats.leadCount },
                    { label: 'Regs', val: item.eventStats.registrationCount },
                    { label: 'FTDs', val: item.eventStats.ftdCount },
                    { label: 'Qual CPA', val: item.eventStats.qualifiedCpaCount },
                    { label: 'Comm', val: item.eventStats.commissionAuditCount },
                    { label: 'Rejected', val: item.eventStats.rejectedCount },
                  ].map((s) => (
                    <div key={s.label} className="bg-white border border-[#E6E2DA] py-1.5 px-1">
                      <span className="block text-[9px] uppercase text-[#5B6472]">{s.label}</span>
                      <span className="text-sm font-semibold text-[#0F1B2D] tabular-nums">{s.val}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Inline Edit Form */}
            {isEditing && canManage && (
              <div className="border border-[#1A4B84] bg-[#F8FAFC] p-5">
                <CellxpertConfigForm
                  draft={draft}
                  onChange={setDraft}
                  saving={savingSlug === item.brokerSlug}
                  onSubmit={() => handleSave(item.brokerSlug, draft)}
                />
              </div>
            )}

            {/* Ready-to-Paste Postback URL Templates */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="text-xs font-mono uppercase font-semibold text-[#0F1B2D]">
                  Ready-to-Paste Cellxpert Portal Postback URL Templates
                </h5>
                <span className="text-[11px] text-[#5B6472]">
                  Replace <code className="font-mono bg-[#F4F2ED] px-1">&lt;{item.secrets.authTokenEnvVar}&gt;</code>{' '}
                  in the broker portal with the secret stored in Cloudflare Workers.
                </span>
              </div>
              <div className="divide-y divide-[#EEEAE2] border border-[#E6E2DA]">
                {item.templates.map((tpl) => (
                  <div key={tpl.event} className="p-3 bg-white space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[#0F1B2D]">{tpl.label}</span>
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 bg-[#FAF9F7] border border-[#E6E2DA] text-[#5B6472]">
                          event={tpl.event}
                        </span>
                        <span
                          className={`text-[10px] font-mono uppercase px-1.5 py-0.5 border ${
                            tpl.enabled
                              ? 'bg-[#ECFDF3] text-[#146C43] border-[#A7F3D0]'
                              : 'bg-[#F3F4F6] text-[#6B7280] border-[#D1D5DB]'
                          }`}
                        >
                          {tpl.enabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(tpl.urlTemplate, `${item.brokerName} ${tpl.label} URL`)}
                        className="border border-[#D7D2C8] bg-white px-2.5 py-1 text-[11px] font-mono text-[#1A4B84] hover:bg-[#F9F8F6] flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" /> Copy Template
                      </button>
                    </div>
                    <code className="block text-[11px] font-mono bg-[#FAF9F7] border border-[#EEEAE2] px-2.5 py-1.5 text-[#0F1B2D] break-all select-all">
                      {tpl.urlTemplate}
                    </code>
                    <p className="text-[11px] text-[#5B6472]">{tpl.accountingEffect}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CellxpertConfigForm({
  draft,
  onChange,
  saving,
  onSubmit,
}: {
  draft: EditDraft;
  onChange: (next: EditDraft) => void;
  saving: boolean;
  onSubmit: () => void;
}) {
  const revshareAllowed =
    draft.commissionModel === 'revshare_only' || draft.commissionModel === 'hybrid';

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="space-y-4"
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">Affiliate ID</label>
          <input
            type="text"
            value={draft.affiliateId}
            onChange={(e) => onChange({ ...draft, affiliateId: e.target.value })}
            placeholder="e.g. 43599"
            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs font-mono"
          />
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
            Connection Status
          </label>
          <select
            value={draft.connectionStatus}
            onChange={(e) =>
              onChange({ ...draft, connectionStatus: e.target.value as ProviderConnectionStatus })
            }
            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="not_configured">Not Configured</option>
            <option value="awaiting_confirmation">Awaiting Confirmation</option>
            <option value="connected">Connected</option>
            <option value="disabled">Disabled</option>
            <option value="error">Error</option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
            Settlement Currency (ISO-3)
          </label>
          <input
            type="text"
            maxLength={3}
            value={draft.settlementCurrency}
            onChange={(e) => {
              const val = e.target.value.toUpperCase().replace(/[^A-Z]/g, '');
              onChange({
                ...draft,
                settlementCurrency: val,
                currencyConfirmed: val.length === 3 ? draft.currencyConfirmed : false,
                qualifiedCpaRecognizeEarnings: val.length === 3 ? draft.qualifiedCpaRecognizeEarnings : false,
              });
            }}
            placeholder="Blank until confirmed (e.g. USD)"
            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs font-mono uppercase"
          />
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
            Commission Model
          </label>
          <select
            value={draft.commissionModel}
            onChange={(e) => {
              const nextModel = e.target.value as CellxpertCommissionModel;
              const allowsRevshare = nextModel === 'revshare_only' || nextModel === 'hybrid';
              onChange({
                ...draft,
                commissionModel: nextModel,
                commissionEventMode:
                  !allowsRevshare && draft.commissionEventMode === 'revshare'
                    ? 'audit_only'
                    : draft.commissionEventMode,
              });
            }}
            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="cpa_only">CPA Only</option>
            <option value="cpa_plus_sub_affiliate">CPA + Sub-Affiliate</option>
            <option value="revshare_only">RevShare Only</option>
            <option value="hybrid">Hybrid (CPA + RevShare)</option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
            Sub-Affiliate Rate % (Optional)
          </label>
          <input
            type="number"
            min={0}
            max={100}
            step="0.1"
            value={draft.subAffiliateRatePercent}
            onChange={(e) => onChange({ ...draft, subAffiliateRatePercent: e.target.value })}
            placeholder="e.g. 10"
            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs font-mono"
          />
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
            Commission Event Behaviour
          </label>
          <select
            value={draft.commissionEventMode}
            onChange={(e) =>
              onChange({
                ...draft,
                commissionEventMode: e.target.value as CellxpertCommissionEventMode,
              })
            }
            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="audit_only">{COMMISSION_MODE_LABELS.audit_only}</option>
            <option value="cpa_fallback_if_no_qualified_cpa">
              {COMMISSION_MODE_LABELS.cpa_fallback_if_no_qualified_cpa}
            </option>
            <option value="revshare" disabled={!revshareAllowed}>
              {COMMISSION_MODE_LABELS.revshare}
            </option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
            Reconciliation Rule
          </label>
          <select
            value={draft.reconciliationMode}
            onChange={(e) =>
              onChange({
                ...draft,
                reconciliationMode: e.target.value as EditDraft['reconciliationMode'],
              })
            }
            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="postback_indicative_reconcile_statements">
              API / CSV / Email statements supersede postbacks (Recommended)
            </option>
            <option value="postback_primary">Postback primary</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
            Optional Allowed Source IPs (comma-separated; leave blank until broker confirms static IPs)
          </label>
          <input
            type="text"
            value={draft.allowedSourceIpsText}
            onChange={(e) => onChange({ ...draft, allowedSourceIpsText: e.target.value })}
            placeholder="e.g. 203.0.113.10, 198.51.100.24"
            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs font-mono"
          />
        </div>
      </div>

      {/* Safeguard & Protocol Toggles */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-white border border-[#E6E2DA] p-3.5 text-xs">
        <div className="space-y-2">
          <p className="text-[10px] font-mono uppercase text-[#5B6472] font-semibold">
            Accounting &amp; Currency Controls
          </p>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => onChange({ ...draft, enabled: e.target.checked })}
            />
            <span>Endpoint Enabled (uncheck to fail-closed with HTTP 403)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.currencyConfirmed}
              disabled={draft.settlementCurrency.trim().length !== 3}
              onChange={(e) =>
                onChange({
                  ...draft,
                  currencyConfirmed: e.target.checked,
                  qualifiedCpaRecognizeEarnings: e.target.checked
                    ? draft.qualifiedCpaRecognizeEarnings
                    : false,
                })
              }
            />
            <span>Settlement currency formally confirmed by broker</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.qualifiedCpaRecognizeEarnings}
              disabled={!draft.currencyConfirmed}
              onChange={(e) =>
                onChange({ ...draft, qualifiedCpaRecognizeEarnings: e.target.checked })
              }
            />
            <span>Recognise Qualified CPA as indicative pending earnings</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.requireTransactionIdForCommission}
              onChange={(e) =>
                onChange({ ...draft, requireTransactionIdForCommission: e.target.checked })
              }
            />
            <span>Require unique transaction ID (txid) before recognising Commission earnings</span>
          </label>
        </div>

        <div className="space-y-2">
          <p className="text-[10px] font-mono uppercase text-[#5B6472] font-semibold">
            Enabled Postback Events &amp; HTTP Methods
          </p>
          <div className="flex flex-wrap gap-3">
            {(
              [
                ['lead', 'Lead'],
                ['registration', 'Registration'],
                ['ftd', 'FTD'],
                ['qualified_cpa', 'Qualified CPA'],
                ['commission', 'Commission'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.enabledEvents[key]}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      enabledEvents: { ...draft.enabledEvents, [key]: e.target.checked },
                    })
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <div className="flex items-center gap-4 pt-1 border-t border-[#EEEAE2]">
            <span className="text-[10px] font-mono uppercase text-[#5B6472]">Allowed HTTP Methods:</span>
            <label className="flex items-center gap-1.5 cursor-pointer font-mono">
              <input
                type="checkbox"
                checked={draft.allowGet}
                onChange={(e) => onChange({ ...draft, allowGet: e.target.checked })}
              />
              GET
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer font-mono">
              <input
                type="checkbox"
                checked={draft.allowPost}
                onChange={(e) => onChange({ ...draft, allowPost: e.target.checked })}
              />
              POST
            </label>
          </div>
        </div>
      </div>

      <div>
        <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
          Operational &amp; Broker Confirmation Notes
        </label>
        <textarea
          rows={2}
          value={draft.notes}
          onChange={(e) => onChange({ ...draft, notes: e.target.value })}
          className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
        />
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="bg-[#0F1B2D] text-white px-4 py-2 text-xs font-mono uppercase tracking-wider hover:bg-[#1A2B44] disabled:opacity-50 cursor-pointer"
        >
          {saving ? 'Saving...' : 'Save Cellxpert Configuration'}
        </button>
      </div>
    </form>
  );
}
