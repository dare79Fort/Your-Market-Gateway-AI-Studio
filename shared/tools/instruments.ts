export type InstrumentCategory = 'major_fx' | 'minor_fx' | 'metals' | 'indices' | 'commodities';

export interface InstrumentSpec {
  symbol: string;
  displayName: string;
  category: InstrumentCategory;
  baseCurrency: string;
  quoteCurrency: string;
  /** Standard broker contract size in base units for 1.00 lot */
  contractSize: number;
  /** Human-readable unit name for contract size (e.g., "base currency units", "troy oz", "barrels", "index contracts") */
  contractUnitLabel: string;
  /** Price movement unit label (pip for FX, point/pip for metals/oil, point for indices) */
  priceUnitLabel: 'pip' | 'point' | 'tick';
  /** Plural form of priceUnitLabel */
  priceUnitPlural: 'pips' | 'points' | 'ticks';
  /** Value of 1 pip/point in quote price terms */
  pipSize: number;
  /** Minimum tick/point increment (1/10th pip for 5-digit FX, 0.01 for gold/oil, 0.1 or 1.0 for indices) */
  tickSize: number;
  /** Price display decimal places */
  priceDecimals: number;
  /** Default illustrative market price when live FX conversion is not applicable */
  defaultPrice: number;
  /** Standard triple-swap rollover weekday (Wednesday for FX/Metals, Friday for Indices/Commodities) */
  tripleSwapDay: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
  /** Typical illustrative spread in price units for educational pre-fills (clearly labelled illustrative) */
  illustrativeSpreadPips: number;
  /** Standard broker minimum lot size */
  defaultMinLot: number;
  /** Standard broker lot increment step */
  defaultLotStep: number;
  /** Standard broker maximum single-ticket lot size */
  defaultMaxLot: number;
}

export interface CurrencyDefinition {
  code: string;
  symbol: string;
  name: string;
  region: 'Major / G10' | 'Africa & Middle East' | 'Asia-Pacific' | 'Europe & Americas';
  displayDecimals: number;
}

