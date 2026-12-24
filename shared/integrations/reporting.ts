// Phase 4B.3 — Unified Multi-Broker, Multi-Currency Commercial Reporting Engine
//
// Accounting & integrity rules strictly enforced:
// 1. Original reporting currencies are ALWAYS preserved verbatim.
// 2. Calculated currency conversions are explicitly labelled as indicative estimates
//    (`isCalculatedEstimate: true`) and separated from provider-reported figures.
// 3. Unavailable data (`null`) is NEVER coerced to `0`, preserving the distinction between
//    "not reported by provider" and "genuine zero activity".
// 4. Simulated/mock records (`is_simulated = 1`) are excluded by default.

import type { CurrencyTotals, UnifiedBrokerReportRow, UnifiedCommercialReport } from './types.ts';

export interface RawMetricRow {
  provider_key: string;
  broker_id: number;
  broker_slug: string;
  broker_name: string;
  metric_date: string;
  source_type?: 'api' | 'webhook' | 'csv' | 'email' | 'manual';
  reporting_currency: string;
  clicks: number | null;
  registrations: number | null;
  qualified_conversions: number | null;
  ftd_count: number | null;
  trading_volume: number | null;
  cpa_commission: number | null;
  revshare_commission: number | null;
  pending_commission: number | null;
  approved_commission: number | null;
  paid_commission: number | null;
}

export interface RawPayoutRow {
  id: number;
  provider_key: string;
  broker_slug: string;
  broker_name: string;
  external_payout_id: string;
  payout_date: string;
  reporting_currency: string;
  amount: number;
  status: string;
  payment_method: string;
  reference_code: string;
}

function addNullable(a: number | null, b: number | null): number | null {
  if (a === null && b === null) return null;
  return Number(((a ?? 0) + (b ?? 0)).toFixed(4));
}

function addNullableInt(a: number | null, b: number | null): number | null {
  if (a === null && b === null) return null;
  return Math.round((a ?? 0) + (b ?? 0));
}

function roundMoney(v: number | null): number | null {
  if (v === null) return null;
  return Math.round(v * 100) / 100;
}

function accumulateCurrencyMap(
  map: Map<string, CurrencyTotals>,
  currency: string,
  row: {
    cpa_commission: number | null;
    revshare_commission: number | null;
    pending_commission: number | null;
    approved_commission: number | null;
    paid_commission: number | null;
  }
) {
  // Skip rows with no monetary data (e.g., registration/FTD counts or unconfirmed-currency events)
  // so they never fabricate currency buckets, while preserving genuine 0.00 values.
  if (
    row.cpa_commission === null &&
    row.revshare_commission === null &&
    row.pending_commission === null &&
    row.approved_commission === null &&
    row.paid_commission === null
  ) {
    return;
  }

  const code = (currency || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) {
    return;
  }
  const existing = map.get(code) || {
    currency: code,
    cpaCommission: null,
    revshareCommission: null,
    pendingCommission: null,
    approvedCommission: null,
    paidCommission: null,
    totalReportedCommission: null,
  };
  existing.cpaCommission = addNullable(existing.cpaCommission, row.cpa_commission);
  existing.revshareCommission = addNullable(existing.revshareCommission, row.revshare_commission);
  existing.pendingCommission = addNullable(existing.pendingCommission, row.pending_commission);
  existing.approvedCommission = addNullable(existing.approvedCommission, row.approved_commission);
  existing.paidCommission = addNullable(existing.paidCommission, row.paid_commission);

  const rowTotal =
    row.cpa_commission !== null || row.revshare_commission !== null
      ? (row.cpa_commission ?? 0) + (row.revshare_commission ?? 0)
      : row.pending_commission !== null || row.approved_commission !== null || row.paid_commission !== null
        ? (row.pending_commission ?? 0) + (row.approved_commission ?? 0) + (row.paid_commission ?? 0)
        : null;
  existing.totalReportedCommission = addNullable(existing.totalReportedCommission, rowTotal);
  map.set(code, existing);
}

