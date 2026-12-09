import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, RotateCcw } from 'lucide-react';
import type { AppliedToolExample } from './ToolDetailPage';
import { convertCurrency, tryGetCrossRate } from '../../../shared/tools/calculators';
import {
  SUPPORTED_CURRENCIES,
  type CurrencyDefinition,
} from '../../../shared/tools/instruments';
import { useFxRates } from '../../lib/tools/useFxRates';
import { useToolkitCurrencyPref } from '../../lib/tools/useToolkitPrefs';
import { InteractiveBarChart } from '../../components/tools/ToolkitCharts';
import {
  ContextualHelpTip,
  CopySummaryButton,
  CurrencySelect,
  FxRateSourceStrip,
  NumberField,
  ResultMetricCard,
  SegmentedControl,
  formatMoney,
  formatNum,
} from '../../components/tools/ToolkitInputs';

const REGION_TABS: Array<{ value: CurrencyDefinition['region']; label: string }> = [
  { value: 'Major / G10', label: 'Major / G10' },
  { value: 'Africa & Middle East', label: 'Africa & Middle East' },
  { value: 'Asia-Pacific', label: 'Asia-Pacific' },
  { value: 'Europe & Americas', label: 'Europe & Americas' },
];

export function CurrencyConverterTool({
  appliedExample,
}: {
  appliedExample?: AppliedToolExample | null;
}) {
  const fx = useFxRates();
  const [amount, setAmount] = useState(5000);
  const [fromCurrency, setFromCurrency] = useToolkitCurrencyPref('GBP');
  const [toCurrency, setToCurrency] = useState('USD');
  const [markupPercent, setMarkupPercent] = useState(1.5);
  const [customRateInput, setCustomRateInput] = useState('');

  // Phase 3B fixed fee & round-trip controls
  const [fixedFee, setFixedFee] = useState(0);
  const [feeCurrency, setFeeCurrency] = useState<'from' | 'to'>('from');
  const [feeTiming, setFeeTiming] = useState<'before_conversion' | 'after_conversion'>(
    'before_conversion'
  );
  const [includeRoundTrip, setIncludeRoundTrip] = useState(false);
  const [matrixRegion, setMatrixRegion] = useState<CurrencyDefinition['region']>('Major / G10');

  useEffect(() => {
    if (!appliedExample) return;
    const p = appliedExample.payload;
    if (typeof p.amount === 'number') setAmount(p.amount);
    if (typeof p.fromCurrency === 'string') setFromCurrency(p.fromCurrency);
    if (typeof p.toCurrency === 'string') setToCurrency(p.toCurrency);
    if (typeof p.customRateInput === 'string') setCustomRateInput(p.customRateInput);
    if (typeof p.markupPercent === 'number') setMarkupPercent(p.markupPercent);
    if (typeof p.fixedFee === 'number') setFixedFee(p.fixedFee);
    if (p.feeCurrency === 'from' || p.feeCurrency === 'to') setFeeCurrency(p.feeCurrency);
    if (p.feeTiming === 'before_conversion' || p.feeTiming === 'after_conversion') {
      setFeeTiming(p.feeTiming);
    }
    if (typeof p.includeRoundTrip === 'boolean') setIncludeRoundTrip(p.includeRoundTrip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedExample]);

  const parsedCustomRate =
    customRateInput.trim() !== '' &&
    Number.isFinite(Number(customRateInput)) &&
    Number(customRateInput) > 0
      ? Number(customRateInput)
      : null;

  const result = useMemo(
    () =>
      convertCurrency({
        amount,
        fromCurrency,
        toCurrency,
        customRate: parsedCustomRate,
        markupPercent,
        fixedFee,
        feeCurrency,
        feeTiming,
        includeRoundTrip,
        usdRates: fx.usdRates,
        strictRateAvailability: fx.isLive && !fx.isIllustrativeFallback,
      }),
    [
      amount,
      fromCurrency,
      toCurrency,
      parsedCustomRate,
      markupPercent,
      fixedFee,
      feeCurrency,
      feeTiming,
      includeRoundTrip,
      fx.usdRates,
      fx.isLive,
      fx.isIllustrativeFallback,
    ]
  );

  const handleSwap = () => {
    setFromCurrency(toCurrency);
    setToCurrency(fromCurrency);
    setCustomRateInput('');
  };

  const handleReset = () => {
    setAmount(5000);
    setFromCurrency('GBP');
    setToCurrency('USD');
    setMarkupPercent(1.5);
    setCustomRateInput('');
    setFixedFee(0);
    setFeeCurrency('from');
    setFeeTiming('before_conversion');
    setIncludeRoundTrip(false);
  };

  const regionCurrencies = useMemo(
    () => SUPPORTED_CURRENCIES.filter((c) => c.region === matrixRegion),
    [matrixRegion]
  );

  const summaryText = result.valid
    ? [
        `YMG Currency Conversion & Cost Summary (${fromCurrency} → ${toCurrency})`,
        `Amount: ${formatMoney(amount, fromCurrency)} | Reference Rate: 1 ${fromCurrency} = ${formatNum(result.referenceRate, 5)} ${toCurrency}`,
        `Converted at Reference: ${formatMoney(result.convertedAtReference, toCurrency)} | Final Received: ${formatMoney(result.finalAmountReceived, toCurrency)}`,
        `All-In Effective Rate: ${formatNum(result.effectiveAllInRate, 5)} | Total Cost: ${formatMoney(result.totalConversionCostInTarget, toCurrency)} (${formatNum(result.effectiveCostPercent, 2)}%)`,
        result.roundTrip
          ? `Round-Trip (Deposit + Withdrawal): Returned ${formatMoney(result.roundTrip.returnedAmountInSource, fromCurrency)} | Total Loss: ${formatMoney(result.roundTrip.totalRoundTripLossInSource, fromCurrency)} (${formatNum(result.roundTrip.roundTripCostPercent, 2)}%)`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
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
              Conversion &amp; Funding Cost Inputs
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

          <NumberField
            id="cc-amount"
            label="Deposit / Transfer Amount"
            value={amount}
            onChange={setAmount}
            min={0}
            step={100}
            suffix={fromCurrency}
          />

          <div className="grid grid-cols-1 sm:grid-cols-11 gap-3 items-end">
            <div className="sm:col-span-5">
              <CurrencySelect
                id="cc-from"
                label="From Currency"
                value={fromCurrency}
                onChange={setFromCurrency}
                unavailableCurrencies={fx.unavailableCurrencies}
              />
            </div>
            <div className="sm:col-span-1 flex justify-center pb-1">
              <button
                type="button"
                onClick={handleSwap}
                aria-label="Swap currencies"
                className="p-2.5 bg-[#F8F7F3] border border-[#D8D2C6] hover:border-[#365B78] rounded-lg text-[#101D30] cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
            </div>
            <div className="sm:col-span-5">
              <CurrencySelect
                id="cc-to"
                label="To Currency"
                value={toCurrency}
                onChange={setToCurrency}
                unavailableCurrencies={fx.unavailableCurrencies}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-1.5 mb-1.5">
              <label htmlFor="cc-custom-rate" className="block text-xs font-semibold text-[#101D30]">
                Custom Exchange Rate Override (Optional)
              </label>
              <ContextualHelpTip
                label="Custom Exchange Rate Override"
                text="Enter an exact manual rate (1 From Currency = ? To Currency) to override the daily reference feed or convert exotic currencies that require manual rates."
              />
            </div>
            <input
              id="cc-custom-rate"
              type="number"
              step="any"
              placeholder={
                result.valid
                  ? `Reference: 1 ${fromCurrency} = ${formatNum(result.referenceRate, 5)} ${toCurrency}`
                  : `Enter 1 ${fromCurrency} = ? ${toCurrency}`
              }
              value={customRateInput}
              onChange={(e) => setCustomRateInput(e.target.value)}
              className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#101D30] focus:bg-white focus:border-[#365B78]"
            />
          </div>

          <NumberField
            id="cc-markup"
            label="Bank / Broker FX Spread Markup"
            value={markupPercent}
            onChange={setMarkupPercent}
            min={0}
            max={25}
            step={0.25}
            suffix="%"
            hint="Typical broker/bank conversion markups range from 0.25% (multi-currency wallets) to 3.5% (retail bank cards/wires)."
            helpText="Percentage spread subtracted from the reference exchange rate: Effective Rate = Reference Rate × (1 − Markup% / 100)."
          />

          <div className="pt-3 border-t border-[#EFECE5] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <NumberField
                id="cc-fee"
                label="Fixed Wire / Transfer Fee"
                value={fixedFee}
                onChange={setFixedFee}
                min={0}
                step={5}
                suffix={feeCurrency === 'from' ? fromCurrency : toCurrency}
              />
              <SegmentedControl
                label="Fee Currency"
                value={feeCurrency}
                onChange={setFeeCurrency}
                helpText="Specify whether the flat transfer fee is charged in your sending (From) currency or receiving (To) currency."
                options={[
                  { value: 'from', label: fromCurrency },
                  { value: 'to', label: toCurrency },
                ]}
              />
            </div>

            {fixedFee > 0 && feeCurrency === 'from' && (
              <SegmentedControl
                label="Fixed Fee Timing"
                value={feeTiming}
                onChange={setFeeTiming}
                helpText="Deducted Before FX subtracts the source fee before converting the net amount at the marked-up rate. Deducted After FX converts the gross amount and subtracts the fee converted at reference rate."
                options={[
                  { value: 'before_conversion', label: 'Deducted Before FX' },
                  { value: 'after_conversion', label: 'Deducted After FX' },
                ]}
              />
            )}

            <label className="flex items-start gap-2.5 text-xs text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={includeRoundTrip}
                onChange={(e) => setIncludeRoundTrip(e.target.checked)}
                className="mt-0.5 accent-[#101D30]"
              />
              <span>
                Model round-trip funding drag (depositing into {toCurrency} and later withdrawing back to {fromCurrency} at constant FX rate)
              </span>
            </label>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-6">
          {!result.valid ? (
            <div className="bg-[#FDF8EE] border border-[#E8D5B5] rounded-xl p-5 text-sm text-[#7C4A10] flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 shrink-0 text-[#9A5B13] mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-[#101D30]">
                  {result.missingRate ? 'Reference Rate Unavailable' : 'Invalid Conversion Input'}
                </p>
                <p className="text-xs leading-relaxed">{result.error}</p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-serif text-lg font-semibold text-[#101D30]">
                  Estimated Conversion &amp; Fee Impact
                </h2>
                <CopySummaryButton summaryText={summaryText} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <ResultMetricCard
                  emphasis="primary"
                  label="Estimated Final Received"
                  value={formatMoney(result.finalAmountReceived, toCurrency)}
                  subtext={`Ref value: ${formatMoney(result.convertedAtReference, toCurrency)}`}
                />
                <ResultMetricCard
                  emphasis="caution"
                  label="Total Conversion Cost"
                  value={formatMoney(result.totalConversionCostInTarget, toCurrency)}
                  subtext={`Markup ${formatMoney(result.markupCostInTarget, toCurrency)} + Fee ${formatMoney(result.fixedFeeInTarget, toCurrency)}`}
                />
                <ResultMetricCard
                  label="Effective All-In Rate"
                  value={formatNum(result.effectiveAllInRate, 5)}
                  subtext={`Ref: ${formatNum(result.referenceRate, 5)} (${formatNum(result.effectiveCostPercent, 2)}% drag)`}
                />
              </div>

              {result.roundTrip && (
                <div className="bg-[#FDF8EE] border border-[#E8D5B5] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <p className="text-[#7C4A10]">Round-Trip Returned ({fromCurrency})</p>
                    <p className="font-mono text-base font-semibold text-[#101D30] mt-0.5">
                      {formatMoney(result.roundTrip.returnedAmountInSource, fromCurrency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#7C4A10]">Total Round-Trip Friction</p>
                    <p className="font-mono text-base font-semibold text-[#B42318] mt-0.5">
                      -{formatMoney(result.roundTrip.totalRoundTripLossInSource, fromCurrency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#7C4A10]">Round-Trip Cost %</p>
                    <p className="font-mono text-base font-semibold text-[#9A5B13] mt-0.5">
                      {formatNum(result.roundTrip.roundTripCostPercent, 2)}%
                    </p>
                  </div>
                </div>
              )}

              {/* Markup Comparison Interactive Bar Chart */}
              <InteractiveBarChart
                title={`Total Conversion Cost Across Markup Tiers (${formatMoney(amount, fromCurrency)} → ${toCurrency})`}
                subtitle="Compares total target-currency cost across common bank, card, and broker conversion markups (including your fixed fee)"
                items={result.markupComparisonScenarios.map((sc) => ({
                  label: `${sc.markupPercent}% Markup${sc.isUserSelected ? ' (Selected)' : ''}`,
                  shortLabel: `${sc.markupPercent}%`,
                  highlight: sc.isUserSelected,
                  detailNote: `Receives ${formatMoney(sc.receivedAmount, toCurrency)}`,
                  segments: [
                    {
                      label: 'Total Cost',
                      value: sc.totalCostInTarget,
                      color: sc.isUserSelected ? '#101D30' : '#365B78',
                    },
                  ],
                }))}
                legend={[
                  { label: 'Your Selected Markup', color: '#101D30' },
                  { label: 'Comparison Tiers', color: '#365B78' },
                ]}
                formatY={(v) => formatMoney(v, toCurrency)}
              />

              {/* Regional Cross-Rates Reference Matrix */}
              <div className="ymg-card overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#EFECE5] bg-[#F8F7F3] flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-xs font-semibold text-[#101D30]">
                    Reference Exchange Rates From {fromCurrency} ({matrixRegion})
                  </h3>
                  <div className="flex flex-wrap gap-1">
                    {REGION_TABS.map((r) => (
                      <button
                        key={r.value}
                        type="button"
                        onClick={() => setMatrixRegion(r.value)}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                          matrixRegion === r.value
                            ? 'bg-[#101D30] text-white'
                            : 'bg-white text-[#334155] border border-[#E2DDD3] hover:border-[#365B78]'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-white border-b border-[#E2DDD3] text-[#5A6577]">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">Target Currency</th>
                        <th className="py-2.5 px-4 font-semibold">1 {fromCurrency} =</th>
                        <th className="py-2.5 px-4 font-semibold">Inverse (1 Target =)</th>
                        <th className="py-2.5 px-4 font-semibold text-right">
                          {formatMoney(amount, fromCurrency)} Value
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE5] font-mono tabular-nums">
                      {regionCurrencies.map((c) => {
                        const rate = tryGetCrossRate(fromCurrency, c.code, fx.usdRates);
                        return (
                          <tr
                            key={c.code}
                            className={c.code === toCurrency ? 'bg-[#FDF8EE]' : ''}
                          >
                            <td className="py-2 px-4 font-sans">
                              <strong className="text-[#101D30]">{c.code}</strong>{' '}
                              <span className="text-[#5A6577]">— {c.name}</span>
                            </td>
                            <td className="py-2 px-4 text-[#101D30]">
                              {rate !== null ? formatNum(rate, rate >= 100 ? 2 : 5) : 'Unavailable'}
                            </td>
                            <td className="py-2 px-4 text-[#5A6577]">
                              {rate !== null && rate > 0
                                ? `${formatNum(1 / rate, 5)} ${fromCurrency}`
                                : '—'}
                            </td>
                            <td className="py-2 px-4 text-right font-semibold text-[#101D30]">
                              {rate !== null ? formatMoney(amount * rate, c.code) : 'Manual rate required'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
