import {
  BASELINE_USD_RATES,
  getInstrumentBySymbol,
  getMaxRetailLeverageForInstrument,
  type InstrumentSpec,
} from './instruments.ts';

export type WeekdayName = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';

/**
 * Strictly derives quote-per-base FX exchange rate ONLY from the provided usdRates map.
 * Returns null if either currency is absent or non-positive (never silently fabricates rates).
 */
export function tryGetCrossRate(
  fromCurrency: string,
  toCurrency: string,
  usdRates: Record<string, number>
): number | null {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return 1;

  const usdToFrom = usdRates[from];
  const usdToTo = usdRates[to];
  if (
    !Number.isFinite(usdToFrom) ||
    !Number.isFinite(usdToTo) ||
    usdToFrom <= 0 ||
    usdToTo <= 0
  ) {
    return null;
  }
  return usdToTo / usdToFrom;
}

/**
 * Derives quote-per-base FX exchange rate from a USD-anchored rate table,
 * falling back to illustrative baseline rates only when explicitly used by calculators.
 */
export function getCrossRate(
  fromCurrency: string,
  toCurrency: string,
  usdRates: Record<string, number> = BASELINE_USD_RATES
): number {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return 1;

  const usdToFrom = usdRates[from] ?? BASELINE_USD_RATES[from];
  const usdToTo = usdRates[to] ?? BASELINE_USD_RATES[to];
  if (!usdToFrom || !usdToTo || usdToFrom <= 0 || usdToTo <= 0) {
    return 1;
  }
  return usdToTo / usdToFrom;
}

/**
 * Resolve current indicative price for any instrument (FX derived from rates, non-FX from defaultPrice).
 */
export function getDefaultInstrumentPrice(
  instrument: InstrumentSpec,
  usdRates: Record<string, number> = BASELINE_USD_RATES
): number {
  if (instrument.category === 'major_fx' || instrument.category === 'minor_fx') {
    const rate = getCrossRate(instrument.baseCurrency, instrument.quoteCurrency, usdRates);
    return Number(rate.toFixed(instrument.priceDecimals));
  }
  return instrument.defaultPrice;
}

/**
 * Computes the value of 1 pip/point/tick for 1.00 standard lot in the chosen Account Currency.
 * Formula: (contractSize * pipSize) in quoteCurrency, then converted from quoteCurrency -> accountCurrency.
 * When quoteCurrency === accountCurrency, conversion rate = 1.
 * When baseCurrency === accountCurrency (e.g., USD/JPY on a USD account) and user provides custom instrumentPrice,
 * uses (1 / instrumentPrice) so custom price overrides are reflected accurately.
 */
export function computeStandardLotPipValue(
  instrument: InstrumentSpec,
  accountCurrency: string,
  instrumentPrice: number,
  usdRates: Record<string, number> = BASELINE_USD_RATES,
  options?: {
    customContractSize?: number;
    customPipSize?: number;
    customQuoteToAccountRate?: number | null;
  }
): {
  pipValuePerStandardLot: number;
  quoteToAccountRate: number;
  effectiveContractSize: number;
  effectivePipSize: number;
} {
  const acct = accountCurrency.toUpperCase();
  const quote = instrument.quoteCurrency.toUpperCase();
  const base = instrument.baseCurrency.toUpperCase();

  const effectiveContractSize =
    options?.customContractSize &&
    Number.isFinite(options.customContractSize) &&
    options.customContractSize > 0
      ? options.customContractSize
      : instrument.contractSize;

  const effectivePipSize =
    options?.customPipSize &&
    Number.isFinite(options.customPipSize) &&
    options.customPipSize > 0
      ? options.customPipSize
      : instrument.pipSize;

  const rawPipValueInQuote = effectiveContractSize * effectivePipSize;

  let quoteToAccountRate = 1;
  if (
    options?.customQuoteToAccountRate &&
    Number.isFinite(options.customQuoteToAccountRate) &&
    options.customQuoteToAccountRate > 0
  ) {
    quoteToAccountRate = options.customQuoteToAccountRate;
  } else if (quote === acct) {
    quoteToAccountRate = 1;
  } else if (base === acct && instrumentPrice > 0) {
    quoteToAccountRate = 1 / instrumentPrice;
  } else {
    quoteToAccountRate = getCrossRate(quote, acct, usdRates);
  }

  return {
    pipValuePerStandardLot: rawPipValueInQuote * quoteToAccountRate,
    quoteToAccountRate,
    effectiveContractSize,
    effectivePipSize,
  };
}

/**
 * Computes notional value of a position in the chosen Account Currency.
 */
export function computeNotionalInAccountCurrency(
  instrument: InstrumentSpec,
  lots: number,
  accountCurrency: string,
  instrumentPrice: number,
  usdRates: Record<string, number> = BASELINE_USD_RATES,
  customContractSize?: number
): number {
  const acct = accountCurrency.toUpperCase();
  const base = instrument.baseCurrency.toUpperCase();
  const quote = instrument.quoteCurrency.toUpperCase();
  const contractSize =
    customContractSize && Number.isFinite(customContractSize) && customContractSize > 0
      ? customContractSize
      : instrument.contractSize;

  if (instrument.category === 'major_fx' || instrument.category === 'minor_fx') {
    if (base === acct) {
      return lots * contractSize;
    }
    if (quote === acct) {
      return lots * contractSize * instrumentPrice;
    }
    const baseToAcct = getCrossRate(base, acct, usdRates);
    return lots * contractSize * baseToAcct;
  }

  const notionalInQuote = lots * contractSize * instrumentPrice;
  const quoteToAcct = getCrossRate(quote, acct, usdRates);
  return notionalInQuote * quoteToAcct;
}

/**
 * Conservatively floors a theoretical lot size downward to a broker lot step,
 * enforcing minLotSize and maxLotSize without ever rounding upward above target risk.
 */
function roundLotConservatively(
  theoreticalLots: number,
  minLotSize: number,
  lotStep: number,
  maxLotSize: number
): {
  executableLots: number;
  belowMinLotWarning: boolean;
  exceedsMaxLotWarning: boolean;
} {
  const safeStep = lotStep > 0 ? lotStep : 0.01;
  const safeMin = minLotSize > 0 ? minLotSize : safeStep;
  const safeMax = maxLotSize > 0 ? Math.max(maxLotSize, safeMin) : 100;

  if (theoreticalLots < safeMin - 1e-9) {
    return {
      executableLots: 0,
      belowMinLotWarning: true,
      exceedsMaxLotWarning: false,
    };
  }

  // Tiny epsilon (1e-9) avoids IEEE-754 floor artifact on exact multiples (e.g. 0.3 / 0.01 = 29.999999999999996)
  // while never rounding upward by even a fraction of a step.
  const steps = Math.floor(theoreticalLots / safeStep + 1e-9);
  const floored = Number((steps * safeStep).toFixed(8));

  if (floored < safeMin - 1e-9) {
    return {
      executableLots: 0,
      belowMinLotWarning: true,
      exceedsMaxLotWarning: false,
    };
  }

  if (floored > safeMax + 1e-9) {
    return {
      executableLots: safeMax,
      belowMinLotWarning: false,
      exceedsMaxLotWarning: true,
    };
  }

  return {
    executableLots: floored,
    belowMinLotWarning: false,
    exceedsMaxLotWarning: false,
  };
}

// ---------------------------------------------------------------------------
// 1. POSITION SIZE & RISK CALCULATOR
// ---------------------------------------------------------------------------
export interface PositionSizeInput {
  accountCurrency: string;
  accountBalance: number;
  riskMode: 'percent' | 'amount';
  riskPercent: number;
  riskAmount: number;
  stopLossPips: number;
  instrumentSymbol: string;
  instrumentPrice: number;
  leverage: number;
  jurisdictionIso2?: string;
  usdRates?: Record<string, number>;
  /** Broker execution constraints */
  minLotSize?: number;
  lotStep?: number;
  maxLotSize?: number;
  /** Optional inclusion of spread & commission inside total monetary risk */
  includeExecutionCosts?: boolean;
  spreadPips?: number;
  commissionPerLotRoundTurn?: number;
}

export interface RiskSensitivityRow {
  riskPercent: number;
  riskAmount: number;
  standardLots: number;
  executableLots: number;
  units: number;
}

export interface StopLossSensitivityPoint {
  stopLossPips: number;
  theoreticalLots: number;
  executableLots: number;
  requiredMargin: number;
}

export interface PositionSizeResult {
  valid: boolean;
  error?: string;
  instrument: InstrumentSpec;
  accountCurrency: string;
  amountAtRisk: number;
  percentAtRisk: number;
  pipValuePerStandardLot: number;
  pipValueForPosition: number;
  /** Theoretical (unrounded) standard lots — kept as standardLots for compatibility */
  standardLots: number;
  theoreticalStandardLots: number;
  executableStandardLots: number;
  executableMiniLots: number;
  executableMicroLots: number;
  executableUnits: number;
  miniLots: number;
  microLots: number;
  units: number;
  minLotSize: number;
  lotStep: number;
  maxLotSize: number;
  belowMinLotWarning: boolean;
  exceedsMaxLotWarning: boolean;
  includeExecutionCosts: boolean;
  executionCostPerStandardLot: number;
  executionCostForExecutableLots: number;
  actualRiskAfterRounding: number;
  actualPercentAfterRounding: number;
  notionalValue: number;
  executableNotionalValue: number;
  requiredMargin: number;
  executableRequiredMargin: number;
  insufficientMarginWarning: boolean;
  effectiveLeverage: number;
  executableEffectiveLeverage: number;
  jurisdictionCap: number | null;
  exceedsJurisdictionCap: boolean;
  retailCfdRestricted: boolean;
  sensitivityRows: RiskSensitivityRow[];
  stopLossSensitivitySeries: StopLossSensitivityPoint[];
}