function finalizeCurrencyMap(map: Map<string, CurrencyTotals>): CurrencyTotals[] {
  return Array.from(map.values())
    .map((c) => ({
      ...c,
      cpaCommission: roundMoney(c.cpaCommission),
      revshareCommission: roundMoney(c.revshareCommission),
      pendingCommission: roundMoney(c.pendingCommission),
      approvedCommission: roundMoney(c.approvedCommission),
      paidCommission: roundMoney(c.paidCommission),
      totalReportedCommission: roundMoney(c.totalReportedCommission),
    }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

export function resolveReportDateRange(params: {
  preset?: string;
  startDate?: string;
  endDate?: string;
  todayIso?: string;
}): { preset: 'daily' | 'weekly' | 'monthly' | 'annual' | 'custom'; startDate: string; endDate: string } {
  const today = params.todayIso || new Date().toISOString().slice(0, 10);
  const rawPreset = (params.preset || 'monthly').toLowerCase();

  if (
    rawPreset === 'custom' &&
    params.startDate &&
    params.endDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.startDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.endDate)
  ) {
    return { preset: 'custom', startDate: params.startDate, endDate: params.endDate };
  }

  const endMs = Date.parse(`${today}T00:00:00Z`);
  const shiftDays = (days: number) => new Date(endMs - days * 86400_000).toISOString().slice(0, 10);

  if (rawPreset === 'daily') {
    return { preset: 'daily', startDate: today, endDate: today };
  }
  if (rawPreset === 'weekly') {
    return { preset: 'weekly', startDate: shiftDays(6), endDate: today };
  }
  if (rawPreset === 'annual') {
    return { preset: 'annual', startDate: shiftDays(364), endDate: today };
  }
  return { preset: 'monthly', startDate: shiftDays(29), endDate: today };
}

/**
 * Converts a currency amount into `displayCurrency` using rates keyed against USD
 * (i.e., `fxRatesUsd[CODE]` = units of CODE per 1 USD, matching YMG's existing reference FX feed).
 */
function convertWithUsdBaseRates(
  amount: number | null,
  fromCurrency: string,
  toCurrency: string,
  fxRatesUsd: Record<string, number>
): { value: number | null; converted: boolean } {
  if (amount === null) return { value: null, converted: true };
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return { value: amount, converted: true };
  const fromPerUsd = from === 'USD' ? 1 : fxRatesUsd[from];
  const toPerUsd = to === 'USD' ? 1 : fxRatesUsd[to];
  if (!Number.isFinite(fromPerUsd) || fromPerUsd <= 0 || !Number.isFinite(toPerUsd) || toPerUsd <= 0) {
    return { value: null, converted: false };
  }
  return { value: (amount / fromPerUsd) * toPerUsd, converted: true };
}

export function buildUnifiedCommercialReport(params: {
  range: { preset: 'daily' | 'weekly' | 'monthly' | 'annual' | 'custom'; startDate: string; endDate: string };
  metrics: RawMetricRow[];
  payouts: RawPayoutRow[];
  connectedProvidersCount: number;
  displayCurrency?: string | null;
  fxRatesUsd?: Record<string, number> | null;
  includesSimulated?: boolean;
}): UnifiedCommercialReport {
  const displayCurrency =
    params.displayCurrency && /^[A-Za-z]{3}$/.test(params.displayCurrency.trim())
      ? params.displayCurrency.trim().toUpperCase()
      : null;
  const fxRates = displayCurrency && params.fxRatesUsd ? params.fxRatesUsd : null;

  let totalClicks: number | null = null;
  let totalRegs: number | null = null;
  let totalConvs: number | null = null;
  let totalFtds: number | null = null;
  let totalVolume: number | null = null;
  const overallCurrencyMap = new Map<string, CurrencyTotals>();

  const brokerMap = new Map<
    number,
    {
      brokerId: number;
      brokerSlug: string;
      brokerName: string;
      providers: Set<string>;
      clicks: number | null;
      registrations: number | null;
      qualifiedConversions: number | null;
      ftdCount: number | null;
      tradingVolume: number | null;
      currencyMap: Map<string, CurrencyTotals>;
      latestMetricDate: string | null;
      recordCount: number;
    }
  >();

  const timelineMap = new Map<
    string,
    {
      period: string;
      clicks: number | null;
      registrations: number | null;
      qualifiedConversions: number | null;
      ftdCount: number | null;
      currencyMap: Map<string, CurrencyTotals>;
    }
  >();

  const groupMonthly = params.range.preset === 'annual';

  // Authoritative reconciliation safeguard:
  // If a broker has authoritative API/CSV/email statement records on a given metric_date,
  // suppress overlapping real-time webhook/postback rows for that same (broker_id, metric_date)
  // so indicative postbacks and reconciled statements are never double-counted.
  const authoritativeBrokerDates = new Set<string>();
  for (const row of params.metrics) {
    if (row.source_type === 'api' || row.source_type === 'csv' || row.source_type === 'email') {
      authoritativeBrokerDates.add(`${row.broker_id}:${row.metric_date}`);
    }
  }

  let suppressedOverlappingWebhookRows = 0;
  let indicativeWebhookRowsIncluded = 0;
  const reconciledBrokerDateKeys = new Set<string>();

  for (const row of params.metrics) {
    const brokerDateKey = `${row.broker_id}:${row.metric_date}`;
    if (row.source_type === 'webhook') {
      if (authoritativeBrokerDates.has(brokerDateKey)) {
        suppressedOverlappingWebhookRows++;
        reconciledBrokerDateKeys.add(brokerDateKey);
        continue;
      }
      indicativeWebhookRowsIncluded++;
    }

    totalClicks = addNullableInt(totalClicks, row.clicks);
    totalRegs = addNullableInt(totalRegs, row.registrations);
    totalConvs = addNullableInt(totalConvs, row.qualified_conversions);
    totalFtds = addNullableInt(totalFtds, row.ftd_count);
    totalVolume = addNullable(totalVolume, row.trading_volume);
    accumulateCurrencyMap(overallCurrencyMap, row.reporting_currency, row);

    let b = brokerMap.get(row.broker_id);
    if (!b) {
      b = {
        brokerId: row.broker_id,
        brokerSlug: row.broker_slug,
        brokerName: row.broker_name,
        providers: new Set(),
        clicks: null,
        registrations: null,
        qualifiedConversions: null,
        ftdCount: null,
        tradingVolume: null,
        currencyMap: new Map(),
        latestMetricDate: null,
        recordCount: 0,
      };
      brokerMap.set(row.broker_id, b);
    }
    b.providers.add(row.provider_key);
    b.clicks = addNullableInt(b.clicks, row.clicks);
    b.registrations = addNullableInt(b.registrations, row.registrations);
    b.qualifiedConversions = addNullableInt(b.qualifiedConversions, row.qualified_conversions);
    b.ftdCount = addNullableInt(b.ftdCount, row.ftd_count);
    b.tradingVolume = addNullable(b.tradingVolume, row.trading_volume);
    accumulateCurrencyMap(b.currencyMap, row.reporting_currency, row);
    if (!b.latestMetricDate || row.metric_date > b.latestMetricDate) {
      b.latestMetricDate = row.metric_date;
    }
    b.recordCount++;

    const periodKey = groupMonthly ? row.metric_date.slice(0, 7) : row.metric_date;
    let t = timelineMap.get(periodKey);
    if (!t) {
      t = {
        period: periodKey,
        clicks: null,
        registrations: null,
        qualifiedConversions: null,
        ftdCount: null,
        currencyMap: new Map(),
      };
      timelineMap.set(periodKey, t);
    }
    t.clicks = addNullableInt(t.clicks, row.clicks);
    t.registrations = addNullableInt(t.registrations, row.registrations);
    t.qualifiedConversions = addNullableInt(t.qualifiedConversions, row.qualified_conversions);
    t.ftdCount = addNullableInt(t.ftdCount, row.ftd_count);
    accumulateCurrencyMap(t.currencyMap, row.reporting_currency, row);
  }

  const byCurrency = finalizeCurrencyMap(overallCurrencyMap);

  let calculatedTotals: UnifiedCommercialReport['summary']['calculatedDisplayCurrencyTotals'] = null;
  if (displayCurrency && fxRates && byCurrency.length > 0) {
    let cpa: number | null = null;
    let revshare: number | null = null;
    let pending: number | null = null;
    let approved: number | null = null;
    let paid: number | null = null;
    const unconverted = new Set<string>();

    for (const c of byCurrency) {
      const rCpa = convertWithUsdBaseRates(c.cpaCommission, c.currency, displayCurrency, fxRates);
      const rRev = convertWithUsdBaseRates(c.revshareCommission, c.currency, displayCurrency, fxRates);
      const rPend = convertWithUsdBaseRates(c.pendingCommission, c.currency, displayCurrency, fxRates);
      const rAppr = convertWithUsdBaseRates(c.approvedCommission, c.currency, displayCurrency, fxRates);
      const rPaid = convertWithUsdBaseRates(c.paidCommission, c.currency, displayCurrency, fxRates);
      if (!rCpa.converted || !rRev.converted || !rPend.converted || !rAppr.converted || !rPaid.converted) {
        unconverted.add(c.currency);
      }
      cpa = addNullable(cpa, rCpa.value);
      revshare = addNullable(revshare, rRev.value);
      pending = addNullable(pending, rPend.value);
      approved = addNullable(approved, rAppr.value);
      paid = addNullable(paid, rPaid.value);
    }

    calculatedTotals = {
      currency: displayCurrency,
      isCalculatedEstimate: true,
      cpaCommission: roundMoney(cpa),
      revshareCommission: roundMoney(revshare),
      pendingCommission: roundMoney(pending),
      approvedCommission: roundMoney(approved),
      paidCommission: roundMoney(paid),
      unconvertedCurrencies: Array.from(unconverted),
    };
  }

  const brokers: UnifiedBrokerReportRow[] = Array.from(brokerMap.values())
    .map((b) => {
      const currencies = finalizeCurrencyMap(b.currencyMap);
      let calculatedDisplayTotal: number | null = null;
      if (displayCurrency && fxRates) {
        for (const c of currencies) {
          const conv = convertWithUsdBaseRates(c.totalReportedCommission, c.currency, displayCurrency, fxRates);
          calculatedDisplayTotal = addNullable(calculatedDisplayTotal, conv.value);
        }
      }
      return {
        brokerId: b.brokerId,
        brokerSlug: b.brokerSlug,
        brokerName: b.brokerName,
        providers: Array.from(b.providers).sort(),
        clicks: b.clicks,
        registrations: b.registrations,
        qualifiedConversions: b.qualifiedConversions,
        ftdCount: b.ftdCount,
        tradingVolume: b.tradingVolume !== null ? Math.round(b.tradingVolume * 100) / 100 : null,
        currencies,
        latestMetricDate: b.latestMetricDate,
        recordCount: b.recordCount,
        calculatedDisplayTotal: roundMoney(calculatedDisplayTotal),
      };
    })
    .sort((a, b) => a.brokerName.localeCompare(b.brokerName));

  const timeline = Array.from(timelineMap.values())
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((t) => ({
      period: t.period,
      clicks: t.clicks,
      registrations: t.registrations,
      qualifiedConversions: t.qualifiedConversions,
      ftdCount: t.ftdCount,
      byCurrency: finalizeCurrencyMap(t.currencyMap),
    }));

  const payoutHistory = params.payouts.map((p) => ({
    id: p.id,
    providerKey: p.provider_key,
    brokerSlug: p.broker_slug,
    brokerName: p.broker_name,
    externalPayoutId: p.external_payout_id,
    payoutDate: p.payout_date,
    reportingCurrency: p.reporting_currency,
    amount: Math.round(p.amount * 100) / 100,
    status: p.status,
    paymentMethod: p.payment_method,
    referenceCode: p.reference_code,
  }));

  return {
    range: params.range,
    displayCurrency,
    conversionMethodologyNote: displayCurrency
      ? `Original provider-reported currency totals are preserved verbatim. Figures shown in ${displayCurrency} are calculated indicative estimates converted using reference FX rates and are not audited accounting settlements.`
      : 'All financial figures are displayed strictly in their original provider-reported currencies. No FX conversion has been applied.',
    fxRatesUsed: fxRates,
    includesSimulated: Boolean(params.includesSimulated),
    reconciliation: {
      precedenceRule:
        'Authoritative API, CSV, and email statements take precedence over indicative S2S postbacks on matching broker dates to prevent double counting. Pending commissions represent indicative/unsettled earnings; Approved and Paid reflect confirmed settlements.',
      suppressedOverlappingWebhookRows,
      reconciledBrokerDates: reconciledBrokerDateKeys.size,
      indicativeWebhookRowsIncluded,
    },
    summary: {
      connectedProvidersCount: params.connectedProvidersCount,
      brokersWithDataCount: brokers.length,
      clicks: totalClicks,
      registrations: totalRegs,
      qualifiedConversions: totalConvs,
      ftdCount: totalFtds,
      tradingVolume: totalVolume !== null ? Math.round(totalVolume * 100) / 100 : null,
      byCurrency,
      calculatedDisplayCurrencyTotals: calculatedTotals,
    },
    brokers,
    timeline,
    payoutHistory,
  };
}
