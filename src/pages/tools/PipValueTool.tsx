import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { AppliedToolExample } from './ToolDetailPage';
import {
  calculatePipValue,
  getDefaultInstrumentPrice,
} from '../../../shared/tools/calculators';
import { getInstrumentBySymbol } from '../../../shared/tools/instruments';
import { useFxRates } from '../../lib/tools/useFxRates';
import { useToolkitCurrencyPref, useToolkitInstrumentPref } from '../../lib/tools/useToolkitPrefs';
import { InteractiveBarChart } from '../../components/tools/ToolkitCharts';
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

export function PipValueTool({
  appliedExample,
}: {
  appliedExample?: AppliedToolExample | null;
}) {
  const fx = useFxRates();
  const [instrumentSymbol, setInstrumentSymbol] = useToolkitInstrumentPref('EUR/USD');
  const [accountCurrency, setAccountCurrency] = useToolkitCurrencyPref('USD');
  const [lots, setLots] = useState(1.0);
  const [pips, setPips] = useState(10);
  const [spreadPips, setSpreadPips] = useState(0.8);
  const [commissionMode, setCommissionMode] = useState<'round_turn' | 'per_side'>('round_turn');
  const [commissionInput, setCommissionInput] = useState(7.0);
  const [commissionCurrency, setCommissionCurrency] = useState('USD');

  const instrument = useMemo(() => getInstrumentBySymbol(instrumentSymbol), [instrumentSymbol]);
  const [instrumentPrice, setInstrumentPrice] = useState(() =>
    getDefaultInstrumentPrice(instrument, fx.usdRates)
  );
  const [priceManuallyEdited, setPriceManuallyEdited] = useState(false);

  // Advanced broker contract spec overrides
  const [showCustomContract, setShowCustomContract] = useState(false);
  const [customContractSize, setCustomContractSize] = useState(instrument.contractSize);
  const [customPipSize, setCustomPipSize] = useState(instrument.pipSize);
  const [customFxRate, setCustomFxRate] = useState<string>('');

  const skipInstSyncRef = useRef(false);

  useEffect(() => {
    if (skipInstSyncRef.current) {
      skipInstSyncRef.current = false;
      return;
    }
    setCustomContractSize(instrument.contractSize);
    setCustomPipSize(instrument.pipSize);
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
    if (typeof p.instrumentPrice === 'number') {
      setPriceManuallyEdited(true);
      setInstrumentPrice(p.instrumentPrice);
    }
    if (typeof p.lots === 'number') setLots(p.lots);
    if (typeof p.pips === 'number') setPips(p.pips);
    if (typeof p.spreadPips === 'number') setSpreadPips(p.spreadPips);
    if (p.commissionMode === 'round_turn' || p.commissionMode === 'per_side') {
      setCommissionMode(p.commissionMode);
    }
    if (typeof p.commissionInput === 'number') setCommissionInput(p.commissionInput);
    if (typeof p.commissionCurrency === 'string') setCommissionCurrency(p.commissionCurrency);
    if (typeof p.showCustomContract === 'boolean') setShowCustomContract(p.showCustomContract);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedExample]);

  const parsedCustomFx =
    customFxRate.trim() !== '' && Number.isFinite(Number(customFxRate)) && Number(customFxRate) > 0
      ? Number(customFxRate)
      : null;

  const result = useMemo(
    () =>
      calculatePipValue({
        instrumentSymbol,
        lots,
        pips,
        accountCurrency,
        instrumentPrice,
        spreadPips,
        commissionPerLotRoundTurn: commissionInput,
        commissionMode,
        commissionCurrency,
        customContractSize: showCustomContract ? customContractSize : undefined,
        customPipSize: showCustomContract ? customPipSize : undefined,
        customExchangeRate: parsedCustomFx,
        usdRates: fx.usdRates,
      }),
    [
      instrumentSymbol,
      lots,
      pips,
      accountCurrency,
      instrumentPrice,
      spreadPips,
      commissionInput,
      commissionMode,
      commissionCurrency,
      showCustomContract,
      customContractSize,
      customPipSize,
      parsedCustomFx,
      fx.usdRates,
    ]
  );

  const handleReset = () => {
    setInstrumentSymbol('EUR/USD');
    setAccountCurrency('USD');
    setLots(1.0);
    setPips(10);
    setSpreadPips(0.8);
    setCommissionMode('round_turn');
    setCommissionInput(7.0);
    setCommissionCurrency('USD');
    setShowCustomContract(false);
    setCustomFxRate('');
    setPriceManuallyEdited(false);
    const eur = getInstrumentBySymbol('EUR/USD');
    setInstrumentPrice(getDefaultInstrumentPrice(eur, fx.usdRates));
  };

  const summaryText = result.valid
    ? [
        `YMG Pip Value & Spread Cost Summary (${result.instrument.symbol})`,
        `Position: ${lots} lots | Account: ${accountCurrency} | Contract: ${formatNum(result.effectiveContractSize, 0)} ${result.instrument.contractUnitLabel}`,
        `1 ${result.instrument.priceUnitLabel} Value (${lots} lots): ${formatMoney(result.pipValueCustomPosition, accountCurrency)} (1.00 lot = ${formatMoney(result.pipValueStandardLot, accountCurrency)})`,
        `Spread (${spreadPips} ${result.instrument.priceUnitPlural}): ${formatMoney(result.spreadCost, accountCurrency)} | Commission (${commissionMode === 'per_side' ? 'per side ×2' : 'round-turn'}): ${formatMoney(result.commissionCost, accountCurrency)}`,
        `Total All-In Cost: ${formatMoney(result.totalTradingCost, accountCurrency)} | Breakeven Move: ${formatNum(result.breakevenPips, 2)} ${result.instrument.priceUnitPlural} (${result.breakevenPriceMove.toFixed(result.instrument.priceDecimals)} price units)`,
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
              Instrument &amp; Cost Inputs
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
            id="pv-instrument"
            value={instrumentSymbol}
            onChange={(sym) => {
              setInstrumentSymbol(sym);
              setPriceManuallyEdited(false);
              setInstrumentPrice(getDefaultInstrumentPrice(getInstrumentBySymbol(sym), fx.usdRates));
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <CurrencySelect
              id="pv-currency"
              label="Account Currency"
              value={accountCurrency}
              onChange={setAccountCurrency}
              unavailableCurrencies={fx.unavailableCurrencies}
            />
            <NumberField
              id="pv-price"
              label="Current Price"
              value={instrumentPrice}
              onChange={(v) => {
                setPriceManuallyEdited(true);
                setInstrumentPrice(v);
              }}
              min={0.0001}
              step={instrument.pipSize}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <NumberField
              id="pv-lots"
              label="Position Size (Lots)"
              value={lots}
              onChange={setLots}
              min={0.01}
              step={0.1}
              suffix="lots"
            />
            <NumberField
              id="pv-pips"
              label={`Target Move (${instrument.priceUnitPlural})`}
              value={pips}
              onChange={setPips}
              min={0}
              step={1}
              suffix={instrument.priceUnitPlural}
            />
          </div>

          <div className="pt-3 border-t border-[#EFECE5] space-y-4">
            <p className="text-xs font-semibold text-[#101D30]">Spread &amp; Commission Structure</p>
            <NumberField
              id="pv-spread"
              label={`Broker Spread (${instrument.priceUnitPlural})`}
              value={spreadPips}
              onChange={setSpreadPips}
              min={0}
              step={0.1}
              suffix={instrument.priceUnitPlural}
            />

            <SegmentedControl
              label="Commission Quoting Convention"
              value={commissionMode}
              onChange={setCommissionMode}
              helpText="Choose Per Side if your broker advertises e.g. $3.50 per side (automatically doubled to $7.00 round-turn), or Round-Turn if quoting total open + close fee."
              options={[
                { value: 'round_turn', label: 'Round-Turn (Open + Close)' },
                { value: 'per_side', label: 'Per Side (Doubled for RT)' },
              ]}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <NumberField
                id="pv-comm"
                label={commissionMode === 'per_side' ? 'Commission / Lot (Per Side)' : 'Commission / Lot (RT)'}
                value={commissionInput}
                onChange={setCommissionInput}
                min={0}
                step={0.5}
                suffix={commissionCurrency}
              />
              <CurrencySelect
                id="pv-comm-ccy"
                label="Commission Currency"
                value={commissionCurrency}
                onChange={setCommissionCurrency}
                unavailableCurrencies={fx.unavailableCurrencies}
              />
            </div>
          </div>

          {/* Custom Broker Contract Specs */}
          <div className="pt-3 border-t border-[#EFECE5] space-y-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-[#101D30] cursor-pointer">
              <input
                type="checkbox"
                checked={showCustomContract}
                onChange={(e) => setShowCustomContract(e.target.checked)}
                className="accent-[#101D30]"
              />
              <span>Override broker contract size, pip size, or FX conversion rate</span>
            </label>
            {showCustomContract && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <NumberField
                  id="pv-contract"
                  label="Contract Size (1.00 lot)"
                  value={customContractSize}
                  onChange={setCustomContractSize}
                  min={0.01}
                  step={1}
                />
                <NumberField
                  id="pv-pipsize"
                  label={`1 ${instrument.priceUnitLabel} Increment`}
                  value={customPipSize}
                  onChange={setCustomPipSize}
                  min={0.00001}
                  step="any"
                />
                <div className="sm:col-span-2">
                  <label htmlFor="pv-fx-override" className="block text-xs font-semibold text-[#101D30] mb-1.5">
                    Custom {instrument.quoteCurrency} → {accountCurrency} Conversion Rate (Optional)
                  </label>
                  <input
                    id="pv-fx-override"
                    type="number"
                    step="any"
                    placeholder={`Auto: ${result.quoteToAccountRate.toFixed(5)}`}
                    value={customFxRate}
                    onChange={(e) => setCustomFxRate(e.target.value)}
                    className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#101D30] focus:bg-white focus:border-[#365B78]"
                  />
                </div>
              </div>
            )}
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
                  Calculated {result.instrument.priceUnitLabel === 'pip' ? 'Pip' : 'Point / Tick'} Value &amp; Cost Breakdown
                </h2>
                <CopySummaryButton summaryText={summaryText} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <ResultMetricCard
                  emphasis="primary"
                  label={`1 ${result.instrument.priceUnitLabel} Value (${lots} lots)`}
                  value={formatMoney(result.pipValueCustomPosition, accountCurrency)}
                  subtext={`${pips} ${result.instrument.priceUnitPlural} = ${formatMoney(result.valueForNPips, accountCurrency)}`}
                />
                <ResultMetricCard
                  label="Total All-In Entry Cost"
                  value={formatMoney(result.totalTradingCost, accountCurrency)}
                  subtext={`Spread ${formatMoney(result.spreadCost, accountCurrency)} + Comm ${formatMoney(result.commissionCost, accountCurrency)}`}
                  emphasis="caution"
                />
                <ResultMetricCard
                  label="Breakeven Move"
                  value={`${formatNum(result.breakevenPips, 2)} ${result.instrument.priceUnitPlural}`}
                  subtext={`Price move: ${result.breakevenPriceMove.toFixed(result.instrument.priceDecimals)}`}
                />
              </div>

              {/* Stacked Interactive Execution Cost Bar Chart */}
              <InteractiveBarChart
                title={`Execution Cost Comparison Across Spread Regimes (${lots} lots)`}
                subtitle="Stacked breakdown of spread cost plus normalised round-turn commission in your account currency"
                items={result.costScenarios.map((s) => ({
                  label: s.label,
                  shortLabel: `${s.spreadPips}`,
                  highlight: s.isUserScenario,
                  detailNote: `Breakeven: ${formatNum(s.breakevenPips, 2)} ${result.instrument.priceUnitPlural}`,
                  segments: [
                    { label: 'Spread', value: s.spreadCost, color: '#365B78' },
                    { label: 'Commission', value: s.commissionCost, color: '#C4A269' },
                  ],
                }))}
                legend={[
                  { label: 'Spread Cost', color: '#365B78' },
                  { label: 'Commission Cost', color: '#C4A269' },
                ]}
                formatY={(v) => formatMoney(v, accountCurrency)}
              />

              {/* Standard / Mini / Micro Reference Table */}
              <div className="ymg-card overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#EFECE5] bg-[#F8F7F3] flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[#101D30]">
                    Lot Size Breakdown — {result.instrument.symbol}
                  </h3>
                  <span className="text-[11px] font-mono text-[#5A6577]">
                    1 lot = {formatNum(result.effectiveContractSize, 0)} {result.instrument.contractUnitLabel} · 1 {result.instrument.priceUnitLabel} = {result.effectivePipSize}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-white border-b border-[#E2DDD3] text-[#5A6577]">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">Lot Tier</th>
                        <th className="py-2.5 px-4 font-semibold">Contract Units</th>
                        <th className="py-2.5 px-4 font-semibold">Value / {result.instrument.priceUnitLabel}</th>
                        <th className="py-2.5 px-4 font-semibold">Value / 10 {result.instrument.priceUnitPlural}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE5] font-mono tabular-nums">
                      <tr>
                        <td className="py-2.5 px-4 font-sans font-semibold text-[#101D30]">Standard (1.00)</td>
                        <td className="py-2.5 px-4 text-[#334155]">{formatNum(result.effectiveContractSize, 0)}</td>
                        <td className="py-2.5 px-4 font-semibold text-[#101D30]">{formatMoney(result.pipValueStandardLot, accountCurrency)}</td>
                        <td className="py-2.5 px-4 text-[#334155]">{formatMoney(result.pipValueStandardLot * 10, accountCurrency)}</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-sans font-semibold text-[#101D30]">Mini (0.10)</td>
                        <td className="py-2.5 px-4 text-[#334155]">{formatNum(result.effectiveContractSize * 0.1, 0)}</td>
                        <td className="py-2.5 px-4 font-semibold text-[#101D30]">{formatMoney(result.pipValueMiniLot, accountCurrency)}</td>
                        <td className="py-2.5 px-4 text-[#334155]">{formatMoney(result.pipValueMiniLot * 10, accountCurrency)}</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-sans font-semibold text-[#101D30]">Micro (0.01)</td>
                        <td className="py-2.5 px-4 text-[#334155]">{formatNum(result.effectiveContractSize * 0.01, 2)}</td>
                        <td className="py-2.5 px-4 font-semibold text-[#101D30]">{formatMoney(result.pipValueMicroLot, accountCurrency)}</td>
                        <td className="py-2.5 px-4 text-[#334155]">{formatMoney(result.pipValueMicroLot * 10, accountCurrency)}</td>
                      </tr>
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
