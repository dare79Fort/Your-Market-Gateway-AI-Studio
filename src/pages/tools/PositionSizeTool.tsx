import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import type { AppliedToolExample } from './ToolDetailPage';
import {
  calculatePositionSize,
  getDefaultInstrumentPrice,
} from '../../../shared/tools/calculators';
import { getInstrumentBySymbol } from '../../../shared/tools/instruments';
import { useYmg } from '../../context/YmgContext';
import { useFxRates } from '../../lib/tools/useFxRates';
import { useToolkitCurrencyPref, useToolkitInstrumentPref } from '../../lib/tools/useToolkitPrefs';
import { InteractiveLineChart } from '../../components/tools/ToolkitCharts';
import {
  CopySummaryButton,
  CurrencySelect,
  FxRateSourceStrip,
  InstrumentSelect,
  NumberField,
  RegulatoryLeverageWarning,
  ResultMetricCard,
  SegmentedControl,
  formatMoney,
  formatNum,
} from '../../components/tools/ToolkitInputs';

export function PositionSizeTool({
  appliedExample,
}: {
  appliedExample?: AppliedToolExample | null;
}) {
  const { selectedCountry, selectedJurisdictionObj } = useYmg();
  const fx = useFxRates();

  const [accountCurrency, setAccountCurrency] = useToolkitCurrencyPref('USD');
  const [accountBalance, setAccountBalance] = useState(10000);
  const [riskMode, setRiskMode] = useState<'percent' | 'amount'>('percent');
  const [riskPercent, setRiskPercent] = useState(1);
  const [riskAmount, setRiskAmount] = useState(100);
  const [stopLossPips, setStopLossPips] = useState(25);
  const [instrumentSymbol, setInstrumentSymbol] = useToolkitInstrumentPref('EUR/USD');
  const [leverage, setLeverage] = useState(30);

  const instrument = useMemo(() => getInstrumentBySymbol(instrumentSymbol), [instrumentSymbol]);
  const [instrumentPrice, setInstrumentPrice] = useState(() =>
    getDefaultInstrumentPrice(instrument, fx.usdRates)
  );
  const [priceManuallyEdited, setPriceManuallyEdited] = useState(false);

  // Broker execution & cost options
  const [minLotSize, setMinLotSize] = useState(instrument.defaultMinLot);
  const [lotStep, setLotStep] = useState(instrument.defaultLotStep);
  const [maxLotSize, setMaxLotSize] = useState(instrument.defaultMaxLot);
  const [includeExecutionCosts, setIncludeExecutionCosts] = useState(false);
  const [spreadPips, setSpreadPips] = useState(instrument.illustrativeSpreadPips);
  const [commissionPerLot, setCommissionPerLot] = useState(7);

  const skipInstSyncRef = useRef(false);

  useEffect(() => {
    if (skipInstSyncRef.current) {
      skipInstSyncRef.current = false;
      return;
    }
    setMinLotSize(instrument.defaultMinLot);
    setLotStep(instrument.defaultLotStep);
    setMaxLotSize(instrument.defaultMaxLot);
    setSpreadPips(instrument.illustrativeSpreadPips);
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
    if (typeof p.accountCurrency === 'string') setAccountCurrency(p.accountCurrency);
    if (typeof p.accountBalance === 'number') setAccountBalance(p.accountBalance);
    if (p.riskMode === 'percent' || p.riskMode === 'amount') setRiskMode(p.riskMode);
    if (typeof p.riskPercent === 'number') setRiskPercent(p.riskPercent);
    if (typeof p.riskAmount === 'number') setRiskAmount(p.riskAmount);
    if (typeof p.stopLossPips === 'number') setStopLossPips(p.stopLossPips);
    if (typeof p.instrumentPrice === 'number') {
      setPriceManuallyEdited(true);
      setInstrumentPrice(p.instrumentPrice);
    }
    if (typeof p.leverage === 'number') setLeverage(p.leverage);
    if (typeof p.minLotSize === 'number') setMinLotSize(p.minLotSize);
    if (typeof p.lotStep === 'number') setLotStep(p.lotStep);
    if (typeof p.maxLotSize === 'number') setMaxLotSize(p.maxLotSize);
    if (typeof p.includeExecutionCosts === 'boolean')
      setIncludeExecutionCosts(p.includeExecutionCosts);
    if (typeof p.spreadPips === 'number') setSpreadPips(p.spreadPips);
    if (typeof p.commissionPerLot === 'number') setCommissionPerLot(p.commissionPerLot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedExample]);

  const handleInstrumentChange = (sym: string) => {
    setInstrumentSymbol(sym);
    setPriceManuallyEdited(false);
    const nextInst = getInstrumentBySymbol(sym);
    setInstrumentPrice(getDefaultInstrumentPrice(nextInst, fx.usdRates));
  };

  const handleReset = () => {
    setAccountCurrency('USD');
    setAccountBalance(10000);
    setRiskMode('percent');
    setRiskPercent(1);
    setRiskAmount(100);
    setStopLossPips(25);
    setInstrumentSymbol('EUR/USD');
    setLeverage(30);
    setIncludeExecutionCosts(false);
    setCommissionPerLot(7);
    setPriceManuallyEdited(false);
    const eur = getInstrumentBySymbol('EUR/USD');
    setInstrumentPrice(getDefaultInstrumentPrice(eur, fx.usdRates));
  };

  const result = useMemo(
    () =>
      calculatePositionSize({
        accountCurrency,
        accountBalance,
        riskMode,
        riskPercent,
        riskAmount,
        stopLossPips,
        instrumentSymbol,
        instrumentPrice,
        leverage,
        jurisdictionIso2: selectedCountry,
        usdRates: fx.usdRates,
        minLotSize,
        lotStep,
        maxLotSize,
        includeExecutionCosts,
        spreadPips,
        commissionPerLotRoundTurn: commissionPerLot,
      }),
    [
      accountCurrency,
      accountBalance,
      riskMode,
      riskPercent,
      riskAmount,
      stopLossPips,
      instrumentSymbol,
      instrumentPrice,
      leverage,
      selectedCountry,
      fx.usdRates,
      minLotSize,
      lotStep,
      maxLotSize,
      includeExecutionCosts,
      spreadPips,
      commissionPerLot,
    ]
  );

  const summaryText = result.valid
    ? [
        `YMG Position Size Summary (${result.instrument.symbol})`,
        `Account: ${formatMoney(accountBalance, accountCurrency)} (${accountCurrency}) | Target Risk: ${formatMoney(result.amountAtRisk, accountCurrency)} (${formatNum(result.percentAtRisk, 2)}%)`,
        `Stop-Loss: ${stopLossPips} ${result.instrument.priceUnitPlural} @ ${instrumentPrice} | Leverage: 1:${leverage}`,
        `Executable Size (Floored to ${result.lotStep} step): ${formatNum(result.executableStandardLots, 2)} lots (${formatNum(result.executableUnits, 0)} ${result.instrument.contractUnitLabel})`,
        `Theoretical Size: ${formatNum(result.theoreticalStandardLots, 4)} lots | Actual Risk: ${formatMoney(result.actualRiskAfterRounding, accountCurrency)} (${formatNum(result.actualPercentAfterRounding, 2)}%)`,
        `Est. Margin: ${formatMoney(result.executableRequiredMargin, accountCurrency)}`,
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
        {/* Left Inputs Card */}
        <div className="lg:col-span-5 ymg-card p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-[#EFECE5] pb-3.5">
            <h2 className="font-serif text-lg font-semibold text-[#101D30]">
              Trade Risk Parameters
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <CurrencySelect
              id="ps-currency"
              label="Account Currency"
              value={accountCurrency}
              onChange={setAccountCurrency}
              unavailableCurrencies={fx.unavailableCurrencies}
            />
            <NumberField
              id="ps-balance"
              label="Account Equity / Balance"
              value={accountBalance}
              onChange={setAccountBalance}
              min={1}
              step={100}
              suffix={accountCurrency}
            />
          </div>

          <SegmentedControl
            label="Risk Input Mode"
            value={riskMode}
            onChange={setRiskMode}
            options={[
              { value: 'percent', label: 'Risk % of Equity' },
              { value: 'amount', label: `Fixed ${accountCurrency} Amount` },
            ]}
          />

          {riskMode === 'percent' ? (
            <NumberField
              id="ps-risk-pct"
              label="Risk Percentage per Trade"
              value={riskPercent}
              onChange={setRiskPercent}
              min={0.05}
              max={100}
              step={0.25}
              suffix="%"
              hint="Many risk frameworks budget 0.5% to 2.0% of account equity per position."
            />
          ) : (
            <NumberField
              id="ps-risk-amt"
              label="Monetary Risk Amount"
              value={riskAmount}
              onChange={setRiskAmount}
              min={1}
              step={10}
              suffix={accountCurrency}
            />
          )}

          <InstrumentSelect
            id="ps-instrument"
            value={instrumentSymbol}
            onChange={handleInstrumentChange}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <NumberField
              id="ps-sl"
              label={`Stop-Loss (${instrument.priceUnitPlural})`}
              value={stopLossPips}
              onChange={setStopLossPips}
              min={0.5}
              step={1}
              suffix={instrument.priceUnitPlural}
            />
            <NumberField
              id="ps-price"
              label="Entry / Market Price"
              value={instrumentPrice}
              onChange={(v) => {
                setPriceManuallyEdited(true);
                setInstrumentPrice(v);
              }}
              min={0.0001}
              step={instrument.pipSize}
              hint={`1 ${instrument.priceUnitLabel} = ${instrument.pipSize} · 1 lot = ${instrument.contractSize.toLocaleString('en-GB')} ${instrument.contractUnitLabel}`}
            />
          </div>

          <NumberField
            id="ps-leverage"
            label="Account Leverage (for Margin Estimate)"
            value={leverage}
            onChange={setLeverage}
            min={1}
            max={1000}
            step={1}
            prefix="1 :"
            hint="Checked against retail leverage ceilings for your selected jurisdiction."
            helpText="Leverage affects Required Margin only — it does not change your recommended lot size or stop-loss monetary risk."
          />

          {/* Broker Execution Constraints */}
          <div className="pt-3 border-t border-[#EFECE5] space-y-3">
            <p className="text-xs font-semibold text-[#101D30]">
              Broker Lot Constraints (Conservative Floor Rounding)
            </p>
            <div className="grid grid-cols-3 gap-3">
              <NumberField
                id="ps-min-lot"
                label="Min Lot"
                value={minLotSize}
                onChange={setMinLotSize}
                min={0.001}
                step={0.01}
                helpText="Smallest order volume accepted by your broker (usually 0.01 standard lots). If theoretical size falls below this, executable size becomes 0 with a warning."
              />
              <NumberField
                id="ps-lot-step"
                label="Lot Step"
                value={lotStep}
                onChange={setLotStep}
                min={0.001}
                step={0.01}
                helpText="Valid volume increment. Theoretical lots are conservatively floored downward to this step so rounding never exceeds your target risk."
              />
              <NumberField
                id="ps-max-lot"
                label="Max Ticket"
                value={maxLotSize}
                onChange={setMaxLotSize}
                min={0.01}
                step={1}
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#334155] pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={includeExecutionCosts}
                onChange={(e) => setIncludeExecutionCosts(e.target.checked)}
                className="mt-0.5 accent-[#101D30]"
              />
              <span>
                Include spread &amp; commission inside risk budget (sizes down slightly so all-in loss stays within target)
              </span>
            </label>

            {includeExecutionCosts && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <NumberField
                  id="ps-spread"
                  label={`Spread (${instrument.priceUnitPlural})`}
                  value={spreadPips}
                  onChange={setSpreadPips}
                  min={0}
                  step={0.1}
                  suffix={instrument.priceUnitPlural}
                />
                <NumberField
                  id="ps-comm"
                  label="Commission / Lot (RT)"
                  value={commissionPerLot}
                  onChange={setCommissionPerLot}
                  min={0}
                  step={0.5}
                  suffix={accountCurrency}
                />
              </div>
            )}
          </div>
        </div>

        {/* Right Output Column */}
        <div className="lg:col-span-7 space-y-6">
          {!result.valid ? (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-5 text-sm text-[#991B1B]">
              {result.error}
            </div>
          ) : (
            <>
              <RegulatoryLeverageWarning
                jurisdictionName={selectedJurisdictionObj?.name || selectedCountry}
                selectedLeverage={leverage}
                jurisdictionCap={result.jurisdictionCap}
                retailCfdRestricted={result.retailCfdRestricted}
              />

              {result.belowMinLotWarning && (
                <div className="bg-[#FDF8EE] border border-[#E8D5B5] rounded-xl p-4 text-xs text-[#7C4A10] flex items-start gap-3">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#9A5B13] mt-0.5" />
                  <p className="leading-relaxed">
                    <strong className="text-[#101D30]">Below minimum broker lot size:</strong>{' '}
                    Calculated theoretical size ({formatNum(result.theoreticalStandardLots, 4)} lots) is below the minimum trade size of{' '}
                    <span className="font-mono font-semibold">{result.minLotSize}</span> lots. Taking the minimum lot would exceed your entered risk budget.
                  </p>
                </div>
              )}

              {result.exceedsMaxLotWarning && (
                <div className="bg-[#FDF8EE] border border-[#E8D5B5] rounded-xl p-4 text-xs text-[#7C4A10] flex items-start gap-3">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#9A5B13] mt-0.5" />
                  <p className="leading-relaxed">
                    <strong className="text-[#101D30]">Capped at maximum single-ticket size:</strong>{' '}
                    Executable lots were capped at <span className="font-mono font-semibold">{result.maxLotSize}</span> lots.
                  </p>
                </div>
              )}

              {result.insufficientMarginWarning && (
                <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-4 text-xs text-[#991B1B] flex items-start gap-3">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#B42318] mt-0.5" />
                  <p className="leading-relaxed">
                    <strong className="text-[#991B1B]">Insufficient margin for executable size:</strong>{' '}
                    Estimated required margin ({formatMoney(result.executableRequiredMargin, accountCurrency)}) exceeds your account equity ({formatMoney(accountBalance, accountCurrency)}) at 1:{leverage} leverage. Reduce risk, widen the stop-loss, or verify available leverage.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-serif text-lg font-semibold text-[#101D30]">
                  Calculated Position Sizing
                </h2>
                <CopySummaryButton summaryText={summaryText} />
              </div>

              {/* Primary KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <ResultMetricCard
                  emphasis="primary"
                  label="Executable Position (Floored)"
                  value={`${formatNum(result.executableStandardLots, 2)} lots`}
                  subtext={`Theoretical: ${formatNum(result.theoreticalStandardLots, 4)} · Step: ${result.lotStep}`}
                />
                <ResultMetricCard
                  label="Actual Risk After Rounding"
                  value={formatMoney(result.actualRiskAfterRounding, accountCurrency)}
                  subtext={`${formatNum(result.actualPercentAfterRounding, 2)}% vs target ${formatNum(result.percentAtRisk, 2)}%`}
                  emphasis={result.belowMinLotWarning ? 'caution' : 'default'}
                />
                <ResultMetricCard
                  label="Executable Position Units"
                  value={formatNum(result.executableUnits, 0)}
                  subtext={`${result.instrument.contractUnitLabel} (${formatNum(result.executableMicroLots, 1)} micro lots)`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <ResultMetricCard
                  label={`Value per ${result.instrument.priceUnitLabel} (Position)`}
                  value={formatMoney(result.pipValueForPosition, accountCurrency)}
                  subtext={`${formatMoney(result.pipValuePerStandardLot, accountCurrency)} per 1.00 lot`}
                />
                <ResultMetricCard
                  label="Estimated Margin (Executable)"
                  value={formatMoney(result.executableRequiredMargin, accountCurrency)}
                  subtext={`Notional: ${formatMoney(result.executableNotionalValue, accountCurrency)}`}
                  emphasis={result.insufficientMarginWarning ? 'negative' : 'default'}
                />
                <ResultMetricCard
                  label="Effective Leverage"
                  value={`${formatNum(result.executableEffectiveLeverage, 2)}×`}
                  subtext={
                    result.includeExecutionCosts
                      ? `Incl. ${formatMoney(result.executionCostForExecutableLots, accountCurrency)} est. costs`
                      : `Mini lots: ${formatNum(result.executableMiniLots, 2)}`
                  }
                />
              </div>

              {/* Interactive Stop-Loss vs Position Size Curve */}
              <InteractiveLineChart
                title={`Stop-Loss Distance vs Position Size (${result.instrument.symbol})`}
                subtitle={`Shows how holding your ${formatMoney(result.amountAtRisk, accountCurrency)} risk budget constant scales lot size across stop-loss distances`}
                xLabels={result.stopLossSensitivitySeries.map(
                  (pt) => `${pt.stopLossPips} ${result.instrument.priceUnitPlural}`
                )}
                xAxisLabel={`Stop-Loss Distance (${result.instrument.priceUnitPlural})`}
                yAxisLabel="Standard Lots"
                series={[
                  {
                    id: 'exec-lots',
                    label: 'Executable Lots (Floored)',
                    color: '#101D30',
                    fillArea: true,
                    values: result.stopLossSensitivitySeries.map((pt) => pt.executableLots),
                  },
                  {
                    id: 'theo-lots',
                    label: 'Theoretical Lots',
                    color: '#C4A269',
                    dashed: true,
                    values: result.stopLossSensitivitySeries.map((pt) => pt.theoreticalLots),
                  },
                ]}
                formatY={(v) => `${formatNum(v, 2)} lots`}
              />

              {/* Risk Sensitivity Comparison Table */}
              <div className="ymg-card overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#EFECE5] bg-[#F8F7F3] flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#101D30]">
                    Risk Tolerance Comparison ({stopLossPips} {result.instrument.priceUnitPlural} Stop-Loss)
                  </h3>
                  <span className="text-[11px] text-[#5A6577]">
                    Floor step: {result.lotStep} lots
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-white border-b border-[#E2DDD3] text-[#5A6577]">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">Risk %</th>
                        <th className="py-2.5 px-4 font-semibold">Risk Budget</th>
                        <th className="py-2.5 px-4 font-semibold">Theoretical</th>
                        <th className="py-2.5 px-4 font-semibold">Executable Lots</th>
                        <th className="py-2.5 px-4 font-semibold">Units</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE5] font-mono tabular-nums">
                      {result.sensitivityRows.map((row) => {
                        const isClose =
                          riskMode === 'percent' && Math.abs(row.riskPercent - riskPercent) < 0.01;
                        return (
                          <tr key={row.riskPercent} className={isClose ? 'bg-[#FDF8EE]' : ''}>
                            <td className="py-2.5 px-4 font-semibold text-[#101D30]">
                              {row.riskPercent.toFixed(1)}%
                            </td>
                            <td className="py-2.5 px-4 text-[#334155]">
                              {formatMoney(row.riskAmount, accountCurrency)}
                            </td>
                            <td className="py-2.5 px-4 text-[#5A6577]">
                              {formatNum(row.standardLots, 3)}
                            </td>
                            <td className="py-2.5 px-4 font-semibold text-[#101D30]">
                              {formatNum(row.executableLots, 2)}
                            </td>
                            <td className="py-2.5 px-4 text-[#334155]">
                              {formatNum(row.units, 0)}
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