export const SUPPORTED_CURRENCIES: CurrencyDefinition[] = [
  // Major / G10
  { code: 'USD', symbol: '$', name: 'US Dollar', region: 'Major / G10', displayDecimals: 2 },
  { code: 'EUR', symbol: '€', name: 'Euro', region: 'Major / G10', displayDecimals: 2 },
  { code: 'GBP', symbol: '£', name: 'British Pound', region: 'Major / G10', displayDecimals: 2 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', region: 'Major / G10', displayDecimals: 0 },
  { code: 'CHF', symbol: 'CHF ', name: 'Swiss Franc', region: 'Major / G10', displayDecimals: 2 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', region: 'Major / G10', displayDecimals: 2 },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', region: 'Major / G10', displayDecimals: 2 },
  { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar', region: 'Major / G10', displayDecimals: 2 },
  // Africa & Middle East
  { code: 'NGN', symbol: '₦', name: 'Nigerian Naira', region: 'Africa & Middle East', displayDecimals: 2 },
  { code: 'ZAR', symbol: 'R', name: 'South African Rand', region: 'Africa & Middle East', displayDecimals: 2 },
  { code: 'KES', symbol: 'KSh ', name: 'Kenyan Shilling', region: 'Africa & Middle East', displayDecimals: 2 },
  { code: 'GHS', symbol: 'GH₵', name: 'Ghanaian Cedi', region: 'Africa & Middle East', displayDecimals: 2 },
  { code: 'AED', symbol: 'AED ', name: 'UAE Dirham', region: 'Africa & Middle East', displayDecimals: 2 },
  { code: 'SAR', symbol: 'SAR ', name: 'Saudi Riyal', region: 'Africa & Middle East', displayDecimals: 2 },
  // Asia-Pacific
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', region: 'Asia-Pacific', displayDecimals: 2 },
  { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar', region: 'Asia-Pacific', displayDecimals: 2 },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', region: 'Asia-Pacific', displayDecimals: 2 },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', region: 'Asia-Pacific', displayDecimals: 2 },
  { code: 'CNY', symbol: 'CN¥', name: 'Chinese Yuan', region: 'Asia-Pacific', displayDecimals: 2 },
  // Europe & Americas
  { code: 'PLN', symbol: 'zł', name: 'Polish Zloty', region: 'Europe & Americas', displayDecimals: 2 },
  { code: 'SEK', symbol: 'kr ', name: 'Swedish Krona', region: 'Europe & Americas', displayDecimals: 2 },
  { code: 'NOK', symbol: 'kr ', name: 'Norwegian Krone', region: 'Europe & Americas', displayDecimals: 2 },
  { code: 'TRY', symbol: '₺', name: 'Turkish Lira', region: 'Europe & Americas', displayDecimals: 2 },
  { code: 'BRL', symbol: 'R$', name: 'Brazilian Real', region: 'Europe & Americas', displayDecimals: 2 },
  { code: 'MXN', symbol: 'MX$', name: 'Mexican Peso', region: 'Europe & Americas', displayDecimals: 2 },
];

export type SupportedCurrencyCode = string;

/**
 * Illustrative offline fallback baseline rates (1 USD = X quote currency).
 * Clearly labelled as illustrative fallback whenever live published reference feeds are unreachable.
 * Never presented as live or current verified market rates.
 */
export const BASELINE_USD_RATES: Record<string, number> = {
  USD: 1.0,
  EUR: 0.922,
  GBP: 0.788,
  JPY: 152.4,
  CHF: 0.884,
  AUD: 1.535,
  CAD: 1.388,
  NZD: 1.668,
  SGD: 1.336,
  HKD: 7.78,
  ZAR: 18.15,
  NGN: 1580.0,
  KES: 129.0,
  GHS: 15.4,
  AED: 3.6725,
  SAR: 3.75,
  INR: 84.5,
  MYR: 4.42,
  CNY: 7.24,
  PLN: 4.04,
  SEK: 10.85,
  NOK: 11.05,
  TRY: 34.8,
  BRL: 5.85,
  MXN: 20.15,
};

export const INSTRUMENTS: InstrumentSpec[] = [
  // Major FX
  {
    symbol: 'EUR/USD',
    displayName: 'EUR/USD — Euro / US Dollar',
    category: 'major_fx',
    baseCurrency: 'EUR',
    quoteCurrency: 'USD',
    contractSize: 100_000,
    contractUnitLabel: 'EUR units',
    priceUnitLabel: 'pip',
    priceUnitPlural: 'pips',
    pipSize: 0.0001,
    tickSize: 0.00001,
    priceDecimals: 5,
    defaultPrice: 1.0846,
    tripleSwapDay: 'Wednesday',
    illustrativeSpreadPips: 0.6,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 100,
  },
  {
    symbol: 'GBP/USD',
    displayName: 'GBP/USD — British Pound / US Dollar',
    category: 'major_fx',
    baseCurrency: 'GBP',
    quoteCurrency: 'USD',
    contractSize: 100_000,
    contractUnitLabel: 'GBP units',
    priceUnitLabel: 'pip',
    priceUnitPlural: 'pips',
    pipSize: 0.0001,
    tickSize: 0.00001,
    priceDecimals: 5,
    defaultPrice: 1.269,
    tripleSwapDay: 'Wednesday',
    illustrativeSpreadPips: 0.9,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 100,
  },
  {
    symbol: 'USD/JPY',
    displayName: 'USD/JPY — US Dollar / Japanese Yen',
    category: 'major_fx',
    baseCurrency: 'USD',
    quoteCurrency: 'JPY',
    contractSize: 100_000,
    contractUnitLabel: 'USD units',
    priceUnitLabel: 'pip',
    priceUnitPlural: 'pips',
    pipSize: 0.01,
    tickSize: 0.001,
    priceDecimals: 3,
    defaultPrice: 152.4,
    tripleSwapDay: 'Wednesday',
    illustrativeSpreadPips: 0.8,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 100,
  },
  {
    symbol: 'USD/CHF',
    displayName: 'USD/CHF — US Dollar / Swiss Franc',
    category: 'major_fx',
    baseCurrency: 'USD',
    quoteCurrency: 'CHF',
    contractSize: 100_000,
    contractUnitLabel: 'USD units',
    priceUnitLabel: 'pip',
    priceUnitPlural: 'pips',
    pipSize: 0.0001,
    tickSize: 0.00001,
    priceDecimals: 5,
    defaultPrice: 0.884,
    tripleSwapDay: 'Wednesday',
    illustrativeSpreadPips: 1.1,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 100,
  },
  {
    symbol: 'AUD/USD',
    displayName: 'AUD/USD — Australian Dollar / US Dollar',
    category: 'major_fx',
    baseCurrency: 'AUD',
    quoteCurrency: 'USD',
    contractSize: 100_000,
    contractUnitLabel: 'AUD units',
    priceUnitLabel: 'pip',
    priceUnitPlural: 'pips',
    pipSize: 0.0001,
    tickSize: 0.00001,
    priceDecimals: 5,
    defaultPrice: 0.6515,
    tripleSwapDay: 'Wednesday',
    illustrativeSpreadPips: 0.8,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 100,
  },
  {
    symbol: 'USD/CAD',
    displayName: 'USD/CAD — US Dollar / Canadian Dollar',
    category: 'major_fx',
    baseCurrency: 'USD',
    quoteCurrency: 'CAD',
    contractSize: 100_000,
    contractUnitLabel: 'USD units',
    priceUnitLabel: 'pip',
    priceUnitPlural: 'pips',
    pipSize: 0.0001,
    tickSize: 0.00001,
    priceDecimals: 5,
    defaultPrice: 1.388,
    tripleSwapDay: 'Wednesday',
    illustrativeSpreadPips: 1.1,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 100,
  },
  {
    symbol: 'NZD/USD',
    displayName: 'NZD/USD — New Zealand Dollar / US Dollar',
    category: 'major_fx',
    baseCurrency: 'NZD',
    quoteCurrency: 'USD',
    contractSize: 100_000,
    contractUnitLabel: 'NZD units',
    priceUnitLabel: 'pip',
    priceUnitPlural: 'pips',
    pipSize: 0.0001,
    tickSize: 0.00001,
    priceDecimals: 5,
    defaultPrice: 0.5995,
    tripleSwapDay: 'Wednesday',
    illustrativeSpreadPips: 1.2,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 100,
  },
  // Minor & Cross FX
  {
    symbol: 'EUR/GBP',
    displayName: 'EUR/GBP — Euro / British Pound',
    category: 'minor_fx',
    baseCurrency: 'EUR',
    quoteCurrency: 'GBP',
    contractSize: 100_000,
    contractUnitLabel: 'EUR units',
    priceUnitLabel: 'pip',
    priceUnitPlural: 'pips',
    pipSize: 0.0001,
    tickSize: 0.00001,
    priceDecimals: 5,
    defaultPrice: 0.8547,
    tripleSwapDay: 'Wednesday',
    illustrativeSpreadPips: 1.0,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 100,
  },
  {
    symbol: 'EUR/JPY',
    displayName: 'EUR/JPY — Euro / Japanese Yen',
    category: 'minor_fx',
    baseCurrency: 'EUR',
    quoteCurrency: 'JPY',
    contractSize: 100_000,
    contractUnitLabel: 'EUR units',
    priceUnitLabel: 'pip',
    priceUnitPlural: 'pips',
    pipSize: 0.01,
    tickSize: 0.001,
    priceDecimals: 3,
    defaultPrice: 165.29,
    tripleSwapDay: 'Wednesday',
    illustrativeSpreadPips: 1.3,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 100,
  },
  {
    symbol: 'GBP/JPY',
    displayName: 'GBP/JPY — British Pound / Japanese Yen',
    category: 'minor_fx',
    baseCurrency: 'GBP',
    quoteCurrency: 'JPY',
    contractSize: 100_000,
    contractUnitLabel: 'GBP units',
    priceUnitLabel: 'pip',
    priceUnitPlural: 'pips',
    pipSize: 0.01,
    tickSize: 0.001,
    priceDecimals: 3,
    defaultPrice: 193.4,
    tripleSwapDay: 'Wednesday',
    illustrativeSpreadPips: 1.6,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 100,
  },
  {
    symbol: 'AUD/JPY',
    displayName: 'AUD/JPY — Australian Dollar / Japanese Yen',
    category: 'minor_fx',
    baseCurrency: 'AUD',
    quoteCurrency: 'JPY',
    contractSize: 100_000,
    contractUnitLabel: 'AUD units',
    priceUnitLabel: 'pip',
    priceUnitPlural: 'pips',
    pipSize: 0.01,
    tickSize: 0.001,
    priceDecimals: 3,
    defaultPrice: 99.28,
    tripleSwapDay: 'Wednesday',
    illustrativeSpreadPips: 1.4,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 100,
  },
  // Precious Metals
  {
    symbol: 'XAU/USD',
    displayName: 'XAU/USD — Spot Gold (100 troy oz)',
    category: 'metals',
    baseCurrency: 'XAU',
    quoteCurrency: 'USD',
    contractSize: 100,
    contractUnitLabel: 'troy oz',
    priceUnitLabel: 'pip',
    priceUnitPlural: 'pips',
    pipSize: 0.01,
    tickSize: 0.01,
    priceDecimals: 2,
    defaultPrice: 2650.0,
    tripleSwapDay: 'Wednesday',
    illustrativeSpreadPips: 18,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 50,
  },
  {
    symbol: 'XAG/USD',
    displayName: 'XAG/USD — Spot Silver (5,000 troy oz)',
    category: 'metals',
    baseCurrency: 'XAG',
    quoteCurrency: 'USD',
    contractSize: 5_000,
    contractUnitLabel: 'troy oz',
    priceUnitLabel: 'tick',
    priceUnitPlural: 'ticks',
    pipSize: 0.001,
    tickSize: 0.001,
    priceDecimals: 3,
    defaultPrice: 31.2,
    tripleSwapDay: 'Wednesday',
    illustrativeSpreadPips: 20,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 50,
  },
  // Major Equity Indices (1 CFD contract = 1 index point in quote currency; broker specs vary)
  {
    symbol: 'US500',
    displayName: 'US500 — S&P 500 Index CFD (1 Contract)',
    category: 'indices',
    baseCurrency: 'US500',
    quoteCurrency: 'USD',
    contractSize: 1,
    contractUnitLabel: 'index contracts',
    priceUnitLabel: 'point',
    priceUnitPlural: 'points',
    pipSize: 1.0,
    tickSize: 0.1,
    priceDecimals: 2,
    defaultPrice: 5950.0,
    tripleSwapDay: 'Friday',
    illustrativeSpreadPips: 0.5,
    defaultMinLot: 0.1,
    defaultLotStep: 0.1,
    defaultMaxLot: 500,
  },
  {
    symbol: 'NAS100',
    displayName: 'NAS100 — Nasdaq 100 Index CFD (1 Contract)',
    category: 'indices',
    baseCurrency: 'NAS100',
    quoteCurrency: 'USD',
    contractSize: 1,
    contractUnitLabel: 'index contracts',
    priceUnitLabel: 'point',
    priceUnitPlural: 'points',
    pipSize: 1.0,
    tickSize: 0.1,
    priceDecimals: 2,
    defaultPrice: 20800.0,
    tripleSwapDay: 'Friday',
    illustrativeSpreadPips: 1.2,
    defaultMinLot: 0.1,
    defaultLotStep: 0.1,
    defaultMaxLot: 500,
  },
  {
    symbol: 'UK100',
    displayName: 'UK100 — FTSE 100 Index CFD (1 Contract)',
    category: 'indices',
    baseCurrency: 'UK100',
    quoteCurrency: 'GBP',
    contractSize: 1,
    contractUnitLabel: 'index contracts',
    priceUnitLabel: 'point',
    priceUnitPlural: 'points',
    pipSize: 1.0,
    tickSize: 0.1,
    priceDecimals: 2,
    defaultPrice: 8250.0,
    tripleSwapDay: 'Friday',
    illustrativeSpreadPips: 1.0,
    defaultMinLot: 0.1,
    defaultLotStep: 0.1,
    defaultMaxLot: 500,
  },
  {
    symbol: 'GER40',
    displayName: 'GER40 — DAX 40 Index CFD (1 Contract)',
    category: 'indices',
    baseCurrency: 'GER40',
    quoteCurrency: 'EUR',
    contractSize: 1,
    contractUnitLabel: 'index contracts',
    priceUnitLabel: 'point',
    priceUnitPlural: 'points',
    pipSize: 1.0,
    tickSize: 0.1,
    priceDecimals: 2,
    defaultPrice: 19400.0,
    tripleSwapDay: 'Friday',
    illustrativeSpreadPips: 1.5,
    defaultMinLot: 0.1,
    defaultLotStep: 0.1,
    defaultMaxLot: 500,
  },
  // Energy Commodities
  {
    symbol: 'USOIL',
    displayName: 'USOIL — WTI Crude Oil (100 barrels)',
    category: 'commodities',
    baseCurrency: 'USOIL',
    quoteCurrency: 'USD',
    contractSize: 100,
    contractUnitLabel: 'barrels',
    priceUnitLabel: 'tick',
    priceUnitPlural: 'ticks',
    pipSize: 0.01,
    tickSize: 0.01,
    priceDecimals: 2,
    defaultPrice: 70.5,
    tripleSwapDay: 'Friday',
    illustrativeSpreadPips: 3.0,
    defaultMinLot: 0.01,
    defaultLotStep: 0.01,
    defaultMaxLot: 100,
  },
];

export function getInstrumentBySymbol(symbol: string): InstrumentSpec {
  return INSTRUMENTS.find((i) => i.symbol === symbol) || INSTRUMENTS[0];
}

export function getCurrencyDefinition(code: string): CurrencyDefinition | undefined {
  return SUPPORTED_CURRENCIES.find((c) => c.code === code.toUpperCase());
}

export function getCurrencySymbol(code: string): string {
  const found = getCurrencyDefinition(code);
  return found ? found.symbol : `${code.toUpperCase()} `;
}

export interface JurisdictionLeverageProfile {
  iso2: string;
  regulatorLabel: string;
  majorFxMax: number;
  minorFxMax: number;
  metalsMax: number;
  indicesMax: number;
  commoditiesMax: number;
  mandatoryCloseOutPercent?: number;
  negativeBalanceProtection?: string;
  retailCfdRestricted?: boolean;
  notes: string;
}

/**
 * Regulatory retail leverage ceilings and statutory safeguards by jurisdiction.
 * Strictly informational reference aligned with YMG regulatory research;
 * broker-specific policies (such as margin call warning levels) may be stricter.
 */
export const JURISDICTION_LEVERAGE_CAPS: Record<string, JurisdictionLeverageProfile> = {
  GB: {
    iso2: 'GB',
    regulatorLabel: 'FCA (United Kingdom)',
    majorFxMax: 30,
    minorFxMax: 20,
    metalsMax: 20,
    indicesMax: 20,
    commoditiesMax: 10,
    mandatoryCloseOutPercent: 50,
    negativeBalanceProtection: 'Mandatory for UK retail CFD clients under FCA COBS 22.5.',
    notes:
      'FCA COBS 22.5 caps retail CFD leverage at 30:1 (major FX), 20:1 (non-major FX, gold, major indices), and 10:1 (other commodities), with mandatory 50% margin close-out and negative balance protection. Individual brokers set their own earlier margin-call warning thresholds.',
  },
  DE: {
    iso2: 'DE',
    regulatorLabel: 'BaFin / ESMA (European Union)',
    majorFxMax: 30,
    minorFxMax: 20,
    metalsMax: 20,
    indicesMax: 20,
    commoditiesMax: 10,
    mandatoryCloseOutPercent: 50,
    negativeBalanceProtection: 'Mandatory for EU retail CFD clients under national ESMA-aligned intervention rules.',
    notes:
      'BaFin/ESMA retail CFD intervention rules cap retail leverage at 30:1 (major FX), 20:1 (minor FX, gold, major indices), and 10:1 (other commodities), with 50% margin close-out and negative balance protection.',
  },
  CY: {
    iso2: 'CY',
    regulatorLabel: 'CySEC / ESMA (European Union)',
    majorFxMax: 30,
    minorFxMax: 20,
    metalsMax: 20,
    indicesMax: 20,
    commoditiesMax: 10,
    mandatoryCloseOutPercent: 50,
    negativeBalanceProtection: 'Mandatory for retail CFD clients of CySEC-regulated CIFs.',
    notes:
      'CySEC enforces ESMA retail leverage caps (30:1 major FX, 20:1 minor FX/gold/major indices, 10:1 commodities) alongside 50% margin close-out and negative balance protection for retail clients.',
  },
  AU: {
    iso2: 'AU',
    regulatorLabel: 'ASIC (Australia)',
    majorFxMax: 30,
    minorFxMax: 20,
    metalsMax: 20,
    indicesMax: 20,
    commoditiesMax: 10,
    mandatoryCloseOutPercent: 50,
    negativeBalanceProtection: 'Mandatory for retail CFD clients under the ASIC CFD Product Intervention Order.',
    notes:
      'ASIC Product Intervention Order caps retail CFD leverage at 30:1 (major FX), 20:1 (minor FX, gold, major indices), and 10:1 (commodities), with mandatory 50% margin close-out protection.',
  },
  US: {
    iso2: 'US',
    regulatorLabel: 'CFTC / NFA (United States)',
    majorFxMax: 50,
    minorFxMax: 20,
    metalsMax: 20,
    indicesMax: 20,
    commoditiesMax: 10,
    retailCfdRestricted: true,
    notes:
      'US CFTC/NFA rules cap retail spot forex at 50:1 (major pairs) and 20:1 (non-major pairs). Over-the-counter (OTC) retail CFDs on metals, indices, equities, and commodities are prohibited for US retail residents. Margin call and close-out policies are broker-specific.',
  },
  CA: {
    iso2: 'CA',
    regulatorLabel: 'CIRO (Canada)',
    majorFxMax: 50,
    minorFxMax: 33,
    metalsMax: 20,
    indicesMax: 20,
    commoditiesMax: 15,
    notes:
      'CIRO margin rules set maximum retail leverage by currency volatility tier (commonly up to 50:1 on major FX pairs depending on broker entity and provincial rules).',
  },
  SG: {
    iso2: 'SG',
    regulatorLabel: 'MAS (Singapore)',
    majorFxMax: 20,
    minorFxMax: 20,
    metalsMax: 20,
    indicesMax: 20,
    commoditiesMax: 10,
    notes:
      'MAS enforces conservative retail FX margin requirements (typically 5% initial margin / 20:1 maximum leverage for retail investors under SFA rules).',
  },
  JP: {
    iso2: 'JP',
    regulatorLabel: 'JFSA (Japan)',
    majorFxMax: 25,
    minorFxMax: 25,
    metalsMax: 20,
    indicesMax: 10,
    commoditiesMax: 20,
    notes:
      'JFSA strictly caps retail leveraged forex at 25:1 maximum across currency pairs under the Financial Instruments and Exchange Act.',
  },
  AE: {
    iso2: 'AE',
    regulatorLabel: 'DFSA / SCA (United Arab Emirates)',
    majorFxMax: 30,
    minorFxMax: 20,
    metalsMax: 20,
    indicesMax: 20,
    commoditiesMax: 10,
    mandatoryCloseOutPercent: 50,
    notes:
      'DFSA and UAE SCA retail CFD frameworks generally restrict retail leverage to 30:1 for major FX pairs (higher ratios apply only to verified professional clients).',
  },
  CH: {
    iso2: 'CH',
    regulatorLabel: 'FINMA (Switzerland)',
    majorFxMax: 100,
    minorFxMax: 50,
    metalsMax: 50,
    indicesMax: 50,
    commoditiesMax: 20,
    notes:
      'FINMA-regulated Swiss banks apply internal tiered margin policies (commonly up to 100:1 on major FX for smaller retail tiers, scaling down at higher notional sizes).',
  },
  ZA: {
    iso2: 'ZA',
    regulatorLabel: 'FSCA (South Africa)',
    majorFxMax: 500,
    minorFxMax: 200,
    metalsMax: 200,
    indicesMax: 100,
    commoditiesMax: 100,
    notes:
      'FSCA does not impose a uniform 30:1 statutory retail cap; licensed ODP/FSP brokers set tiered margin limits. Higher leverage rapidly magnifies both gains and losses.',
  },
  KE: {
    iso2: 'KE',
    regulatorLabel: 'CMA (Kenya)',
    majorFxMax: 400,
    minorFxMax: 200,
    metalsMax: 200,
    indicesMax: 100,
    commoditiesMax: 100,
    notes:
      'CMA Kenya Online Foreign Exchange Trading Regulations cap non-dealing online forex broker retail leverage at up to 400:1; individual brokers may apply lower limits.',
  },
};

export function getMaxRetailLeverageForInstrument(
  iso2: string,
  category: InstrumentCategory
): { cap: number | null; profile: JurisdictionLeverageProfile | null } {
  const profile = JURISDICTION_LEVERAGE_CAPS[iso2.toUpperCase()] || null;
  if (!profile) return { cap: null, profile: null };
  switch (category) {
    case 'major_fx':
      return { cap: profile.majorFxMax, profile };
    case 'minor_fx':
      return { cap: profile.minorFxMax, profile };
    case 'metals':
      return { cap: profile.metalsMax, profile };
    case 'indices':
      return { cap: profile.indicesMax, profile };
    case 'commodities':
      return { cap: profile.commoditiesMax, profile };
  }
}