export function calculatePositionSize(input: PositionSizeInput): PositionSizeResult {
  const instrument = getInstrumentBySymbol(input.instrumentSymbol);
  const rates = input.usdRates || BASELINE_USD_RATES;
  const acct = input.accountCurrency.toUpperCase();

  const minLotSize =
    input.minLotSize !== undefined && Number.isFinite(input.minLotSize) && input.minLotSize > 0
      ? input.minLotSize
      : instrument.defaultMinLot;
  const lotStep =
    input.lotStep !== undefined && Number.isFinite(input.lotStep) && input.lotStep > 0
      ? input.lotStep
      : instrument.defaultLotStep;
  const maxLotSize =
    input.maxLotSize !== undefined && Number.isFinite(input.maxLotSize) && input.maxLotSize > 0
      ? input.maxLotSize
      : instrument.defaultMaxLot;

  const emptyError = (error: string): PositionSizeResult => ({
    valid: false,
    error,
    instrument,
    accountCurrency: acct,
    amountAtRisk: 0,
    percentAtRisk: 0,
    pipValuePerStandardLot: 0,
    pipValueForPosition: 0,
    standardLots: 0,
    theoreticalStandardLots: 0,
    executableStandardLots: 0,
    executableMiniLots: 0,
    executableMicroLots: 0,
    executableUnits: 0,
    miniLots: 0,
    microLots: 0,
    units: 0,
    minLotSize,
    lotStep,
    maxLotSize,
    belowMinLotWarning: false,
    exceedsMaxLotWarning: false,
    includeExecutionCosts: Boolean(input.includeExecutionCosts),
    executionCostPerStandardLot: 0,
    executionCostForExecutableLots: 0,
    actualRiskAfterRounding: 0,
    actualPercentAfterRounding: 0,
    notionalValue: 0,
    executableNotionalValue: 0,
    requiredMargin: 0,
    executableRequiredMargin: 0,
    insufficientMarginWarning: false,
    effectiveLeverage: 0,
    executableEffectiveLeverage: 0,
    jurisdictionCap: null,
    exceedsJurisdictionCap: false,
    retailCfdRestricted: false,
    sensitivityRows: [],
    stopLossSensitivitySeries: [],
  });

  if (!Number.isFinite(input.accountBalance) || input.accountBalance <= 0) {
    return emptyError('Account balance must be greater than zero.');
  }
  if (!Number.isFinite(input.stopLossPips) || input.stopLossPips <= 0) {
    return emptyError(`Stop-loss distance must be greater than zero ${instrument.priceUnitPlural}.`);
  }
  if (!Number.isFinite(input.instrumentPrice) || input.instrumentPrice <= 0) {
    return emptyError('Instrument price must be greater than zero.');
  }
  if (!Number.isFinite(input.leverage) || input.leverage < 1) {
    return emptyError('Leverage ratio must be at least 1:1.');
  }

  const amountAtRisk =
    input.riskMode === 'percent'
      ? (input.accountBalance * input.riskPercent) / 100
      : input.riskAmount;

  if (!Number.isFinite(amountAtRisk) || amountAtRisk <= 0) {
    return emptyError('Risk value must be greater than zero.');
  }

  const percentAtRisk = (amountAtRisk / input.accountBalance) * 100;
  const { pipValuePerStandardLot } = computeStandardLotPipValue(
    instrument,
    acct,
    input.instrumentPrice,
    rates
  );

  const includeExecutionCosts = Boolean(input.includeExecutionCosts);
  const safeSpread = Math.max(0, Number.isFinite(input.spreadPips) ? input.spreadPips || 0 : 0);
  const safeComm = Math.max(
    0,
    Number.isFinite(input.commissionPerLotRoundTurn) ? input.commissionPerLotRoundTurn || 0 : 0
  );

  const executionCostPerStandardLot = includeExecutionCosts
    ? safeSpread * pipValuePerStandardLot + safeComm
    : 0;
  const stopLossRiskPerStandardLot = input.stopLossPips * pipValuePerStandardLot;
  const totalRiskPerStandardLot = stopLossRiskPerStandardLot + executionCostPerStandardLot;

  const theoreticalStandardLots =
    totalRiskPerStandardLot > 0 ? amountAtRisk / totalRiskPerStandardLot : 0;

  const { executableLots, belowMinLotWarning, exceedsMaxLotWarning } = roundLotConservatively(
    theoreticalStandardLots,
    minLotSize,
    lotStep,
    maxLotSize
  );

  const miniLots = theoreticalStandardLots * 10;
  const microLots = theoreticalStandardLots * 100;
  const units = theoreticalStandardLots * instrument.contractSize;
  const pipValueForPosition = executableLots * pipValuePerStandardLot;

  const actualRiskAfterRounding = executableLots * totalRiskPerStandardLot;
  const actualPercentAfterRounding = (actualRiskAfterRounding / input.accountBalance) * 100;
  const executionCostForExecutableLots = executableLots * executionCostPerStandardLot;

  const notionalValue = computeNotionalInAccountCurrency(
    instrument,
    theoreticalStandardLots,
    acct,
    input.instrumentPrice,
    rates
  );
  const executableNotionalValue = computeNotionalInAccountCurrency(
    instrument,
    executableLots,
    acct,
    input.instrumentPrice,
    rates
  );

  const requiredMargin = notionalValue / input.leverage;
  const executableRequiredMargin = executableNotionalValue / input.leverage;
  const effectiveLeverage = notionalValue / input.accountBalance;
  const executableEffectiveLeverage = executableNotionalValue / input.accountBalance;
  const insufficientMarginWarning = executableRequiredMargin > input.accountBalance;

  const capInfo = input.jurisdictionIso2
    ? getMaxRetailLeverageForInstrument(input.jurisdictionIso2, instrument.category)
    : { cap: null, profile: null };

  const sensitivityPcts = [0.5, 1, 1.5, 2, 3];
  const sensitivityRows: RiskSensitivityRow[] = sensitivityPcts.map((pct) => {
    const rAmt = (input.accountBalance * pct) / 100;
    const tLots = totalRiskPerStandardLot > 0 ? rAmt / totalRiskPerStandardLot : 0;
    const rounded = roundLotConservatively(tLots, minLotSize, lotStep, maxLotSize);
    return {
      riskPercent: pct,
      riskAmount: rAmt,
      standardLots: tLots,
      executableLots: rounded.executableLots,
      units: rounded.executableLots * instrument.contractSize,
    };
  });

  // Stop-loss sensitivity series for interactive chart
  const slMultipliers = [0.5, 0.7, 0.85, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0];
  const stopLossSensitivitySeries: StopLossSensitivityPoint[] = slMultipliers.map((mult) => {
    const sl = Math.max(0.5, Number((input.stopLossPips * mult).toFixed(2)));
    const riskPerLot = sl * pipValuePerStandardLot + executionCostPerStandardLot;
    const tLots = riskPerLot > 0 ? amountAtRisk / riskPerLot : 0;
    const rounded = roundLotConservatively(tLots, minLotSize, lotStep, maxLotSize);
    const notional = computeNotionalInAccountCurrency(
      instrument,
      rounded.executableLots,
      acct,
      input.instrumentPrice,
      rates
    );
    return {
      stopLossPips: sl,
      theoreticalLots: tLots,
      executableLots: rounded.executableLots,
      requiredMargin: notional / input.leverage,
    };
  });

  return {
    valid: true,
    instrument,
    accountCurrency: acct,
    amountAtRisk,
    percentAtRisk,
    pipValuePerStandardLot,
    pipValueForPosition:
      executableLots > 0 ? pipValueForPosition : theoreticalStandardLots * pipValuePerStandardLot,
    standardLots: theoreticalStandardLots,
    theoreticalStandardLots,
    executableStandardLots: executableLots,
    executableMiniLots: executableLots * 10,
    executableMicroLots: executableLots * 100,
    executableUnits: executableLots * instrument.contractSize,
    miniLots,
    microLots,
    units,
    minLotSize,
    lotStep,
    maxLotSize,
    belowMinLotWarning,
    exceedsMaxLotWarning,
    includeExecutionCosts,
    executionCostPerStandardLot,
    executionCostForExecutableLots,
    actualRiskAfterRounding,
    actualPercentAfterRounding,
    notionalValue,
    executableNotionalValue,
    requiredMargin,
    executableRequiredMargin,
    insufficientMarginWarning,
    effectiveLeverage,
    executableEffectiveLeverage,
    jurisdictionCap: capInfo.cap,
    exceedsJurisdictionCap: capInfo.cap !== null && input.leverage > capInfo.cap,
    retailCfdRestricted:
      Boolean(capInfo.profile?.retailCfdRestricted) &&
      (instrument.category === 'metals' ||
        instrument.category === 'indices' ||
        instrument.category === 'commodities'),
    sensitivityRows,
    stopLossSensitivitySeries,
  };
}

// ---------------------------------------------------------------------------
// 2. PIP VALUE & SPREAD COST CALCULATOR
// ---------------------------------------------------------------------------
export interface PipValueInput {
  instrumentSymbol: string;
  lots: number;
  pips: number;
  accountCurrency: string;
  instrumentPrice: number;
  spreadPips: number;
  commissionPerLotRoundTurn: number;
  usdRates?: Record<string, number>;
  /** Phase 3B optional contract & fee overrides */
  customContractSize?: number;
  customPipSize?: number;
  commissionMode?: 'round_turn' | 'per_side';
  commissionCurrency?: string;
  customExchangeRate?: number | null;
}

export interface ExecutionCostScenario {
  label: string;
  spreadPips: number;
  spreadCost: number;
  commissionCost: number;
  totalCost: number;
  breakevenPips: number;
  isUserScenario: boolean;
}

export interface PipValueResult {
  valid: boolean;
  error?: string;
  instrument: InstrumentSpec;
  effectiveContractSize: number;
  effectivePipSize: number;
  quoteToAccountRate: number;
  pipValueStandardLot: number;
  pipValueMiniLot: number;
  pipValueMicroLot: number;
  pipValueCustomPosition: number;
  valueForNPips: number;
  spreadCost: number;
  commissionCost: number;
  commissionPerLotRoundTurnInAccount: number;
  commissionCurrency: string;
  commissionMode: 'round_turn' | 'per_side';
  totalTradingCost: number;
  breakevenPips: number;
  breakevenPriceMove: number;
  costScenarios: ExecutionCostScenario[];
}

export function calculatePipValue(input: PipValueInput): PipValueResult {
  const instrument = getInstrumentBySymbol(input.instrumentSymbol);
  const rates = input.usdRates || BASELINE_USD_RATES;
  const acct = input.accountCurrency.toUpperCase();
  const commMode = input.commissionMode || 'round_turn';
  const commCurrency = (input.commissionCurrency || acct).toUpperCase();

  const fail = (error: string): PipValueResult => ({
    valid: false,
    error,
    instrument,
    effectiveContractSize: instrument.contractSize,
    effectivePipSize: instrument.pipSize,
    quoteToAccountRate: 1,
    pipValueStandardLot: 0,
    pipValueMiniLot: 0,
    pipValueMicroLot: 0,
    pipValueCustomPosition: 0,
    valueForNPips: 0,
    spreadCost: 0,
    commissionCost: 0,
    commissionPerLotRoundTurnInAccount: 0,
    commissionCurrency: commCurrency,
    commissionMode: commMode,
    totalTradingCost: 0,
    breakevenPips: 0,
    breakevenPriceMove: 0,
    costScenarios: [],
  });

  if (!Number.isFinite(input.lots) || input.lots <= 0) {
    return fail('Trade size (lots) must be greater than zero.');
  }
  if (!Number.isFinite(input.instrumentPrice) || input.instrumentPrice <= 0) {
    return fail('Instrument price must be greater than zero.');
  }
  if (
    input.customContractSize !== undefined &&
    (!Number.isFinite(input.customContractSize) || input.customContractSize <= 0)
  ) {
    return fail('Custom contract size must be greater than zero.');
  }
  if (
    input.customPipSize !== undefined &&
    (!Number.isFinite(input.customPipSize) || input.customPipSize <= 0)
  ) {
    return fail('Custom pip/point size must be greater than zero.');
  }

  const {
    pipValuePerStandardLot,
    quoteToAccountRate,
    effectiveContractSize,
    effectivePipSize,
  } = computeStandardLotPipValue(instrument, acct, input.instrumentPrice, rates, {
    customContractSize: input.customContractSize,
    customPipSize: input.customPipSize,
    customQuoteToAccountRate: input.customExchangeRate,
  });

  const pipValueCustomPosition = pipValuePerStandardLot * input.lots;
  const safePips = Math.max(0, Number.isFinite(input.pips) ? input.pips : 1);
  const safeSpread = Math.max(0, Number.isFinite(input.spreadPips) ? input.spreadPips : 0);
  const rawComm = Math.max(
    0,
    Number.isFinite(input.commissionPerLotRoundTurn) ? input.commissionPerLotRoundTurn : 0
  );

  // Convert commission from commissionCurrency -> accountCurrency and normalise to round-turn
  const roundTurnMultiplier = commMode === 'per_side' ? 2 : 1;
  const commToAcctRate = commCurrency === acct ? 1 : getCrossRate(commCurrency, acct, rates);
  const commissionPerLotRoundTurnInAccount = rawComm * roundTurnMultiplier * commToAcctRate;

  const valueForNPips = pipValueCustomPosition * safePips;
  const spreadCost = pipValueCustomPosition * safeSpread;
  const commissionCost = commissionPerLotRoundTurnInAccount * input.lots;
  const totalTradingCost = spreadCost + commissionCost;
  const breakevenPips =
    pipValueCustomPosition > 0 ? totalTradingCost / pipValueCustomPosition : 0;
  const breakevenPriceMove = breakevenPips * effectivePipSize;

  // Build comparative spread scenarios scaled sensibly to the instrument
  const baseBenchmarks =
    instrument.illustrativeSpreadPips >= 10
      ? [
          { label: 'Tight', spreadPips: Math.max(1, Math.round(instrument.illustrativeSpreadPips * 0.4)) },
          { label: 'Typical', spreadPips: instrument.illustrativeSpreadPips },
          { label: 'Wide', spreadPips: Math.round(instrument.illustrativeSpreadPips * 1.8) },
          { label: 'Volatile', spreadPips: Math.round(instrument.illustrativeSpreadPips * 3) },
        ]
      : [
          { label: 'Raw / Tight', spreadPips: 0.2 },
          { label: 'Typical', spreadPips: 0.8 },
          { label: 'Standard', spreadPips: 1.6 },
          { label: 'Wide', spreadPips: 2.8 },
        ];

  const costScenarios: ExecutionCostScenario[] = [
    ...baseBenchmarks.map((b) => {
      const sc = pipValueCustomPosition * b.spreadPips;
      const tot = sc + commissionCost;
      return {
        label: `${b.label} (${b.spreadPips})`,
        spreadPips: b.spreadPips,
        spreadCost: sc,
        commissionCost,
        totalCost: tot,
        breakevenPips: pipValueCustomPosition > 0 ? tot / pipValueCustomPosition : 0,
        isUserScenario: Math.abs(b.spreadPips - safeSpread) < 1e-6,
      };
    }),
  ];

  if (!costScenarios.some((s) => s.isUserScenario)) {
    costScenarios.push({
      label: `Your Input (${safeSpread})`,
      spreadPips: safeSpread,
      spreadCost,
      commissionCost,
      totalCost: totalTradingCost,
      breakevenPips,
      isUserScenario: true,
    });
    costScenarios.sort((a, b) => a.spreadPips - b.spreadPips);
  }

  return {
    valid: true,
    instrument,
    effectiveContractSize,
    effectivePipSize,
    quoteToAccountRate,
    pipValueStandardLot: pipValuePerStandardLot,
    pipValueMiniLot: pipValuePerStandardLot * 0.1,
    pipValueMicroLot: pipValuePerStandardLot * 0.01,
    pipValueCustomPosition,
    valueForNPips,
    spreadCost,
    commissionCost,
    commissionPerLotRoundTurnInAccount,
    commissionCurrency: commCurrency,
    commissionMode: commMode,
    totalTradingCost,
    breakevenPips,
    breakevenPriceMove,
    costScenarios,
  };
}

