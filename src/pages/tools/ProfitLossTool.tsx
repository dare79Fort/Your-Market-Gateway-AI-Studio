import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import type { AppliedToolExample } from './ToolDetailPage';
import {
  calculateProfitLoss,
  getDefaultInstrumentPrice,
} from '../../../shared/tools/calculators';
import { getInstrumentBySymbol } from '../../../shared/tools/instruments';
import { useFxRates } from '../../lib/tools/useFxRates';
import { useToolkitCurrencyPref, useToolkitInstrumentPref } from '../../lib/tools/useToolkitPrefs';
import { InteractiveLineChart } from '../../components/tools/ToolkitCharts';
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

export function ProfitLossTool({
  appliedExample,
}: {
  appliedExample?: AppliedToolExample | null;
}) {
  const fx = useFxRates();
  const [direction, setDirection] = useState<'long' | 'short'>('long');
  const [instrumentSymbol, setInstrumentSymbol] = useToolkitInstrumentPref('EUR/USD');
  const [accountCurrency, setAccountCurrency] = useToolkitCurrencyPref('USD');
  const [accountBalance, setAccountBalance] = useState(10000);
  const [lots, setLots] = useState(1.0);
  const [spreadPips, setSpreadPips] = useState(0.8);
  const [spreadAlreadyInPrices, setSpreadAlreadyInPrices] = useState(false);
  const [commissionMode, setCommissionMode] = useState<'round_turn' | 'per_side'>('round_turn');
  const [commissionPerLot, setCommissionPerLot] = useState(7.0);
  const [expectedWinRate, setExpectedWinRate] = useState(45);

  const instrument = useMemo(() => getInstrumentBySymbol(instrumentSymbol), [instrumentSymbol]);
  const defaultEntry = useMemo(
    () => getDefaultInstrumentPrice(instrument, fx.usdRates),
    [instrument, fx.usdRates]
  );

  const [entryPrice, setEntryPrice] = useState(defaultEntry);
  const [stopLossPrice, setStopLossPrice] = useState(() =>
    Number((defaultEntry - 25 * instrument.pipSize).toFixed(instrument.priceDecimals))
  );
  const [takeProfitPrice, setTakeProfitPrice] = useState(() =>
    Number((defaultEntry + 50 * instrument.pipSize).toFixed(instrument.priceDecimals))
  );

  const applyInstrumentPrices = (sym: string, dir: 'long' | 'short') => {
    const inst = getInstrumentBySymbol(sym);
    const entry = getDefaultInstrumentPrice(inst, fx.usdRates);
    const sign = dir === 'long' ? 1 : -1;
    setEntryPrice(entry);
    setStopLossPrice(Number((entry - sign * 25 * inst.pipSize).toFixed(inst.priceDecimals)));
    setTakeProfitPrice(Number((entry + sign * 50 * inst.pipSize).toFixed(inst.priceDecimals)));
    setSpreadPips(inst.illustrativeSpreadPips);
  };

  const skipInstSyncRef = useRef(false);

  useEffect(() => {
    if (skipInstSyncRef.current) {
      skipInstSyncRef.current = false;
      return;
    }
    // Sync initial prices only when instrument changes externally
    applyInstrumentPrices(instrumentSymbol, direction);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instrumentSymbol]);

  useEffect(() => {
    if (!appliedExample) return;
    const p = appliedExample.payload;
    if (typeof p.instrumentSymbol === 'string' && p.instrumentSymbol !== instrumentSymbol) {
      skipInstSyncRef.current = true;
      setInstrumentSymbol(p.instrumentSymbol);
    }
    if (p.direction === 'long' || p.direction === 'short') setDirection(p.direction);
    if (typeof p.accountCurrency === 'string') setAccountCurrency(p.accountCurrency);
    if (typeof p.accountBalance === 'number') setAccountBalance(p.accountBalance);
    if (typeof p.lots === 'number') setLots(p.lots);
    if (typeof p.entryPrice === 'number') setEntryPrice(p.entryPrice);
    if (typeof p.stopLossPrice === 'number') setStopLossPrice(p.stopLossPrice);
    if (typeof p.takeProfitPrice === 'number') setTakeProfitPrice(p.takeProfitPrice);
    if (typeof p.spreadPips === 'number') setSpreadPips(p.spreadPips);
    if (typeof p.spreadAlreadyInPrices === 'boolean')
      setSpreadAlreadyInPrices(p.spreadAlreadyInPrices);
    if (p.commissionMode === 'round_turn' || p.commissionMode === 'per_side') {
      setCommissionMode(p.commissionMode);
    }
    if (typeof p.commissionPerLot === 'number') setCommissionPerLot(p.commissionPerLot);
    if (typeof p.expectedWinRate === 'number') setExpectedWinRate(p.expectedWinRate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedExample]);

  const result = useMemo(
    () =>
      calculateProfitLoss({
        direction,
        instrumentSymbol,
        lots,
        accountCurrency,
        accountBalance,
        entryPrice,
        stopLossPrice,
        takeProfitPrice,
        spreadPips,
        commissionPerLotRoundTurn: commissionPerLot,
        commissionMode,
        spreadAlreadyInPrices,
        expectedWinRatePercent: expectedWinRate,
        usdRates: fx.usdRates,
      }),
    [
      direction,
      instrumentSymbol,
      lots,
      accountCurrency,
      accountBalance,
      entryPrice,
      stopLossPrice,
      takeProfitPrice,
      spreadPips,
      commissionPerLot,
      commissionMode,
      spreadAlreadyInPrices,
      expectedWinRate,
      fx.usdRates,
    ]
  );

  const handleReset = () => {
    setDirection('long');
    setInstrumentSymbol('EUR/USD');
    setAccountCurrency('USD');
    setAccountBalance(10000);
    setLots(1.0);
    setSpreadAlreadyInPrices(false);
    setCommissionMode('round_turn');
    setCommissionPerLot(7.0);
    setExpectedWinRate(45);
    applyInstrumentPrices('EUR/USD', 'long');
  };

  const summaryText = result.valid
    ? [
        `YMG Trade Payoff & Risk-Reward Summary (${result.instrument.symbol} ${direction.toUpperCase()})`,
        `Size: ${lots} lots | Entry: ${entryPrice} | SL: ${stopLossPrice} | TP: ${takeProfitPrice}`,
        `Net Target Profit: ${formatMoney(result.netProfit, accountCurrency)} (${formatNum(result.netProfitPercent, 2)}%) | Net Max Loss: -${formatMoney(result.netLoss, accountCurrency)} (-${formatNum(result.netLossPercent, 2)}%)`,
        `Cost-Adjusted Breakeven: ${result.costAdjustedBreakevenPrice.toFixed(result.instrument.priceDecimals)} | Trading Costs: ${formatMoney(result.tradingCosts, accountCurrency)}`,
        `Net Risk:Reward: ${result.breakevenWinRatePossible ? `1 : ${formatNum(result.riskRewardRatio, 2)}` : 'Unfavourable'} | Breakeven Win Rate: ${result.breakevenWinRatePercent !== null ? `${formatNum(result.breakevenWinRatePercent, 1)}%` : 'Unreachable'}`,
        `Statistical Expectancy (@ ${expectedWinRate}% win rate): ${formatMoney(result.expectancyPerTrade, accountCurrency)} per trade`,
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
              Trade Setup &amp; Cost Parameters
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

          <SegmentedControl
            label="Trade Direction"
            value={direction}
            onChange={(dir) => {
              setDirection(dir);
              applyInstrumentPrices(instrumentSymbol, dir);
            }}
            options={[
              { value: 'long', label: 'Long (Buy)' },
              { value: 'short', label: 'Short (Sell)' },
            ]}
          />

          <InstrumentSelect
            id="pl-instrument"
            value={instrumentSymbol}
            onChange={setInstrumentSymbol}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <CurrencySelect
              id="pl-currency"
              label="Account Currency"
              value={accountCurrency}
              onChange={setAccountCurrency}
              unavailableCurrencies={fx.unavailableCurrencies}
            />
            <NumberField
              id="pl-balance"
              label="Account Balance"
              value={accountBalance}
              onChange={setAccountBalance}
              min={1}
              step={500}
              suffix={accountCurrency}
            />
          </div>

          <NumberField
            id="pl-lots"
            label="Position Size (Lots)"
            value={lots}
            onChange={setLots}
            min={0.01}
            step={0.1}
            suffix="lots"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <NumberField
              id="pl-entry"
              label="Entry Price"
              value={entryPrice}
              onChange={setEntryPrice}
              min={0.0001}
              step={instrument.pipSize}
            />
            <NumberField
              id="pl-sl"
              label="Stop-Loss"
              value={stopLossPrice}
              onChange={setStopLossPrice}
              min={0.0001}
              step={instrument.pipSize}
            />
            <NumberField
              id="pl-tp"
              label="Take-Profit"
              value={takeProfitPrice}
              onChange={setTakeProfitPrice}
              min={0.0001}
              step={instrument.pipSize}
            />
          </div>

          <div className="pt-3 border-t border-[#EFECE5] space-y-3.5">
            <label className="flex items-start gap-2.5 text-xs text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={spreadAlreadyInPrices}
                onChange={(e) => setSpreadAlreadyInPrices(e.target.checked)}
                className="mt-0.5 accent-[#101D30]"
              />
              <span>
                Entered prices already reflect Bid/Ask spread (prevents double-counting spread in cost deduction)
              </span>
            </label>

            <SegmentedControl
              label="Commission Convention"
              value={commissionMode}
              onChange={setCommissionMode}
              helpText="Select Per Side (×2) when your broker quotes commission for opening and closing separately, or Round-Turn when quoting total combined fee."
              options={[
                { value: 'round_turn', label: 'Round-Turn' },
                { value: 'per_side', label: 'Per Side (×2)' },
              ]}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <NumberField
                id="pl-spread"
                label={`Spread (${instrument.priceUnitPlural})`}
                value={spreadAlreadyInPrices ? 0 : spreadPips}
                onChange={setSpreadPips}
                min={0}
                step={0.1}
                suffix={instrument.priceUnitPlural}
              />
              <NumberField
                id="pl-comm"
                label={commissionMode === 'per_side' ? 'Comm / Lot (Per Side)' : 'Comm / Lot (RT)'}
                value={commissionPerLot}
                onChange={setCommissionPerLot}
                min={0}
                step={0.5}
                suffix={accountCurrency}
              />
            </div>

            <NumberField
              id="pl-winrate"
              label="Assumed Win Rate (for Expectancy)"
              value={expectedWinRate}
              onChange={setExpectedWinRate}
              min={0}
              max={100}
              step={1}
              suffix="%"
              helpText="Hypothetical probability of hitting Take-Profit instead of Stop-Loss, used to compute average net expectancy: (Win% × Net Profit) − ((1 − Win%) × Net Loss)."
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
              {(result.stopLossDirectionWarning ||
                result.takeProfitDirectionWarning ||
                result.profitEliminatedByCosts) && (
                <div className="bg-[#FDF8EE] border border-[#E8D5B5] rounded-xl p-4 text-xs text-[#7C4A10] flex items-start gap-3">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#9A5B13] mt-0.5" />
                  <div className="space-y-1">
                    {result.stopLossDirectionWarning && <p>{result.stopLossDirectionWarning}</p>}
                    {result.takeProfitDirectionWarning && <p>{result.takeProfitDirectionWarning}</p>}
                    {result.profitEliminatedByCosts && (
                      <p>
                        <strong>Target eliminated by execution costs:</strong> Spread and commission ({formatMoney(result.tradingCosts, accountCurrency)}) equal or exceed gross target profit ({formatMoney(result.grossProfit, accountCurrency)}), making net profit non-positive.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-serif text-lg font-semibold text-[#101D30]">
                  Net Trade Payoff &amp; Expectancy
                </h2>
                <CopySummaryButton summaryText={summaryText} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <ResultMetricCard
                  emphasis={result.netProfit > 0 ? 'positive' : 'negative'}
                  label="Net Profit at Target"
                  value={formatMoney(result.netProfit, accountCurrency)}
                  subtext={`Gross: ${formatMoney(result.grossProfit, accountCurrency)} (${formatNum(result.netProfitPercent, 2)}%)`}
                />
                <ResultMetricCard
                  emphasis="negative"
                  label="Net Loss at Stop-Loss"
                  value={`-${formatMoney(result.netLoss, accountCurrency)}`}
                  subtext={`Gross: -${formatMoney(Math.abs(result.grossLoss), accountCurrency)} (-${formatNum(result.netLossPercent, 2)}%)`}
                />
                <ResultMetricCard
                  emphasis="primary"
                  label="Net Risk : Reward"
                  value={
                    result.breakevenWinRatePossible
                      ? `1 : ${formatNum(result.riskRewardRatio, 2)}`
                      : 'Unfavourable'
                  }
                  subtext={`Costs: ${formatMoney(result.tradingCosts, accountCurrency)}`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <ResultMetricCard
                  label="Cost-Adjusted Breakeven"
                  value={result.costAdjustedBreakevenPrice.toFixed(result.instrument.priceDecimals)}
                  subtext={`Entry ${entryPrice.toFixed(result.instrument.priceDecimals)} + costs`}
                />
                <ResultMetricCard
                  label="Breakeven Win Rate"
                  value={
                    result.breakevenWinRatePercent !== null
                      ? `${formatNum(result.breakevenWinRatePercent, 1)}%`
                      : 'Unreachable'
                  }
                  subtext={
                    result.breakevenWinRatePercent !== null
                      ? 'Minimum win rate for zero expectancy'
                      : 'Net target profit must exceed zero'
                  }
                  emphasis={result.breakevenWinRatePercent === null ? 'negative' : 'default'}
                />
                <ResultMetricCard
                  label={`Expectancy (@ ${expectedWinRate}% win)`}
                  value={formatMoney(result.expectancyPerTrade, accountCurrency)}
                  subtext="Estimated net P&L per trade"
                  emphasis={result.expectancyPerTrade >= 0 ? 'positive' : 'negative'}
                />
              </div>

              {/* Payoff Chart */}
              <InteractiveLineChart
                title={`Gross vs Net Payoff Diagram (${result.instrument.symbol} ${direction.toUpperCase()})`}
                subtitle="Compares gross price P&L against net P&L after spread and commission from Stop-Loss through Take-Profit"
                xLabels={result.payoffChartPoints.map(
                  (pt) => `${pt.label} (${pt.price.toFixed(result.instrument.priceDecimals)})`
                )}
                xAxisLabel="Price Level"
                yAxisLabel={`P&L (${accountCurrency})`}
                series={[
                  {
                    id: 'net-pnl',
                    label: 'Net P&L (After Costs)',
                    color: '#101D30',
                    fillArea: true,
                    values: result.payoffChartPoints.map((pt) => pt.netPnl),
                  },
                  {
                    id: 'gross-pnl',
                    label: 'Gross P&L (Before Costs)',
                    color: '#365B78',
                    dashed: true,
                    values: result.payoffChartPoints.map((pt) => pt.grossPnl),
                  },
                ]}
                thresholds={[{ label: 'Breakeven (0)', value: 0, color: '#C4A269' }]}
                formatY={(v) => formatMoney(v, accountCurrency)}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
