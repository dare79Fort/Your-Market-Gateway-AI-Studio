import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { TOOL_CATALOG } from '../shared/tools/catalog.ts';
import {
  LEARNING_PATHWAYS,
  TOOL_GUIDES_BY_SLUG,
  TOOL_GUIDE_LIST,
  getToolGuideBySlug,
  searchToolGuides,
} from '../shared/tools/guides/index.ts';
import {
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
  getMarketSessionsStatus,
} from '../shared/tools/calculators.ts';
import { BASELINE_USD_RATES } from '../shared/tools/instruments.ts';
import { createApp } from '../server.ts';
import worker from '../worker/index.ts';
import type { WorkerEnv } from '../worker/db.ts';

function assertApprox(actual: number | null | undefined, expected: number, tolerance = 0.015, msg?: string) {
  assert.ok(
    typeof actual === 'number' && Number.isFinite(actual),
    `${msg || 'Expected finite number'}, got ${String(actual)}`
  );
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${msg || 'Expected approximate equality'}: actual=${actual}, expected=${expected} (±${tolerance})`
  );
}

function getExample(slug: keyof typeof TOOL_GUIDES_BY_SLUG, id: string) {
  const guide = TOOL_GUIDES_BY_SLUG[slug];
  const ex = guide.workedExamples.find((e) => e.id === id);
  assert.ok(ex, `Worked example "${id}" must exist in guide "${slug}"`);
  return ex;
}

test('G1. Structural Completeness: all 9 tools have full A-J guides, unique SEO metadata, and valid cross-links', () => {
  assert.equal(TOOL_GUIDE_LIST.length, 9);
  assert.equal(Object.keys(TOOL_GUIDES_BY_SLUG).length, 9);

  const seoTitles = new Set<string>();
  const seoDescriptions = new Set<string>();

  for (const tool of TOOL_CATALOG) {
    const guide = getToolGuideBySlug(tool.slug);
    assert.ok(guide, `Guide missing for tool slug "${tool.slug}"`);
    assert.equal(guide.slug, tool.slug);

    assert.ok(guide.seoTitle.length >= 25, `seoTitle too short for ${tool.slug}`);
    assert.ok(guide.seoDescription.length >= 80, `seoDescription too short for ${tool.slug}`);
    assert.ok(!seoTitles.has(guide.seoTitle), `Duplicate seoTitle for ${tool.slug}`);
    assert.ok(!seoDescriptions.has(guide.seoDescription), `Duplicate seoDescription for ${tool.slug}`);
    seoTitles.add(guide.seoTitle);
    seoDescriptions.add(guide.seoDescription);

    assert.ok(guide.whatIsThisTool.length >= 2, `Section A sparse for ${tool.slug}`);
    assert.ok(guide.whenToUse.length >= 3, `Section B sparse for ${tool.slug}`);
    assert.ok(guide.quickStartSteps.length >= 3, `Section C sparse for ${tool.slug}`);
    assert.ok(
      guide.inputs.length >= (tool.slug === 'market-sessions' ? 1 : 3),
      `Section D sparse for ${tool.slug}`
    );
    assert.ok(guide.results.length >= 3, `Section E sparse for ${tool.slug}`);
    assert.ok(guide.workedExamples.length >= 2, `Section F sparse for ${tool.slug}`);
    assert.ok(guide.commonMistakes.length >= 3, `Section G sparse for ${tool.slug}`);
    assert.ok(guide.faqs.length >= 3, `Section H sparse for ${tool.slug}`);
    assert.ok(guide.methodology.formulas.length >= 2, `Section I formulas sparse for ${tool.slug}`);
    assert.ok(guide.methodology.conventionsAndRounding.length >= 2, `Section I conventions sparse for ${tool.slug}`);
    assert.ok(guide.limitationsAndRisks.length >= 3, `Section J sparse for ${tool.slug}`);

    assert.ok(guide.relatedToolSlugs.length >= 2);
    for (const rel of guide.relatedToolSlugs) {
      assert.notEqual(rel, tool.slug);
      assert.ok(getToolGuideBySlug(rel), `Related slug "${rel}" in ${tool.slug} is invalid`);
    }

    for (const ex of guide.workedExamples) {
      assert.ok(ex.inputsSummary.length >= 2, `Example ${ex.id} inputsSummary missing`);
      assert.ok(ex.expectedOutputs.length >= 2, `Example ${ex.id} expectedOutputs missing`);
      assert.ok(Object.keys(ex.presetPayload).length >= 2, `Example ${ex.id} presetPayload missing`);
    }
  }

  assert.equal(TOOL_GUIDES_BY_SLUG['currency-converter'].workedExamples.length, 5);

  assert.equal(LEARNING_PATHWAYS.length, 3);
  for (const pathway of LEARNING_PATHWAYS) {
    assert.ok(pathway.steps.length >= 3);
    for (const step of pathway.steps) {
      assert.ok(getToolGuideBySlug(step.toolSlug), `Invalid pathway slug "${step.toolSlug}"`);
    }
  }
});

test('G2. Help Centre Search: searchToolGuides matches inputs, FAQs, formulas, and keywords accurately', () => {
  assert.equal(searchToolGuides('').length, 9);
  assert.ok(searchToolGuides('triple-swap').some((g) => g.slug === 'swap-financing'));
  assert.ok(searchToolGuides('round-trip').some((g) => g.slug === 'currency-converter'));
  assert.ok(searchToolGuides('DeMark').some((g) => g.slug === 'pivot-fibonacci'));
  assert.ok(searchToolGuides('drawdown').some((g) => g.slug === 'compounding'));
  assert.ok(searchToolGuides('Kolkata').some((g) => g.slug === 'market-sessions'));
  assert.ok(searchToolGuides('stop-out').some((g) => g.slug === 'margin-leverage'));
  assert.ok(searchToolGuides('expectancy').some((g) => g.slug === 'profit-loss'));
  assert.equal(searchToolGuides('xyznonexistentterm999').length, 0);
});

test('G3. Worked Examples Math Verification: Position Size & Risk Calculator (2 examples)', () => {
  const ex1 = getExample('position-size', 'ps-standard-eurusd').presetPayload as any;
  const r1 = calculatePositionSize({
    accountCurrency: ex1.accountCurrency,
    accountBalance: ex1.accountBalance,
    riskMode: ex1.riskMode,
    riskPercent: ex1.riskPercent,
    riskAmount: ex1.riskAmount ?? 100,
    stopLossPips: ex1.stopLossPips,
    instrumentSymbol: ex1.instrumentSymbol,
    instrumentPrice: ex1.instrumentPrice,
    leverage: ex1.leverage,
    jurisdictionIso2: 'GB',
    minLotSize: ex1.minLotSize,
    lotStep: ex1.lotStep,
    maxLotSize: ex1.maxLotSize,
    includeExecutionCosts: ex1.includeExecutionCosts,
    spreadPips: ex1.spreadPips,
    commissionPerLotRoundTurn: ex1.commissionPerLot,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r1.valid, true);
  assertApprox(r1.executableStandardLots, 0.4, 0.0001);
  assertApprox(r1.actualRiskAfterRounding, 100, 0.01);
  assertApprox(r1.executableRequiredMargin, 1466.67, 0.05);
  assertApprox(r1.executableEffectiveLeverage, 4.4, 0.01);

  const ex2 = getExample('position-size', 'ps-advanced-exec-costs').presetPayload as any;
  const r2 = calculatePositionSize({
    accountCurrency: ex2.accountCurrency,
    accountBalance: ex2.accountBalance,
    riskMode: ex2.riskMode,
    riskPercent: ex2.riskPercent,
    riskAmount: ex2.riskAmount ?? 100,
    stopLossPips: ex2.stopLossPips,
    instrumentSymbol: ex2.instrumentSymbol,
    instrumentPrice: ex2.instrumentPrice,
    leverage: ex2.leverage,
    jurisdictionIso2: 'GB',
    minLotSize: ex2.minLotSize,
    lotStep: ex2.lotStep,
    maxLotSize: ex2.maxLotSize,
    includeExecutionCosts: ex2.includeExecutionCosts,
    spreadPips: ex2.spreadPips,
    commissionPerLotRoundTurn: ex2.commissionPerLot,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r2.valid, true);
  assertApprox(r2.theoreticalStandardLots, 0.3774, 0.0005);
  assertApprox(r2.executableStandardLots, 0.37, 0.0001);
  assertApprox(r2.actualRiskAfterRounding, 98.05, 0.02);
  assertApprox(r2.executionCostForExecutableLots, 5.55, 0.02);
});

test('G4. Worked Examples Math Verification: Pip Value & Spread Cost Calculator (2 examples)', () => {
  const ex1 = getExample('pip-value', 'pv-eurusd-raw').presetPayload as any;
  const r1 = calculatePipValue({
    accountCurrency: ex1.accountCurrency,
    instrumentSymbol: ex1.instrumentSymbol,
    instrumentPrice: ex1.instrumentPrice,
    lots: ex1.lots,
    pips: ex1.pips,
    spreadPips: ex1.spreadPips,
    commissionMode: ex1.commissionMode,
    commissionPerLotRoundTurn: ex1.commissionInput,
    commissionCurrency: ex1.commissionCurrency,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r1.valid, true);
  assertApprox(r1.pipValueCustomPosition, 10, 0.01);
  assertApprox(r1.valueForNPips, 150, 0.01);
  assertApprox(r1.spreadCost, 4, 0.01);
  assertApprox(r1.commissionCost, 7, 0.01);
  assertApprox(r1.totalTradingCost, 11, 0.01);
  assertApprox(r1.breakevenPips, 1.1, 0.005);

  const ex2 = getExample('pip-value', 'pv-usdjpy-half-lot').presetPayload as any;
  const r2 = calculatePipValue({
    accountCurrency: ex2.accountCurrency,
    instrumentSymbol: ex2.instrumentSymbol,
    instrumentPrice: ex2.instrumentPrice,
    lots: ex2.lots,
    pips: ex2.pips,
    spreadPips: ex2.spreadPips,
    commissionMode: ex2.commissionMode,
    commissionPerLotRoundTurn: ex2.commissionInput,
    commissionCurrency: ex2.commissionCurrency,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r2.valid, true);
  assertApprox(r2.pipValueStandardLot, 6.67, 0.01);
  assertApprox(r2.pipValueCustomPosition, 3.33, 0.01);
  assertApprox(r2.valueForNPips, 66.67, 0.02);
  assertApprox(r2.totalTradingCost, 6.83, 0.02);
  assertApprox(r2.breakevenPips, 2.05, 0.01);
});

test('G5. Worked Examples Math Verification: Margin & Leverage Calculator (2 examples)', () => {
  const ex1 = getExample('margin-leverage', 'ml-eurusd-standard').presetPayload as any;
  const r1 = calculateMarginAndLeverage({
    accountCurrency: ex1.accountCurrency,
    accountEquity: ex1.accountEquity,
    instrumentSymbol: ex1.instrumentSymbol,
    instrumentPrice: ex1.instrumentPrice,
    lots: ex1.lots,
    direction: ex1.direction,
    leverage: ex1.leverage,
    marginCallLevelPercent: ex1.marginCallLevel,
    stopOutLevelPercent: ex1.stopOutLevel,
    jurisdictionIso2: 'GB',
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r1.valid, true);
  assertApprox(r1.notionalValue, 110_000, 1);
  assertApprox(r1.requiredMargin, 3666.67, 0.05);
  assertApprox(r1.freeMargin, 6333.33, 0.05);
  assertApprox(r1.marginLevelPercent, 272.73, 0.1);
  assertApprox(r1.pipsToMarginCall, 633.33, 0.1);
  assertApprox(r1.pipsToStopOut, 816.67, 0.1);

  const ex2 = getExample('margin-leverage', 'ml-gold-short-stress').presetPayload as any;
  const r2 = calculateMarginAndLeverage({
    accountCurrency: ex2.accountCurrency,
    accountEquity: ex2.accountEquity,
    instrumentSymbol: ex2.instrumentSymbol,
    instrumentPrice: ex2.instrumentPrice,
    lots: ex2.lots,
    direction: ex2.direction,
    leverage: ex2.leverage,
    marginCallLevelPercent: ex2.marginCallLevel,
    stopOutLevelPercent: ex2.stopOutLevel,
    jurisdictionIso2: 'GB',
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r2.valid, true);
  assertApprox(r2.notionalValue, 120_000, 1);
  assertApprox(r2.requiredMargin, 6000, 0.05);
  assertApprox(r2.freeMargin, 2000, 0.05);
  assertApprox(r2.pipsToMarginCall, 4000, 0.1);
  assertApprox(r2.priceAtMarginCall, 2440, 0.05);
  assertApprox(r2.pipsToStopOut, 10000, 0.1);
  assertApprox(r2.priceAtStopOut, 2500, 0.05);
});

test('G6. Worked Examples Math Verification: Profit / Loss & Risk-Reward Calculator (2 examples)', () => {
  const ex1 = getExample('profit-loss', 'pl-standard-long').presetPayload as any;
  const r1 = calculateProfitLoss({
    direction: ex1.direction,
    instrumentSymbol: ex1.instrumentSymbol,
    accountCurrency: ex1.accountCurrency,
    accountBalance: ex1.accountBalance,
    lots: ex1.lots,
    entryPrice: ex1.entryPrice,
    stopLossPrice: ex1.stopLossPrice,
    takeProfitPrice: ex1.takeProfitPrice,
    spreadPips: ex1.spreadPips,
    spreadAlreadyInPrices: ex1.spreadAlreadyInPrices,
    commissionMode: ex1.commissionMode,
    commissionPerLotRoundTurn: ex1.commissionPerLot,
    expectedWinRatePercent: ex1.expectedWinRate,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r1.valid, true);
  assertApprox(r1.netProfit, 485, 0.01);
  assertApprox(r1.netLoss, 265, 0.01);
  assertApprox(r1.riskRewardRatio, 1.83, 0.01);
  assertApprox(r1.costAdjustedBreakevenPrice, 1.10015, 0.00001);
  assertApprox(r1.breakevenWinRatePercent, 35.33, 0.1);
  assertApprox(r1.expectancyPerTrade, 72.5, 0.05);

  const ex2 = getExample('profit-loss', 'pl-short-spread-included').presetPayload as any;
  const r2 = calculateProfitLoss({
    direction: ex2.direction,
    instrumentSymbol: ex2.instrumentSymbol,
    accountCurrency: ex2.accountCurrency,
    accountBalance: ex2.accountBalance,
    lots: ex2.lots,
    entryPrice: ex2.entryPrice,
    stopLossPrice: ex2.stopLossPrice,
    takeProfitPrice: ex2.takeProfitPrice,
    spreadPips: ex2.spreadPips,
    spreadAlreadyInPrices: ex2.spreadAlreadyInPrices,
    commissionMode: ex2.commissionMode,
    commissionPerLotRoundTurn: ex2.commissionPerLot,
    expectedWinRatePercent: ex2.expectedWinRate,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r2.valid, true);
  assertApprox(r2.spreadCost, 0, 0.001);
  assertApprox(r2.commissionCost, 3.5, 0.01);
  assertApprox(r2.netProfit, 296.5, 0.01);
  assertApprox(r2.netLoss, 153.5, 0.01);
  assertApprox(r2.riskRewardRatio, 1.93, 0.01);
  assertApprox(r2.costAdjustedBreakevenPrice, 1.09993, 0.00001);
  assertApprox(r2.expectancyPerTrade, 26.5, 0.05);
});

test('G7. Worked Examples Math Verification: Swap & Overnight Financing Calculator (2 examples)', () => {
  const ex1 = getExample('swap-financing', 'sw-standard-charge').presetPayload as any;
  const r1 = calculateSwapFinancing({
    instrumentSymbol: ex1.instrumentSymbol,
    accountCurrency: ex1.accountCurrency,
    instrumentPrice: ex1.instrumentPrice,
    lots: ex1.lots,
    direction: ex1.direction,
    rateMode: ex1.rateMode,
    swapRateValue: ex1.swapRateValue,
    scheduleMode: ex1.scheduleMode,
    nightsHeld: ex1.nightsHeld,
    startWeekday: ex1.startWeekday,
    tripleSwapWeekday: ex1.tripleSwapWeekday,
    tripleSwapMultiplier: ex1.tripleSwapMultiplier,
    includeTripleSwap: ex1.includeTripleSwap,
    annualDayCount: ex1.annualDayCount,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r1.valid, true);
  assertApprox(r1.dailyFinancing, -6.5, 0.01);
  assertApprox(r1.tripleSwapNightAmount, -19.5, 0.01);
  assert.equal(r1.chargeableRolloverEvents, 5);
  assert.equal(r1.tripleSwapEventsCount, 1);
  assert.equal(r1.effectiveRolloverNights, 7);
  assertApprox(r1.totalFinancing, -45.5, 0.01);
  assertApprox(r1.annualisedRatePercent, -2.16, 0.05);

  const ex2 = getExample('swap-financing', 'sw-calendar-credit').presetPayload as any;
  const r2 = calculateSwapFinancing({
    instrumentSymbol: ex2.instrumentSymbol,
    accountCurrency: ex2.accountCurrency,
    instrumentPrice: ex2.instrumentPrice,
    lots: ex2.lots,
    direction: ex2.direction,
    rateMode: ex2.rateMode,
    swapRateValue: ex2.swapRateValue,
    scheduleMode: ex2.scheduleMode,
    nightsHeld: 7,
    startDate: ex2.startDate,
    endDate: ex2.endDate,
    tripleSwapWeekday: ex2.tripleSwapWeekday,
    tripleSwapMultiplier: ex2.tripleSwapMultiplier,
    includeTripleSwap: ex2.includeTripleSwap,
    annualDayCount: ex2.annualDayCount,
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r2.valid, true);
  assert.equal(r2.calendarDays, 7);
  assert.equal(r2.chargeableRolloverEvents, 5);
  assert.equal(r2.tripleSwapEventsCount, 1);
  assert.equal(r2.effectiveRolloverNights, 7);
  assertApprox(r2.dailyFinancing, 6.11, 0.02);
  assertApprox(r2.totalFinancing, 42.78, 0.03);
  assertApprox(r2.annualisedRatePercent, 2.0, 0.01);
});

test('G8. Worked Examples Math Verification: Compounding & Drawdown Recovery Calculator (3 examples)', () => {
  const ex1 = getExample('compounding', 'cmp-standard-monthly').presetPayload as any;
  const r1 = calculateCompounding({
    startingCapital: ex1.startingCapital,
    compoundingFrequency: ex1.compoundingFrequency,
    periods: ex1.durationValue,
    durationValue: ex1.durationValue,
    durationUnit: ex1.durationUnit,
    returnMode: ex1.returnMode,
    returnPerPeriodPercent: ex1.returnRateInput,
    periodicContribution: ex1.periodicContribution,
    contributionFrequency: ex1.contributionFrequency,
    contributionTiming: ex1.contributionTiming,
  });
  assert.equal(r1.valid, true);
  assertApprox(r1.finalBalance, 19388.46, 0.05);
  assertApprox(r1.finalSimpleBalance, 19060, 0.05);
  assertApprox(r1.compoundingAdvantage, 328.46, 0.05);
  assertApprox(r1.impliedAnnualEffectiveRatePercent, 26.82, 0.05);

  const ex2 = getExample('compounding', 'cmp-negative-stress').presetPayload as any;
  const r2 = calculateCompounding({
    startingCapital: ex2.startingCapital,
    compoundingFrequency: ex2.compoundingFrequency,
    periods: ex2.durationValue,
    durationValue: ex2.durationValue,
    durationUnit: ex2.durationUnit,
    returnMode: ex2.returnMode,
    returnPerPeriodPercent: ex2.returnRateInput,
    periodicContribution: ex2.periodicContribution,
    contributionFrequency: ex2.contributionFrequency,
    contributionTiming: ex2.contributionTiming,
  });
  assert.equal(r2.valid, true);
  assertApprox(r2.finalBalance, 7350.92, 0.05);
  assertApprox(r2.finalSimpleBalance, 7000, 0.05);
  assertApprox(r2.compoundingAdvantage, 350.92, 0.05);

  const ex3 = getExample('compounding', 'cmp-drawdown-50').presetPayload as any;
  const r3 = calculateDrawdownRecovery(ex3.drawdownInput);
  assert.equal(r3.valid, true);
  assertApprox(r3.remainingCapitalPercent, 50, 0.01);
  assertApprox(r3.requiredGainPercent, 100, 0.01);

  const totalLoss = calculateDrawdownRecovery(100);
  assert.equal(totalLoss.isTotalLoss, true);
  assert.equal(totalLoss.requiredGainPercent, null);
});

test('G9. Worked Examples Math Verification: Pivot Points & Fibonacci Calculator (2 examples)', () => {
  const ex1 = getExample('pivot-fibonacci', 'pf-pivots-eurusd').presetPayload as any;
  const r1 = calculatePivotPoints({
    high: ex1.high,
    low: ex1.low,
    close: ex1.close,
    open: ex1.open,
  });
  assert.equal(r1.valid, true);
  const byMethod = (m: string) => r1.methods.find((x) => x.method === m)!;
  assertApprox(byMethod('Classic').pp, 1.0907, 0.0002);
  assertApprox(byMethod('Woodie').pp, 1.091, 0.0002);
  assertApprox(byMethod('Camarilla').r3, 1.0975, 0.0002);
  assertApprox(byMethod('Camarilla').r4, 1.103, 0.0002);
  assertApprox(byMethod('DeMark').pp, 1.093, 0.0002);
  assertApprox(byMethod('DeMark').r1, 1.106, 0.0002);
  assertApprox(byMethod('DeMark').s1, 1.086, 0.0002);

  const ex2 = getExample('pivot-fibonacci', 'pf-fib-uptrend').presetPayload as any;
  const r2 = calculateFibonacci(ex2.fibDirection, ex2.swingHigh, ex2.swingLow);
  assert.equal(r2.valid, true);
  const ret = (ratio: number) => r2.retracements.find((x) => Math.abs(x.ratio - ratio) < 0.0001)!.price;
  const ext = (ratio: number) => r2.extensions.find((x) => Math.abs(x.ratio - ratio) < 0.0001)!.price;
  assertApprox(ret(0.382), 1.0809, 0.0001);
  assertApprox(ret(0.5), 1.075, 0.0001);
  assertApprox(ret(0.618), 1.0691, 0.0001);
  assertApprox(ext(1.272), 1.1136, 0.0001);
  assertApprox(ext(1.618), 1.1309, 0.0001);
  assertApprox(ext(2.0), 1.15, 0.0001);
});

test('G10. Worked Examples Verification: Global Market Sessions Tool (2 examples, incl. half-hour IST & asymmetric DST)', () => {
  const ex1 = getExample('market-sessions', 'ms-utc-london-ny').presetPayload as any;
  const r1 = getMarketSessionsStatus(new Date(ex1.verificationIsoUtc), ex1.selectedTz);
  const london1 = r1.sessions.find((s) => s.id === 'london')!;
  const ny1 = r1.sessions.find((s) => s.id === 'new_york')!;
  const ov1 = r1.overlapWindows.find((o) => o.id === 'london_new_york')!;
  assert.equal(london1.isOpen, true);
  assert.equal(ny1.isOpen, true);
  assert.equal(ov1.isActive, true);
  assert.equal(ov1.durationHours, 4);
  assert.equal(`${ov1.startDisplayTime}–${ov1.endDisplayTime}`, '13:00–17:00');

  const ex2 = getExample('market-sessions', 'ms-ist-half-hour-dst').presetPayload as any;
  const r2 = getMarketSessionsStatus(new Date(ex2.verificationIsoUtc), ex2.selectedTz);
  const london2 = r2.sessions.find((s) => s.id === 'london')!;
  const ny2 = r2.sessions.find((s) => s.id === 'new_york')!;
  const ov2 = r2.overlapWindows.find((o) => o.id === 'london_new_york')!;
  assert.equal(`${london2.openDisplayTime}–${london2.closeDisplayTime}`, '13:30–22:30');
  assert.equal(`${ny2.openDisplayTime}–${ny2.closeDisplayTime}`, '17:30–02:30');
  assert.equal(ov2.isActive, true);
  assert.equal(ov2.durationHours, 5);
  assert.equal(`${ov2.startDisplayTime}–${ov2.endDisplayTime}`, '17:30–22:30');
});

test('G11. Worked Examples Math Verification: Currency Converter (ALL 5 required examples verbatim)', () => {
  const parseCustomRate = (v: unknown) =>
    v !== undefined && v !== null && String(v).trim() !== '' ? Number(v) : null;

  // Example 1: No Markup / No Fee
  const ex1 = getExample('currency-converter', 'cc-ex1-no-fees').presetPayload as any;
  const r1 = convertCurrency({
    amount: ex1.amount,
    fromCurrency: ex1.fromCurrency,
    toCurrency: ex1.toCurrency,
    markupPercent: ex1.markupPercent,
    fixedFee: ex1.fixedFee,
    feeCurrency: ex1.feeCurrency,
    feeTiming: ex1.feeTiming,
    includeRoundTrip: ex1.includeRoundTrip,
    customRate: parseCustomRate(ex1.customRateInput),
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r1.valid, true);
  assertApprox(r1.finalAmountReceived, 6500.0, 0.01);
  assertApprox(r1.totalConversionCostInTarget, 0.0, 0.01);
  assertApprox(r1.effectiveAllInRate, 1.3, 0.00001);

  // Example 2: 2% Markup + $25 Destination Fee
  const ex2 = getExample('currency-converter', 'cc-ex2-dest-fee').presetPayload as any;
  const r2 = convertCurrency({
    amount: ex2.amount,
    fromCurrency: ex2.fromCurrency,
    toCurrency: ex2.toCurrency,
    markupPercent: ex2.markupPercent,
    fixedFee: ex2.fixedFee,
    feeCurrency: ex2.feeCurrency,
    feeTiming: ex2.feeTiming,
    includeRoundTrip: ex2.includeRoundTrip,
    customRate: parseCustomRate(ex2.customRateInput),
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r2.valid, true);
  assertApprox(r2.finalAmountReceived, 6345.0, 0.01);
  assertApprox(r2.totalConversionCostInTarget, 155.0, 0.01);
  assertApprox(r2.markupCostInTarget, 130.0, 0.01);
  assertApprox(r2.fixedFeeInTarget, 25.0, 0.01);
  assertApprox(r2.effectiveAllInRate, 1.269, 0.00005);

  // Example 3: 2% Markup + £25 Source Fee Deducted Before FX Conversion
  const ex3 = getExample('currency-converter', 'cc-ex3-source-fee-before').presetPayload as any;
  const r3 = convertCurrency({
    amount: ex3.amount,
    fromCurrency: ex3.fromCurrency,
    toCurrency: ex3.toCurrency,
    markupPercent: ex3.markupPercent,
    fixedFee: ex3.fixedFee,
    feeCurrency: ex3.feeCurrency,
    feeTiming: ex3.feeTiming,
    includeRoundTrip: ex3.includeRoundTrip,
    customRate: parseCustomRate(ex3.customRateInput),
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r3.valid, true);
  assertApprox(r3.finalAmountReceived, 6338.15, 0.01);
  assertApprox(r3.totalConversionCostInTarget, 161.85, 0.01);
  assertApprox(r3.effectiveAllInRate, 1.26763, 0.00005);

  // Example 4: Round-Trip Deposit & Withdrawal (2% Markup, Zero Fixed Fees)
  const ex4 = getExample('currency-converter', 'cc-ex4-roundtrip-nofee').presetPayload as any;
  const r4 = convertCurrency({
    amount: ex4.amount,
    fromCurrency: ex4.fromCurrency,
    toCurrency: ex4.toCurrency,
    markupPercent: ex4.markupPercent,
    fixedFee: ex4.fixedFee,
    feeCurrency: ex4.feeCurrency,
    feeTiming: ex4.feeTiming,
    includeRoundTrip: ex4.includeRoundTrip,
    customRate: parseCustomRate(ex4.customRateInput),
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r4.valid, true);
  assertApprox(r4.finalAmountReceived, 6370.0, 0.01);
  assert.ok(r4.roundTrip, 'roundTrip object must be present');
  assertApprox(r4.roundTrip.returnedAmountInSource, 4802.0, 0.01);
  assertApprox(r4.roundTrip.totalRoundTripLossInSource, 198.0, 0.01);
  assertApprox(r4.roundTrip.roundTripCostPercent, 3.96, 0.01);

  // Example 5: Round-Trip Deposit & Withdrawal (2% Markup + $25 Fixed Fee Each Leg)
  const ex5 = getExample('currency-converter', 'cc-ex5-roundtrip-with-fees').presetPayload as any;
  const r5 = convertCurrency({
    amount: ex5.amount,
    fromCurrency: ex5.fromCurrency,
    toCurrency: ex5.toCurrency,
    markupPercent: ex5.markupPercent,
    fixedFee: ex5.fixedFee,
    feeCurrency: ex5.feeCurrency,
    feeTiming: ex5.feeTiming,
    includeRoundTrip: ex5.includeRoundTrip,
    customRate: parseCustomRate(ex5.customRateInput),
    usdRates: BASELINE_USD_RATES,
  });
  assert.equal(r5.valid, true);
  assertApprox(r5.finalAmountReceived, 6345.0, 0.01);
  assert.ok(r5.roundTrip, 'roundTrip object must be present');
  assertApprox(r5.roundTrip.returnedAmountInSource, 4764.31, 0.01);
  assertApprox(r5.roundTrip.totalRoundTripLossInSource, 235.69, 0.01);
  assertApprox(r5.roundTrip.roundTripCostPercent, 4.71, 0.02);
});

test('G12. SEO Sitemap Parity: Express and Cloudflare Worker both list /tools/guides and all 9 /tools/:slug/guide URLs', async () => {
  const { app, db } = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  try {
    const res = await fetch(`http://127.0.0.1:${addr.port}/sitemap.xml`);
    assert.equal(res.status, 200);
    const expressXml = await res.text();
    assert.ok(expressXml.includes('/tools/guides</loc>'), 'Express sitemap missing /tools/guides');
    assert.ok(!expressXml.includes('/admin</loc>'), 'Express sitemap must exclude /admin');
    for (const tool of TOOL_CATALOG) {
      assert.ok(
        expressXml.includes(`/tools/${tool.slug}/guide</loc>`),
        `Express sitemap missing /tools/${tool.slug}/guide`
      );
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }

  const mockDb = {
    prepare: () => ({
      bind: () => ({
        all: async () => ({ results: [] }),
        first: async () => null,
        run: async () => ({ meta: {} }),
      }),
      all: async () => ({ results: [] }),
      first: async () => null,
      run: async () => ({ meta: {} }),
    }),
  };
  const mockEnv = {
    DB: mockDb,
    APP_URL: 'https://yourmarketgateway.com',
  } as unknown as WorkerEnv;

  const workerRes = await worker.fetch(
    new Request('https://yourmarketgateway.com/sitemap.xml', { method: 'GET' }),
    mockEnv
  );
  assert.equal(workerRes.status, 200);
  const workerXml = await workerRes.text();
  assert.ok(workerXml.includes('https://yourmarketgateway.com/tools/guides</loc>'), 'Worker sitemap missing /tools/guides');
  assert.ok(!workerXml.includes('/admin</loc>'), 'Worker sitemap must exclude /admin');
  for (const tool of TOOL_CATALOG) {
    assert.ok(
      workerXml.includes(`https://yourmarketgateway.com/tools/${tool.slug}/guide</loc>`),
      `Worker sitemap missing /tools/${tool.slug}/guide`
    );
  }
});