// ---------------------------------------------------------------------------
// 3. MARGIN & LEVERAGE CALCULATOR
// ---------------------------------------------------------------------------
export interface MarginLeverageInput {
  instrumentSymbol: string;
  lots: number;
  leverage: number;
  accountCurrency: string;
  accountEquity: number;
  stopOutLevelPercent: number;
  instrumentPrice: number;
  jurisdictionIso2?: string;
  usdRates?: Record<string, number>;
  /** Phase 3B optional directional & margin call configuration */
  direction?: 'long' | 'short';
  marginCallLevelPercent?: number;
}

export interface MarginSensitivityPoint {
  adversePips: number;
  projectedEquity: number;
  projectedMarginLevelPercent: number;
}

export interface MarginLeverageResult {
  valid: boolean;
  error?: string;
  instrument: InstrumentSpec;
  direction: 'long' | 'short';
  notionalValue: number;
  marginRatePercent: number;
  requiredMargin: number;
  freeMargin: number;
  marginLevelPercent: number;
  effectiveLeverage: number;
  sufficientMargin: boolean;
  pipValueForPosition: number;
  marginCallLevelPercent: number;
  stopOutLevelPercent: number;
  pipsToMarginCall: number | null;
  /** Backwards-compatible alias for pipsToMarginCall at 100% (or configured margin call level) */
  pipsToMarginCall100: number | null;
  pipsToStopOut: number | null;
  priceAtMarginCall: number | null;
  priceAtStopOut: number | null;
  jurisdictionCap: number | null;
  mandatoryCloseOutPercent: number | null;
  negativeBalanceProtection: string | null;
  exceedsJurisdictionCap: boolean;
  retailCfdRestricted: boolean;
  marginSensitivityCurve: MarginSensitivityPoint[];
}

export function calculateMarginAndLeverage(
  input: MarginLeverageInput
): MarginLeverageResult {
  const instrument = getInstrumentBySymbol(input.instrumentSymbol);
  const rates = input.usdRates || BASELINE_USD_RATES;
  const direction = input.direction || 'long';
  const marginCallPct =
    input.marginCallLevelPercent !== undefined && Number.isFinite(input.marginCallLevelPercent)
      ? input.marginCallLevelPercent
      : 100;
  const stopOutPct = Number.isFinite(input.stopOutLevelPercent) ? input.stopOutLevelPercent : 50;

  const fail = (error: string): MarginLeverageResult => ({
    valid: false,
    error,
    instrument,
    direction,
    notionalValue: 0,
    marginRatePercent: 0,
    requiredMargin: 0,
    freeMargin: 0,
    marginLevelPercent: 0,
    effectiveLeverage: 0,
    sufficientMargin: false,
    pipValueForPosition: 0,
    marginCallLevelPercent: marginCallPct,
    stopOutLevelPercent: stopOutPct,
    pipsToMarginCall: null,
    pipsToMarginCall100: null,
    pipsToStopOut: null,
    priceAtMarginCall: null,
    priceAtStopOut: null,
    jurisdictionCap: null,
    mandatoryCloseOutPercent: null,
    negativeBalanceProtection: null,
    exceedsJurisdictionCap: false,
    retailCfdRestricted: false,
    marginSensitivityCurve: [],
  });

  if (!Number.isFinite(input.lots) || input.lots <= 0) {
    return fail('Position size (lots) must be greater than zero.');
  }
  if (!Number.isFinite(input.leverage) || input.leverage < 1) {
    return fail('Leverage ratio must be at least 1:1.');
  }
  if (!Number.isFinite(input.instrumentPrice) || input.instrumentPrice <= 0) {
    return fail('Instrument price must be greater than zero.');
  }
  if (marginCallPct < 1 || marginCallPct > 500) {
    return fail('Margin call threshold must be between 1% and 500%.');
  }
  if (stopOutPct < 0 || stopOutPct >= marginCallPct) {
    return fail('Stop-out level must be non-negative and lower than the margin call level.');
  }

  const notionalValue = computeNotionalInAccountCurrency(
    instrument,
    input.lots,
    input.accountCurrency,
    input.instrumentPrice,
    rates
  );
  const marginRatePercent = (1 / input.leverage) * 100;
  const requiredMargin = notionalValue / input.leverage;
  const equity = Math.max(0, Number.isFinite(input.accountEquity) ? input.accountEquity : 0);
  const freeMargin = equity - requiredMargin;
  const marginLevelPercent = requiredMargin > 0 ? (equity / requiredMargin) * 100 : 0;
  const effectiveLeverage = equity > 0 ? notionalValue / equity : 0;
  const sufficientMargin = equity >= requiredMargin;

  const { pipValuePerStandardLot } = computeStandardLotPipValue(
    instrument,
    input.accountCurrency,
    input.instrumentPrice,
    rates
  );
  const pipValueForPosition = pipValuePerStandardLot * input.lots;

  const marginCallEquityThreshold = requiredMargin * (marginCallPct / 100);
  const stopOutEquityThreshold = requiredMargin * (stopOutPct / 100);

  const pipsToMarginCall =
    pipValueForPosition > 0 && equity >= marginCallEquityThreshold
      ? (equity - marginCallEquityThreshold) / pipValueForPosition
      : null;

  const pipsToMarginCall100 =
    pipValueForPosition > 0 && equity >= requiredMargin
      ? (equity - requiredMargin) / pipValueForPosition
      : null;

  const pipsToStopOut =
    pipValueForPosition > 0 && equity > stopOutEquityThreshold
      ? (equity - stopOutEquityThreshold) / pipValueForPosition
      : null;

  const adverseSign = direction === 'long' ? -1 : 1;
  const rawPriceMC =
    pipsToMarginCall !== null
      ? input.instrumentPrice + adverseSign * pipsToMarginCall * instrument.pipSize
      : null;
  const rawPriceSO =
    pipsToStopOut !== null
      ? input.instrumentPrice + adverseSign * pipsToStopOut * instrument.pipSize
      : null;

  const priceAtMarginCall = rawPriceMC !== null && rawPriceMC > 0 ? rawPriceMC : null;
  const priceAtStopOut = rawPriceSO !== null && rawPriceSO > 0 ? rawPriceSO : null;

  const capInfo = input.jurisdictionIso2
    ? getMaxRetailLeverageForInstrument(input.jurisdictionIso2, instrument.category)
    : { cap: null, profile: null };

  // Build adverse-move margin sensitivity curve
  const maxAdversePips = Math.max(20, (pipsToStopOut ?? 60) * 1.15);
  const steps = 12;
  const marginSensitivityCurve: MarginSensitivityPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const adversePips = Number(((maxAdversePips * i) / steps).toFixed(1));
    const projectedEquity = Math.max(0, equity - adversePips * pipValueForPosition);
    const projectedMarginLevelPercent =
      requiredMargin > 0 ? (projectedEquity / requiredMargin) * 100 : 0;
    marginSensitivityCurve.push({
      adversePips,
      projectedEquity,
      projectedMarginLevelPercent,
    });
  }

  return {
    valid: true,
    instrument,
    direction,
    notionalValue,
    marginRatePercent,
    requiredMargin,
    freeMargin,
    marginLevelPercent,
    effectiveLeverage,
    sufficientMargin,
    pipValueForPosition,
    marginCallLevelPercent: marginCallPct,
    stopOutLevelPercent: stopOutPct,
    pipsToMarginCall,
    pipsToMarginCall100,
    pipsToStopOut,
    priceAtMarginCall,
    priceAtStopOut,
    jurisdictionCap: capInfo.cap,
    mandatoryCloseOutPercent: capInfo.profile?.mandatoryCloseOutPercent ?? null,
    negativeBalanceProtection: capInfo.profile?.negativeBalanceProtection ?? null,
    exceedsJurisdictionCap: capInfo.cap !== null && input.leverage > capInfo.cap,
    retailCfdRestricted:
      Boolean(capInfo.profile?.retailCfdRestricted) &&
      (instrument.category === 'metals' ||
        instrument.category === 'indices' ||
        instrument.category === 'commodities'),
    marginSensitivityCurve,
  };
}

// ---------------------------------------------------------------------------
// 4. PROFIT / LOSS & RISK-REWARD CALCULATOR
// ---------------------------------------------------------------------------
export interface ProfitLossInput {
  direction: 'long' | 'short';
  instrumentSymbol: string;
  lots: number;
  accountCurrency: string;
  accountBalance: number;
  entryPrice: number;
  stopLossPrice: number;
  takeProfitPrice: number;
  spreadPips: number;
  commissionPerLotRoundTurn: number;
  expectedWinRatePercent: number;
  usdRates?: Record<string, number>;
  /** Phase 3B options */
  commissionMode?: 'round_turn' | 'per_side';
  spreadAlreadyInPrices?: boolean;
}

export interface PayoffChartPoint {
  price: number;
  label: string;
  grossPnl: number;
  netPnl: number;
}

export interface ProfitLossResult {
  valid: boolean;
  error?: string;
  instrument: InstrumentSpec;
  stopLossPips: number;
  takeProfitPips: number;
  pipValueForPosition: number;
  grossProfit: number;
  grossLoss: number;
  spreadCost: number;
  commissionCost: number;
  tradingCosts: number;
  netProfit: number;
  netLoss: number;
  netProfitPercent: number;
  netLossPercent: number;
  costAdjustedBreakevenPrice: number;
  profitEliminatedByCosts: boolean;
  riskRewardRatio: number;
  breakevenWinRatePossible: boolean;
  breakevenWinRatePercent: number | null;
  expectancyPerTrade: number;
  stopLossDirectionWarning?: string;
  takeProfitDirectionWarning?: string;
  payoffChartPoints: PayoffChartPoint[];
}

