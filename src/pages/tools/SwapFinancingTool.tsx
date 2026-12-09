import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { AppliedToolExample } from './ToolDetailPage';
import {
  calculateSwapFinancing,
  getDefaultInstrumentPrice,
  type WeekdayName,
} from '../../../shared/tools/calculators';
import { getInstrumentBySymbol } from '../../../shared/tools/instruments';
import { useFxRates } from '../../lib/tools/useFxRates';
import { useToolkitCurrencyPref, useToolkitInstrumentPref } from '../../lib/tools/useToolkitPrefs';
import { InteractiveBarChart, InteractiveLineChart } from '../../components/tools/ToolkitCharts';
import {
  CopySummaryButton,
  CurrencySelect,
  FxRateSourceStrip,
  InstrumentSelect,
  NumberField,
  ResultMetricCard,
  SegmentedControl,
  formatMoney,
  formatNum,
} from '../../components/tools/ToolkitInputs';

const WEEKDAY_OPTIONS: WeekdayName[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

function getDefaultDates(): { start: string; end: string } {
  const now = new Date();
  const start = now.toISOString().slice(0, 10);
  const end = new Date(now.getTime() + 7 * 86_400_000).toISOString().slice(0, 10);
  return { start, end };
}

export function SwapFinancingTool({
  appliedExample,
}: {
  appliedExample?: AppliedToolExample | null;
}) {
  const fx = useFxRates();
  const [instrumentSymbol, setInstrumentSymbol] = useToolkitInstrumentPref('EUR/USD');
  const [accountCurrency, setAccountCurrency] = useToolkitCurrencyPref('USD');
  const [direction, setDirection] = useState<'long' | 'short'>('long');
  const [lots, setLots] = useState(1.0);
  const [rateMode, setRateMode] = useState<'pips' | 'annual_percent'>('pips');
  const [swapRateValue, setSwapRateValue] = useState(-0.65);

  const [scheduleMode, setScheduleMode] = useState<'nights' | 'dates'>('nights');
  const [nightsHeld, setNightsHeld] = useState(5);
  const [startWeekday, setStartWeekday] = useState<WeekdayName>('Monday');
  const defaultDates = useMemo(() => getDefaultDates(), []);
  const [startDate, setStartDate] = useState(defaultDates.start);
  const [endDate, setEndDate] = useState(defaultDates.end);

  const instrument = useMemo(() => getInstrumentBySymbol(instrumentSymbol), [instrumentSymbol]);
  const [includeTripleSwap, setIncludeTripleSwap] = useState(true);
  const [tripleSwapWeekday, setTripleSwapWeekday] = useState<WeekdayName>(instrument.tripleSwapDay);
  const [tripleSwapMultiplier, setTripleSwapMultiplier] = useState(3);
  const [annualDayCount, setAnnualDayCount] = useState<360 | 365>(365);

  const [instrumentPrice, setInstrumentPrice] = useState(() =>
    getDefaultInstrumentPrice(instrument, fx.usdRates)
  );
  const [priceManuallyEdited, setPriceManuallyEdited] = useState(false);

  const skipInstSyncRef = useRef(false);

  useEffect(() => {
    if (skipInstSyncRef.current) {
      skipInstSyncRef.current = false;
      return;
    }
    setTripleSwapWeekday(instrument.tripleSwapDay);
  }, [instrument]);

  useEffect(() => {
    if (!priceManuallyEdited) {
      setInstrumentPrice(getDefaultInstrumentPrice(instrument, fx.usdRates));
    }
  }, [instrument, fx.usdRates, priceManuallyEdited]);

  useEffect(() => {
    if (!appliedExample) return;
    const p = appliedExample.payload;
    if (typeof p.instrumentSymbol === 'string' && p.instrumentSymbol !== instrumentSymbol) {
      skipInstSyncRef.current = true;
      setInstrumentSymbol(p.instrumentSymbol);
    }
    if (p.direction === 'long' || p.direction === 'short') setDirection(p.direction);
    if (typeof p.accountCurrency === 'string') setAccountCurrency(p.accountCurrency);
    if (typeof p.lots === 'number') setLots(p.lots);
    if (typeof p.instrumentPrice === 'number') {
      setPriceManuallyEdited(true);
      setInstrumentPrice(p.instrumentPrice);
    }
    if (p.rateMode === 'pips' || p.rateMode === 'annual_percent') setRateMode(p.rateMode);
    if (typeof p.swapRateValue === 'number') setSwapRateValue(p.swapRateValue);
    if (p.scheduleMode === 'nights' || p.scheduleMode === 'dates') setScheduleMode(p.scheduleMode);
    if (typeof p.nightsHeld === 'number') setNightsHeld(p.nightsHeld);
    if (typeof p.startWeekday === 'string') setStartWeekday(p.startWeekday as WeekdayName);
    if (typeof p.startDate === 'string') setStartDate(p.startDate);
    if (typeof p.endDate === 'string') setEndDate(p.endDate);
    if (typeof p.includeTripleSwap === 'boolean') setIncludeTripleSwap(p.includeTripleSwap);
    if (typeof p.tripleSwapWeekday === 'string')
      setTripleSwapWeekday(p.tripleSwapWeekday as WeekdayName);
    if (typeof p.tripleSwapMultiplier === 'number')
      setTripleSwapMultiplier(p.tripleSwapMultiplier);
    if (p.annualDayCount === 360 || p.annualDayCount === 365)
      setAnnualDayCount(p.annualDayCount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedExample]);

  const result = useMemo(
    () =>
      calculateSwapFinancing({
        instrumentSymbol,
        direction,
        lots,
        accountCurrency,
        instrumentPrice,
        rateMode,
        swapRateValue,
        nightsHeld,
        includeTripleSwap,
        scheduleMode,
        startDate,
        endDate,
        startWeekday,
        tripleSwapWeekday,
        tripleSwapMultiplier,
        annualDayCount,
        usdRates: fx.usdRates,
      }),
    [
      instrumentSymbol,
      direction,
      lots,
      accountCurrency,
      instrumentPrice,
      rateMode,
      swapRateValue,
      nightsHeld,
      includeTripleSwap,
      scheduleMode,
      startDate,
      endDate,
      startWeekday,
      tripleSwapWeekday,
      tripleSwapMultiplier,
      annualDayCount,
      fx.usdRates,
    ]
  );

  const handleReset = () => {
    setInstrumentSymbol('EUR/USD');
    setAccountCurrency('USD');
    setDirection('long');
    setLots(1.0);
    setRateMode('pips');
    setSwapRateValue(-0.65);
    setScheduleMode('nights');
    setNightsHeld(5);
    setStartWeekday('Monday');
    setIncludeTripleSwap(true);
    setTripleSwapWeekday('Wednesday');
    setTripleSwapMultiplier(3);
    setAnnualDayCount(365);
    setPriceManuallyEdited(false);
    const eur = getInstrumentBySymbol('EUR/USD');
    setInstrumentPrice(getDefaultInstrumentPrice(eur, fx.usdRates));
  };

  const summaryText = result.valid
    ? [
        `YMG Swap & Overnight Financing Summary (${result.instrument.symbol} ${direction.toUpperCase()})`,
        `Position: ${lots} lots | Notional: ${formatMoney(result.notionalValue, accountCurrency)} | Day Count: ${result.annualDayCount}`,
        `Daily Financing (1×): ${formatMoney(result.dailyFinancing, accountCurrency)} | Triple-Swap Night (${result.tripleSwapWeekday} ${result.tripleSwapMultiplier}×): ${formatMoney(result.tripleSwapNightAmount, accountCurrency)}`,
        `Schedule: ${result.chargeableRolloverEvents} rollover events (${result.tripleSwapEventsCount} triple-swap) = ${result.effectiveRolloverNights} financed days`,
        `Total Est. Financing: ${formatMoney(result.totalFinancing, accountCurrency)} | Implied Annualised Rate: ${formatNum(result.annualisedRatePercent, 2)}%`,
      ].join('\n')
    : '';

  return (
    <div className="space-y-6">
      <FxRateSourceStrip
        sourceLabel={fx.sourceLabel}
        asOfDate={fx.effectiveDate}
        rateStatus={fx.rateStatus}
        retrievedAt={fx.retrievedAt}
        isLive={fx.isLive}
        isIllustrativeFallback={fx.isIllustrativeFallback}
        unavailableCurrencies={fx.unavailableCurrencies}
        loading={fx.loading}
        onRefresh={fx.refresh}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 ymg-card p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-[#EFECE5] pb-3.5">
            <h2 className="font-serif text-lg font-semibold text-[#101D30]">
              Rollover &amp; Schedule Parameters
            </h2>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#5A6577] hover:text-[#101D30] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          <InstrumentSelect
            id="sw-instrument"
            value={instrumentSymbol}
            onChange={(sym) => {
              setInstrumentSymbol(sym);
              setPriceManuallyEdited(false);
              setInstrumentPrice(getDefaultInstrumentPrice(getInstrumentBySymbol(sym), fx.usdRates));
            }}
          />

          <SegmentedControl
            label="Position Direction (Enter Your Broker's Signed Rate Below)"
            value={direction}
            onChange={setDirection}
            options={[
              { value: 'long', label: 'Long (Buy)' },
              { value: 'short', label: 'Short (Sell)' },
            ]}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <CurrencySelect
              id="sw-currency"
              label="Account Currency"
              value={accountCurrency}
              onChange={setAccountCurrency}
              unavailableCurrencies={fx.unavailableCurrencies}
            />
            <NumberField
              id="sw-lots"
              label="Position Size (Lots)"
              value={lots}
              onChange={setLots}
              min={0.01}
              step={0.1}
              suffix="lots"
            />
          </div>

          <NumberField
            id="sw-price"
            label="Reference Market Price"
            value={instrumentPrice}
            onChange={(v) => {
              setPriceManuallyEdited(true);
              setInstrumentPrice(v);
            }}
            min={0.0001}
            step={instrument.pipSize}
          />

          <SegmentedControl
            label="Broker Swap Rate Convention"
            value={rateMode}
            onChange={setRateMode}
            options={[
              { value: 'pips', label: `${instrument.priceUnitPlural} / Night` },
              { value: 'annual_percent', label: 'Annual Financing %' },
            ]}
          />

          <NumberField
            id="sw-rate"
            label={
              rateMode === 'pips'
                ? `Swap Rate (${instrument.priceUnitPlural} per night)`
                : 'Annual Financing Rate (%)'
            }
            value={swapRateValue}
            onChange={setSwapRateValue}
            step={0.05}
            suffix={rateMode === 'pips' ? instrument.priceUnitPlural : '% / yr'}
            hint="Use negative (-) for a financing charge and positive (+) for a carry credit. Changing Long/Short never overwrites your entered sign."
            helpText="Enter the exact signed Swap Long or Swap Short from your broker specification. Negative values are debits; positive values are carry credits."
          />

          <div className="pt-3 border-t border-[#EFECE5] space-y-4">
            <SegmentedControl
              label="Holding Schedule Input"
              value={scheduleMode}
              onChange={setScheduleMode}
              helpText="Trading Nights counts weekday rollover events directly. Exact Calendar Dates walks calendar dates in UTC, assigning 0× rollover on Sat/Sun and N× on the triple-swap weekday."
              options={[
                { value: 'nights', label: 'Trading Nights' },
                { value: 'dates', label: 'Exact Calendar Dates' },
              ]}
            />

            {scheduleMode === 'nights' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField
                  id="sw-nights"
                  label="Trading Nights Held"
                  value={nightsHeld}
                  onChange={setNightsHeld}
                  min={1}
                  max={365}
                  step={1}
                  suffix="nights"
                />
                <div>
                  <label htmlFor="sw-startday" className="block text-xs font-semibold text-[#101D30] mb-1.5">
                    Entry Weekday
                  </label>
                  <select
                    id="sw-startday"
                    value={startWeekday}
                    onChange={(e) => setStartWeekday(e.target.value as WeekdayName)}
                    className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2.5 text-sm text-[#101D30]"
                  >
                    {WEEKDAY_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="sw-start-date" className="block text-xs font-semibold text-[#101D30] mb-1.5">
                    Entry Date (UTC)
                  </label>
                  <input
                    id="sw-start-date"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2.5 text-sm font-mono text-[#101D30]"
                  />
                </div>
                <div>
                  <label htmlFor="sw-end-date" className="block text-xs font-semibold text-[#101D30] mb-1.5">
                    Exit Date (UTC)
                  </label>
                  <input
                    id="sw-end-date"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2.5 text-sm font-mono text-[#101D30]"
                  />
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs font-semibold text-[#101D30] cursor-pointer">
              <input
                type="checkbox"
                checked={includeTripleSwap}
                onChange={(e) => setIncludeTripleSwap(e.target.checked)}
                className="accent-[#101D30]"
              />
              <span>Apply weekend triple-swap rollover convention</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="sw-tripleday" className="block text-xs font-semibold text-[#101D30] mb-1.5">
                  Triple-Swap Day
                </label>
                <select
                  id="sw-tripleday"
                  value={tripleSwapWeekday}
                  disabled={!includeTripleSwap}
                  onChange={(e) => setTripleSwapWeekday(e.target.value as WeekdayName)}
                  className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-2.5 py-2.5 text-xs text-[#101D30] disabled:opacity-50"
                >
                  {WEEKDAY_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <NumberField
                id="sw-mult"
                label="Multiplier"
                value={tripleSwapMultiplier}
                onChange={setTripleSwapMultiplier}
                min={1}
                max={5}
                step={1}
                suffix="×"
              />
              <div>
                <label htmlFor="sw-daycount" className="block text-xs font-semibold text-[#101D30] mb-1.5">
                  Day Count
                </label>
                <select
                  id="sw-daycount"
                  value={annualDayCount}
                  onChange={(e) => setAnnualDayCount(Number(e.target.value) as 360 | 365)}
                  className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-2.5 py-2.5 text-xs font-mono text-[#101D30]"
                >
                  <option value={365}>ACT / 365</option>
                  <option value={360}>ACT / 360</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-6">
          {!result.valid ? (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-5 text-sm text-[#991B1B]">
              {result.error}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-serif text-lg font-semibold text-[#101D30]">
                  Overnight Financing Breakdown
                </h2>
                <CopySummaryButton summaryText={summaryText} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <ResultMetricCard
                  emphasis={result.totalFinancing >= 0 ? 'positive' : 'negative'}
                  label="Total Estimated Financing"
                  value={formatMoney(result.totalFinancing, accountCurrency)}
                  subtext={`${result.effectiveRolloverNights} financed days (${result.tripleSwapEventsCount} triple-swap)`}
                />
                <ResultMetricCard
                  label="Standard Night (1×)"
                  value={formatMoney(result.dailyFinancing, accountCurrency)}
                  subtext={`${result.tripleSwapWeekday} (${result.tripleSwapMultiplier}×): ${formatMoney(result.tripleSwapNightAmount, accountCurrency)}`}
                />
                <ResultMetricCard
                  label="Implied Annualised Rate"
                  value={`${formatNum(result.annualisedRatePercent, 2)}%`}
                  subtext={`ACT/${result.annualDayCount} on ${formatMoney(result.notionalValue, accountCurrency)}`}
                />
              </div>

              {/* Rollover Event Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F8F7F3] border border-[#E2DDD3] rounded-xl p-4 text-xs">
                <div>
                  <p className="text-[#5A6577]">Calendar Span</p>
                  <p className="font-mono font-semibold text-[#101D30] mt-0.5">{result.calendarDays} days</p>
                </div>
                <div>
                  <p className="text-[#5A6577]">Rollover Events</p>
                  <p className="font-mono font-semibold text-[#101D30] mt-0.5">{result.chargeableRolloverEvents} nights</p>
                </div>
                <div>
                  <p className="text-[#5A6577]">Triple-Swap Nights</p>
                  <p className="font-mono font-semibold text-[#9A5B13] mt-0.5">{result.tripleSwapEventsCount}</p>
                </div>
                <div>
                  <p className="text-[#5A6577]">Effective Financed Days</p>
                  <p className="font-mono font-semibold text-[#101D30] mt-0.5">{result.effectiveRolloverNights} days</p>
                </div>
              </div>

              {/* Daily Rollover Bar Chart */}
              {result.dailySchedule.length > 0 && (
                <InteractiveBarChart
                  title="Daily Rollover Events (Triple-Swap Nights Highlighted)"
                  subtitle="Weekend dates carry zero direct rollover because weekend settlement is accrued on the triple-swap weekday"
                  items={result.dailySchedule.slice(0, 31).map((row) => ({
                    label: `${row.dateLabel} (${row.weekday})`,
                    shortLabel: row.weekday.slice(0, 3),
                    highlight: row.isTripleSwap,
                    detailNote:
                      row.multiplier === 0
                        ? 'Weekend (no direct rollover)'
                        : row.isTripleSwap
                          ? `Triple-Swap (${row.multiplier}×)`
                          : 'Standard Rollover (1×)',
                    segments: [
                      {
                        label: 'Daily Financing',
                        value: row.dailyAmount,
                        color: row.isTripleSwap
                          ? '#C4A269'
                          : row.dailyAmount >= 0
                            ? '#146C43'
                            : '#365B78',
                      },
                    ],
                  }))}
                  legend={[
                    { label: 'Standard Rollover', color: result.dailyFinancing >= 0 ? '#146C43' : '#365B78' },
                    { label: 'Triple-Swap Rollover', color: '#C4A269' },
                  ]}
                  formatY={(v) => formatMoney(v, accountCurrency)}
                />
              )}

              {/* Cumulative Financing Curve */}
              {result.dailySchedule.length >= 2 && (
                <InteractiveLineChart
                  title="Cumulative Financing Over Holding Horizon"
                  subtitle="Stepwise accumulation of overnight credits or charges across your selected holding period"
                  xLabels={result.dailySchedule.map((r) => `${r.dateLabel} (${r.weekday.slice(0, 3)})`)}
                  xAxisLabel="Holding Timeline"
                  yAxisLabel={`Cumulative (${accountCurrency})`}
                  series={[
                    {
                      id: 'cum-swap',
                      label: 'Cumulative Financing',
                      color: result.totalFinancing >= 0 ? '#146C43' : '#B42318',
                      fillArea: true,
                      values: result.dailySchedule.map((r) => r.cumulativeAmount),
                    },
                  ]}
                  thresholds={[{ label: 'Zero', value: 0, color: '#94A3B8' }]}
                  formatY={(v) => formatMoney(v, accountCurrency)}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
