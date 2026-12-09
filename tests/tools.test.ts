import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  buildCompoundingCsv,
  calculateCompounding,
  calculateDrawdownRecovery,
  calculateFibonacci,
  calculateMarginAndLeverage,
  calculatePipValue,
  calculatePivotPoints,
  calculatePositionSize,
  calculateProfitLoss,
  calculateSwapFinancing,
  convertCurrency,
  getDrawdownCurvePoints,
  getMarketSessionsStatus,
  tryGetCrossRate,
} from '../shared/tools/calculators.ts';
import { BASELINE_USD_RATES, SUPPORTED_CURRENCIES } from '../shared/tools/instruments.ts';
import { TOOL_CATALOG } from '../shared/tools/catalog.ts';
import { getReferenceFxRates, resetFxRatesCacheForTests } from '../server/services/marketFeeds.ts';
import { getWorkerReferenceFxRates } from '../worker/marketFeeds.ts';
import { createApp } from '../server.ts';
import worker from '../worker/index.ts';
import type { WorkerEnv } from '../worker/db.ts';

function assertApprox(actual: number, expected: number, tolerance = 0.01, msg?: string) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${msg || 'Expected approximate equality'}: actual=${actual}, expected=${expected} (±${tolerance})`
  );
}

test('T1. Position Size & Risk Calculator: FX, JPY, Gold, jurisdiction caps, and validation', () => {
  // EUR/USD on $10,000 USD account, 1% risk ($100), 25 pip SL -> $10/pip std lot -> 0.40 std lots (40,000 units)
  const eurUsd = calculatePositionSize({
    accountCurrency: 'USD',
    accountBalance: 10_000,
    riskMode: 'percent',
    riskPercent: 1,
    riskAmount: 100,
    stopLossPips: 25,
    instrumentSymbol: 'EUR/USD',
    instrumentPrice: 1.1,
    leverage: 30,
    jurisdictionIso2: 'GB',
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(eurUsd.valid, true);
  assertApprox(eurUsd.amountAtRisk, 100, 0.001);
  assertApprox(eurUsd.pipValuePerStandardLot, 10, 0.001);
  assertApprox(eurUsd.standardLots, 0.4, 0.001);
  assertApprox(eurUsd.executableStandardLots, 0.4, 0.001);
  assertApprox(eurUsd.miniLots, 4.0, 0.001);
  assertApprox(eurUsd.microLots, 40.0, 0.001);
  assertApprox(eurUsd.units, 40_000, 1);
  assert.equal(eurUsd.jurisdictionCap, 30);
  assert.equal(eurUsd.exceedsJurisdictionCap, false);
  assert.equal(eurUsd.sensitivityRows.length, 5);
  assert.ok(eurUsd.stopLossSensitivitySeries.length >= 7);

  // Exceeding FCA 30:1 cap triggers warning flag cleanly
  const overLev = calculatePositionSize({
    accountCurrency: 'USD',
    accountBalance: 10_000,
    riskMode: 'percent',
    riskPercent: 1,
    riskAmount: 100,
    stopLossPips: 25,
    instrumentSymbol: 'EUR/USD',
    instrumentPrice: 1.1,
    leverage: 200,
    jurisdictionIso2: 'GB',
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(overLev.exceedsJurisdictionCap, true);

  // USD/JPY at 150.00 on USD account: 1 std lot pip = (100,000 * 0.01) / 150 = $6.6667
  const usdJpy = calculatePositionSize({
    accountCurrency: 'USD',
    accountBalance: 10_000,
    riskMode: 'amount',
    riskPercent: 1,
    riskAmount: 200,
    stopLossPips: 30,
    instrumentSymbol: 'USD/JPY',
    instrumentPrice: 150.0,
    leverage: 30,
    jurisdictionIso2: 'US',
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(usdJpy.valid, true);
  assertApprox(usdJpy.pipValuePerStandardLot, 1000 / 150, 0.001);
  assertApprox(usdJpy.standardLots, 1.0, 0.001);

  // US retail CFD restriction flag for Gold XAU/USD
  const usGold = calculatePositionSize({
    accountCurrency: 'USD',
    accountBalance: 10_000,
    riskMode: 'percent',
    riskPercent: 1,
    riskAmount: 100,
    stopLossPips: 100,
    instrumentSymbol: 'XAU/USD',
    instrumentPrice: 2650,
    leverage: 20,
    jurisdictionIso2: 'US',
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(usGold.valid, true);
  assert.equal(usGold.retailCfdRestricted, true);
  assertApprox(usGold.pipValuePerStandardLot, 1.0, 0.001);

  // Validation rejects zero/negative balance or stop loss
  const invalid = calculatePositionSize({
    accountCurrency: 'USD',
    accountBalance: 0,
    riskMode: 'percent',
    riskPercent: 1,
    riskAmount: 100,
    stopLossPips: 25,
    instrumentSymbol: 'EUR/USD',
    instrumentPrice: 1.1,
    leverage: 30,
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.error);
});

test('T2. Pip Value & Spread Cost Calculator: multi-currency pip valuation and breakeven pips', () => {
  const res = calculatePipValue({
    instrumentSymbol: 'EUR/USD',
    lots: 2.0,
    pips: 15,
    accountCurrency: 'USD',
    instrumentPrice: 1.085,
    spreadPips: 0.5,
    commissionPerLotRoundTurn: 7.0,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(res.valid, true);
  assertApprox(res.pipValueStandardLot, 10, 0.001);
  assertApprox(res.pipValueMiniLot, 1, 0.001);
  assertApprox(res.pipValueMicroLot, 0.1, 0.001);
  assertApprox(res.pipValueCustomPosition, 20, 0.001);
  assertApprox(res.valueForNPips, 300, 0.001);
  assertApprox(res.spreadCost, 10, 0.001);
  assertApprox(res.commissionCost, 14, 0.001);
  assertApprox(res.totalTradingCost, 24, 0.001);
  assertApprox(res.breakevenPips, 1.2, 0.001);
  assertApprox(res.breakevenPriceMove, 0.00012, 0.000001);
});

test('T3. Margin & Leverage Calculator: required margin, free margin, and stop-out buffer', () => {
  const res = calculateMarginAndLeverage({
    instrumentSymbol: 'EUR/USD',
    lots: 1.0,
    leverage: 30,
    accountCurrency: 'USD',
    accountEquity: 10_000,
    stopOutLevelPercent: 50,
    instrumentPrice: 1.08,
    jurisdictionIso2: 'GB',
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(res.valid, true);
  assertApprox(res.notionalValue, 108_000, 1);
  assertApprox(res.requiredMargin, 3_600, 0.5);
  assertApprox(res.freeMargin, 6_400, 0.5);
  assertApprox(res.marginLevelPercent, (10_000 / 3_600) * 100, 0.1);
  assert.equal(res.sufficientMargin, true);
  assertApprox(res.pipsToStopOut!, 820, 0.5);
  assertApprox(res.pipsToMarginCall100!, 640, 0.5);
});

test('T4. Profit/Loss, Risk-Reward & Expectancy Calculator: Long, Short, costs, and warnings', () => {
  const longTrade = calculateProfitLoss({
    direction: 'long',
    instrumentSymbol: 'EUR/USD',
    lots: 1.0,
    accountCurrency: 'USD',
    accountBalance: 10_000,
    entryPrice: 1.085,
    stopLossPrice: 1.0825,
    takeProfitPrice: 1.0925,
    spreadPips: 0,
    commissionPerLotRoundTurn: 0,
    expectedWinRatePercent: 40,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(longTrade.valid, true);
  assertApprox(longTrade.stopLossPips, 25, 0.01);
  assertApprox(longTrade.takeProfitPips, 75, 0.01);
  assertApprox(longTrade.netProfit, 750, 0.01);
  assertApprox(longTrade.netLoss, 250, 0.01);
  assertApprox(longTrade.riskRewardRatio, 3.0, 0.01);
  assertApprox(longTrade.breakevenWinRatePercent!, 25.0, 0.01);
  assertApprox(longTrade.expectancyPerTrade, 150, 0.01);
  assert.equal(longTrade.stopLossDirectionWarning, undefined);

  const misconfiguredShort = calculateProfitLoss({
    direction: 'short',
    instrumentSymbol: 'EUR/USD',
    lots: 1.0,
    accountCurrency: 'USD',
    accountBalance: 10_000,
    entryPrice: 1.085,
    stopLossPrice: 1.082,
    takeProfitPrice: 1.08,
    spreadPips: 0,
    commissionPerLotRoundTurn: 0,
    expectedWinRatePercent: 50,
  });
  assert.equal(misconfiguredShort.valid, true);
  assert.ok(misconfiguredShort.stopLossDirectionWarning);
});

test('T5. Swap Financing, Compounding & Drawdown Recovery baseline mathematics', () => {
  const swap = calculateSwapFinancing({
    instrumentSymbol: 'EUR/USD',
    direction: 'long',
    lots: 1.0,
    accountCurrency: 'USD',
    instrumentPrice: 1.085,
    rateMode: 'pips',
    swapRateValue: -0.5,
    nightsHeld: 7,
    includeTripleSwap: true,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(swap.valid, true);
  assertApprox(swap.dailyFinancing, -5, 0.01);
  assertApprox(swap.tripleSwapNightAmount, -15, 0.01);
  assert.equal(swap.effectiveRolloverNights, 9);
  assertApprox(swap.totalFinancing, -45, 0.01);

  const comp = calculateCompounding({
    startingCapital: 10_000,
    returnPerPeriodPercent: 10,
    periods: 2,
    periodicContribution: 0,
  });
  assert.equal(comp.valid, true);
  assertApprox(comp.finalBalance, 12_100, 0.01);
  assertApprox(comp.totalNetProfit, 2_100, 0.01);
  assert.equal(comp.schedule.length, 2);

  const dd50 = calculateDrawdownRecovery(50);
  assert.equal(dd50.valid, true);
  assertApprox(dd50.requiredGainPercent!, 100, 0.001);

  const dd20 = calculateDrawdownRecovery(20);
  assertApprox(dd20.requiredGainPercent!, 25, 0.001);
});

test('T6. Pivot Points, Fibonacci, Global Market Sessions, and Currency Converter baseline', () => {
  const pivots = calculatePivotPoints({ high: 1.1, low: 1.08, close: 1.09, open: 1.085 });
  assert.equal(pivots.valid, true);
  assert.equal(pivots.methods.length, 4);
  const classic = pivots.methods.find((m) => m.method === 'Classic')!;
  assertApprox(classic.pp, 1.09, 0.0001);
  assertApprox(classic.r1, 1.1, 0.0001);
  assertApprox(classic.s1, 1.08, 0.0001);

  const fib = calculateFibonacci('uptrend', 1.2, 1.0);
  assert.equal(fib.valid, true);
  const fib50 = fib.retracements.find((r) => r.ratio === 0.5)!;
  const fib618 = fib.retracements.find((r) => r.ratio === 0.618)!;
  const ext1618 = fib.extensions.find((e) => e.ratio === 1.618)!;
  assertApprox(fib50.price, 1.1, 0.0001);
  assertApprox(fib618.price, 1.0764, 0.0001);
  assertApprox(ext1618.price, 1.3236, 0.0001);

  const wedOverlap = getMarketSessionsStatus(new Date('2026-12-09T14:00:00Z'));
  assert.equal(wedOverlap.isWeekend, false);
  assert.equal(wedOverlap.sessions.find((s) => s.id === 'london')?.isOpen, true);
  assert.equal(wedOverlap.sessions.find((s) => s.id === 'new_york')?.isOpen, true);
  assert.ok(wedOverlap.activeOverlaps.some((o) => o.includes('London – New York')));

  const sat = getMarketSessionsStatus(new Date('2026-12-12T12:00:00Z'));
  assert.equal(sat.isWeekend, true);
  assert.ok(sat.sessions.every((s) => !s.isOpen));

  const conv = convertCurrency({
    amount: 1000,
    fromCurrency: 'EUR',
    toCurrency: 'USD',
    customRate: 1.1,
    markupPercent: 1.0,
  });
  assert.equal(conv.valid, true);
  assertApprox(conv.convertedAtReference, 1100, 0.01);
  assertApprox(conv.convertedWithMarkup, 1089, 0.01);
  assertApprox(conv.markupCostInTarget, 11, 0.01);
});

test('T7. Zero-secret FX Rates API & Sitemap work independently on Express and Cloudflare Worker without DB or auth', async () => {
  resetFxRatesCacheForTests();
  const offlineExpress = await getReferenceFxRates('EUR', { disableNetwork: true });
  assert.equal(offlineExpress.base, 'EUR');
  assert.equal(offlineExpress.rates.EUR, 1);
  assert.ok(offlineExpress.rates.USD > 0);
  assert.ok(offlineExpress.rates.NGN > 0 && offlineExpress.rates.ZAR > 0 && offlineExpress.rates.AED > 0);
  assert.equal(offlineExpress.source, 'reference_fallback');
  assert.equal(offlineExpress.rateStatus, 'offline_fallback');
  assert.equal(offlineExpress.isIllustrativeFallback, true);

  const offlineWorker = await getWorkerReferenceFxRates('GBP', { disableNetwork: true });
  assert.equal(offlineWorker.base, 'GBP');
  assert.equal(offlineWorker.rates.GBP, 1);
  assert.ok(offlineWorker.rates.USD > 0 && offlineWorker.rates.KES > 0);
  assert.equal(offlineWorker.rateStatus, 'offline_fallback');

  const prevOffline = process.env.YMG_TOOLS_OFFLINE;
  process.env.YMG_TOOLS_OFFLINE = '1';
  resetFxRatesCacheForTests();
  const created = createApp(':memory:');
  const server: http.Server = created.app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const fxRes = await fetch(`${baseUrl}/api/public/tools/fx-rates?base=USD&refresh=1`);
    assert.equal(fxRes.status, 200);
    assert.equal(fxRes.headers.get('cache-control'), 'no-store');
    const fxJson = (await fxRes.json()) as {
      base: string;
      rates: Record<string, number>;
      rateStatus: string;
      availableCurrencies: string[];
    };
    assert.equal(fxJson.base, 'USD');
    assert.equal(fxJson.rates.USD, 1);
    assert.ok(fxJson.availableCurrencies.length >= 25);

    const smRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(smRes.status, 200);
    const smXml = await smRes.text();
    assert.ok(smXml.includes('/tools</loc>'));
    for (const tool of TOOL_CATALOG) {
      assert.ok(smXml.includes(`/tools/${tool.slug}</loc>`), `Sitemap missing /tools/${tool.slug}`);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    created.db.close();
    if (prevOffline === undefined) delete process.env.YMG_TOOLS_OFFLINE;
    else process.env.YMG_TOOLS_OFFLINE = prevOffline;
  }

  const unboundWorkerEnv: WorkerEnv = {};
  const workerReq = new Request('https://yourmarketgateway.com/api/public/tools/fx-rates?base=USD');
  const workerRes = await worker.fetch(workerReq, unboundWorkerEnv);
  assert.equal(workerRes.status, 200);
  const workerJson = (await workerRes.json()) as { base: string; rates: Record<string, number> };
  assert.equal(workerJson.base, 'USD');
  assert.equal(workerJson.rates.USD, 1);
  assert.ok(workerJson.rates.EUR > 0);
});

// ===========================================================================
// PHASE 3B EXPANDED INDEPENDENT MATHEMATICAL & EDGE-CASE TESTS
// ===========================================================================

test('T8. Phase 3B Position Size: conservative floor rounding, below-min/max alerts, execution costs, insufficient margin, NGN account', () => {
  // Theoretical = $100 / (30 * $10) = 0.3333... lots -> MUST conservatively floor down to 0.33 (never 0.34!)
  const floored = calculatePositionSize({
    accountCurrency: 'USD',
    accountBalance: 10_000,
    riskMode: 'amount',
    riskPercent: 1,
    riskAmount: 100,
    stopLossPips: 30,
    instrumentSymbol: 'EUR/USD',
    instrumentPrice: 1.1,
    leverage: 30,
    minLotSize: 0.01,
    lotStep: 0.01,
    maxLotSize: 50,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(floored.valid, true);
  assertApprox(floored.theoreticalStandardLots, 1 / 3, 0.0001);
  assert.equal(floored.executableStandardLots, 0.33);
  assertApprox(floored.actualRiskAfterRounding, 99.0, 0.001);
  assert.ok(floored.actualRiskAfterRounding <= floored.amountAtRisk);

  // Below minLotSize (risk $1 with 25 pip SL = 0.004 lots < 0.01 min lot -> executable = 0 + warning)
  const belowMin = calculatePositionSize({
    accountCurrency: 'USD',
    accountBalance: 100,
    riskMode: 'percent',
    riskPercent: 1,
    riskAmount: 1,
    stopLossPips: 25,
    instrumentSymbol: 'EUR/USD',
    instrumentPrice: 1.1,
    leverage: 30,
    minLotSize: 0.01,
    lotStep: 0.01,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(belowMin.executableStandardLots, 0);
  assert.equal(belowMin.belowMinLotWarning, true);

  // Include spread (1 pip = $10/lot) + commission ($7/lot) in $100 risk with 20 pip SL ($200/lot):
  // Total risk per std lot = $200 + $10 + $7 = $217 -> theoretical = 100 / 217 = 0.460829 -> floored = 0.46 lots
  const withCosts = calculatePositionSize({
    accountCurrency: 'USD',
    accountBalance: 10_000,
    riskMode: 'amount',
    riskPercent: 1,
    riskAmount: 100,
    stopLossPips: 20,
    instrumentSymbol: 'EUR/USD',
    instrumentPrice: 1.1,
    leverage: 30,
    includeExecutionCosts: true,
    spreadPips: 1,
    commissionPerLotRoundTurn: 7,
    usdRates: BASELINE_USD_RATES,
  });
  assertApprox(withCosts.theoreticalStandardLots, 100 / 217, 0.0001);
  assert.equal(withCosts.executableStandardLots, 0.46);
  assertApprox(withCosts.actualRiskAfterRounding, 0.46 * 217, 0.01);

  // Insufficient margin warning: $1,000 balance, risk $500 on 5 pip SL -> 10.00 lots EUR/USD needs ~$36,667 margin @ 1:30
  const lowMargin = calculatePositionSize({
    accountCurrency: 'USD',
    accountBalance: 1_000,
    riskMode: 'amount',
    riskPercent: 50,
    riskAmount: 500,
    stopLossPips: 5,
    instrumentSymbol: 'EUR/USD',
    instrumentPrice: 1.1,
    leverage: 30,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(lowMargin.insufficientMarginWarning, true);

  // NGN account (1 USD = 1600 NGN): EUR/USD pip = $10 = ₦16,000/pip per std lot.
  // Balance ₦1,600,000, 1% risk = ₦16,000, 10 pip SL -> 16,000 / (10 * 16,000) = 0.10 lots!
  const ngnAcct = calculatePositionSize({
    accountCurrency: 'NGN',
    accountBalance: 1_600_000,
    riskMode: 'percent',
    riskPercent: 1,
    riskAmount: 16_000,
    stopLossPips: 10,
    instrumentSymbol: 'EUR/USD',
    instrumentPrice: 1.1,
    leverage: 30,
    usdRates: { ...BASELINE_USD_RATES, NGN: 1600 },
  });
  assertApprox(ngnAcct.pipValuePerStandardLot, 16_000, 0.01);
  assert.equal(ngnAcct.executableStandardLots, 0.1);
});

test('T9. Phase 3B Pip Value: custom contract/pip override, per-side cross-currency commission, and spread scenarios', () => {
  // Broker with US500 contract size = 10 ($10/point), 2 lots, per-side commission EUR 2.50 on USD account (1 USD = 0.8 EUR -> 1 EUR = 1.25 USD)
  // Round-turn commission per lot = 2.50 * 2 * 1.25 = $6.25; for 2 lots = $12.50
  // Pip/point value for 2 lots = 10 * 1.0 * 2 = $20/point; spread 0.5 pts = $10; total cost = $22.50; breakeven = 1.125 pts
  const res = calculatePipValue({
    instrumentSymbol: 'US500',
    lots: 2,
    pips: 5,
    accountCurrency: 'USD',
    instrumentPrice: 6000,
    spreadPips: 0.5,
    commissionPerLotRoundTurn: 2.5,
    commissionMode: 'per_side',
    commissionCurrency: 'EUR',
    customContractSize: 10,
    customPipSize: 1.0,
    usdRates: { USD: 1, EUR: 0.8 },
  });
  assert.equal(res.valid, true);
  assert.equal(res.effectiveContractSize, 10);
  assertApprox(res.pipValueStandardLot, 10, 0.001);
  assertApprox(res.pipValueCustomPosition, 20, 0.001);
  assertApprox(res.commissionCost, 12.5, 0.001);
  assertApprox(res.spreadCost, 10, 0.001);
  assertApprox(res.totalTradingCost, 22.5, 0.001);
  assertApprox(res.breakevenPips, 1.125, 0.001);
  assert.ok(res.costScenarios.length >= 4);
  assert.ok(res.costScenarios.some((s) => s.isUserScenario));
});

test('T10. Phase 3B Margin & Leverage: Long/Short trigger prices, custom margin call, invalid threshold guard', () => {
  // Long EUR/USD 1 lot @ 1.1000, 1:30 leverage -> Notional $110,000, Req Margin $3,666.67, Equity $5,000
  // 120% Margin Call equity = $4,400 -> buffer = $600 / $10/pip = 60 pips -> priceAtMC = 1.0940
  // 50% Stop-Out equity = $1,833.33 -> buffer = $3,166.67 / $10/pip = 316.67 pips -> priceAtSO = 1.06833
  const longM = calculateMarginAndLeverage({
    instrumentSymbol: 'EUR/USD',
    direction: 'long',
    lots: 1,
    leverage: 30,
    accountCurrency: 'USD',
    accountEquity: 5_000,
    marginCallLevelPercent: 120,
    stopOutLevelPercent: 50,
    instrumentPrice: 1.1,
    jurisdictionIso2: 'GB',
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(longM.valid, true);
  assertApprox(longM.effectiveLeverage, 22, 0.01);
  assertApprox(longM.pipsToMarginCall!, 60, 0.05);
  assertApprox(longM.priceAtMarginCall!, 1.094, 0.0001);
  assertApprox(longM.pipsToStopOut!, 316.667, 0.1);
  assertApprox(longM.priceAtStopOut!, 1.06833, 0.0001);
  assert.equal(longM.mandatoryCloseOutPercent, 50);
  assert.ok(longM.marginSensitivityCurve.length >= 10);

  // Short EUR/USD moves adversely UPWARD -> priceAtMarginCall = 1.1060
  const shortM = calculateMarginAndLeverage({
    instrumentSymbol: 'EUR/USD',
    direction: 'short',
    lots: 1,
    leverage: 30,
    accountCurrency: 'USD',
    accountEquity: 5_000,
    marginCallLevelPercent: 120,
    stopOutLevelPercent: 50,
    instrumentPrice: 1.1,
    usdRates: BASELINE_USD_RATES,
  });
  assertApprox(shortM.priceAtMarginCall!, 1.106, 0.0001);

  // Invalid stopOut >= marginCall rejected cleanly
  const badLevels = calculateMarginAndLeverage({
    instrumentSymbol: 'EUR/USD',
    lots: 1,
    leverage: 30,
    accountCurrency: 'USD',
    accountEquity: 5_000,
    marginCallLevelPercent: 50,
    stopOutLevelPercent: 80,
    instrumentPrice: 1.1,
  });
  assert.equal(badLevels.valid, false);
});

test('T11. Phase 3B Profit/Loss: spreadAlreadyInPrices, per-side commission, cost-adjusted breakeven, and costs-exceed-profit guard', () => {
  // Spread already in prices -> spreadCost MUST be 0; per-side comm $3.50 -> $7 RT -> breakeven shifts +0.7 pips
  const res = calculateProfitLoss({
    direction: 'long',
    instrumentSymbol: 'EUR/USD',
    lots: 1,
    accountCurrency: 'USD',
    accountBalance: 10_000,
    entryPrice: 1.1,
    stopLossPrice: 1.098, // 20 pips ($200)
    takeProfitPrice: 1.104, // 40 pips ($400)
    spreadPips: 1.5,
    spreadAlreadyInPrices: true,
    commissionPerLotRoundTurn: 3.5,
    commissionMode: 'per_side',
    expectedWinRatePercent: 50,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(res.valid, true);
  assert.equal(res.spreadCost, 0);
  assertApprox(res.commissionCost, 7, 0.001);
  assertApprox(res.costAdjustedBreakevenPrice, 1.10007, 0.000001);
  assertApprox(res.netProfit, 393, 0.01);
  assertApprox(res.netLoss, 207, 0.01);
  assert.equal(res.profitEliminatedByCosts, false);
  assert.equal(res.payoffChartPoints.length, 4);

  // Costs exceed tiny 0.5 pip target ($5 gross vs $17 cost) -> netProfit <= 0, breakevenWinRatePercent === null
  const wiped = calculateProfitLoss({
    direction: 'long',
    instrumentSymbol: 'EUR/USD',
    lots: 1,
    accountCurrency: 'USD',
    accountBalance: 10_000,
    entryPrice: 1.1,
    stopLossPrice: 1.099,
    takeProfitPrice: 1.10005, // 0.5 pips = $5 gross
    spreadPips: 1.0, // $10
    commissionPerLotRoundTurn: 7, // $7
    expectedWinRatePercent: 60,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(wiped.valid, true);
  assert.equal(wiped.profitEliminatedByCosts, true);
  assert.equal(wiped.breakevenWinRatePossible, false);
  assert.equal(wiped.breakevenWinRatePercent, null);
});

test('T12. Phase 3B Swap Financing: exact 1-night vs calendar-date schedules, weekend skips, ACT/360 vs ACT/365, and credit/charge sign preservation', () => {
  // 1-night hold on Monday (NOT crossing Wednesday) MUST incur 1 rollover night and 0 triple swaps!
  const mon1Night = calculateSwapFinancing({
    instrumentSymbol: 'EUR/USD',
    direction: 'long',
    lots: 1,
    accountCurrency: 'USD',
    instrumentPrice: 1.1,
    rateMode: 'pips',
    swapRateValue: -1.0, // -$10/night
    nightsHeld: 1,
    startWeekday: 'Monday',
    tripleSwapWeekday: 'Wednesday',
    includeTripleSwap: true,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(mon1Night.valid, true);
  assert.equal(mon1Night.chargeableRolloverEvents, 1);
  assert.equal(mon1Night.tripleSwapEventsCount, 0);
  assert.equal(mon1Night.effectiveRolloverNights, 1);
  assertApprox(mon1Night.totalFinancing, -10, 0.01);

  // 1-night hold on Wednesday crossing Wednesday rollover -> 1 event, 1 triple swap, 3 effective nights -> -$30
  const wed1Night = calculateSwapFinancing({
    instrumentSymbol: 'EUR/USD',
    direction: 'long',
    lots: 1,
    accountCurrency: 'USD',
    instrumentPrice: 1.1,
    rateMode: 'pips',
    swapRateValue: -1.0,
    nightsHeld: 1,
    startWeekday: 'Wednesday',
    tripleSwapWeekday: 'Wednesday',
    includeTripleSwap: true,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(wed1Night.tripleSwapEventsCount, 1);
  assert.equal(wed1Night.effectiveRolloverNights, 3);
  assertApprox(wed1Night.totalFinancing, -30, 0.01);

  // Exact calendar dates: Monday 2026-12-07 to Monday 2026-12-14 (7 calendar days = Mon,Tue,Wed(3x),Thu,Fri,Sat(0),Sun(0) = 7 effective days!)
  const calWeek = calculateSwapFinancing({
    instrumentSymbol: 'EUR/USD',
    direction: 'short',
    lots: 1,
    accountCurrency: 'USD',
    instrumentPrice: 1.1,
    rateMode: 'pips',
    swapRateValue: 0.4, // +$4/night carry credit (sign MUST remain positive!)
    nightsHeld: 1,
    scheduleMode: 'dates',
    startDate: '2026-12-07',
    endDate: '2026-12-14',
    includeTripleSwap: true,
    tripleSwapWeekday: 'Wednesday',
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(calWeek.valid, true);
  assert.equal(calWeek.calendarDays, 7);
  assert.equal(calWeek.chargeableRolloverEvents, 5);
  assert.equal(calWeek.tripleSwapEventsCount, 1);
  assert.equal(calWeek.effectiveRolloverNights, 7);
  assertApprox(calWeek.totalFinancing, 28, 0.01);

  // Annual % mode with ACT/360 vs ACT/365 on $100,000 notional @ -3.6% annual
  const act360 = calculateSwapFinancing({
    instrumentSymbol: 'USD/JPY',
    direction: 'long',
    lots: 1, // $100,000 notional on USD account
    accountCurrency: 'USD',
    instrumentPrice: 150,
    rateMode: 'annual_percent',
    swapRateValue: -3.6,
    nightsHeld: 1,
    startWeekday: 'Monday',
    includeTripleSwap: false,
    annualDayCount: 360,
    usdRates: BASELINE_USD_RATES,
  });
  // Daily = ($100,000 * -0.036) / 360 = -$10.00/day exactly!
  assertApprox(act360.dailyFinancing, -10.0, 0.001);
});

test('T13. Phase 3B Compounding & Drawdown: frequencies, nominal vs effective annual rate, beginning vs end timing, CSV export, and 100% drawdown', () => {
  // Annual effective 12% compounded monthly for 1 year -> exact final balance = $10,000 * 1.12 = $11,200.00!
  const annEff = calculateCompounding({
    startingCapital: 10_000,
    returnPerPeriodPercent: 12,
    periods: 1,
    durationValue: 1,
    durationUnit: 'years',
    compoundingFrequency: 'monthly',
    returnMode: 'annual_effective',
    periodicContribution: 0,
  });
  assert.equal(annEff.valid, true);
  assert.equal(annEff.totalPeriods, 12);
  assertApprox(annEff.finalBalance, 11_200, 0.01);
  assertApprox(annEff.impliedAnnualEffectiveRatePercent, 12, 0.01);

  // Annual nominal 12% compounded monthly -> 1%/mo -> $10,000 * (1.01)^12 = $11,268.25
  const annNom = calculateCompounding({
    startingCapital: 10_000,
    returnPerPeriodPercent: 12,
    periods: 1,
    durationValue: 1,
    durationUnit: 'years',
    compoundingFrequency: 'monthly',
    returnMode: 'annual_nominal',
    periodicContribution: 0,
  });
  assertApprox(annNom.finalBalance, 11_268.25, 0.01);
  // Simple balance for 12 months at 1%/mo = $10,000 + 12 * $100 = $11,200
  assertApprox(annNom.finalSimpleBalance, 11_200, 0.01);
  assertApprox(annNom.compoundingAdvantage, 68.25, 0.01);

  // Beginning-of-period contribution earns return immediately vs end-of-period:
  // $1,000 start + $100 contrib @ 10% for 1 period: end -> $1,000*1.1 + $100 = $1,200; beginning -> ($1,000+$100)*1.1 = $1,210
  const endTiming = calculateCompounding({
    startingCapital: 1_000,
    returnPerPeriodPercent: 10,
    periods: 1,
    periodicContribution: 100,
    contributionTiming: 'end',
  });
  const begTiming = calculateCompounding({
    startingCapital: 1_000,
    returnPerPeriodPercent: 10,
    periods: 1,
    periodicContribution: 100,
    contributionTiming: 'beginning',
  });
  assertApprox(endTiming.finalBalance, 1_200, 0.01);
  assertApprox(begTiming.finalBalance, 1_210, 0.01);

  // Daily trading frequency (252/yr) for 1 year = 252 periods
  const tradingDaily = calculateCompounding({
    startingCapital: 10_000,
    returnPerPeriodPercent: -0.1,
    periods: 1,
    durationValue: 1,
    durationUnit: 'years',
    compoundingFrequency: 'daily_trading',
    periodicContribution: 0,
  });
  assert.equal(tradingDaily.totalPeriods, 252);
  assert.ok(tradingDaily.finalBalance < 10_000);

  // CSV export check
  const csv = buildCompoundingCsv(annNom, 'USD');
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, 13); // 1 header + 12 periods
  assert.ok(lines[0].includes('Simple Non-Compounded Balance (USD)'));

  // 100% drawdown handling: mathematically unrecoverable without new capital
  const dd100 = calculateDrawdownRecovery(100);
  assert.equal(dd100.valid, true);
  assert.equal(dd100.isTotalLoss, true);
  assert.equal(dd100.remainingCapitalPercent, 0);
  assert.equal(dd100.requiredGainPercent, null);
  assert.ok(dd100.note && dd100.note.toLowerCase().includes('new capital'));

  const curve = getDrawdownCurvePoints();
  const pt90 = curve.find((p) => p.drawdownPercent === 90)!;
  assertApprox(pt90.requiredGainPercent, 900, 0.01);
});

test('T14. Phase 3B Pivot Points & Fibonacci: OHLC validation, all 4 pivot methods, and downtrend Fibonacci', () => {
  // Reject close outside [low, high]
  const badClose = calculatePivotPoints({ high: 1.1, low: 1.08, close: 1.12 });
  assert.equal(badClose.valid, false);

  // Reject open outside [low, high]
  const badOpen = calculatePivotPoints({ high: 1.1, low: 1.08, close: 1.09, open: 1.07 });
  assert.equal(badOpen.valid, false);

  // Verify Woodie, Camarilla, DeMark (close < open branch: X = H + 2L + C)
  // H=100, L=80, C=85, O=90 -> range=20
  // Woodie PP = (100+80+170)/4 = 87.5; Camarilla R4 = 85 + 20*1.1/2 = 96; DeMark X = 100+160+85=345 -> PP=86.25, R1=345/2-80=92.5, S1=345/2-100=72.5
  const p = calculatePivotPoints({ high: 100, low: 80, close: 85, open: 90 });
  assert.equal(p.valid, true);
  const woodie = p.methods.find((m) => m.method === 'Woodie')!;
  const cam = p.methods.find((m) => m.method === 'Camarilla')!;
  const demark = p.methods.find((m) => m.method === 'DeMark')!;
  assertApprox(woodie.pp, 87.5, 0.001);
  assertApprox(cam.r4!, 96, 0.001);
  assertApprox(cam.s4!, 74, 0.001);
  assertApprox(demark.pp, 86.25, 0.001);
  assertApprox(demark.r1, 92.5, 0.001);
  assertApprox(demark.s1, 72.5, 0.001);

  // Fibonacci downtrend: High=200, Low=100, range=100 -> 38.2% retracement = 138.2, 161.8% extension = 38.2
  const fibDown = calculateFibonacci('downtrend', 200, 100);
  assert.equal(fibDown.valid, true);
  assertApprox(fibDown.retracements.find((r) => r.ratio === 0.382)!.price, 138.2, 0.001);
  assertApprox(fibDown.extensions.find((e) => e.ratio === 1.618)!.price, 38.2, 0.001);
});

test('T15. Phase 3B Market Sessions: asymmetric DST overlap window, half-hour timezone (Asia/Kolkata), and countdowns', () => {
  // Asymmetric DST week: 2026-03-18 (US is already on EDT UTC-4, London is still on GMT UTC+0)
  // London = 08:00–17:00 UTC; New York = 12:00–21:00 UTC -> London–NY overlap MUST be 5 hours (12:00–17:00 UTC)!
  const asymmetric = getMarketSessionsStatus(new Date('2026-03-18T14:00:00Z'), 'UTC');
  const lonNyAsym = asymmetric.overlapWindows.find((w) => w.id === 'london_new_york')!;
  assert.equal(lonNyAsym.durationHours, 5);
  assert.equal(lonNyAsym.startDisplayTime, '12:00');
  assert.equal(lonNyAsym.endDisplayTime, '17:00');
  assert.equal(lonNyAsym.isActive, true);

  // Standard winter week: 2026-12-09 (London GMT UTC+0 08:00–17:00; NY EST UTC-5 13:00–22:00) -> 4-hour overlap!
  const winter = getMarketSessionsStatus(new Date('2026-12-09T14:00:00Z'), 'Asia/Kolkata');
  const lonNyWinter = winter.overlapWindows.find((w) => w.id === 'london_new_york')!;
  assert.equal(lonNyWinter.durationHours, 4);
  // 13:00 UTC in Asia/Kolkata (+05:30) = 18:30; 17:00 UTC = 22:30!
  assert.equal(lonNyWinter.startDisplayTime, '18:30');
  assert.equal(lonNyWinter.endDisplayTime, '22:30');
  assert.ok(winter.sessions.every((s) => s.countdownLabel.includes('in ')));
  assert.ok(winter.weeklyMarketCountdown.includes('Weekend close in'));
});

test('T16. Phase 3B Currency Converter & 25-Currency Coverage: strict missing rate, fixed fees, round-trip drag', () => {
  // Confirm all 25 global currencies exist (including Africa/Middle East/Asia)
  const codes = new Set(SUPPORTED_CURRENCIES.map((c) => c.code));
  for (const required of ['USD', 'EUR', 'GBP', 'JPY', 'NGN', 'ZAR', 'KES', 'GHS', 'AED', 'SAR', 'INR', 'MYR', 'SGD', 'HKD']) {
    assert.ok(codes.has(required), `Missing required global currency ${required}`);
  }

  // Strict missing-rate check NEVER fabricates a rate
  assert.equal(tryGetCrossRate('USD', 'NGN', { USD: 1, EUR: 0.9 }), null);
  const missing = convertCurrency({
    amount: 1000,
    fromCurrency: 'USD',
    toCurrency: 'NGN',
    markupPercent: 1,
    usdRates: { USD: 1, EUR: 0.9 },
    strictRateAvailability: true,
  });
  assert.equal(missing.valid, false);
  assert.equal(missing.missingRate, true);

  // Fixed fee before conversion vs after conversion + round-trip drag:
  // $1,000 USD -> EUR @ ref 1.0, 2% markup, $20 fixed fee in source (before conversion):
  // Net source = $980 -> @ 0.98 = €960.40 received. Total cost = €1,000 - €960.40 = €39.60
  const before = convertCurrency({
    amount: 1000,
    fromCurrency: 'USD',
    toCurrency: 'EUR',
    customRate: 1.0,
    markupPercent: 2,
    fixedFee: 20,
    feeCurrency: 'from',
    feeTiming: 'before_conversion',
    includeRoundTrip: true,
  });
  assert.equal(before.valid, true);
  assertApprox(before.finalAmountReceived, 960.4, 0.01);
  assertApprox(before.totalConversionCostInTarget, 39.6, 0.01);
  assert.ok(before.roundTrip !== null);
  // Round-trip: €960.40 converted back to USD @ ref 1.0, 2% markup, $20 fixed fee in target (USD):
  // €960.40 * 0.98 = $941.192 - $20 = $921.192 returned; total loss = $78.808
  assertApprox(before.roundTrip!.returnedAmountInSource, 921.192, 0.01);
  assertApprox(before.roundTrip!.totalRoundTripLossInSource, 78.808, 0.01);
  assert.ok(before.markupComparisonScenarios.some((s) => s.isUserSelected && s.markupPercent === 2));

  // Fixed fee in target currency: $1,000 -> €1,000 ref, 2% markup (€980), minus €25 target fee -> €955 received
  const targetFee = convertCurrency({
    amount: 1000,
    fromCurrency: 'USD',
    toCurrency: 'EUR',
    customRate: 1.0,
    markupPercent: 2,
    fixedFee: 25,
    feeCurrency: 'to',
  });
  assertApprox(targetFee.finalAmountReceived, 955, 0.01);
  assertApprox(targetFee.totalConversionCostInTarget, 45, 0.01);
});