export function calculateProfitLoss(input: ProfitLossInput): ProfitLossResult {
  const instrument = getInstrumentBySymbol(input.instrumentSymbol);
  const rates = input.usdRates || BASELINE_USD_RATES;

  const fail = (error: string): ProfitLossResult => ({
    valid: false,
    error,
    instrument,
    stopLossPips: 0,
    takeProfitPips: 0,
    pipValueForPosition: 0,
    grossProfit: 0,
    grossLoss: 0,
    spreadCost: 0,
    commissionCost: 0,
    tradingCosts: 0,
    netProfit: 0,
    netLoss: 0,
    netProfitPercent: 0,
    netLossPercent: 0,
    costAdjustedBreakevenPrice: 0,
    profitEliminatedByCosts: false,
    riskRewardRatio: 0,
    breakevenWinRatePossible: false,
    breakevenWinRatePercent: null,
    expectancyPerTrade: 0,
    payoffChartPoints: [],
  });

  if (!Number.isFinite(input.lots) || input.lots <= 0) {
    return fail('Trade size (lots) must be greater than zero.');
  }
  if (
    !Number.isFinite(input.entryPrice) ||
    input.entryPrice <= 0 ||
    !Number.isFinite(input.stopLossPrice) ||
    input.stopLossPrice <= 0 ||
    !Number.isFinite(input.takeProfitPrice) ||
    input.takeProfitPrice <= 0
  ) {
    return fail('Entry, Stop-Loss, and Take-Profit prices must all be greater than zero.');
  }

  const sign = input.direction === 'long' ? 1 : -1;
  const rawSlDiff = (input.entryPrice - input.stopLossPrice) * sign;
  const rawTpDiff = (input.takeProfitPrice - input.entryPrice) * sign;

  let stopLossDirectionWarning: string | undefined;
  let takeProfitDirectionWarning: string | undefined;

  if (rawSlDiff <= 0) {
    stopLossDirectionWarning =
      input.direction === 'long'
        ? 'For a Long trade, Stop-Loss is normally placed below the Entry price.'
        : 'For a Short trade, Stop-Loss is normally placed above the Entry price.';
  }
  if (rawTpDiff <= 0) {
    takeProfitDirectionWarning =
      input.direction === 'long'
        ? 'For a Long trade, Take-Profit is normally placed above the Entry price.'
        : 'For a Short trade, Take-Profit is normally placed below the Entry price.';
  }

  const stopLossPips = Math.abs(input.entryPrice - input.stopLossPrice) / instrument.pipSize;
  const takeProfitPips = Math.abs(input.takeProfitPrice - input.entryPrice) / instrument.pipSize;

  const { pipValuePerStandardLot } = computeStandardLotPipValue(
    instrument,
    input.accountCurrency,
    input.entryPrice,
    rates
  );
  const pipValueForPosition = pipValuePerStandardLot * input.lots;

  const spreadCost = input.spreadAlreadyInPrices
    ? 0
    : Math.max(0, input.spreadPips) * pipValueForPosition;
  const commMultiplier = input.commissionMode === 'per_side' ? 2 : 1;
  const commissionCost = Math.max(0, input.commissionPerLotRoundTurn) * commMultiplier * input.lots;
  const tradingCosts = spreadCost + commissionCost;

  const grossProfit = (rawTpDiff / instrument.pipSize) * pipValueForPosition;
  const grossLoss = (rawSlDiff / instrument.pipSize) * pipValueForPosition;

  const netProfit = grossProfit - tradingCosts;
  const netLoss = Math.abs(grossLoss) + tradingCosts;

  const costPips = pipValueForPosition > 0 ? tradingCosts / pipValueForPosition : 0;
  const costAdjustedBreakevenPrice = input.entryPrice + sign * costPips * instrument.pipSize;
  const profitEliminatedByCosts = grossProfit > 0 && netProfit <= 0;

  const balance = input.accountBalance > 0 ? input.accountBalance : 0;
  const netProfitPercent = balance > 0 ? (netProfit / balance) * 100 : 0;
  const netLossPercent = balance > 0 ? (netLoss / balance) * 100 : 0;

  const breakevenWinRatePossible = netLoss > 0 && netProfit > 0;
  const riskRewardRatio = breakevenWinRatePossible ? netProfit / netLoss : 0;
  const breakevenWinRatePercent = breakevenWinRatePossible
    ? (1 / (1 + riskRewardRatio)) * 100
    : null;

  const winProb = Math.min(100, Math.max(0, input.expectedWinRatePercent)) / 100;
  const expectancyPerTrade = winProb * netProfit - (1 - winProb) * netLoss;

  // Build sorted payoff diagram points from SL -> Entry -> Breakeven -> TP
  const keyPrices = [
    { price: input.stopLossPrice, label: 'Stop-Loss' },
    { price: input.entryPrice, label: 'Entry' },
    { price: costAdjustedBreakevenPrice, label: 'Net Breakeven' },
    { price: input.takeProfitPrice, label: 'Take-Profit' },
  ].sort((a, b) => a.price - b.price);

  const payoffChartPoints: PayoffChartPoint[] = keyPrices.map((pt) => {
    const movePips = ((pt.price - input.entryPrice) * sign) / instrument.pipSize;
    const grossPnl = movePips * pipValueForPosition;
    return {
      price: pt.price,
      label: pt.label,
      grossPnl,
      netPnl: grossPnl - tradingCosts,
    };
  });

  return {
    valid: true,
    instrument,
    stopLossPips,
    takeProfitPips,
    pipValueForPosition,
    grossProfit,
    grossLoss,
    spreadCost,
    commissionCost,
    tradingCosts,
    netProfit,
    netLoss,
    netProfitPercent,
    netLossPercent,
    costAdjustedBreakevenPrice,
    profitEliminatedByCosts,
    riskRewardRatio,
    breakevenWinRatePossible,
    breakevenWinRatePercent,
    expectancyPerTrade,
    stopLossDirectionWarning,
    takeProfitDirectionWarning,
    payoffChartPoints,
  };
}

