export type ToolSlug =
  | 'position-size'
  | 'pip-value'
  | 'margin-leverage'
  | 'profit-loss'
  | 'swap-financing'
  | 'compounding'
  | 'pivot-fibonacci'
  | 'market-sessions'
  | 'currency-converter';

export type ToolCategory =
  | 'risk_sizing'
  | 'margin_costs'
  | 'technical_levels'
  | 'sessions_fx';

export interface ToolCatalogItem {
  slug: ToolSlug;
  title: string;
  shortTitle: string;
  category: ToolCategory;
  categoryLabel: string;
  summary: string;
  formulaNote: string;
  keywords: string[];
}

export const TOOL_CATEGORIES: Array<{ id: 'all' | ToolCategory; label: string }> = [
  { id: 'all', label: 'All Tools (9)' },
  { id: 'risk_sizing', label: 'Risk & Sizing' },
  { id: 'margin_costs', label: 'Margin & Costs' },
  { id: 'technical_levels', label: 'Technical Levels' },
  { id: 'sessions_fx', label: 'Sessions & FX' },
];

export const TOOL_CATALOG: ToolCatalogItem[] = [
  {
    slug: 'position-size',
    title: 'Position Size & Risk Calculator',
    shortTitle: 'Position Size',
    category: 'risk_sizing',
    categoryLabel: 'Risk & Sizing',
    summary:
      'Calculate theoretical and broker-rounded lot sizes from your account equity, risk budget, stop-loss distance, and optional execution costs — with jurisdiction leverage awareness.',
    formulaNote:
      'Theoretical Lots = Monetary Risk ÷ ((Stop-Loss × Pip Value) + Optional Execution Costs per Lot); Executable Lots are rounded conservatively downward to the broker lot step.',
    keywords: ['position', 'lot', 'size', 'risk', 'stop loss', 'units', 'forex'],
  },
  {
    slug: 'pip-value',
    title: 'Pip Value & Spread Cost Calculator',
    shortTitle: 'Pip Value',
    category: 'margin_costs',
    categoryLabel: 'Margin & Costs',
    summary:
      'Calculate pip, point, and tick values across major FX, JPY crosses, gold, and equity indices in 25 global account currencies, with configurable contract specs and execution cost estimates.',
    formulaNote:
      'Pip Value = (Contract Size × Pip Size × Lots) × Quote-to-Account Exchange Rate; Breakeven Move = Total Trading Cost ÷ Position Pip Value.',
    keywords: ['pip', 'point', 'tick', 'spread', 'commission', 'cost', 'breakeven'],
  },
  {
    slug: 'margin-leverage',
    title: 'Margin & Leverage Calculator',
    shortTitle: 'Margin & Leverage',
    category: 'margin_costs',
    categoryLabel: 'Margin & Costs',
    summary:
      'Estimate required initial margin, free margin, effective leverage, and adverse price thresholds to configurable margin-call and stop-out levels against local retail leverage caps.',
    formulaNote:
      'Required Margin = Notional Position Value ÷ Leverage; Margin Level = (Equity ÷ Required Margin) × 100%; Adverse Pips to Threshold = (Equity − Threshold Equity) ÷ Pip Value.',
    keywords: ['margin', 'leverage', 'stop out', 'margin call', 'fca', 'esma', 'asic', 'cftc'],
  },
  {
    slug: 'profit-loss',
    title: 'Profit / Loss & Risk-Reward Calculator',
    shortTitle: 'Profit & R:R',
    category: 'risk_sizing',
    categoryLabel: 'Risk & Sizing',
    summary:
      'Estimate gross and net trade P&L after spreads and commissions, cost-adjusted breakeven price, risk-to-reward ratio, minimum breakeven win rate, and statistical expectancy per trade.',
    formulaNote:
      'Breakeven Win Rate = 1 ÷ (1 + Net Risk:Reward); Expectancy = (Win% × Net Win) − (Loss% × Net Loss).',
    keywords: ['profit', 'loss', 'pnl', 'risk reward', 'expectancy', 'win rate', 'take profit'],
  },
  {
    slug: 'swap-financing',
    title: 'Swap & Overnight Financing Calculator',
    shortTitle: 'Swap Financing',
    category: 'margin_costs',
    categoryLabel: 'Margin & Costs',
    summary:
      'Estimate overnight rollover charges or credits using exact weekday or calendar-date schedules, configurable triple-swap day conventions, and 360/365 annualised financing day counts.',
    formulaNote:
      'Daily Financing = (Swap Pips × Pip Value) or (Notional × Annual% ÷ Day Count); Total Financing = Σ Daily Rollover Events (applying triple-swap multiplier only on scheduled rollover days).',
    keywords: ['swap', 'rollover', 'overnight', 'financing', 'carry', 'islamic', 'swap free'],
  },
  {
    slug: 'compounding',
    title: 'Compounding & Drawdown Recovery Calculator',
    shortTitle: 'Compounding',
    category: 'risk_sizing',
    categoryLabel: 'Risk & Sizing',
    summary:
      'Model multi-frequency capital compounding schedules with nominal or effective annual return modes, contribution timing, CSV export, and asymmetric drawdown recovery mathematics.',
    formulaNote:
      'Compounding: Bₜ = Bₜ₋₁(1 + r) + C; Recovery Gain Required = Drawdown% ÷ (1 − Drawdown%). A 100% drawdown cannot be recovered without new capital.',
    keywords: ['compounding', 'growth', 'drawdown', 'recovery', 'equity curve', 'capital'],
  },
  {
    slug: 'pivot-fibonacci',
    title: 'Pivot Points & Fibonacci Calculator',
    shortTitle: 'Pivots & Fibs',
    category: 'technical_levels',
    categoryLabel: 'Technical Levels',
    summary:
      'Calculate Classic Floor, Woodie, Camarilla, and DeMark support and resistance pivot levels alongside two-point Fibonacci retracement and extension price ladders.',
    formulaNote:
      'Classic PP = (High + Low + Close) ÷ 3; Fibonacci retracements apply 23.6%–78.6% to the High–Low swing range.',
    keywords: ['pivot', 'fibonacci', 'retracement', 'extension', 'support', 'resistance', 'camarilla', 'woodie', 'demark'],
  },
  {
    slug: 'market-sessions',
    title: 'Global Market Sessions & Trading Hours',
    shortTitle: 'Market Sessions',
    category: 'sessions_fx',
    categoryLabel: 'Sessions & FX',
    summary:
      'Track open and closed status for Sydney, Tokyo, London, and New York financial centres with DST-aware timezone conversion, live session countdowns, and dynamic overlap windows.',
    formulaNote:
      'Session windows convert dynamically from local IANA financial centre clocks into UTC and your chosen display timezone, including asymmetric DST transition weeks.',
    keywords: ['sessions', 'hours', 'london', 'new york', 'tokyo', 'sydney', 'overlap', 'clock', 'market open'],
  },
  {
    slug: 'currency-converter',
    title: 'Currency Converter & FX Markup Estimator',
    shortTitle: 'FX Converter',
    category: 'sessions_fx',
    categoryLabel: 'Sessions & FX',
    summary:
      'Convert 25 global broker account and funding currencies using published daily reference rates and estimate conversion spread markups, fixed wire fees, and round-trip funding drag.',
    formulaNote:
      'Effective Rate = Reference Rate × (1 − Markup% ÷ 100); Total Cost = Reference Converted Value − Final Received Amount (including markup and fixed fees).',
    keywords: ['currency', 'converter', 'exchange rate', 'ecb', 'deposit', 'withdrawal', 'fx', 'ngn', 'zar', 'aed'],
  },
];

export function getToolBySlug(slug: string): ToolCatalogItem | undefined {
  return TOOL_CATALOG.find((t) => t.slug === slug);
}
