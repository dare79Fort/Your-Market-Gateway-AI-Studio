import React, { useMemo, useState } from 'react';
import { BarChart3, Check, Copy, ExternalLink, Link2, ShieldCheck } from 'lucide-react';
import {
  ANALYTICS_EVENT_CATALOG,
  CAMPAIGN_LANDING_PATHS,
  EXAMPLE_CAMPAIGN_PRESETS,
  GA4_CONFIG,
  buildCampaignUrl,
  isApprovedProductionHostname,
} from '../../../shared/analytics/config';
import { getAnalyticsRuntimeStatus } from '../../lib/analytics';

interface WebsiteAnalyticsPanelProps {
  onNotify?: (type: 'ok' | 'err', text: string) => void;
  onNavigateTab?: (tab: 'reports' | 'integrations') => void;
}

export function WebsiteAnalyticsPanel({ onNotify, onNavigateTab }: WebsiteAnalyticsPanelProps) {
  const [subTab, setSubTab] = useState<'overview' | 'campaigns' | 'events'>('overview');

  // Campaign URL builder form state
  const [selectedPath, setSelectedPath] = useState<string>('/compare');
  const [customPath, setCustomPath] = useState<string>('');
  const [utmSource, setUtmSource] = useState<string>('youtube');
  const [utmMedium, setUtmMedium] = useState<string>('video');
  const [utmCampaign, setUtmCampaign] = useState<string>('your_trade_mentor_broker_comparison');
  const [utmContent, setUtmContent] = useState<string>('video_description');
  const [utmTerm, setUtmTerm] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const runtime = getAnalyticsRuntimeStatus();
  const isProdHost = isApprovedProductionHostname(runtime.hostname);

  const effectivePath = customPath.trim() || selectedPath;
  const builtCampaign = useMemo(
    () =>
      buildCampaignUrl({
        path: effectivePath,
        utm_source: utmSource,
        utm_medium: utmMedium,
        utm_campaign: utmCampaign,
        utm_content: utmContent,
        utm_term: utmTerm,
      }),
    [effectivePath, utmSource, utmMedium, utmCampaign, utmContent, utmTerm]
  );

  const handleCopy = async (text: string, id: string, label: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
      onNotify?.('ok', `Copied ${label} to clipboard.`);
    } catch {
      onNotify?.('err', 'Clipboard access was blocked by the browser. Select and copy the URL manually.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-[#E6E2DA] border-t-2 border-t-[#C4A269] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#365B78]">
            Website Analytics, Visitor Intelligence &amp; Campaign Attribution
          </p>
          <h2 className="font-serif text-2xl text-[#0F1B2D]">
            Google Analytics 4 Configuration &amp; UTM Campaign Builder
          </h2>
          <p className="text-xs text-[#475569] leading-relaxed">
            Direct, privacy-conscious GA4 integration (<span className="font-mono text-[#0F1B2D]">{GA4_CONFIG.measurementId}</span>) restricted strictly to consented visitors on approved public <span className="font-mono text-[#0F1B2D]">yourmarketgateway.com</span> pages. Admin Portal routes and authenticated admin sessions are always excluded. Live visitor metrics are viewed directly inside Google Analytics—no fabricated or mock statistics are displayed here.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href={GA4_CONFIG.dashboardUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F1B2D] hover:bg-[#365B78] transition-colors whitespace-nowrap"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Open Google Analytics 4</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E6E2DA] pb-3">
        {[
          { id: 'overview' as const, label: 'GA4 Status & Measurement Layers' },
          { id: 'campaigns' as const, label: 'Campaign URL Builder & Presets' },
          { id: 'events' as const, label: `Documented Events (${ANALYTICS_EVENT_CATALOG.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-3.5 py-2 text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
              subTab === tab.id
                ? 'bg-[#0F1B2D] text-white border-[#0F1B2D]'
                : 'bg-white text-[#2C3545] border-[#D7D2C8] hover:border-[#0F1B2D]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SUB-TAB 1: OVERVIEW, CONFIGURATION STATUS & THREE-LAYER DISTINCTION */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Confirmed GA4 Property Details */}
            <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-serif text-lg text-[#0F1B2D]">Confirmed GA4 Property Details</h3>
                <span className="text-xs font-mono font-semibold text-[#146C43]">
                  Configured (Free Tier)
                </span>
              </div>
              <dl className="divide-y divide-[#EEEAE2] text-xs">
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-[#5B6472]">Google Analytics Account</dt>
                  <dd className="text-[#0F1B2D] font-medium text-right">{GA4_CONFIG.accountName}</dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-[#5B6472]">Property Name</dt>
                  <dd className="text-[#0F1B2D] font-medium text-right">{GA4_CONFIG.propertyName}</dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-[#5B6472]">GA4 Measurement ID</dt>
                  <dd className="text-[#0F1B2D] font-mono font-semibold text-right tabular-nums">
                    {GA4_CONFIG.measurementId}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-[#5B6472]">Web Data Stream ID</dt>
                  <dd className="text-[#0F1B2D] font-mono text-right tabular-nums">
                    {GA4_CONFIG.streamId}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-[#5B6472]">Reporting Time Zone &amp; Currency</dt>
                  <dd className="text-[#0F1B2D] text-right">
                    {GA4_CONFIG.reportingTimeZone} · {GA4_CONFIG.reportingCurrency}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-[#5B6472]">Approved Production Hostnames</dt>
                  <dd className="text-[#0F1B2D] font-mono text-right">
                    {GA4_CONFIG.approvedHostnames.join(', ')}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Runtime Guardrails & Privacy Enforcement */}
            <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#365B78]" />
                <h3 className="font-serif text-lg text-[#0F1B2D]">Privacy &amp; Environment Safeguards</h3>
              </div>
              <dl className="divide-y divide-[#EEEAE2] text-xs">
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-[#5B6472]">Current Browser Hostname</dt>
                  <dd className="text-[#0F1B2D] font-mono text-right">
                    {runtime.hostname || 'unknown'} ({isProdHost ? 'Production Host' : 'Non-Production — Blocked'})
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-[#5B6472]">Admin Portal Collection</dt>
                  <dd className="text-[#146C43] font-medium text-right">
                    Excluded (/admin* &amp; authenticated sessions blocked)
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-[#5B6472]">Consent Mode</dt>
                  <dd className="text-[#0F1B2D] text-right">
                    Opt-in before load · No script/cookies before acceptance
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-[#5B6472]">Ad Personalisation &amp; Google Signals</dt>
                  <dd className="text-[#0F1B2D] text-right">Disabled in gtag configuration</dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-[#5B6472]">SPA Navigation Tracking</dt>
                  <dd className="text-[#0F1B2D] text-right">
                    Manual deduplicated page_view (send_page_view: false)
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-[#5B6472]">Tag Manager / Paid Platforms</dt>
                  <dd className="text-[#0F1B2D] text-right">None (direct gtag.js only)</dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Three-Layer Measurement Distinction */}
          <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-lg text-[#0F1B2D]">
                  Measurement Sources: Cloudflare vs. GA4 vs. Confirmed Affiliate Reporting
                </h3>
                <p className="text-xs text-[#5B6472] mt-1">
                  Each reporting layer answers a distinct operational question. Never treat outbound clicks in GA4 as broker-confirmed registrations or revenue.
                </p>
              </div>
              {onNavigateTab && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('reports')}
                    className="px-3 py-1.5 text-xs font-medium border border-[#D7D2C8] text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                  >
                    Open Commercial Reports
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('integrations')}
                    className="px-3 py-1.5 text-xs font-medium border border-[#D7D2C8] text-[#0F1B2D] hover:bg-[#F3F1EC] cursor-pointer"
                  >
                    Open Affiliate Integrations
                  </button>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E6E2DA] bg-[#F8F7F3] text-[#5B6472] font-mono uppercase">
                    <th className="py-2.5 px-3">Source</th>
                    <th className="py-2.5 px-3">Authoritative For</th>
                    <th className="py-2.5 px-3">Consent / Coverage</th>
                    <th className="py-2.5 px-3">Explicit Limitation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEEAE2] text-[#2C3545]">
                  <tr>
                    <td className="py-3 px-3 font-semibold text-[#0F1B2D] whitespace-nowrap">
                      Cloudflare Analytics
                    </td>
                    <td className="py-3 px-3">
                      Edge HTTP requests, bandwidth, cache hit ratio, DNS/WAF activity, and aggregate server-side traffic volume.
                    </td>
                    <td className="py-3 px-3">Infrastructure-level (no analytics cookies required).</td>
                    <td className="py-3 px-3">
                      Does not measure client-side React interactions, UTM campaign funnels, or broker commissions.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-3 font-semibold text-[#0F1B2D] whitespace-nowrap">
                      Google Analytics 4 ({GA4_CONFIG.measurementId})
                    </td>
                    <td className="py-3 px-3">
                      Active users, new vs. returning visitors, sessions, countries, device categories, organic/referral/social/UTM acquisition, calculator usage, and outbound <span className="font-mono">affiliate_link_click</span> intent.
                    </td>
                    <td className="py-3 px-3">Consented public visitors on production hostnames only.</td>
                    <td className="py-3 px-3">
                      Cannot verify broker-side account openings, KYC completion, deposits, or earned commissions.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-3 font-semibold text-[#0F1B2D] whitespace-nowrap">
                      YMG Affiliate Integrations &amp; Commercial Reports
                    </td>
                    <td className="py-3 px-3">
                      Authoritative commercial outcomes: broker-confirmed registrations, qualified referrals, funded accounts, confirmed commissions, and payouts (original currencies preserved).
                    </td>
                    <td className="py-3 px-3">Broker/network APIs, signed webhooks, CSV &amp; email imports.</td>
                    <td className="py-3 px-3">
                      Reflects partner-reported commercial outcomes rather than pre-click website browsing behaviour.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Future Read-Only GA4 Data API Assessment */}
          <div className="bg-white border border-[#E6E2DA] p-6 space-y-2.5">
            <h3 className="font-serif text-lg text-[#0F1B2D]">
              Future Read-Only Google Analytics Data API Assessment
            </h3>
            <p className="text-xs text-[#334155] leading-relaxed">
              The <strong>Google Analytics Data API v1</strong> can be integrated in a future phase without any paid subscription (standard GA4 properties include free daily/hourly API token quotas suitable for low-volume admin summaries). Implementing it cleanly on Cloudflare Workers requires creating a read-only Google Cloud service account granted the <span className="font-mono">Viewer</span> role on property <span className="font-mono">{GA4_CONFIG.propertyName}</span>, signing short-lived OAuth2 JWT assertions with Web Crypto, and storing the service account key as a Cloudflare Worker secret. In accordance with Phase 4B.4 scope, no Google Cloud credentials or external auth flows have been introduced yet—use the direct Google Analytics 4 dashboard link above for live reporting.
            </p>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: MARKETING CAMPAIGN URL BUILDER & DOCUMENTED PRESETS */}
      {subTab === 'campaigns' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E6E2DA] p-6 space-y-5">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#365B78]" />
              <h3 className="font-serif text-lg text-[#0F1B2D]">Marketing Campaign UTM URL Builder</h3>
            </div>
            <p className="text-xs text-[#475569] leading-relaxed">
              Build clean, validated inbound campaign URLs for <span className="font-mono">https://yourmarketgateway.com</span>. Never attach UTM parameters to internal navigation links or modify external broker affiliate URLs.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <label htmlFor="utm-dest-select" className="block font-mono uppercase text-[#5B6472] mb-1">
                  YMG Destination Page
                </label>
                <select
                  id="utm-dest-select"
                  value={selectedPath}
                  onChange={(e) => {
                    setSelectedPath(e.target.value);
                    setCustomPath('');
                  }}
                  className="w-full border border-[#D7D2C8] bg-[#FCFBF9] px-3 py-2 text-[#0F1B2D] focus:bg-white focus:border-[#365B78]"
                >
                  {CAMPAIGN_LANDING_PATHS.map((p) => (
                    <option key={p.path} value={p.path}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="utm-custom-path" className="block font-mono uppercase text-[#5B6472] mb-1">
                  Or Custom Public Path (Optional)
                </label>
                <input
                  id="utm-custom-path"
                  type="text"
                  value={customPath}
                  onChange={(e) => setCustomPath(e.target.value)}
                  placeholder="/brokers/pepperstone or /education/..."
                  className="w-full border border-[#D7D2C8] bg-[#FCFBF9] px-3 py-2 text-[#0F1B2D] font-mono focus:bg-white focus:border-[#365B78]"
                />
              </div>

              <div>
                <label htmlFor="utm-source" className="block font-mono uppercase text-[#5B6472] mb-1">
                  utm_source *
                </label>
                <input
                  id="utm-source"
                  type="text"
                  value={utmSource}
                  onChange={(e) => setUtmSource(e.target.value)}
                  placeholder="youtube, telegram, newsletter, x"
                  className="w-full border border-[#D7D2C8] bg-[#FCFBF9] px-3 py-2 text-[#0F1B2D] font-mono focus:bg-white focus:border-[#365B78]"
                />
              </div>

              <div>
                <label htmlFor="utm-medium" className="block font-mono uppercase text-[#5B6472] mb-1">
                  utm_medium *
                </label>
                <input
                  id="utm-medium"
                  type="text"
                  value={utmMedium}
                  onChange={(e) => setUtmMedium(e.target.value)}
                  placeholder="video, community, email, organic_social"
                  className="w-full border border-[#D7D2C8] bg-[#FCFBF9] px-3 py-2 text-[#0F1B2D] font-mono focus:bg-white focus:border-[#365B78]"
                />
              </div>

              <div>
                <label htmlFor="utm-campaign" className="block font-mono uppercase text-[#5B6472] mb-1">
                  utm_campaign *
                </label>
                <input
                  id="utm-campaign"
                  type="text"
                  value={utmCampaign}
                  onChange={(e) => setUtmCampaign(e.target.value)}
                  placeholder="your_trade_mentor_broker_comparison"
                  className="w-full border border-[#D7D2C8] bg-[#FCFBF9] px-3 py-2 text-[#0F1B2D] font-mono focus:bg-white focus:border-[#365B78]"
                />
              </div>

              <div>
                <label htmlFor="utm-content" className="block font-mono uppercase text-[#5B6472] mb-1">
                  utm_content (Optional)
                </label>
                <input
                  id="utm-content"
                  type="text"
                  value={utmContent}
                  onChange={(e) => setUtmContent(e.target.value)}
                  placeholder="video_description, pinned_post"
                  className="w-full border border-[#D7D2C8] bg-[#FCFBF9] px-3 py-2 text-[#0F1B2D] font-mono focus:bg-white focus:border-[#365B78]"
                />
              </div>

              <div className="md:col-span-2 lg:col-span-3">
                <label htmlFor="utm-term" className="block font-mono uppercase text-[#5B6472] mb-1">
                  utm_term (Optional)
                </label>
                <input
                  id="utm-term"
                  type="text"
                  value={utmTerm}
                  onChange={(e) => setUtmTerm(e.target.value)}
                  placeholder="Optional topic or keyword label (never personal info)"
                  className="w-full border border-[#D7D2C8] bg-[#FCFBF9] px-3 py-2 text-[#0F1B2D] font-mono focus:bg-white focus:border-[#365B78]"
                />
              </div>
            </div>

            {/* Generated URL Preview */}
            <div className="bg-[#F8F7F3] border border-[#E6E2DA] p-4 space-y-2">
              <p className="text-[11px] font-mono uppercase text-[#5B6472]">Generated Campaign URL</p>
              {builtCampaign.ok ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <code className="text-xs font-mono text-[#0F1B2D] break-all">
                    {builtCampaign.url}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(builtCampaign.url, 'custom-builder', 'campaign URL')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F1B2D] hover:bg-[#365B78] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedId === 'custom-builder' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy URL</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <p className="text-xs text-[#B42318]">{builtCampaign.error}</p>
              )}
            </div>
          </div>

          {/* Documented Example Campaign URLs */}
          <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
            <h3 className="font-serif text-lg text-[#0F1B2D]">
              Documented Campaign URL Templates (Ready to Copy)
            </h3>
            <div className="divide-y divide-[#EEEAE2]">
              {EXAMPLE_CAMPAIGN_PRESETS.map((preset) => (
                <div key={preset.id} className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#0F1B2D]">{preset.label}</span>
                      <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                      <span className="font-mono text-[#365B78]">{preset.channel}</span>
                    </div>
                    <p className="text-xs text-[#5B6472]">{preset.description}</p>
                    <p className="text-[11px] font-mono text-[#2C3545] break-all pt-0.5">
                      {preset.url}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPath(preset.input.path);
                        setCustomPath('');
                        setUtmSource(preset.input.utm_source);
                        setUtmMedium(preset.input.utm_medium);
                        setUtmCampaign(preset.input.utm_campaign);
                        setUtmContent(preset.input.utm_content || '');
                        setUtmTerm(preset.input.utm_term || '');
                      }}
                      className="px-3 py-1.5 text-xs font-medium border border-[#D7D2C8] text-[#0F1B2D] hover:bg-[#F3F1EC] whitespace-nowrap cursor-pointer"
                    >
                      Load in Builder
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(preset.url, preset.id, preset.label)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F1B2D] hover:bg-[#365B78] whitespace-nowrap cursor-pointer"
                    >
                      {copiedId === preset.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === preset.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: DOCUMENTED YMG GA4 EVENTS */}
      {subTab === 'events' && (
        <div className="bg-white border border-[#E6E2DA] p-6 space-y-4">
          <div>
            <h3 className="font-serif text-lg text-[#0F1B2D]">
              YMG Custom GA4 Event Specification ({ANALYTICS_EVENT_CATALOG.length} Events)
            </h3>
            <p className="text-xs text-[#5B6472] mt-1">
              Every event is validated against a strict parameter allowlist and scrubbed for personal information, credentials, raw free-text queries, and calculator financial inputs before dispatch.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E6E2DA] bg-[#F8F7F3] text-[#5B6472] font-mono uppercase">
                  <th className="py-2.5 px-3">Event Name</th>
                  <th className="py-2.5 px-3">Purpose &amp; Trigger</th>
                  <th className="py-2.5 px-3">Allowed Parameters</th>
                  <th className="py-2.5 px-3">Privacy Guardrail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEEAE2] text-[#2C3545]">
                {ANALYTICS_EVENT_CATALOG.map((def) => (
                  <tr key={def.event} className="align-top">
                    <td className="py-3 px-3 font-mono font-semibold text-[#0F1B2D] whitespace-nowrap">
                      {def.event}
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-medium text-[#0F1B2D]">{def.purpose}</p>
                      <p className="text-[#5B6472] mt-0.5">{def.trigger}</p>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-[#365B78]">
                      {def.allowedParams.join(', ')}
                    </td>
                    <td className="py-3 px-3 text-[#475569]">{def.privacyNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