// ---------------------------------------------------------------------------
// 5. SWAP / OVERNIGHT FINANCING CALCULATOR
// ---------------------------------------------------------------------------
const WEEKDAYS: WeekdayName[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const UTC_DAY_TO_NAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export interface SwapFinancingInput {
  instrumentSymbol: string;
  direction: 'long' | 'short';
  lots: number;
  accountCurrency: string;
  instrumentPrice: number;
  rateMode: 'pips' | 'annual_percent';
  /** Positive = credit, Negative = charge (cost). In pips per night or annual % */
  swapRateValue: number;
  nightsHeld: number;
  includeTripleSwap: boolean;
  usdRates?: Record<string, number>;
  /** Phase 3B exact schedule & day-count parameters */
  scheduleMode?: 'nights' | 'dates';
  startDate?: string;
  endDate?: string;
  startWeekday?: WeekdayName;
  tripleSwapWeekday?: WeekdayName;
  tripleSwapMultiplier?: number;
  annualDayCount?: 360 | 365;
}

export interface SwapScheduleRow {
  dayIndex: number;
  dateLabel: string;
  weekday: string;
  multiplier: number;
  isTripleSwap: boolean;
  dailyAmount: number;
  cumulativeAmount: number;
}

export interface SwapFinancingResult {
  valid: boolean;
  error?: string;
  instrument: InstrumentSpec;
  scheduleMode: 'nights' | 'dates';
  tripleSwapWeekday: WeekdayName;
  tripleSwapMultiplier: number;
  annualDayCount: 360 | 365;
  dailyFinancing: number;
  tripleSwapNightAmount: number;
  calendarDays: number;
  chargeableRolloverEvents: number;
  tripleSwapEventsCount: number;
  /** Effective financed days (sum of rollover multipliers) */
  effectiveRolloverNights: number;
  totalFinancing: number;
  annualisedRatePercent: number;
  notionalValue: number;
  dailySchedule: SwapScheduleRow[];
}

function parseIsoDateUtc(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt;
}

export function calculateSwapFinancing(input: SwapFinancingInput): SwapFinancingResult {
  const instrument = getInstrumentBySymbol(input.instrumentSymbol);
  const rates = input.usdRates || BASELINE_USD_RATES;
  const scheduleMode = input.scheduleMode || 'nights';
  const tripleSwapWeekday: WeekdayName = input.tripleSwapWeekday || instrument.tripleSwapDay;
  const tripleSwapMultiplier =
    input.tripleSwapMultiplier !== undefined &&
    Number.isFinite(input.tripleSwapMultiplier) &&
    input.tripleSwapMultiplier >= 1 &&
    input.tripleSwapMultiplier <= 5
      ? Math.round(input.tripleSwapMultiplier)
      : 3;
  const annualDayCount: 360 | 365 = input.annualDayCount === 360 ? 360 : 365;

  const fail = (error: string): SwapFinancingResult => ({
    valid: false,
    error,
    instrument,
    scheduleMode,
    tripleSwapWeekday,
    tripleSwapMultiplier,
    annualDayCount,
    dailyFinancing: 0,
    tripleSwapNightAmount: 0,
    calendarDays: 0,
    chargeableRolloverEvents: 0,
    tripleSwapEventsCount: 0,
    effectiveRolloverNights: 0,
    totalFinancing: 0,
    annualisedRatePercent: 0,
    notionalValue: 0,
    dailySchedule: [],
  });

  if (!Number.isFinite(input.lots) || input.lots <= 0) {
    return fail('Trade size (lots) must be greater than zero.');
  }
  if (!Number.isFinite(input.instrumentPrice) || input.instrumentPrice <= 0) {
    return fail('Instrument price must be greater than zero.');
  }

  const notionalValue = computeNotionalInAccountCurrency(
    instrument,
    input.lots,
    input.accountCurrency,
    input.instrumentPrice,
    rates
  );

  const { pipValuePerStandardLot } = computeStandardLotPipValue(
    instrument,
    input.accountCurrency,
    input.instrumentPrice,
    rates
  );
  const pipValueForPosition = pipValuePerStandardLot * input.lots;

  const dailyFinancing =
    input.rateMode === 'pips'
      ? input.swapRateValue * pipValueForPosition
      : (notionalValue * (input.swapRateValue / 100)) / annualDayCount;

  const dailySchedule: SwapScheduleRow[] = [];
  let calendarDays = 0;
  let chargeableRolloverEvents = 0;
  let tripleSwapEventsCount = 0;
  let effectiveRolloverNights = 0;
  let cumulative = 0;

  if (scheduleMode === 'dates') {
    const startDt = input.startDate ? parseIsoDateUtc(input.startDate) : null;
    const endDt = input.endDate ? parseIsoDateUtc(input.endDate) : null;
    if (!startDt || !endDt) {
      return fail('Please provide valid Entry and Exit calendar dates (YYYY-MM-DD).');
    }
    const diffDays = Math.round((endDt.getTime() - startDt.getTime()) / 86_400_000);
    if (diffDays < 1) {
      return fail('Exit date must be at least 1 calendar day after Entry date.');
    }
    if (diffDays > 366) {
      return fail('Calendar holding period cannot exceed 366 days.');
    }
    calendarDays = diffDays;

    for (let i = 0; i < diffDays; i++) {
      const cur = new Date(startDt.getTime() + i * 86_400_000);
      const utcDow = cur.getUTCDay();
      const weekday = UTC_DAY_TO_NAME[utcDow];
      const isWeekendRollover = utcDow === 0 || utcDow === 6;
      const isTriple =
        !isWeekendRollover &&
        input.includeTripleSwap &&
        weekday === tripleSwapWeekday &&
        tripleSwapMultiplier > 1;
      const multiplier = isWeekendRollover ? 0 : isTriple ? tripleSwapMultiplier : 1;

      if (!isWeekendRollover) {
        chargeableRolloverEvents += 1;
      }
      if (isTriple) {
        tripleSwapEventsCount += 1;
      }
      effectiveRolloverNights += multiplier;
      const dailyAmount = dailyFinancing * multiplier;
      cumulative += dailyAmount;

      dailySchedule.push({
        dayIndex: i + 1,
        dateLabel: cur.toISOString().slice(0, 10),
        weekday,
        multiplier,
        isTripleSwap: isTriple,
        dailyAmount,
        cumulativeAmount: cumulative,
      });
    }
  } else {
    const nights = Math.floor(input.nightsHeld);
    if (!Number.isFinite(nights) || nights < 1 || nights > 365) {
      return fail('Holding period must be between 1 and 365 trading nights.');
    }
    calendarDays = nights;
    const startIdx = Math.max(0, WEEKDAYS.indexOf(input.startWeekday || 'Monday'));

    for (let i = 0; i < nights; i++) {
      const weekday = WEEKDAYS[(startIdx + i) % 5];
      const isTriple =
        input.includeTripleSwap && weekday === tripleSwapWeekday && tripleSwapMultiplier > 1;
      const multiplier = isTriple ? tripleSwapMultiplier : 1;

      chargeableRolloverEvents += 1;
      if (isTriple) {
        tripleSwapEventsCount += 1;
      }
      effectiveRolloverNights += multiplier;
      const dailyAmount = dailyFinancing * multiplier;
      cumulative += dailyAmount;

      dailySchedule.push({
        dayIndex: i + 1,
        dateLabel: `Night ${i + 1}`,
        weekday,
        multiplier,
        isTripleSwap: isTriple,
        dailyAmount,
        cumulativeAmount: cumulative,
      });
    }
  }

  const tripleSwapNightAmount = dailyFinancing * tripleSwapMultiplier;
  const totalFinancing = dailyFinancing * effectiveRolloverNights;
  const annualisedRatePercent =
    notionalValue > 0 ? ((dailyFinancing * annualDayCount) / notionalValue) * 100 : 0;

  return {
    valid: true,
    instrument,
    scheduleMode,
    tripleSwapWeekday,
    tripleSwapMultiplier,
    annualDayCount,
    dailyFinancing,
    tripleSwapNightAmount,
    calendarDays,
    chargeableRolloverEvents,
    tripleSwapEventsCount,
    effectiveRolloverNights,
    totalFinancing,
    annualisedRatePercent,
    notionalValue,
    dailySchedule,
  };
}

// ---------------------------------------------------------------------------
// 6. COMPOUNDING & DRAWDOWN RECOVERY CALCULATOR
// ---------------------------------------------------------------------------
export type CompoundingFrequency =
  | 'daily_calendar'
  | 'daily_trading'
  | 'weekly'
  | 'monthly'
  | 'quarterly'
  | 'semi_annual'
  | 'annual'
  | 'custom';

export type DurationUnit = 'periods' | 'days' | 'weeks' | 'months' | 'years';
export type ReturnRateMode = 'per_period' | 'annual_nominal' | 'annual_effective';
export type ContributionFrequency = 'per_period' | 'monthly' | 'quarterly' | 'annual';
export type ContributionTiming = 'end' | 'beginning';

export interface CompoundingInput {
  startingCapital: number;
  /** Used directly in 'per_period' mode, or as annual rate when returnMode is annual_* */
  returnPerPeriodPercent: number;
  /** Number of periods when durationUnit is 'periods' (or fallback when durationValue omitted) */
  periods: number;
  periodicContribution: number;
  /** Phase 3B flexible cadence & rate options */
  compoundingFrequency?: CompoundingFrequency;
  customPeriodsPerYear?: number;
  durationValue?: number;
  durationUnit?: DurationUnit;
  returnMode?: ReturnRateMode;
  contributionFrequency?: ContributionFrequency;
  contributionTiming?: ContributionTiming;
}

export interface CompoundingRow {
  period: number;
  startingBalance: number;
  contribution: number;
  periodProfit: number;
  endingBalance: number;
  simpleBalance: number;
  periodReturnPercent: number;
  cumulativeReturnPercent: number;
}

export interface CompoundingResult {
  valid: boolean;
  error?: string;
  compoundingFrequency: CompoundingFrequency;
  periodsPerYear: number;
  totalPeriods: number;
  returnMode: ReturnRateMode;
  effectivePeriodRatePercent: number;
  impliedAnnualEffectiveRatePercent: number;
  contributionTiming: ContributionTiming;
  finalBalance: number;
  finalSimpleBalance: number;
  compoundingAdvantage: number;
  totalContributions: number;
  totalInvestedCapital: number;
  totalNetProfit: number;
  totalReturnPercent: number;
  schedule: CompoundingRow[];
}

export function getPeriodsPerYear(
  frequency: CompoundingFrequency,
  customPeriodsPerYear?: number
): number {
  switch (frequency) {
    case 'daily_calendar':
      return 365;
    case 'daily_trading':
      return 252;
    case 'weekly':
      return 52;
    case 'monthly':
      return 12;
    case 'quarterly':
      return 4;
    case 'semi_annual':
      return 2;
    case 'annual':
      return 1;
    case 'custom':
      return customPeriodsPerYear && Number.isFinite(customPeriodsPerYear) && customPeriodsPerYear >= 1
        ? Math.min(365, Math.round(customPeriodsPerYear))
        : 12;
  }
}

export function calculateCompounding(input: CompoundingInput): CompoundingResult {
  const frequency: CompoundingFrequency = input.compoundingFrequency || 'monthly';
  const periodsPerYear = getPeriodsPerYear(frequency, input.customPeriodsPerYear);
  const returnMode: ReturnRateMode = input.returnMode || 'per_period';
  const durationUnit: DurationUnit = input.durationUnit || 'periods';
  const durationVal =
    input.durationValue !== undefined && Number.isFinite(input.durationValue)
      ? input.durationValue
      : input.periods;
  const contribFrequency: ContributionFrequency = input.contributionFrequency || 'per_period';
  const contributionTiming: ContributionTiming = input.contributionTiming || 'end';

  const fail = (error: string): CompoundingResult => ({
    valid: false,
    error,
    compoundingFrequency: frequency,
    periodsPerYear,
    totalPeriods: 0,
    returnMode,
    effectivePeriodRatePercent: 0,
    impliedAnnualEffectiveRatePercent: 0,
    contributionTiming,
    finalBalance: 0,
    finalSimpleBalance: 0,
    compoundingAdvantage: 0,
    totalContributions: 0,
    totalInvestedCapital: 0,
    totalNetProfit: 0,
    totalReturnPercent: 0,
    schedule: [],
  });

  if (!Number.isFinite(input.startingCapital) || input.startingCapital <= 0) {
    return fail('Starting capital must be greater than zero.');
  }
  if (!Number.isFinite(durationVal) || durationVal <= 0) {
    return fail('Investment horizon must be greater than zero.');
  }

  let totalPeriods: number;
  switch (durationUnit) {
    case 'years':
      totalPeriods = Math.round(durationVal * periodsPerYear);
      break;
    case 'months':
      totalPeriods = Math.round((durationVal / 12) * periodsPerYear);
      break;
    case 'weeks':
      totalPeriods = Math.round((durationVal / 52) * periodsPerYear);
      break;
    case 'days':
      totalPeriods = Math.round((durationVal / 365) * periodsPerYear);
      break;
    case 'periods':
    default:
      totalPeriods = Math.floor(durationVal);
      break;
  }

  if (!Number.isFinite(totalPeriods) || totalPeriods < 1 || totalPeriods > 2000) {
    return fail('Calculated compounding periods must be between 1 and 2,000.');
  }

  if (!Number.isFinite(input.returnPerPeriodPercent) || input.returnPerPeriodPercent <= -100) {
    return fail('Return rate must be greater than -100%.');
  }

  let effectivePeriodRate: number;
  if (returnMode === 'annual_nominal') {
    effectivePeriodRate = input.returnPerPeriodPercent / 100 / periodsPerYear;
  } else if (returnMode === 'annual_effective') {
    effectivePeriodRate = Math.pow(1 + input.returnPerPeriodPercent / 100, 1 / periodsPerYear) - 1;
  } else {
    effectivePeriodRate = input.returnPerPeriodPercent / 100;
  }

  if (!Number.isFinite(effectivePeriodRate) || effectivePeriodRate <= -1) {
    return fail('Effective per-period return rate must be greater than -100%.');
  }

  const contribAmount = Number.isFinite(input.periodicContribution)
    ? Math.max(0, input.periodicContribution)
    : 0;

  const contribPerYearMap: Record<Exclude<ContributionFrequency, 'per_period'>, number> = {
    monthly: 12,
    quarterly: 4,
    annual: 1,
  };

  let balance = input.startingCapital;
  let totalContributed = input.startingCapital;
  let simpleAccumulatedProfit = 0;
  const schedule: CompoundingRow[] = [];

  for (let p = 1; p <= totalPeriods; p++) {
    let periodContrib = 0;
    if (contribAmount > 0) {
      if (contribFrequency === 'per_period') {
        periodContrib = contribAmount;
      } else {
        const contribPerYr = contribPerYearMap[contribFrequency];
        if (contribPerYr >= periodsPerYear) {
          periodContrib = contribAmount * (contribPerYr / periodsPerYear);
        } else {
          const prevBucket = Math.floor(((p - 1) * contribPerYr) / periodsPerYear);
          const currBucket = Math.floor((p * contribPerYr) / periodsPerYear);
          if (currBucket > prevBucket) {
            periodContrib = contribAmount;
          }
        }
      }
    }

    const start = balance;
    let periodProfit: number;
    let end: number;

    if (contributionTiming === 'beginning') {
      const baseForReturn = start + periodContrib;
      periodProfit = baseForReturn * effectivePeriodRate;
      end = Math.max(0, baseForReturn + periodProfit);
      simpleAccumulatedProfit += (totalContributed + periodContrib) * effectivePeriodRate;
    } else {
      periodProfit = start * effectivePeriodRate;
      end = Math.max(0, start + periodProfit + periodContrib);
      simpleAccumulatedProfit += totalContributed * effectivePeriodRate;
    }

    totalContributed += periodContrib;
    const simpleBalance = Math.max(0, totalContributed + simpleAccumulatedProfit);
    const cumulativeReturnPercent =
      totalContributed > 0 ? ((end - totalContributed) / totalContributed) * 100 : 0;

    schedule.push({
      period: p,
      startingBalance: start,
      contribution: periodContrib,
      periodProfit,
      endingBalance: end,
      simpleBalance,
      periodReturnPercent: effectivePeriodRate * 100,
      cumulativeReturnPercent,
    });
    balance = end;
  }

  const finalSimpleBalance =
    schedule.length > 0 ? schedule[schedule.length - 1].simpleBalance : input.startingCapital;
  const totalNetProfit = balance - totalContributed;
  const totalReturnPercent =
    totalContributed > 0 ? (totalNetProfit / totalContributed) * 100 : 0;
  const impliedAnnualEffectiveRatePercent =
    (Math.pow(1 + effectivePeriodRate, periodsPerYear) - 1) * 100;

  return {
    valid: true,
    compoundingFrequency: frequency,
    periodsPerYear,
    totalPeriods,
    returnMode,
    effectivePeriodRatePercent: effectivePeriodRate * 100,
    impliedAnnualEffectiveRatePercent,
    contributionTiming,
    finalBalance: balance,
    finalSimpleBalance,
    compoundingAdvantage: balance - finalSimpleBalance,
    totalContributions: totalContributed - input.startingCapital,
    totalInvestedCapital: totalContributed,
    totalNetProfit,
    totalReturnPercent,
    schedule,
  };
}

export function buildCompoundingCsv(result: CompoundingResult, currency: string): string {
  const header = [
    'Period',
    `Starting Balance (${currency})`,
    `Contribution (${currency})`,
    `Period Profit (${currency})`,
    `Ending Balance (${currency})`,
    `Simple Non-Compounded Balance (${currency})`,
    'Cumulative Net Return (%)',
  ].join(',');

  const rows = result.schedule.map((r) =>
    [
      r.period,
      r.startingBalance.toFixed(2),
      r.contribution.toFixed(2),
      r.periodProfit.toFixed(2),
      r.endingBalance.toFixed(2),
      r.simpleBalance.toFixed(2),
      r.cumulativeReturnPercent.toFixed(2),
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

export interface DrawdownRecoveryResult {
  valid: boolean;
  error?: string;
  isTotalLoss: boolean;
  drawdownPercent: number;
  remainingCapitalPercent: number;
  requiredGainPercent: number | null;
  note?: string;
}

export function calculateDrawdownRecovery(drawdownPercent: number): DrawdownRecoveryResult {
  if (!Number.isFinite(drawdownPercent) || drawdownPercent <= 0 || drawdownPercent > 100) {
    return {
      valid: false,
      error: 'Drawdown percentage must be greater than 0% and at most 100%.',
      isTotalLoss: false,
      drawdownPercent: 0,
      remainingCapitalPercent: 100,
      requiredGainPercent: null,
    };
  }
  if (drawdownPercent >= 100) {
    return {
      valid: true,
      isTotalLoss: true,
      drawdownPercent: 100,
      remainingCapitalPercent: 0,
      requiredGainPercent: null,
      note: 'A 100% drawdown leaves zero trading equity. Percentage recovery is mathematically impossible without injecting new capital.',
    };
  }
  const remaining = 100 - drawdownPercent;
  const requiredGain = (drawdownPercent / remaining) * 100;
  return {
    valid: true,
    isTotalLoss: false,
    drawdownPercent,
    remainingCapitalPercent: remaining,
    requiredGainPercent: requiredGain,
  };
}

export function getDrawdownCurvePoints(): Array<{
  drawdownPercent: number;
  remainingCapitalPercent: number;
  requiredGainPercent: number;
}> {
  const milestones = [5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 75, 80, 85, 90];
  return milestones.map((dd) => {
    const remaining = 100 - dd;
    return {
      drawdownPercent: dd,
      remainingCapitalPercent: remaining,
      requiredGainPercent: (dd / remaining) * 100,
    };
  });
}

// ---------------------------------------------------------------------------
// 7. PIVOT POINTS & FIBONACCI CALCULATOR
// ---------------------------------------------------------------------------
export interface PivotInput {
  high: number;
  low: number;
  close: number;
  open?: number;
}

export interface PivotMethodLevels {
  method: 'Classic' | 'Woodie' | 'Camarilla' | 'DeMark';
  formulaSummary: string;
  pp: number;
  r1: number;
  r2?: number;
  r3?: number;
  r4?: number;
  s1: number;
  s2?: number;
  s3?: number;
  s4?: number;
}

export interface PivotResult {
  valid: boolean;
  error?: string;
  high: number;
  low: number;
  close: number;
  open: number;
  methods: PivotMethodLevels[];
}

export function calculatePivotPoints(input: PivotInput): PivotResult {
  const { high, low, close } = input;
  const open = input.open !== undefined && Number.isFinite(input.open) ? input.open : close;

  const fail = (error: string): PivotResult => ({
    valid: false,
    error,
    high,
    low,
    close,
    open,
    methods: [],
  });

  if (
    !Number.isFinite(high) ||
    !Number.isFinite(low) ||
    !Number.isFinite(close) ||
    high <= 0 ||
    low <= 0 ||
    close <= 0
  ) {
    return fail('High, Low, and Close prices must be greater than zero.');
  }
  if (high < low) {
    return fail('High price must be greater than or equal to Low price.');
  }
  if (close > high || close < low) {
    return fail('Close price must fall within the session range (Low ≤ Close ≤ High).');
  }
  if (input.open !== undefined && (open > high || open < low || open <= 0)) {
    return fail('Open price must fall within the session range (Low ≤ Open ≤ High).');
  }

  const range = high - low;

  // Classic (Floor)
  const classicPP = (high + low + close) / 3;
  const classic: PivotMethodLevels = {
    method: 'Classic',
    formulaSummary: 'PP = (H + L + C) / 3; R1 = 2·PP − L; S1 = 2·PP − H; R2/S2 = PP ± (H − L)',
    pp: classicPP,
    r1: 2 * classicPP - low,
    r2: classicPP + range,
    r3: high + 2 * (classicPP - low),
    s1: 2 * classicPP - high,
    s2: classicPP - range,
    s3: low - 2 * (high - classicPP),
  };

  // Woodie (gives double weight to Close)
  const woodiePP = (high + low + 2 * close) / 4;
  const woodie: PivotMethodLevels = {
    method: 'Woodie',
    formulaSummary: 'PP = (H + L + 2·C) / 4; R1 = 2·PP − L; S1 = 2·PP − H',
    pp: woodiePP,
    r1: 2 * woodiePP - low,
    r2: woodiePP + range,
    r3: high + 2 * (woodiePP - low),
    s1: 2 * woodiePP - high,
    s2: woodiePP - range,
    s3: low - 2 * (high - woodiePP),
  };

  // Camarilla
  const camPP = (high + low + close) / 3;
  const camarilla: PivotMethodLevels = {
    method: 'Camarilla',
    formulaSummary: 'R1–R4 / S1–S4 = C ± (H − L) × 1.1 ÷ {12, 6, 4, 2}',
    pp: camPP,
    r1: close + (range * 1.1) / 12,
    r2: close + (range * 1.1) / 6,
    r3: close + (range * 1.1) / 4,
    r4: close + (range * 1.1) / 2,
    s1: close - (range * 1.1) / 12,
    s2: close - (range * 1.1) / 6,
    s3: close - (range * 1.1) / 4,
    s4: close - (range * 1.1) / 2,
  };

  // DeMark
  let x: number;
  if (close < open) {
    x = high + 2 * low + close;
  } else if (close > open) {
    x = 2 * high + low + close;
  } else {
    x = high + low + 2 * close;
  }
  const demark: PivotMethodLevels = {
    method: 'DeMark',
    formulaSummary:
      'X depends on Close vs Open; PP = X / 4; Projected High R1 = X / 2 − L; Projected Low S1 = X / 2 − H',
    pp: x / 4,
    r1: x / 2 - low,
    s1: x / 2 - high,
  };

  return {
    valid: true,
    high,
    low,
    close,
    open,
    methods: [classic, woodie, camarilla, demark],
  };
}

export interface FibonacciLevel {
  ratioPercent: string;
  ratio: number;
  price: number;
}

export interface FibonacciResult {
  valid: boolean;
  error?: string;
  direction: 'uptrend' | 'downtrend';
  swingHigh: number;
  swingLow: number;
  range: number;
  extensionNote: string;
  retracements: FibonacciLevel[];
  extensions: FibonacciLevel[];
}

export function calculateFibonacci(
  direction: 'uptrend' | 'downtrend',
  swingHigh: number,
  swingLow: number
): FibonacciResult {
  const extensionNote =
    'Extensions shown use the standard two-point swing range convention (0%–100% anchored at Swing Low and Swing High). Three-point ABCD projections depend on an additional retracement point C.';

  if (
    !Number.isFinite(swingHigh) ||
    !Number.isFinite(swingLow) ||
    swingHigh <= 0 ||
    swingLow <= 0
  ) {
    return {
      valid: false,
      error: 'Swing High and Swing Low must be positive numbers.',
      direction,
      swingHigh,
      swingLow,
      range: 0,
      extensionNote,
      retracements: [],
      extensions: [],
    };
  }
  if (swingHigh <= swingLow) {
    return {
      valid: false,
      error: 'Swing High must be strictly greater than Swing Low.',
      direction,
      swingHigh,
      swingLow,
      range: 0,
      extensionNote,
      retracements: [],
      extensions: [],
    };
  }

  const range = swingHigh - swingLow;
  const retracementRatios = [0.236, 0.382, 0.5, 0.618, 0.786];
  const extensionRatios = [1.272, 1.618, 2.0, 2.618];

  const retracements: FibonacciLevel[] = retracementRatios.map((r) => ({
    ratioPercent: `${(r * 100).toFixed(1)}%`,
    ratio: r,
    price: direction === 'uptrend' ? swingHigh - range * r : swingLow + range * r,
  }));

  const extensions: FibonacciLevel[] = extensionRatios.map((r) => ({
    ratioPercent: `${(r * 100).toFixed(1)}%`,
    ratio: r,
    price: direction === 'uptrend' ? swingLow + range * r : swingHigh - range * r,
  }));

  return {
    valid: true,
    direction,
    swingHigh,
    swingLow,
    range,
    extensionNote,
    retracements,
    extensions,
  };
}

// ---------------------------------------------------------------------------
// 8. GLOBAL MARKET SESSIONS & TRADING HOURS
// ---------------------------------------------------------------------------
export interface MarketSessionInfo {
  id: 'sydney' | 'tokyo' | 'london' | 'new_york';
  name: string;
  financialCentre: string;
  timeZone: string;
  openLocalHour: number;
  closeLocalHour: number;
  openUtcHour: number;
  closeUtcHour: number;
  openDisplayTime: string;
  closeDisplayTime: string;
  openDisplayHour: number;
  closeDisplayHour: number;
  localTimeFormatted: string;
  localWeekday: string;
  localDateFormatted: string;
  localDateTimeFormatted: string;
  isOpen: boolean;
  countdownLabel: string;
  minutesUntilTransition: number;
  primaryPairs: string[];
}

export interface SessionOverlapWindow {
  id: 'sydney_tokyo' | 'tokyo_london' | 'london_new_york';
  label: string;
  description: string;
  startUtcHour: number;
  endUtcHour: number;
  startDisplayTime: string;
  endDisplayTime: string;
  durationHours: number;
  isActive: boolean;
}

export interface MarketSessionsSnapshot {
  timestampIso: string;
  utcDateFormatted: string;
  utcTimeFormatted: string;
  displayTimeZone: string;
  displayDateFormatted: string;
  displayTimeFormatted: string;
  displayNowHour: number;
  isWeekend: boolean;
  weeklyMarketCountdown: string;
  minutesUntilGlobalTransition: number;
  nextGlobalTransitionUtcIso: string;
  nextGlobalTransitionDisplayFormatted: string;
  globalBoundaryNote: string;
  sessions: MarketSessionInfo[];
  overlapWindows: SessionOverlapWindow[];
  activeOverlaps: string[];
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function getLocalClockParts(date: Date, timeZone: string): {
  year: number;
  month: number;
  day: number;
  weekday: string;
  weekdayIndex: number;
  hour: number;
  minute: number;
  formatted: string;
  dateFormatted: string;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '0';
    const year = Number(get('year'));
    const month = Number(get('month'));
    const day = Number(get('day'));
    const rawWeekday = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
    const weekday = rawWeekday.slice(0, 3);
    const weekdayIndex = Math.max(0, SHORT_WEEKDAYS.indexOf(weekday as (typeof SHORT_WEEKDAYS)[number]));
    const hour = Number(get('hour')) % 24;
    const minute = Number(get('minute'));
    const monthLabel = SHORT_MONTHS[Math.max(0, Math.min(11, month - 1))];
    return {
      year,
      month,
      day,
      weekday,
      weekdayIndex,
      hour,
      minute,
      formatted: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      dateFormatted: `${weekday}, ${String(day).padStart(2, '0')} ${monthLabel} ${year}`,
    };
  } catch {
    const h = date.getUTCHours();
    const m = date.getUTCMinutes();
    const weekdayIndex = date.getUTCDay();
    const weekday = SHORT_WEEKDAYS[weekdayIndex];
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDate();
    const monthLabel = SHORT_MONTHS[month - 1];
    return {
      year,
      month,
      day,
      weekday,
      weekdayIndex,
      hour: h,
      minute: m,
      formatted: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
      dateFormatted: `${weekday}, ${String(day).padStart(2, '0')} ${monthLabel} ${year}`,
    };
  }
}

/**
 * Computes exact timezone offset in minutes relative to UTC for a given instant (handles half-hour offsets like +05:30).
 */
function getTimeZoneOffsetMinutes(date: Date, timeZone: string): number {
  const local = getLocalClockParts(date, timeZone);
  const asUtcMs = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, 0);
  const actualUtcMs = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    0
  );
  return Math.round((asUtcMs - actualUtcMs) / 60_000);
}

function addCalendarDays(
  year: number,
  month: number,
  day: number,
  deltaDays: number
): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

/**
 * Converts a local wall-clock timestamp in an IANA timezone to the exact UTC Date,
 * accounting dynamically for Daylight Saving Time transitions (including spring-forward and fall-back weekends).
 */
function zonedWallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const wallAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guess = new Date(wallAsUtcMs);
  for (let i = 0; i < 2; i++) {
    const offsetMins = getTimeZoneOffsetMinutes(guess, timeZone);
    guess = new Date(wallAsUtcMs - offsetMins * 60_000);
  }
  return guess;
}

/**
 * Evaluates whether a given UTC instant falls within the conventional retail spot FX
 * weekend recess: Friday 17:00 America/New_York to Sunday 17:00 America/New_York.
 */
function isInstantInGlobalFxWeekend(date: Date): boolean {
  const ny = getLocalClockParts(date, 'America/New_York');
  return (
    ny.weekdayIndex === 6 ||
    (ny.weekdayIndex === 5 && ny.hour >= 17) ||
    (ny.weekdayIndex === 0 && ny.hour < 17)
  );
}

function getNextGlobalFxOpenUtc(fromDate: Date): Date {
  const ny = getLocalClockParts(fromDate, 'America/New_York');
  const daysToSunday = ny.weekdayIndex === 0 && ny.hour < 17 ? 0 : (7 - ny.weekdayIndex) % 7 || 7;
  const target = addCalendarDays(ny.year, ny.month, ny.day, daysToSunday);
  return zonedWallClockToUtc(target.year, target.month, target.day, 17, 0, 'America/New_York');
}

function getNextGlobalFxCloseUtc(fromDate: Date): Date {
  const ny = getLocalClockParts(fromDate, 'America/New_York');
  const daysToFriday = ny.weekdayIndex === 5 && ny.hour < 17 ? 0 : (5 - ny.weekdayIndex + 7) % 7 || 7;
  const target = addCalendarDays(ny.year, ny.month, ny.day, daysToFriday);
  return zonedWallClockToUtc(target.year, target.month, target.day, 17, 0, 'America/New_York');
}

function formatDecimalHour(decimalHour: number): string {
  const norm = ((decimalHour % 24) + 24) % 24;
  const totalMins = Math.round(norm * 60) % 1440;
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatCountdown(totalMinutes: number): string {
  const clamped = Math.max(0, Math.round(totalMinutes));
  const days = Math.floor(clamped / 1440);
  const hours = Math.floor((clamped % 1440) / 60);
  const mins = clamped % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function getHourSegments(openHour: number, closeHour: number): Array<[number, number]> {
  const o = ((openHour % 24) + 24) % 24;
  const c = ((closeHour % 24) + 24) % 24;
  if (o < c) return [[o, c]];
  return [
    [o, 24],
    [0, c],
  ];
}

function computeCircularOverlap(
  aOpen: number,
  aClose: number,
  bOpen: number,
  bClose: number
): { startUtcHour: number; endUtcHour: number; durationHours: number } | null {
  const segsA = getHourSegments(aOpen, aClose);
  const segsB = getHourSegments(bOpen, bClose);
  const overlaps: Array<[number, number]> = [];
  for (const [a1, a2] of segsA) {
    for (const [b1, b2] of segsB) {
      const start = Math.max(a1, b1);
      const end = Math.min(a2, b2);
      if (end > start + 1e-6) {
        overlaps.push([start, end]);
      }
    }
  }
  if (overlaps.length === 0) return null;
  const durationHours = overlaps.reduce((acc, [s, e]) => acc + (e - s), 0);
  // If wraps midnight ([x, 24] and [0, y]), report start = x, end = y
  if (overlaps.length === 2 && Math.abs(overlaps[0][1] - 24) < 1e-6 && Math.abs(overlaps[1][0]) < 1e-6) {
    return {
      startUtcHour: overlaps[0][0],
      endUtcHour: overlaps[1][1],
      durationHours: Number(durationHours.toFixed(2)),
    };
  }
  return {
    startUtcHour: overlaps[0][0],
    endUtcHour: overlaps[0][1],
    durationHours: Number(durationHours.toFixed(2)),
  };
}

export function getMarketSessionsStatus(
  now: Date = new Date(),
  displayTimeZone: string = 'UTC'
): MarketSessionsSnapshot {
  const utcClock = getLocalClockParts(now, 'UTC');
  const displayOffsetHours = getTimeZoneOffsetMinutes(now, displayTimeZone) / 60;
  const displayClock = getLocalClockParts(now, displayTimeZone);
  const displayNowHour = displayClock.hour + displayClock.minute / 60;
  const tzShortLabel =
    displayTimeZone === 'UTC'
      ? 'UTC'
      : displayTimeZone.split('/').pop()?.replace(/_/g, ' ') || displayTimeZone;

  // Conventional retail spot FX trading week: Sunday 17:00 to Friday 17:00 New York time (dynamically DST-aware)
  const isWeekend = isInstantInGlobalFxWeekend(now);
  const nextGlobalTransitionUtc = isWeekend
    ? getNextGlobalFxOpenUtc(now)
    : getNextGlobalFxCloseUtc(now);
  const minutesUntilGlobalTransition = Math.max(
    0,
    Math.round((nextGlobalTransitionUtc.getTime() - now.getTime()) / 60_000)
  );
  const weeklyMarketCountdown = isWeekend
    ? `FX market reopens in ${formatCountdown(minutesUntilGlobalTransition)}`
    : `Weekend close in ${formatCountdown(minutesUntilGlobalTransition)}`;

  const nextTransitionDisplayClock = getLocalClockParts(nextGlobalTransitionUtc, displayTimeZone);
  const nextGlobalTransitionDisplayFormatted = `${nextTransitionDisplayClock.dateFormatted} · ${nextTransitionDisplayClock.formatted} (${tzShortLabel})`;
  const nextTransitionUtcClock = getLocalClockParts(nextGlobalTransitionUtc, 'UTC');
  const globalBoundaryNote = `Conventional retail spot FX week runs approximately Sunday 17:00 to Friday 17:00 New York time (next ${
    isWeekend ? 'reopening' : 'weekend close'
  }: ${nextTransitionUtcClock.dateFormatted} ${nextTransitionUtcClock.formatted} UTC / ${nextGlobalTransitionDisplayFormatted}). Actual broker and instrument trading hours may vary.`;

  const defs: Array<{
    id: MarketSessionInfo['id'];
    name: string;
    financialCentre: string;
    timeZone: string;
    openLocalHour: number;
    closeLocalHour: number;
    primaryPairs: string[];
  }> = [
    {
      id: 'sydney',
      name: 'Sydney Session',
      financialCentre: 'Sydney (ASX / Pacific)',
      timeZone: 'Australia/Sydney',
      openLocalHour: 8,
      closeLocalHour: 17,
      primaryPairs: ['AUD/USD', 'NZD/USD', 'AUD/JPY'],
    },
    {
      id: 'tokyo',
      name: 'Tokyo Session',
      financialCentre: 'Tokyo & Singapore (Asia)',
      timeZone: 'Asia/Tokyo',
      openLocalHour: 9,
      closeLocalHour: 18,
      primaryPairs: ['USD/JPY', 'EUR/JPY', 'AUD/JPY'],
    },
    {
      id: 'london',
      name: 'London Session',
      financialCentre: 'London & Frankfurt (Europe)',
      timeZone: 'Europe/London',
      openLocalHour: 8,
      closeLocalHour: 17,
      primaryPairs: ['EUR/USD', 'GBP/USD', 'EUR/GBP', 'XAU/USD'],
    },
    {
      id: 'new_york',
      name: 'New York Session',
      financialCentre: 'New York & Chicago (North America)',
      timeZone: 'America/New_York',
      openLocalHour: 8,
      closeLocalHour: 17,
      primaryPairs: ['EUR/USD', 'USD/CAD', 'US500', 'XAU/USD'],
    },
  ];

  const sessions: MarketSessionInfo[] = defs.map((def) => {
    const local = getLocalClockParts(now, def.timeZone);
    const localDecimal = local.hour + local.minute / 60;
    const isLocalWeekday = local.weekday !== 'Sat' && local.weekday !== 'Sun';
    const isOpen =
      !isWeekend &&
      isLocalWeekday &&
      localDecimal >= def.openLocalHour &&
      localDecimal < def.closeLocalHour;

    const tzOffsetHours = getTimeZoneOffsetMinutes(now, def.timeZone) / 60;
    const openUtcHour = ((def.openLocalHour - tzOffsetHours) % 24 + 24) % 24;
    const closeUtcHour = ((def.closeLocalHour - tzOffsetHours) % 24 + 24) % 24;
    const openDisplayHour = ((openUtcHour + displayOffsetHours) % 24 + 24) % 24;
    const closeDisplayHour = ((closeUtcHour + displayOffsetHours) % 24 + 24) % 24;

    let minutesUntilTransition = 0;
    let countdownLabel = '';
    if (isOpen) {
      const localCloseUtc = zonedWallClockToUtc(
        local.year,
        local.month,
        local.day,
        def.closeLocalHour,
        0,
        def.timeZone
      );
      const effectiveCloseMs = Math.min(localCloseUtc.getTime(), nextGlobalTransitionUtc.getTime());
      minutesUntilTransition = Math.max(0, Math.round((effectiveCloseMs - now.getTime()) / 60_000));
      countdownLabel = `Closes in ${formatCountdown(minutesUntilTransition)}`;
    } else {
      let nextOpenMs: number | null = null;
      for (let delta = 0; delta <= 7; delta++) {
        const cal = addCalendarDays(local.year, local.month, local.day, delta);
        const candOpenUtc = zonedWallClockToUtc(
          cal.year,
          cal.month,
          cal.day,
          def.openLocalHour,
          0,
          def.timeZone
        );
        const candLocal = getLocalClockParts(candOpenUtc, def.timeZone);
        if (candLocal.weekday === 'Sat' || candLocal.weekday === 'Sun') continue;

        let effectiveOpenUtc = candOpenUtc;
        if (isInstantInGlobalFxWeekend(candOpenUtc)) {
          // If the regional session's local open falls before Sunday 17:00 NY (e.g. Sydney Mon 08:00 AEDT in EST),
          // active spot FX trading begins when the global market opens at Sunday 17:00 NY.
          const globalReopenAfter = getNextGlobalFxOpenUtc(candOpenUtc);
          const candCloseUtc = zonedWallClockToUtc(
            cal.year,
            cal.month,
            cal.day,
            def.closeLocalHour,
            0,
            def.timeZone
          );
          if (globalReopenAfter.getTime() < candCloseUtc.getTime()) {
            effectiveOpenUtc = globalReopenAfter;
          } else {
            continue;
          }
        }

        if (effectiveOpenUtc.getTime() > now.getTime()) {
          nextOpenMs = effectiveOpenUtc.getTime();
          break;
        }
      }
      minutesUntilTransition =
        nextOpenMs !== null ? Math.max(0, Math.round((nextOpenMs - now.getTime()) / 60_000)) : 0;
      countdownLabel = `Opens in ${formatCountdown(minutesUntilTransition)}`;
    }

    return {
      ...def,
      openUtcHour,
      closeUtcHour,
      openDisplayHour,
      closeDisplayHour,
      openDisplayTime: formatDecimalHour(openDisplayHour),
      closeDisplayTime: formatDecimalHour(closeDisplayHour),
      localTimeFormatted: local.formatted,
      localWeekday: local.weekday,
      localDateFormatted: local.dateFormatted,
      localDateTimeFormatted: `${local.dateFormatted} · ${local.formatted}`,
      isOpen,
      countdownLabel,
      minutesUntilTransition,
    };
  });

  const byId = Object.fromEntries(sessions.map((s) => [s.id, s])) as Record<
    MarketSessionInfo['id'],
    MarketSessionInfo
  >;

  const overlapSpecs: Array<{
    id: SessionOverlapWindow['id'];
    a: MarketSessionInfo['id'];
    b: MarketSessionInfo['id'];
    label: string;
    description: string;
  }> = [
    {
      id: 'sydney_tokyo',
      a: 'sydney',
      b: 'tokyo',
      label: 'Sydney – Tokyo Overlap',
      description: 'Asia-Pacific liquidity window (AUD, NZD, JPY pairs)',
    },
    {
      id: 'tokyo_london',
      a: 'tokyo',
      b: 'london',
      label: 'Tokyo – London Overlap',
      description: 'Asia-to-Europe handoff (EUR/JPY, GBP/JPY, Gold)',
    },
    {
      id: 'london_new_york',
      a: 'london',
      b: 'new_york',
      label: 'London – New York Overlap',
      description: 'Peak global FX, Gold & equity index liquidity window',
    },
  ];

  const overlapWindows: SessionOverlapWindow[] = [];
  for (const spec of overlapSpecs) {
    const sA = byId[spec.a];
    const sB = byId[spec.b];
    const overlap = computeCircularOverlap(
      sA.openUtcHour,
      sA.closeUtcHour,
      sB.openUtcHour,
      sB.closeUtcHour
    );
    if (overlap) {
      const startDisp = ((overlap.startUtcHour + displayOffsetHours) % 24 + 24) % 24;
      const endDisp = ((overlap.endUtcHour + displayOffsetHours) % 24 + 24) % 24;
      overlapWindows.push({
        id: spec.id,
        label: spec.label,
        description: spec.description,
        startUtcHour: overlap.startUtcHour,
        endUtcHour: overlap.endUtcHour,
        startDisplayTime: formatDecimalHour(startDisp),
        endDisplayTime: formatDecimalHour(endDisp),
        durationHours: overlap.durationHours,
        isActive: !isWeekend && sA.isOpen && sB.isOpen,
      });
    }
  }

  const activeOverlaps = overlapWindows
    .filter((w) => w.isActive)
    .map((w) => `${w.label} (${w.description})`);

  return {
    timestampIso: now.toISOString(),
    utcDateFormatted: utcClock.dateFormatted,
    utcTimeFormatted: `${utcClock.formatted} UTC`,
    displayTimeZone,
    displayDateFormatted: displayClock.dateFormatted,
    displayTimeFormatted: `${displayClock.formatted} (${tzShortLabel})`,
    displayNowHour,
    isWeekend,
    weeklyMarketCountdown,
    minutesUntilGlobalTransition,
    nextGlobalTransitionUtcIso: nextGlobalTransitionUtc.toISOString(),
    nextGlobalTransitionDisplayFormatted,
    globalBoundaryNote,
    sessions,
    overlapWindows,
    activeOverlaps,
  };
}

// ---------------------------------------------------------------------------
// 9. CURRENCY CONVERTER & CONVERSION MARKUP ESTIMATOR
// ---------------------------------------------------------------------------
export interface CurrencyConvertInput {
  amount: number;
  fromCurrency: string;
  toCurrency: string;
  customRate?: number | null;
  markupPercent: number;
  usdRates?: Record<string, number>;
  /** Phase 3B fixed fees, timing, round-trip & strict rate availability */
  fixedFee?: number;
  feeCurrency?: 'from' | 'to';
  feeTiming?: 'before_conversion' | 'after_conversion';
  includeRoundTrip?: boolean;
  strictRateAvailability?: boolean;
}

export interface MarkupComparisonScenario {
  markupPercent: number;
  receivedAmount: number;
  totalCostInTarget: number;
  isUserSelected: boolean;
}

export interface RoundTripEstimate {
  returnedAmountInSource: number;
  totalRoundTripLossInSource: number;
  roundTripCostPercent: number;
}

export interface CurrencyConvertResult {
  valid: boolean;
  missingRate?: boolean;
  error?: string;
  amount: number;
  fromCurrency: string;
  toCurrency: string;
  referenceRate: number;
  inverseRate: number;
  convertedAtReference: number;
  effectiveRateWithMarkup: number;
  effectiveAllInRate: number;
  convertedWithMarkup: number;
  markupCostInTarget: number;
  fixedFeeInTarget: number;
  totalConversionCostInTarget: number;
  effectiveCostPercent: number;
  finalAmountReceived: number;
  roundTrip: RoundTripEstimate | null;
  markupComparisonScenarios: MarkupComparisonScenario[];
}

function computeSingleLegConversion(
  amount: number,
  referenceRate: number,
  markupPercent: number,
  fixedFee: number,
  feeCurrency: 'from' | 'to',
  feeTiming: 'before_conversion' | 'after_conversion'
): {
  convertedAtReference: number;
  effectiveRateWithMarkup: number;
  convertedWithMarkup: number;
  markupCostInTarget: number;
  fixedFeeInTarget: number;
  finalAmountReceived: number;
  totalConversionCostInTarget: number;
} {
  const convertedAtReference = amount * referenceRate;
  const effectiveRateWithMarkup = referenceRate * (1 - markupPercent / 100);
  const convertedWithMarkup = amount * effectiveRateWithMarkup;
  const markupCostInTarget = convertedAtReference - convertedWithMarkup;

  let fixedFeeInTarget = 0;
  let finalAmountReceived = convertedWithMarkup;

  if (fixedFee > 0) {
    if (feeCurrency === 'from') {
      if (feeTiming === 'before_conversion') {
        const netSource = Math.max(0, amount - fixedFee);
        finalAmountReceived = netSource * effectiveRateWithMarkup;
        fixedFeeInTarget = Math.min(amount, fixedFee) * effectiveRateWithMarkup;
      } else {
        fixedFeeInTarget = fixedFee * referenceRate;
        finalAmountReceived = Math.max(0, convertedWithMarkup - fixedFeeInTarget);
      }
    } else {
      fixedFeeInTarget = fixedFee;
      finalAmountReceived = Math.max(0, convertedWithMarkup - fixedFee);
    }
  }

  const totalConversionCostInTarget = convertedAtReference - finalAmountReceived;

  return {
    convertedAtReference,
    effectiveRateWithMarkup,
    convertedWithMarkup,
    markupCostInTarget,
    fixedFeeInTarget,
    finalAmountReceived,
    totalConversionCostInTarget,
  };
}

export function convertCurrency(input: CurrencyConvertInput): CurrencyConvertResult {
  const from = input.fromCurrency.toUpperCase();
  const to = input.toCurrency.toUpperCase();
  const feeCurrency = input.feeCurrency || 'from';
  const feeTiming = input.feeTiming || 'before_conversion';

  const fail = (error: string, missingRate = false): CurrencyConvertResult => ({
    valid: false,
    missingRate,
    error,
    amount: 0,
    fromCurrency: from,
    toCurrency: to,
    referenceRate: 0,
    inverseRate: 0,
    convertedAtReference: 0,
    effectiveRateWithMarkup: 0,
    effectiveAllInRate: 0,
    convertedWithMarkup: 0,
    markupCostInTarget: 0,
    fixedFeeInTarget: 0,
    totalConversionCostInTarget: 0,
    effectiveCostPercent: 0,
    finalAmountReceived: 0,
    roundTrip: null,
    markupComparisonScenarios: [],
  });

  if (!Number.isFinite(input.amount) || input.amount < 0) {
    return fail('Conversion amount must be zero or greater.');
  }

  const safeFixedFee = Math.max(0, Number.isFinite(input.fixedFee) ? input.fixedFee || 0 : 0);
  const safeMarkup = Math.min(
    25,
    Math.max(0, Number.isFinite(input.markupPercent) ? input.markupPercent : 0)
  );

  const hasCustomRate =
    input.customRate !== undefined &&
    input.customRate !== null &&
    Number.isFinite(input.customRate) &&
    input.customRate > 0;

  let referenceRate: number;
  if (hasCustomRate) {
    referenceRate = input.customRate as number;
  } else if (input.strictRateAvailability && input.usdRates) {
    const strictRate = tryGetCrossRate(from, to, input.usdRates);
    if (strictRate === null) {
      return fail(
        `No published reference exchange rate is currently available for ${from}/${to}. Enter a custom exchange rate manually.`,
        true
      );
    }
    referenceRate = strictRate;
  } else {
    referenceRate = getCrossRate(from, to, input.usdRates || BASELINE_USD_RATES);
  }

  const inverseRate = referenceRate > 0 ? 1 / referenceRate : 0;

  const leg1 = computeSingleLegConversion(
    input.amount,
    referenceRate,
    safeMarkup,
    safeFixedFee,
    feeCurrency,
    feeTiming
  );

  const effectiveAllInRate = input.amount > 0 ? leg1.finalAmountReceived / input.amount : 0;
  const effectiveCostPercent =
    leg1.convertedAtReference > 0
      ? (leg1.totalConversionCostInTarget / leg1.convertedAtReference) * 100
      : 0;

  let roundTrip: RoundTripEstimate | null = null;
  if (input.includeRoundTrip) {
    // Convert finalAmountReceived (in target currency) back to source currency at inverseRate with same markup & fixed fee
    const leg2FeeCurrency: 'from' | 'to' = feeCurrency === 'from' ? 'to' : 'from';
    const leg2 = computeSingleLegConversion(
      leg1.finalAmountReceived,
      inverseRate,
      safeMarkup,
      safeFixedFee,
      leg2FeeCurrency,
      feeTiming
    );
    const returnedAmountInSource = leg2.finalAmountReceived;
    const totalRoundTripLossInSource = Math.max(0, input.amount - returnedAmountInSource);
    const roundTripCostPercent =
      input.amount > 0 ? (totalRoundTripLossInSource / input.amount) * 100 : 0;
    roundTrip = {
      returnedAmountInSource,
      totalRoundTripLossInSource,
      roundTripCostPercent,
    };
  }

  const presetMarkups = [0.25, 0.5, 0.75, 1.0, 2.0, 3.0, 4.0];
  const uniqueMarkups = Array.from(
    new Set([...presetMarkups, Number(safeMarkup.toFixed(2))])
  ).sort((a, b) => a - b);

  const markupComparisonScenarios: MarkupComparisonScenario[] = uniqueMarkups.map((m) => {
    const res = computeSingleLegConversion(
      input.amount,
      referenceRate,
      m,
      safeFixedFee,
      feeCurrency,
      feeTiming
    );
    return {
      markupPercent: m,
      receivedAmount: res.finalAmountReceived,
      totalCostInTarget: res.totalConversionCostInTarget,
      isUserSelected: Math.abs(m - safeMarkup) < 0.005,
    };
  });

  return {
    valid: true,
    amount: input.amount,
    fromCurrency: from,
    toCurrency: to,
    referenceRate,
    inverseRate,
    convertedAtReference: leg1.convertedAtReference,
    effectiveRateWithMarkup: leg1.effectiveRateWithMarkup,
    effectiveAllInRate,
    convertedWithMarkup: leg1.convertedWithMarkup,
    markupCostInTarget: leg1.markupCostInTarget,
    fixedFeeInTarget: leg1.fixedFeeInTarget,
    totalConversionCostInTarget: leg1.totalConversionCostInTarget,
    effectiveCostPercent,
    finalAmountReceived: leg1.finalAmountReceived,
    roundTrip,
    markupComparisonScenarios,
  };
}
