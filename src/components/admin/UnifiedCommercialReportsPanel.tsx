import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Info, RefreshCw } from 'lucide-react';
import { apiGet } from '../../lib/api';
import type { UnifiedCommercialReport } from '../../../shared/integrations/types';

interface Props {
  adminToken: string;
  brokers: Array<{ slug: string; name: string }>;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

function fmtCount(val: number | null): string {
  if (val === null || val === undefined) return 'Unavailable';
  return val.toLocaleString();
}

function fmtMoney(val: number | null, currency: string): string {
  if (val === null || val === undefined) return 'Unavailable';
  return `${currency} ${val.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function UnifiedCommercialReportsPanel({ adminToken, brokers, onNotify }: Props) {
  const [preset, setPreset] = useState<'daily' | 'weekly' | 'monthly' | 'annual' | 'custom'>('monthly');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date(Date.now() - 29 * 86400_000);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [brokerSlug, setBrokerSlug] = useState('');
  const [displayCurrency, setDisplayCurrency] = useState('');
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<UnifiedCommercialReport | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ preset });
      if (preset === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }
      if (brokerSlug) qs.set('brokerSlug', brokerSlug);
      if (displayCurrency) qs.set('displayCurrency', displayCurrency);
      const data = await apiGet<UnifiedCommercialReport>(`/api/admin/reports/unified?${qs.toString()}`, adminToken);
      setReport(data);
    } catch (err: any) {
      onNotify('err', err?.message || 'Unable to load unified commercial report.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, preset, startDate, endDate, brokerSlug, displayCurrency, onNotify]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  return (
    <div className="bg-white border border-[#E6E2DA] p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EEEAE2] pb-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#5B6472]">
            Unified Multi-Broker Affiliate Performance
          </p>
          <h2 className="mt-1 font-serif text-xl text-[#0F1B2D] flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#1A4B84]" /> Consolidated Commercial Reporting
          </h2>
          <p className="mt-1 text-xs text-[#5B6472] max-w-2xl">
            Aggregates deduplicated performance data across API-connected brokers, signed webhooks, CSV exports, and
            structured email reports. Original reporting currencies are always preserved; unavailable fields display
            explicitly as &ldquo;Unavailable&rdquo; rather than zero.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadReport()}
          disabled={loading}
          className="border border-[#D7D2C8] px-3 py-1.5 text-xs font-mono text-[#0F1B2D] hover:bg-[#F9F8F6] flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">Period</label>
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as any)}
            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="daily">Daily (Today)</option>
            <option value="weekly">Weekly (7 Days)</option>
            <option value="monthly">Monthly (30 Days)</option>
            <option value="annual">Annual (365 Days)</option>
            <option value="custom">Custom Range</option>
          </select>
        </div>

        {preset === 'custom' && (
          <>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full border border-[#D7D2C8] px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full border border-[#D7D2C8] px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
          </>
        )}

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">Broker Filter</label>
          <select
            value={brokerSlug}
            onChange={(e) => setBrokerSlug(e.target.value)}
            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">All Brokers (Consolidated)</option>
            {brokers.map((b) => (
              <option key={b.slug} value={b.slug}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#5B6472] mb-1">
            Indicative Conversion
          </label>
          <select
            value={displayCurrency}
            onChange={(e) => setDisplayCurrency(e.target.value)}
            className="w-full border border-[#D7D2C8] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">Original Currencies Only</option>
            <option value="GBP">Show Calculated GBP Estimate</option>
            <option value="USD">Show Calculated USD Estimate</option>
            <option value="EUR">Show Calculated EUR Estimate</option>
            <option value="AUD">Show Calculated AUD Estimate</option>
          </select>
        </div>
      </div>

      {report && (
        <>
          <div className="bg-[#FAF9F7] border border-[#E6E2DA] px-3.5 py-2.5 text-xs text-[#4A5568] flex items-start gap-2">
            <Info className="w-4 h-4 text-[#1A4B84] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div>
                <span className="font-mono text-[#0F1B2D]">
                  Window: {report.range.startDate} → {report.range.endDate}
                </span>{' '}
                · {report.conversionMethodologyNote}
              </div>
              {report.reconciliation && (
                <div className="text-[11px] text-[#2C3545]">
                  <span className="font-mono uppercase text-[10px] text-[#0F1B2D] font-semibold">
                    Source Reconciliation:
                  </span>{' '}
                  {report.reconciliation.precedenceRule}
                  {report.reconciliation.suppressedOverlappingWebhookRows > 0 && (
                    <span className="ml-1.5 font-mono text-[#146C43]">
                      ({report.reconciliation.suppressedOverlappingWebhookRows} overlapping postback row
                      {report.reconciliation.suppressedOverlappingWebhookRows === 1 ? '' : 's'} automatically
                      suppressed in favour of authoritative statements)
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            {[
              { label: 'Clicks', value: fmtCount(report.summary.clicks) },
              { label: 'Registrations', value: fmtCount(report.summary.registrations) },
              { label: 'Qualified Conv.', value: fmtCount(report.summary.qualifiedConversions) },
              { label: 'FTDs', value: fmtCount(report.summary.ftdCount) },
              {
                label: 'Trading Volume',
                value:
                  report.summary.tradingVolume === null
                    ? 'Unavailable'
                    : `${report.summary.tradingVolume.toLocaleString()} lots`,
              },
            ].map((k) => (
              <div key={k.label} className="border-t border-[#E6E2DA] pt-2.5">
                <p className="text-[10px] font-mono uppercase text-[#5B6472]">{k.label}</p>
                <p
                  className={`mt-1 font-serif text-2xl tabular-nums ${
                    k.value === 'Unavailable' ? 'text-[#8C96A5] text-base font-mono' : 'text-[#0F1B2D]'
                  }`}
                >
                  {k.value}
                </p>
              </div>
            ))}
          </div>

          {/* Actual Provider-Reported Currencies */}
          <div className="space-y-2">
            <h3 className="text-xs font-mono uppercase text-[#0F1B2D] font-semibold">
              Actual Provider-Reported Commissions (Original Currencies Preserved)
            </h3>
            {report.summary.byCurrency.length === 0 ? (
              <p className="text-xs text-[#5B6472] border border-[#EEEAE2] p-4 bg-[#FAF9F7]">
                No genuinely reported affiliate performance metrics recorded for this date range yet. Connect a broker
                API, receive a signed S2S postback, or import a partner CSV/email statement in the{' '}
                <strong>Affiliate Integrations</strong> tab.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E6E2DA] font-mono text-[10px] uppercase text-[#5B6472]">
                      <th className="py-2 pr-3">Currency</th>
                      <th className="py-2 pr-3">CPA</th>
                      <th className="py-2 pr-3">Rev-Share</th>
                      <th className="py-2 pr-3">Pending (Indicative)</th>
                      <th className="py-2 pr-3">Approved</th>
                      <th className="py-2">Paid (Settled)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEEAE2] font-mono tabular-nums">
                    {report.summary.byCurrency.map((c) => (
                      <tr key={c.currency}>
                        <td className="py-2 pr-3 font-semibold text-[#0F1B2D]">{c.currency}</td>
                        <td className="py-2 pr-3">{fmtMoney(c.cpaCommission, c.currency)}</td>
                        <td className="py-2 pr-3">{fmtMoney(c.revshareCommission, c.currency)}</td>
                        <td className="py-2 pr-3">{fmtMoney(c.pendingCommission, c.currency)}</td>
                        <td className="py-2 pr-3 text-[#1A4B84]">{fmtMoney(c.approvedCommission, c.currency)}</td>
                        <td className="py-2 text-[#146C43]">{fmtMoney(c.paidCommission, c.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Calculated Indicative Conversion (Clearly Separated) */}
          {report.summary.calculatedDisplayCurrencyTotals && (
            <div className="bg-[#EFF6FF] border border-[#BFDBFE] p-4 space-y-2">
              <p className="text-[11px] font-mono uppercase text-[#1A4B84] font-semibold">
                Calculated Indicative Conversion ({report.summary.calculatedDisplayCurrencyTotals.currency} — Estimate
                Only, Reference FX)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono tabular-nums text-[#0F1B2D]">
                <div>
                  <span className="block text-[10px] text-[#5B6472]">CPA (Est.)</span>
                  {fmtMoney(
                    report.summary.calculatedDisplayCurrencyTotals.cpaCommission,
                    report.summary.calculatedDisplayCurrencyTotals.currency
                  )}
                </div>
                <div>
                  <span className="block text-[10px] text-[#5B6472]">Rev-Share (Est.)</span>
                  {fmtMoney(
                    report.summary.calculatedDisplayCurrencyTotals.revshareCommission,
                    report.summary.calculatedDisplayCurrencyTotals.currency
                  )}
                </div>
                <div>
                  <span className="block text-[10px] text-[#5B6472]">Pending (Est.)</span>
                  {fmtMoney(
                    report.summary.calculatedDisplayCurrencyTotals.pendingCommission,
                    report.summary.calculatedDisplayCurrencyTotals.currency
                  )}
                </div>
                <div>
                  <span className="block text-[10px] text-[#5B6472]">Approved (Est.)</span>
                  {fmtMoney(
                    report.summary.calculatedDisplayCurrencyTotals.approvedCommission,
                    report.summary.calculatedDisplayCurrencyTotals.currency
                  )}
                </div>
                <div>
                  <span className="block text-[10px] text-[#5B6472]">Paid (Est.)</span>
                  {fmtMoney(
                    report.summary.calculatedDisplayCurrencyTotals.paidCommission,
                    report.summary.calculatedDisplayCurrencyTotals.currency
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Broker-Level Breakdown */}
          {report.brokers.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-mono uppercase text-[#0F1B2D] font-semibold">Broker-Level Breakdown</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E6E2DA] font-mono text-[10px] uppercase text-[#5B6472]">
                      <th className="py-2 pr-3">Broker</th>
                      <th className="py-2 pr-3">Source(s)</th>
                      <th className="py-2 pr-3">Clicks</th>
                      <th className="py-2 pr-3">Regs</th>
                      <th className="py-2 pr-3">FTDs</th>
                      <th className="py-2">Reported Commissions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEEAE2]">
                    {report.brokers.map((b) => (
                      <tr key={b.brokerId}>
                        <td className="py-2 pr-3 font-medium text-[#0F1B2D]">{b.brokerName}</td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-[#5B6472]">{b.providers.join(', ')}</td>
                        <td className="py-2 pr-3 font-mono tabular-nums">{fmtCount(b.clicks)}</td>
                        <td className="py-2 pr-3 font-mono tabular-nums">{fmtCount(b.registrations)}</td>
                        <td className="py-2 pr-3 font-mono tabular-nums">{fmtCount(b.ftdCount)}</td>
                        <td className="py-2 font-mono tabular-nums text-[#0F1B2D]">
                          {b.currencies
                            .map((c) => fmtMoney(c.totalReportedCommission, c.currency))
                            .join(' · ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Payout History */}
          {report.payoutHistory.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-mono uppercase text-[#0F1B2D] font-semibold">
                Affiliate Payment History
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E6E2DA] font-mono text-[10px] uppercase text-[#5B6472]">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Broker</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2">Reference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEEAE2] font-mono">
                    {report.payoutHistory.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 pr-3">{p.payoutDate}</td>
                        <td className="py-2 pr-3 font-sans text-[#0F1B2D]">{p.brokerName}</td>
                        <td className="py-2 pr-3 tabular-nums">{fmtMoney(p.amount, p.reportingCurrency)}</td>
                        <td className="py-2 pr-3 uppercase text-[10px]">{p.status}</td>
                        <td className="py-2 text-[#5B6472]">{p.referenceCode || p.externalPayoutId}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
