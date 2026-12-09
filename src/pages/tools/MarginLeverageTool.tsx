import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, ShieldCheck } from 'lucide-react';
import type { AppliedToolExample } from './ToolDetailPage';
import {
  calculateMarginAndLeverage,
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

export function MarginLeverageTool({
  appliedExample,
}: {
  appliedExample?: AppliedToolExample | null;
}) {
  const { selectedCountry, selectedJurisdictionObj } = useYmg();
  const fx = useFxRates();

  const [instrumentSymbol, setInstrumentSymbol] = useToolkitInstrumentPref('EUR/USD');
  const [accountCurrency, setAccountCurrency] = useToolkitCurrencyPref('USD');
  const [direction, setDirection] = useState<'long' | 'short'>('long');
  const [lots, setLots] = useState(1.0);
  const [leverage, setLeverage] = useState(30);
  const [accountEquity, setAccountEquity] = useState(10000);
  const [marginCallLevel, setMarginCallLevel] = useState(100);
  const [stopOutLevel, setStopOutLevel] = useState(50);

  const instrument = useMemo(() => getInstrumentBySymbol(instrumentSymbol), [instrumentSymbol]);
  const [instrumentPrice, setInstrumentPrice] = useState(() =>
    getDefaultInstrumentPrice(instrument, fx.usdRates)
  );
  const [priceManuallyEdited, setPriceManuallyEdited] = useState(false);

  useEffect(() => {
    if (!priceManuallyEdited) {
      setInstrumentPrice(getDefaultInstrumentPrice(instrument, fx.usdRates));
    }
  }, [instrument, fx.usdRates, priceManuallyEdited]);

  useEffect(() => {
    if (!appliedExample) return;
    const p = appliedExample.payload;
    if (typeof p.instrumentSymbol === 'string') setInstrumentSymbol(p.instrumentSymbol);
    if (p.direction === 'long' || p.direction === 'short') setDirection(p.direction);
    if (typeof p.accountCurrency === 'string') setAccountCurrency(p.accountCurrency);
    if (typeof p.accountEquity === 'number') setAccountEquity(p.accountEquity);
    if (typeof p.lots === 'number') setLots(p.lots);
    if (typeof p.instrumentPrice === 'number') {
      setPriceManuallyEdited(true);
      setInstrumentPrice(p.instrumentPrice);
    }
    if (typeof p.leverage === 'number') setLeverage(p.leverage);
    if (typeof p.marginCallLevel === 'number') setMarginCallLevel(p.marginCallLevel);
    if (typeof p.stopOutLevel === 'number') setStopOutLevel(p.stopOutLevel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedExample]);

  const result = useMemo(
    () =>
      calculateMarginAndLeverage({
        instrumentSymbol,
        direction,
        lots,
        leverage,
        accountCurrency,
        accountEquity,
        marginCallLevelPercent: marginCallLevel,
        stopOutLevelPercent: stopOutLevel,
        instrumentPrice,
        jurisdictionIso2: selectedCountry,
        usdRates: fx.usdRates,
      }),
    [
      instrumentSymbol,
      direction,
      lots,
      leverage,
      accountCurrency,
      accountEquity,
      marginCallLevel,
      stopOutLevel,
      instrumentPrice,
      selectedCountry,
      fx.usdRates,
    ]
  );

  const handleReset = () => {
    setInstrumentSymbol('EUR/USD');
    setAccountCurrency('USD');
    setDirection('long');
    setLots(1.0);
    setLeverage(30);
    setAccountEquity(10000);
    setMarginCallLevel(100);
    setStopOutLevel(50);
    setPriceManuallyEdited(false);
    const eur = getInstrumentBySymbol('EUR/USD');
    setInstrumentPrice(getDefaultInstrumentPrice(eur, fx.usdRates));
  };

  const summaryText = result.valid
    ? [
        `YMG Margin & Leverage Summary (${result.instrument.symbol} ${direction.toUpperCase()})`,
        `Position: ${lots} lots @ ${instrumentPrice} | Leverage: 1:${leverage} | Equity: ${formatMoney(accountEquity, accountCurrency)}`,
        `Notional: ${formatMoney(result.notionalValue, accountCurrency)} | Required Margin: ${formatMoney(result.requiredMargin, accountCurrency)} (${formatNum(result.marginRatePercent, 2)}%)`,
        `Free Margin: ${formatMoney(result.freeMargin, accountCurrency)} | Margin Level: ${formatNum(result.marginLevelPercent, 1)}% | Effective Leverage: ${formatNum(result.effectiveLeverage, 2)}x`,
        `Buffer to ${marginCallLevel}% Margin Call: ${result.pipsToMarginCall !== null ? `${formatNum(result.pipsToMarginCall, 1)} ${result.instrument.priceUnitPlural}${result.priceAtMarginCall ? ` (@ ${result.priceAtMarginCall.toFixed(result.instrument.priceDecimals)})` : ''}` : 'Already at/below threshold'}`,
        `Buffer to ${stopOutLevel}% Stop-Out: ${result.pipsToStopOut !== null ? `${formatNum(result.pipsToStopOut, 1)} ${result.instrument.priceUnitPlural}${result.priceAtStopOut ? ` (@ ${result.priceAtStopOut.toFixed(result.instrument.priceDecimals)})` : ''}` : 'Already at/below threshold'}`,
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
              Margin &amp; Threshold Parameters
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
            id="ml-instrument"
            value={instrumentSymbol}
            onChange={(sym) => {
              setInstrumentSymbol(sym);
              setPriceManuallyEdited(false);
              setInstrumentPrice(getDefaultInstrumentPrice(getInstrumentBySymbol(sym), fx.usdRates));
            }}
          />

          <SegmentedControl
            label="Position Direction (for Adverse Trigger Prices)"
            value={direction}
            onChange={setDirection}
            options={[
              { value: 'long', label: 'Long (Buy)' },
              { value: 'short', label: 'Short (Sell)' },
            ]}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <CurrencySelect
              id="ml-currency"
              label="Account Currency"
              value={accountCurrency}
              onChange={setAccountCurrency}
              unavailableCurrencies={fx.unavailableCurrencies}
            />
            <NumberField
              id="ml-equity"
              label="Account Equity"
              value={accountEquity}
              onChange={setAccountEquity}
              min={0}
              step={500}
              suffix={accountCurrency}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <NumberField
              id="ml-lots"
              label="Position Size (Lots)"
              value={lots}
              onChange={setLots}
              min={0.01}
              step={0.1}
              suffix="lots"
            />
            <NumberField
              id="ml-price"
              label="Entry Price"
              value={instrumentPrice}
              onChange={(v) => {
                setPriceManuallyEdited(true);
                setInstrumentPrice(v);
              }}
              min={0.0001}
              step={instrument.pipSize}
            />
          </div>

          <NumberField
            id="ml-leverage"
            label="Account Leverage Ratio"
            value={leverage}
            onChange={setLeverage}
            min={1}
            max={1000}
            step={1}
            prefix="1 :"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#EFECE5]">
            <NumberField
              id="ml-mc"
              label="Broker Margin Call %"
              value={marginCallLevel}
              onChange={setMarginCallLevel}
              min={1}
              max={500}
              step={5}
              suffix="%"
              hint="Broker-specific warning threshold (often 80%–120%)."
              helpText="Warning threshold set by your broker (Equity ÷ Required Margin × 100%). This is an operational alert policy, not a universal statutory rule."
            />
            <NumberField
              id="ml-so"
              label="Stop-Out / Close-Out %"
              value={stopOutLevel}
              onChange={setStopOutLevel}
              min={0}
              max={499}
              step={5}
              suffix="%"
              hint="FCA/ESMA/ASIC mandate 50% retail close-out; others vary."
              helpText="Automated liquidation level where your broker begins closing open positions. Must be lower than the Margin Call level."
            />
          </div>
        </div>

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

              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-serif text-lg font-semibold text-[#101D30]">
                  Margin Exposure &amp; Adverse Move Thresholds
                </h2>
                <CopySummaryButton summaryText={summaryText} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <ResultMetricCard
                  emphasis="primary"
                  label="Required Initial Margin"
                  value={formatMoney(result.requiredMargin, accountCurrency)}
                  subtext={`${formatNum(result.marginRatePercent, 2)}% of ${formatMoney(result.notionalValue, accountCurrency)}`}
                />
                <ResultMetricCard
                  label="Free Margin"
                  value={formatMoney(result.freeMargin, accountCurrency)}
                  subtext={result.sufficientMargin ? 'Sufficient margin available' : 'Insufficient equity for entry'}
                  emphasis={result.sufficientMargin ? 'positive' : 'negative'}
                />
                <ResultMetricCard
                  label="Margin Level / Eff. Leverage"
                  value={`${formatNum(result.marginLevelPercent, 1)}%`}
                  subtext={`Effective leverage: ${formatNum(result.effectiveLeverage, 2)}×`}
                  emphasis={
                    result.marginLevelPercent < result.stopOutLevelPercent
                      ? 'negative'
                      : result.marginLevelPercent < result.marginCallLevelPercent
                        ? 'caution'
                        : 'default'
                  }
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ResultMetricCard
                  label={`Adverse Move to ${result.marginCallLevelPercent}% Margin Call`}
                  value={
                    result.pipsToMarginCall !== null
                      ? `${formatNum(result.pipsToMarginCall, 1)} ${result.instrument.priceUnitPlural}`
                      : 'At / Below Threshold'
                  }
                  subtext={
                    result.priceAtMarginCall !== null
                      ? `Est. ${direction === 'long' ? 'decline' : 'rise'} to ${result.priceAtMarginCall.toFixed(result.instrument.priceDecimals)}`
                      : 'Broker-specific warning threshold'
                  }
                  emphasis={result.pipsToMarginCall === null ? 'caution' : 'default'}
                />
                <ResultMetricCard
                  label={`Adverse Move to ${result.stopOutLevelPercent}% Stop-Out`}
                  value={
                    result.pipsToStopOut !== null
                      ? `${formatNum(result.pipsToStopOut, 1)} ${result.instrument.priceUnitPlural}`
                      : 'At / Below Threshold'
                  }
                  subtext={
                    result.priceAtStopOut !== null
                      ? `Est. close-out price: ${result.priceAtStopOut.toFixed(result.instrument.priceDecimals)}`
                      : 'Liquidation threshold breached'
                  }
                  emphasis={
                    result.pipsToStopOut !== null && result.pipsToStopOut < 30 ? 'negative' : 'default'
                  }
                />
              </div>

              {/* Interactive Margin Level Decay Curve */}
              <InteractiveLineChart
                title={`Margin Level Trajectory Under Adverse Price Move (${direction.toUpperCase()})`}
                subtitle={`Projected margin level (%) as ${result.instrument.symbol} moves against your position (ignoring swaps & spread widening)`}
                xLabels={result.marginSensitivityCurve.map(
                  (pt) => `${pt.adversePips} ${result.instrument.priceUnitPlural}`
                )}
                xAxisLabel={`Adverse Price Movement (${result.instrument.priceUnitPlural})`}
                yAxisLabel="Margin Level (%)"
                series={[
                  {
                    id: 'margin-lvl',
                    label: 'Projected Margin Level (%)',
                    color: '#101D30',
                    fillArea: true,
                    values: result.marginSensitivityCurve.map((pt) => pt.projectedMarginLevelPercent),
                  },
                ]}
                thresholds={[
                  {
                    label: `Margin Call (${result.marginCallLevelPercent}%)`,
                    value: result.marginCallLevelPercent,
                    color: '#C4A269',
                  },
                  {
                    label: `Stop-Out (${result.stopOutLevelPercent}%)`,
                    value: result.stopOutLevelPercent,
                    color: '#B42318',
                  },
                ]}
                yMinOverride={0}
                formatY={(v) => `${formatNum(v, 0)}%`}
              />

              {/* Regulatory vs Broker Policy Distinction Box */}
              <div className="bg-[#F8F7F3] border border-[#E2DDD3] rounded-xl p-4 text-xs text-[#334155] flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 shrink-0 text-[#365B78] mt-0.5" />
                <div className="space-y-1 leading-relaxed">
                  <p className="font-semibold text-[#101D30]">
                    Statutory Close-Out vs Broker Margin-Call Policy ({selectedJurisdictionObj?.name || selectedCountry})
                  </p>
                  <p>
                    {result.mandatoryCloseOutPercent !== null
                      ? `Statutory retail close-out in this jurisdiction is ${result.mandatoryCloseOutPercent}%. `
                      : 'Mandatory statutory close-out thresholds vary by regulator and account classification. '}
                    {result.negativeBalanceProtection
                      ? `${result.negativeBalanceProtection} `
                      : ''}
                    Margin call warning levels (such as 100% or 120%) are broker-specific operational policies, not universal statutory rules.
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
