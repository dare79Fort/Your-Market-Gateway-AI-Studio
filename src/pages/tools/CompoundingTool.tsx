import React, { useEffect, useMemo, useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import type { AppliedToolExample } from './ToolDetailPage';
import {
  buildCompoundingCsv,
  calculateCompounding,
  calculateDrawdownRecovery,
  getDrawdownCurvePoints,
  type CompoundingFrequency,
  type ContributionFrequency,
  type ContributionTiming,
  type DurationUnit,
  type ReturnRateMode,
} from '../../../shared/tools/calculators';
import { useToolkitCurrencyPref } from '../../lib/tools/useToolkitPrefs';
import { InteractiveLineChart } from '../../components/tools/ToolkitCharts';
import {
  CopySummaryButton,
  CurrencySelect,
  NumberField,
  ResultMetricCard,
  SegmentedControl,
  formatMoney,
  formatNum,
} from '../../components/tools/ToolkitInputs';

const DRAWDOWN_REFERENCE = [5, 10, 15, 20, 30, 50, 75, 90];
const PAGE_SIZE = 24;

export function CompoundingTool({
  appliedExample,
}: {
  appliedExample?: AppliedToolExample | null;
}) {
  const [activeTab, setActiveTab] = useState<'compounding' | 'drawdown'>('compounding');

  // Compounding state
  const [currency, setCurrency] = useToolkitCurrencyPref('USD');
  const [startingCapital, setStartingCapital] = useState(10000);
  const [compoundingFrequency, setCompoundingFrequency] = useState<CompoundingFrequency>('monthly');
  const [customPeriodsPerYear, setCustomPeriodsPerYear] = useState(12);
  const [durationValue, setDurationValue] = useState(24);
  const [durationUnit, setDurationUnit] = useState<DurationUnit>('months');
  const [returnMode, setReturnMode] = useState<ReturnRateMode>('per_period');
  const [returnRateInput, setReturnRateInput] = useState(2.5);
  const [periodicContribution, setPeriodicContribution] = useState(250);
  const [contributionFrequency, setContributionFrequency] =
    useState<ContributionFrequency>('per_period');
  const [contributionTiming, setContributionTiming] = useState<ContributionTiming>('end');
  const [page, setPage] = useState(1);

  // Drawdown state
  const [drawdownInput, setDrawdownInput] = useState(25);

  useEffect(() => {
    if (!appliedExample) return;
    const p = appliedExample.payload;
    if (p.activeTab === 'compounding' || p.activeTab === 'drawdown') setActiveTab(p.activeTab);
    if (typeof p.currency === 'string') setCurrency(p.currency);
    if (typeof p.startingCapital === 'number') setStartingCapital(p.startingCapital);
    if (typeof p.compoundingFrequency === 'string') {
      setCompoundingFrequency(p.compoundingFrequency as CompoundingFrequency);
    }
    if (typeof p.customPeriodsPerYear === 'number') setCustomPeriodsPerYear(p.customPeriodsPerYear);
    if (typeof p.durationValue === 'number') setDurationValue(p.durationValue);
    if (typeof p.durationUnit === 'string') setDurationUnit(p.durationUnit as DurationUnit);
    if (typeof p.returnMode === 'string') setReturnMode(p.returnMode as ReturnRateMode);
    if (typeof p.returnRateInput === 'number') setReturnRateInput(p.returnRateInput);
    if (typeof p.periodicContribution === 'number') setPeriodicContribution(p.periodicContribution);
    if (typeof p.contributionFrequency === 'string') {
      setContributionFrequency(p.contributionFrequency as ContributionFrequency);
    }
    if (p.contributionTiming === 'end' || p.contributionTiming === 'beginning') {
      setContributionTiming(p.contributionTiming);
    }
    if (typeof p.drawdownInput === 'number') setDrawdownInput(p.drawdownInput);
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedExample]);

  const compResult = useMemo(
    () =>
      calculateCompounding({
        startingCapital,
        returnPerPeriodPercent: returnRateInput,
        periods: durationValue,
        durationValue,
        durationUnit,
        compoundingFrequency,
        customPeriodsPerYear,
        returnMode,
        periodicContribution,
        contributionFrequency,
        contributionTiming,
      }),
    [
      startingCapital,
      returnRateInput,
      durationValue,
      durationUnit,
      compoundingFrequency,
      customPeriodsPerYear,
      returnMode,
      periodicContribution,
      contributionFrequency,
      contributionTiming,
    ]
  );

  const drawdownResult = useMemo(
    () => calculateDrawdownRecovery(drawdownInput),
    [drawdownInput]
  );

  const drawdownCurve = useMemo(() => getDrawdownCurvePoints(), []);

  // Downsample chart series cleanly when schedule has many periods
  const chartSchedule = useMemo(() => {
    if (!compResult.valid || compResult.schedule.length === 0) return [];
    const list = compResult.schedule;
    if (list.length <= 80) return list;
    const step = Math.ceil(list.length / 80);
    const sampled = list.filter((_, idx) => idx % step === 0 || idx === list.length - 1);
    return sampled;
  }, [compResult]);

  const totalPages = Math.max(1, Math.ceil(compResult.schedule.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleRows = compResult.schedule.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleDownloadCsv = () => {
    if (!compResult.valid) return;
    const csv = buildCompoundingCsv(compResult, currency);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ymg-compounding-schedule-${currency.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleReset = () => {
    setCurrency('USD');
    setStartingCapital(10000);
    setCompoundingFrequency('monthly');
    setCustomPeriodsPerYear(12);
    setDurationValue(24);
    setDurationUnit('months');
    setReturnMode('per_period');
    setReturnRateInput(2.5);
    setPeriodicContribution(250);
    setContributionFrequency('per_period');
    setContributionTiming('end');
    setPage(1);
    setDrawdownInput(25);
  };

  const summaryText =
    activeTab === 'compounding' && compResult.valid
      ? [
          `YMG Compounding Projection (${compResult.totalPeriods} periods @ ${formatNum(compResult.effectivePeriodRatePercent, 3)}% / period)`,
          `Starting Capital: ${formatMoney(startingCapital, currency)} | Total Contributions: ${formatMoney(compResult.totalContributions, currency)}`,
          `Projected Compounded Balance: ${formatMoney(compResult.finalBalance, currency)} (Simple Non-Compounded: ${formatMoney(compResult.finalSimpleBalance, currency)})`,
          `Compounding Advantage: ${formatMoney(compResult.compoundingAdvantage, currency)} | Implied Annual Effective Rate: ${formatNum(compResult.impliedAnnualEffectiveRatePercent, 2)}%`,
        ].join('\n')
      : drawdownResult.valid
        ? drawdownResult.isTotalLoss
          ? `YMG Drawdown Recovery: A 100% drawdown wipes out equity; recovery is mathematically impossible without injecting new capital.`
          : `YMG Drawdown Recovery: A ${drawdownResult.drawdownPercent}% drawdown leaves ${formatNum(drawdownResult.remainingCapitalPercent, 1)}% equity and requires a +${formatNum(drawdownResult.requiredGainPercent || 0, 2)}% gain to break even.`
        : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <SegmentedControl
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { value: 'compounding', label: 'Capital Compounding Schedule' },
            { value: 'drawdown', label: 'Drawdown Recovery Calculator' },
          ]}
        />
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#5A6577] hover:text-[#101D30] cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>
      </div>

      {activeTab === 'compounding' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Inputs */}
          <div className="lg:col-span-5 ymg-card p-6 space-y-5">
            <h2 className="font-serif text-lg font-semibold text-[#101D30] border-b border-[#EFECE5] pb-3.5">
              Compounding Schedule Inputs
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <CurrencySelect
                id="cmp-ccy"
                label="Account Currency"
                value={currency}
                onChange={setCurrency}
              />
              <NumberField
                id="cmp-start"
                label="Starting Capital"
                value={startingCapital}
                onChange={setStartingCapital}
                min={1}
                step={500}
                suffix={currency}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cmp-freq" className="block text-xs font-semibold text-[#101D30] mb-1.5">
                  Compounding Frequency
                </label>
                <select
                  id="cmp-freq"
                  value={compoundingFrequency}
                  onChange={(e) => {
                    setCompoundingFrequency(e.target.value as CompoundingFrequency);
                    setPage(1);
                  }}
                  className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2.5 text-sm text-[#101D30]"
                >
                  <option value="daily_calendar">Daily — Calendar (365/yr)</option>
                  <option value="daily_trading">Daily — Trading Days (252/yr)</option>
                  <option value="weekly">Weekly (52/yr)</option>
                  <option value="monthly">Monthly (12/yr)</option>
                  <option value="quarterly">Quarterly (4/yr)</option>
                  <option value="semi_annual">Semi-Annual (2/yr)</option>
                  <option value="annual">Annual (1/yr)</option>
                  <option value="custom">Custom Periods / Year</option>
                </select>
              </div>

              {compoundingFrequency === 'custom' ? (
                <NumberField
                  id="cmp-custom-ppy"
                  label="Periods per Year"
                  value={customPeriodsPerYear}
                  onChange={setCustomPeriodsPerYear}
                  min={1}
                  max={365}
                  step={1}
                />
              ) : (
                <div className="flex flex-col justify-end pb-1">
                  <p className="text-[11px] text-[#5A6577] bg-[#F8F7F3] border border-[#E2DDD3] rounded-lg px-3 py-2.5">
                    Active cadence: <strong className="font-mono text-[#101D30]">{compResult.periodsPerYear}</strong> periods / year
                  </p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <NumberField
                id="cmp-dur-val"
                label="Projection Horizon"
                value={durationValue}
                onChange={(v) => {
                  setDurationValue(v);
                  setPage(1);
                }}
                min={1}
                max={2000}
                step={1}
              />
              <div>
                <label htmlFor="cmp-dur-unit" className="block text-xs font-semibold text-[#101D30] mb-1.5">
                  Horizon Unit
                </label>
                <select
                  id="cmp-dur-unit"
                  value={durationUnit}
                  onChange={(e) => {
                    setDurationUnit(e.target.value as DurationUnit);
                    setPage(1);
                  }}
                  className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2.5 text-sm text-[#101D30]"
                >
                  <option value="periods">Compounding Periods</option>
                  <option value="days">Calendar Days</option>
                  <option value="weeks">Weeks</option>
                  <option value="months">Months</option>
                  <option value="years">Years</option>
                </select>
              </div>
            </div>

            <SegmentedControl
              label="Return Rate Mode"
              value={returnMode}
              onChange={setReturnMode}
              helpText="Per Period % applies your entered return directly to every compounding step. Annual Nominal % divides by periods/year (APR). Annual Effective % solves (1+r)^(1/n)−1 so the yearly compounded result matches your exact rate."
              options={[
                { value: 'per_period', label: 'Per Period %' },
                { value: 'annual_nominal', label: 'Annual Nominal %' },
                { value: 'annual_effective', label: 'Annual Effective %' },
              ]}
            />

            <NumberField
              id="cmp-rate"
              label={
                returnMode === 'per_period'
                  ? 'Hypothetical Return per Period'
                  : returnMode === 'annual_nominal'
                    ? 'Annual Nominal Return (Divided by n)'
                    : 'Annual Effective Return ((1+r)^(1/n)−1)'
              }
              value={returnRateInput}
              onChange={setReturnRateInput}
              min={-99}
              max={500}
              step={0.25}
              suffix="%"
              hint="Supports negative returns for drawdown stress testing. Constant returns are strictly illustrative and do not reflect real market volatility."
            />

            <div className="pt-3 border-t border-[#EFECE5] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField
                  id="cmp-contrib"
                  label="Recurring Contribution"
                  value={periodicContribution}
                  onChange={setPeriodicContribution}
                  min={0}
                  step={50}
                  suffix={currency}
                />
                <div>
                  <label htmlFor="cmp-cfreq" className="block text-xs font-semibold text-[#101D30] mb-1.5">
                    Contribution Cadence
                  </label>
                  <select
                    id="cmp-cfreq"
                    value={contributionFrequency}
                    onChange={(e) => setContributionFrequency(e.target.value as ContributionFrequency)}
                    className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2.5 text-sm text-[#101D30]"
                  >
                    <option value="per_period">Every Period</option>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="annual">Annually</option>
                  </select>
                </div>
              </div>

              <SegmentedControl
                label="Contribution Timing"
                value={contributionTiming}
                onChange={setContributionTiming}
                helpText="End of Period adds each deposit after that period's return. Beginning of Period (Annuity Due) adds the deposit first so it participates in that period's return immediately."
                options={[
                  { value: 'end', label: 'End of Period (Ordinary)' },
                  { value: 'beginning', label: 'Beginning of Period (Annuity Due)' },
                ]}
              />
            </div>
          </div>

          {/* Right Outputs */}
          <div className="lg:col-span-7 space-y-6">
            {!compResult.valid ? (
              <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-5 text-sm text-[#991B1B]">
                {compResult.error}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-serif text-lg font-semibold text-[#101D30]">
                    Projected Growth ({compResult.totalPeriods} Periods)
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadCsv}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#101D30] bg-white border border-[#D8D2C6] hover:border-[#365B78] rounded-lg transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#365B78]" />
                      <span>Export CSV</span>
                    </button>
                    <CopySummaryButton summaryText={summaryText} />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <ResultMetricCard
                    emphasis="primary"
                    label="Projected Final Balance"
                    value={formatMoney(compResult.finalBalance, currency)}
                    subtext={`Simple equivalent: ${formatMoney(compResult.finalSimpleBalance, currency)}`}
                  />
                  <ResultMetricCard
                    emphasis={compResult.totalNetProfit >= 0 ? 'positive' : 'negative'}
                    label="Total Net Return"
                    value={formatMoney(compResult.totalNetProfit, currency)}
                    subtext={`${formatNum(compResult.totalReturnPercent, 1)}% on ${formatMoney(compResult.totalInvestedCapital, currency)} invested`}
                  />
                  <ResultMetricCard
                    label="Compounding Advantage"
                    value={formatMoney(compResult.compoundingAdvantage, currency)}
                    subtext={`Eff. period rate: ${formatNum(compResult.effectivePeriodRatePercent, 3)}%`}
                  />
                </div>

                {/* Compounded vs Simple Interactive Chart */}
                <InteractiveLineChart
                  title="Compounded Balance vs Non-Compounded Simple Balance"
                  subtitle={`Implied annual effective rate: ${formatNum(compResult.impliedAnnualEffectiveRatePercent, 2)}% (${compResult.contributionTiming === 'beginning' ? 'beginning-of-period' : 'end-of-period'} contributions)`}
                  xLabels={chartSchedule.map((r) => `P${r.period}`)}
                  xAxisLabel="Compounding Period"
                  yAxisLabel={`Balance (${currency})`}
                  series={[
                    {
                      id: 'compounded',
                      label: 'Compounded Balance',
                      color: '#101D30',
                      fillArea: true,
                      values: chartSchedule.map((r) => r.endingBalance),
                    },
                    {
                      id: 'simple',
                      label: 'Simple (Non-Compounded)',
                      color: '#C4A269',
                      dashed: true,
                      values: chartSchedule.map((r) => r.simpleBalance),
                    },
                  ]}
                  formatY={(v) => formatMoney(v, currency, 0)}
                />

                {/* Paginated Schedule Table */}
                <div className="ymg-card overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#EFECE5] bg-[#F8F7F3] flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[#101D30]">
                      Period-by-Period Schedule (Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, compResult.schedule.length)} of {compResult.schedule.length})
                    </h3>
                    {totalPages > 1 && (
                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                          className="px-2.5 py-1 bg-white border border-[#D8D2C6] rounded disabled:opacity-40 cursor-pointer"
                        >
                          Prev
                        </button>
                        <span className="font-mono text-[#5A6577]">
                          {safePage} / {totalPages}
                        </span>
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                          className="px-2.5 py-1 bg-white border border-[#D8D2C6] rounded disabled:opacity-40 cursor-pointer"
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-white border-b border-[#E2DDD3] text-[#5A6577]">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">Period</th>
                          <th className="py-2.5 px-3 font-semibold">Start</th>
                          <th className="py-2.5 px-3 font-semibold">Contrib.</th>
                          <th className="py-2.5 px-3 font-semibold">Profit / Loss</th>
                          <th className="py-2.5 px-3 font-semibold">End Balance</th>
                          <th className="py-2.5 px-3 font-semibold">Cum. %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE5] font-mono tabular-nums">
                        {visibleRows.map((row) => (
                          <tr key={row.period}>
                            <td className="py-2 px-3 font-semibold text-[#101D30]">#{row.period}</td>
                            <td className="py-2 px-3 text-[#5A6577]">{formatMoney(row.startingBalance, currency)}</td>
                            <td className="py-2 px-3 text-[#5A6577]">{formatMoney(row.contribution, currency)}</td>
                            <td className={`py-2 px-3 ${row.periodProfit >= 0 ? 'text-[#146C43]' : 'text-[#B42318]'}`}>
                              {row.periodProfit >= 0 ? '+' : ''}
                              {formatMoney(row.periodProfit, currency)}
                            </td>
                            <td className="py-2 px-3 font-semibold text-[#101D30]">
                              {formatMoney(row.endingBalance, currency)}
                            </td>
                            <td className="py-2 px-3 text-[#334155]">
                              {row.cumulativeReturnPercent >= 0 ? '+' : ''}
                              {formatNum(row.cumulativeReturnPercent, 1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        /* Drawdown Recovery Panel */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 ymg-card p-6 space-y-5">
            <h2 className="font-serif text-lg font-semibold text-[#101D30] border-b border-[#EFECE5] pb-3.5">
              Drawdown Input
            </h2>
            <NumberField
              id="dd-pct"
              label="Account Drawdown Percentage"
              value={drawdownInput}
              onChange={setDrawdownInput}
              min={0.1}
              max={100}
              step={1}
              suffix="%"
              hint="Enter a percentage between 0.1% and 100% to compute the gain required to return to your prior peak equity."
            />

            <div className="flex flex-wrap gap-2">
              {[10, 20, 30, 50, 75, 90, 100].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDrawdownInput(preset)}
                  className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-md border cursor-pointer ${
                    Math.abs(drawdownInput - preset) < 0.01
                      ? 'bg-[#101D30] text-white border-[#101D30]'
                      : 'bg-white text-[#334155] border-[#D8D2C6] hover:border-[#365B78]'
                  }`}
                >
                  -{preset}%
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-6">
            {!drawdownResult.valid ? (
              <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-5 text-sm text-[#991B1B]">
                {drawdownResult.error}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-serif text-lg font-semibold text-[#101D30]">
                    Asymmetric Recovery Requirement
                  </h2>
                  <CopySummaryButton summaryText={summaryText} />
                </div>

                {drawdownResult.isTotalLoss && (
                  <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-4 text-xs text-[#991B1B] leading-relaxed">
                    <strong>100% Drawdown (Total Equity Loss):</strong> {drawdownResult.note}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <ResultMetricCard
                    emphasis="negative"
                    label="Drawdown Sustained"
                    value={`-${formatNum(drawdownResult.drawdownPercent, 1)}%`}
                    subtext="Decline from prior peak"
                  />
                  <ResultMetricCard
                    label="Remaining Capital"
                    value={`${formatNum(drawdownResult.remainingCapitalPercent, 1)}%`}
                    subtext="Of original peak equity"
                  />
                  <ResultMetricCard
                    emphasis="primary"
                    label="Gain Required to Break Even"
                    value={
                      drawdownResult.isTotalLoss || drawdownResult.requiredGainPercent === null
                        ? 'Impossible'
                        : `+${formatNum(drawdownResult.requiredGainPercent, 1)}%`
                    }
                    subtext={
                      drawdownResult.isTotalLoss
                        ? 'Requires new capital injection'
                        : 'Gain needed on remaining capital'
                    }
                  />
                </div>

                <InteractiveLineChart
                  title="Non-Linear Drawdown Recovery Curve (5% – 90% Loss)"
                  subtitle="Required percentage gain accelerates steeply beyond a 30% drawdown, reaching +900% at a 90% loss"
                  xLabels={drawdownCurve.map((pt) => `-${pt.drawdownPercent}%`)}
                  xAxisLabel="Peak-to-Trough Drawdown (%)"
                  yAxisLabel="Required Gain (%)"
                  series={[
                    {
                      id: 'recovery',
                      label: 'Required Recovery Gain (%)',
                      color: '#B42318',
                      fillArea: true,
                      values: drawdownCurve.map((pt) => pt.requiredGainPercent),
                    },
                  ]}
                  thresholds={[{ label: '+100% Gain (50% DD)', value: 100, color: '#C4A269' }]}
                  yMinOverride={0}
                  formatY={(v) => `+${formatNum(v, 0)}%`}
                />

                <div className="ymg-card overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#EFECE5] bg-[#F8F7F3]">
                    <h3 className="text-xs font-semibold text-[#101D30]">
                      Drawdown Asymmetry Reference Table
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-white border-b border-[#E2DDD3] text-[#5A6577]">
                        <tr>
                          <th className="py-2.5 px-4 font-semibold">Drawdown</th>
                          <th className="py-2.5 px-4 font-semibold">Remaining Equity</th>
                          <th className="py-2.5 px-4 font-semibold">Gain Needed to Break Even</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE5] font-mono tabular-nums">
                        {DRAWDOWN_REFERENCE.map((dd) => {
                          const r = calculateDrawdownRecovery(dd);
                          return (
                            <tr key={dd}>
                              <td className="py-2 px-4 text-[#B42318] font-semibold">-{dd}%</td>
                              <td className="py-2 px-4 text-[#334155]">{r.remainingCapitalPercent.toFixed(0)}%</td>
                              <td className="py-2 px-4 font-semibold text-[#101D30]">
                                +{formatNum(r.requiredGainPercent || 0, 1)}%
                              </td>
                            </tr>
                          );
                        })}
                        <tr className="bg-[#FEF2F2]/60">
                          <td className="py-2 px-4 text-[#B42318] font-semibold">-100%</td>
                          <td className="py-2 px-4 text-[#334155]">0%</td>
                          <td className="py-2 px-4 font-sans font-semibold text-[#991B1B]">
                            Mathematically impossible without new capital
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
