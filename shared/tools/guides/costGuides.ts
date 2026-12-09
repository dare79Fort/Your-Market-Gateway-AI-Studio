import type { ToolGuideContent } from './types.ts';

export const PIP_VALUE_GUIDE: ToolGuideContent = {
  slug: 'pip-value',
  seoTitle: 'How to Use the Pip Value & Spread Cost Calculator',
  seoDescription:
    'Learn how pip, point, and tick values work across FX, JPY pairs, gold, and equity indices, plus round-turn vs per-side commission normalisation and breakeven spread math.',
  readingTimeMinutes: 7,
  audienceLevel: 'All Levels',
  keywords: [
    'pip value calculator guide',
    'spread cost calculator',
    'forex pip vs pipette',
    'per side vs round turn commission',
    'breakeven pips formula',
  ],
  relatedToolSlugs: ['position-size', 'profit-loss', 'margin-leverage'],
  whatIsThisTool: [
    'The Pip Value & Spread Cost Calculator converts 1 pip (for forex) or 1 point/tick (for gold, equity indices, and oil CFDs) into your exact Account Currency across Standard (1.00), Mini (0.10), Micro (0.01), and custom lot sizes.',
    'Beyond pip value, it computes your all-in execution friction—combining broker spread plus normalised round-turn commission (even when commissions are billed in a different currency)—and expresses that friction as the exact breakeven pip and price move required before a trade turns profitable.',
  ],
  whenToUse: [
    'When checking how much 1 pip or 10 pips equals in your local account currency before sizing an unfamiliar pair (such as USD/JPY, GBP/JPY, XAU/USD, or US500).',
    'When comparing a Raw/ECN broker account (tight spread + per-side commission) against a Standard spread-only account on an apples-to-apples breakeven-pip basis.',
    'When trading with a broker that uses custom CFD contract sizes (such as mini-gold 10 oz contracts or 10× index multipliers) via the contract override option.',
    'When evaluating how widening spreads during Asian sessions or news releases impact your all-in entry cost across the interactive Spread Regime comparison chart.',
  ],
  quickStartSteps: [
    {
      stepTitle: 'Select Your Trading Instrument and Account Currency',
      instruction:
        'Pick the symbol from the grouped dropdown and select your Account Currency. Daily FX reference rates populate Current Price automatically, or you can enter a manual price.',
    },
    {
      stepTitle: 'Enter Position Size and Target Move',
      instruction:
        'Type your trade size in standard lots (e.g., 1.00 or 0.50) and an optional Target Move in pips/points to see the total monetary value of that price move.',
    },
    {
      stepTitle: 'Configure Broker Spread and Commission Convention',
      instruction:
        'Enter the broker spread in pips/points, choose whether commission is quoted Round-Turn (Open + Close) or Per Side (automatically doubled), and select the Commission Currency.',
    },
    {
      stepTitle: 'Use Optional Broker Overrides If Needed',
      instruction:
        'Tick "Override broker contract size, pip size, or FX conversion rate" if your broker’s contract specification differs from standard institutional defaults.',
    },
    {
      stepTitle: 'Review Breakeven Move, Cost Chart, and Lot Table',
      instruction:
        'Inspect Total All-In Entry Cost, Breakeven Move (pips and price units), the stacked Execution Cost Comparison bar chart, and the Standard / Mini / Micro lot breakdown table.',
    },
  ],
  inputs: [
    {
      name: 'Trading Instrument',
      meaning: 'The FX pair, precious metal, equity index, or commodity CFD being evaluated.',
      whatToEnter: 'Select from Major FX, Minor/Cross FX, Metals, Equity Indices, or Energy Commodities.',
      whereToFind: 'Your broker’s Market Watch / Symbol Specification panel.',
      impactOnResults:
        'Sets default contract size (100,000 FX, 100 oz Gold, 1 unit Indices, 1,000 bbl Oil), pip/point increment (0.0001 FX, 0.01 JPY/Gold, 1.0 Indices), and illustrative spread benchmarks.',
      unitsAndConventions: 'Standard market symbols.',
    },
    {
      name: 'Account Currency & Current Price',
      meaning: 'Your account’s settlement currency and the instrument’s active quote.',
      whatToEnter: 'Select your account currency and keep or override the Current Price.',
      whereToFind: 'Account summary and live platform price quote.',
      impactOnResults:
        'When Quote Currency equals Account Currency (e.g., EUR/USD on USD), pip value is fixed regardless of price. When Base Currency equals Account Currency (e.g., USD/JPY on USD), pip value equals (Contract × PipSize) ÷ Current Price, so changing Current Price dynamically changes pip value.',
      unitsAndConventions: 'ISO-4217 currency code and decimal instrument price.',
      commonMisunderstanding:
        'Assuming 1 pip always equals $10 on every forex pair—on USD/JPY at 150.00, 1 pip on 1.00 standard lot is $6.67, not $10.00.',
    },
    {
      name: 'Position Size (Lots) & Target Move (pips / points)',
      meaning: 'Custom trade volume and illustrative price movement distance.',
      whatToEnter: 'Positive lot size (e.g., 0.10, 0.50, 1.00) and non-negative pip/point move.',
      whereToFind: 'Your planned order size and chart target.',
      impactOnResults: 'Scales Position Pip Value, Target Move monetary value, Spread Cost, and Commission Cost.',
      unitsAndConventions: 'Standard lots and full pips/points (not fractional pipettes).',
    },
    {
      name: 'Broker Spread (pips / points)',
      meaning: 'Difference between Ask and Bid quotes expressed in pips or points.',
      whatToEnter: 'Non-negative spread width (for example, 0.4 on a raw EUR/USD feed or 1.4 on a standard account).',
      whereToFind: 'Broker platform Market Watch spread column (divide by 10 if your platform shows 5-digit fractional points/pipettes).',
      impactOnResults: 'Multiplied by Position Pip Value to produce Spread Cost and plotted in the cost comparison bar chart.',
      unitsAndConventions: 'Full pips (FX) or points/ticks (non-FX).',
      commonMisunderstanding:
        'Entering 8 instead of 0.8 because MT4/MT5 Market Watch displays spread in fractional pipettes.',
    },
    {
      name: 'Commission Quoting Convention (Round-Turn vs Per Side), Commission / Lot & Commission Currency',
      meaning: 'Captures brokerage commission regardless of whether it is advertised per side or round-turn, and regardless of billing currency.',
      whatToEnter:
        'Choose Per Side (Doubled for RT) if your broker quotes "$3.50 per side", or Round-Turn if quoting "$7.00 round-turn". Select the currency in which the broker bills commissions.',
      whereToFind: 'Broker fee schedule / account comparison table.',
      impactOnResults:
        'Per Side mode multiplies entered commission by 2; cross-currency commissions are automatically converted into your Account Currency.',
      unitsAndConventions: 'Monetary amount per 1.00 standard lot in Commission Currency.',
    },
    {
      name: 'Override Broker Contract Size, Pip Size, or FX Conversion Rate (Optional Checkbox)',
      meaning: 'Advanced override section for non-standard broker CFD contracts or custom quote-to-account FX rates.',
      whatToEnter:
        'Tick the checkbox and enter your broker’s exact Contract Size (units per 1.00 lot), 1-pip/point increment, or manual Quote→Account conversion rate.',
      whereToFind: 'Symbol Properties / Contract Specification inside your broker platform.',
      impactOnResults:
        'Replaces default contract size, pip increment, or FX conversion rate across all metric cards, charts, and the lot breakdown table.',
      unitsAndConventions: 'Positive decimal numbers.',
    },
  ],
  results: [
    {
      name: '1 Pip / Point Value (Custom Position)',
      kind: 'Metric Card',
      explanation:
        'Monetary value of a 1-pip (or 1-point/tick) move for your entered lot size, with subtext showing total monetary value for your entered Target Move.',
      interpretation: 'Provides instant P&L sensitivity per unit of price movement.',
    },
    {
      name: 'Total All-In Entry Cost',
      kind: 'Metric Card',
      explanation: 'Combined monetary cost of Spread plus normalised Round-Turn Commission for your entered position.',
      interpretation:
        'Directly compares total execution drag across different account tiers (Raw vs Standard) in your account currency.',
    },
    {
      name: 'Breakeven Move (pips / points & price units)',
      kind: 'Metric Card',
      explanation: 'How far price must move in your favour just to recover spread and commission costs.',
      interpretation:
        'For example, a 0.4-pip spread plus $7.00 RT commission on 1.00 lot EUR/USD ($10/pip) requires a 1.10-pip (0.00011) move to break even.',
    },
    {
      name: 'Execution Cost Comparison Across Spread Regimes Chart',
      kind: 'Chart',
      explanation:
        'Stacked bar chart comparing Spread Cost (steel blue) and Commission Cost (heritage gold) across tight, typical, standard, wide, and your exact entered spread.',
      interpretation:
        'Reveals whether spread or commission dominates your cost structure—and how sharply breakeven jumps during volatile market conditions.',
    },
    {
      name: 'Lot Size Breakdown Table (Standard / Mini / Micro)',
      kind: 'Table',
      explanation:
        'Displays Contract Units, Value per 1 Pip/Point, and Value per 10 Pips/Points for 1.00 Standard, 0.10 Mini, and 0.01 Micro lots.',
      interpretation: 'Serves as a quick-reference desk card while monitoring live positions.',
    },
  ],
  workedExamples: [
    {
      id: 'pv-eurusd-raw',
      title: 'EUR/USD Raw-Spread Account with Per-Side Commission',
      difficulty: 'Standard',
      scenario:
        'Evaluating 1.00 standard lot of EUR/USD at 1.1000 on a USD account with a 0.4-pip raw spread and $3.50 per side commission, checking a 15-pip target move.',
      inputsSummary: [
        { label: 'Instrument & Size', value: 'EUR/USD @ 1.1000 · 1.00 lot · USD account' },
        { label: 'Target Move', value: '15 pips' },
        { label: 'Spread & Commission', value: '0.4 pips · $3.50 Per Side (USD)' },
      ],
      expectedOutputs: [
        { label: '1 Pip Value (1.00 lot)', value: '$10.00 (15 pips = $150.00)' },
        { label: 'Spread + Commission', value: '$4.00 spread + $7.00 RT comm' },
        { label: 'Total All-In Entry Cost', value: '$11.00' },
        { label: 'Breakeven Move', value: '1.10 pips (0.00011 price units)' },
      ],
      explanation:
        'Per-side commission ($3.50) doubles to $7.00 round-turn. Added to $4.00 spread cost (0.4 × $10), total cost is $11.00, requiring a 1.10-pip favourable move to break even.',
      presetPayload: {
        instrumentSymbol: 'EUR/USD',
        accountCurrency: 'USD',
        instrumentPrice: 1.1,
        lots: 1.0,
        pips: 15,
        spreadPips: 0.4,
        commissionMode: 'per_side',
        commissionInput: 3.5,
        commissionCurrency: 'USD',
        showCustomContract: false,
      },
    },
    {
      id: 'pv-usdjpy-half-lot',
      title: 'USD/JPY Pip Value on a USD Account (0.50 Lots)',
      difficulty: 'Advanced',
      scenario:
        'Calculating pip value and execution cost on 0.50 lots of USD/JPY at 150.00 on a USD account with 1.0-pip spread and $7.00 round-turn commission.',
      inputsSummary: [
        { label: 'Instrument & Price', value: 'USD/JPY @ 150.00 · 0.50 lots · USD account' },
        { label: 'Target Move', value: '20 pips (1 pip = 0.01)' },
        { label: 'Spread & Commission', value: '1.0 pip · $7.00 Round-Turn (USD)' },
      ],
      expectedOutputs: [
        { label: '1 Pip Value (1.00 / 0.50 lots)', value: '$6.67 / $3.33' },
        { label: '20-Pip Move Value', value: '$66.67' },
        { label: 'Total All-In Entry Cost', value: '$6.83 ($3.33 spread + $3.50 comm)' },
        { label: 'Breakeven Move', value: '2.05 pips (0.021 price units)' },
      ],
      explanation:
        'On 1.00 lot of USD/JPY, 1 pip = 100,000 × 0.01 = 1,000 JPY. Dividing 1,000 JPY by 150.00 gives $6.67 per standard lot, or $3.33 per 0.50 lots. Combined spread ($3.33) and half-lot commission ($3.50) total $6.83 (2.05 pips breakeven).',
      presetPayload: {
        instrumentSymbol: 'USD/JPY',
        accountCurrency: 'USD',
        instrumentPrice: 150.0,
        lots: 0.5,
        pips: 20,
        spreadPips: 1.0,
        commissionMode: 'round_turn',
        commissionInput: 7.0,
        commissionCurrency: 'USD',
        showCustomContract: false,
      },
    },
  ],
  commonMistakes: [
    {
      mistake: 'Confusing pips (4th decimal / 2nd for JPY) with pipettes (5th decimal / 3rd for JPY)',
      consequence: 'Misstates spreads and pip values by a factor of 10.',
      prevention: 'Remember 1 pip = 10 pipettes (0.0001 on EUR/USD, 0.01 on USD/JPY).',
    },
    {
      mistake: 'Assuming all brokers use identical contract sizes on Gold, Oil, or Indices',
      consequence: 'Index CFDs can be 1×, 10×, or 50× per lot depending on the broker.',
      prevention: 'Verify Contract Size in your broker’s Symbol Specification and use the Override checkbox whenever it differs.',
    },
    {
      mistake: 'Comparing raw-spread and standard accounts by spread alone',
      consequence: 'Ignores the round-turn commission component on raw accounts.',
      prevention: 'Always compare the Breakeven Move (pips) card, which merges spread and commission into one number.',
    },
  ],
  faqs: [
    {
      question: 'What is the difference between a pip, a pipette, a point, and a tick?',
      answer:
        'In spot forex, a pip is typically 0.0001 (0.01 for JPY pairs) while a pipette is one-tenth of a pip (0.00001 or 0.001). In equity indices, metals, and commodities, price increments are commonly called points or ticks—for example, 0.01 on XAU/USD Gold or 1.0 on US500.',
    },
    {
      question: 'Why does EUR/USD pip value stay $10 on a USD account even when EUR/USD moves?',
      answer:
        'Because USD is the quote (second) currency in EUR/USD, 100,000 × 0.0001 = $10 directly in USD with no conversion rate required. If your account is in GBP or EUR, that $10 converts at the live USD/GBP or USD/EUR rate.',
    },
    {
      question: 'How does Commission Currency work when it differs from my Account Currency?',
      answer:
        'Some brokers charge e.g. €3.00 per side on EUR pairs even on a USD account. Selecting EUR in Commission Currency automatically converts the commission into your USD Account Currency using the active reference exchange rate.',
    },
  ],
  methodology: {
    overview:
      'Pip value is computed from contract size multiplied by pip increment in quote currency, converted to account currency, then combined with spread and round-turn normalised commission.',
    formulas: [
      {
        label: '1-Pip Value (Standard Lot)',
        expression: 'PipValue_1Lot = (ContractSize × PipSize) × QuoteToAccountRate',
        notes: 'QuoteToAccountRate = 1 if Quote = Account, 1 / Price if Base = Account, otherwise cross rate (or manual override).',
      },
      {
        label: 'Spread, Commission & Breakeven Move',
        expression:
          'SpreadCost = PositionPipValue × SpreadPips;  CommCost = Commission × (PerSide ? 2 : 1) × CommFxRate × Lots;  BreakevenPips = (SpreadCost + CommCost) / PositionPipValue',
        notes: 'BreakevenPriceMove = BreakevenPips × EffectivePipSize.',
      },
    ],
    conventionsAndRounding: [
      'Default institutional contract specs: FX = 100,000 base units; XAU/USD = 100 troy oz (tick 0.01); Indices = 1 index unit (point 1.0); WTI/Brent = 1,000 barrels (tick 0.01).',
      'Cross-currency conversions rely on daily reference rates unless overridden manually.',
    ],
  },
  limitationsAndRisks: [
    'Floating broker spreads widen significantly around economic announcements, market open/close transitions, and overnight rollover.',
    'Broker-specific mini/micro CFD contract multipliers vary widely across legal entities—always confirm Contract Size before trading.',
    'Educational cost estimation tool only; excludes slippage, swap financing, and volume-tier rebates.',
  ],
};

export const MARGIN_LEVERAGE_GUIDE: ToolGuideContent = {
  slug: 'margin-leverage',
  seoTitle: 'How to Use the Margin & Leverage Calculator',
  seoDescription:
    'Understand notional value vs required margin vs capital at risk, calculate adverse pip/price buffers to Margin Call and Stop-Out, and check statutory retail leverage caps.',
  readingTimeMinutes: 8,
  audienceLevel: 'All Levels',
  keywords: [
    'margin and leverage calculator guide',
    'stop out level formula',
    'margin call price calculator',
    'effective leverage vs account leverage',
    'retail leverage caps FCA ESMA ASIC',
  ],
  relatedToolSlugs: ['position-size', 'pip-value', 'compounding'],
  whatIsThisTool: [
    'The Margin & Leverage Calculator computes how much collateral (Required Initial Margin) is locked to open a Long or Short position, how much Free Margin remains, your account-level Effective Leverage, and exactly how many adverse pips (and what exact adverse market price) will trigger a Margin Call or automated Stop-Out liquidation.',
    'It also plots a Margin Level Decay Curve under adverse price movement and distinguishes between statutory regulatory close-out protections (such as the 50% retail rule under FCA, ESMA, and ASIC) and broker-specific Margin Call warning levels.',
  ],
  whenToUse: [
    'Before opening a leveraged position to verify you have sufficient Free Margin and an adequate survival cushion against normal intraday volatility.',
    'When checking whether a planned trade uses safe Effective Leverage (e.g., 2×–5× equity) or dangerously high Effective Leverage (e.g., 15×–30× equity).',
    'When comparing retail regulatory leverage caps across jurisdictions (UK FCA, EU ESMA, Australia ASIC, US CFTC/NFA, Japan FSA, etc.) via your active site jurisdiction selector.',
    'When stress-testing at what exact adverse price a Long or Short position reaches a broker’s Margin Call warning or automated Stop-Out threshold.',
  ],
  quickStartSteps: [
    {
      stepTitle: 'Select Instrument and Position Direction',
      instruction:
        'Pick your trading instrument and choose Long (Buy) or Short (Sell). Direction tells the engine whether adverse movement is downward (Long) or upward (Short).',
    },
    {
      stepTitle: 'Enter Account Currency, Equity, Lots, and Entry Price',
      instruction:
        'Choose your Account Currency, type your Account Equity, Position Size in standard lots, and Entry Price.',
    },
    {
      stepTitle: 'Set Account Leverage Ratio (1 : X)',
      instruction:
        'Enter the leverage ratio applied by your broker for this asset class (e.g., 30 for major FX under FCA/ESMA/ASIC, 20 for Gold/minor FX, or 50 for US retail FX).',
    },
    {
      stepTitle: 'Configure Margin Call % and Stop-Out / Close-Out %',
      instruction:
        'Enter your broker’s Margin Call warning threshold (commonly 80%–120%) and automated Stop-Out liquidation level (statutorily 50% for FCA/ESMA/ASIC retail clients; varies elsewhere).',
    },
    {
      stepTitle: 'Inspect Margin Buffers, Decay Curve, and Regulatory Notice',
      instruction:
        'Check Required Margin, Free Margin, Margin Level %, Adverse Move to Margin Call and Stop-Out (in both pips and price), and the Statutory Close-Out vs Broker Policy panel.',
    },
  ],
  inputs: [
    {
      name: 'Trading Instrument & Position Direction (Long / Short)',
      meaning: 'Defines contract size, pip value, asset-class regulatory cap, and adverse price direction.',
      whatToEnter: 'Select symbol and Long (Buy) or Short (Sell).',
      whereToFind: 'Your trade setup and broker Market Watch.',
      impactOnResults:
        'For Long positions, Margin Call and Stop-Out prices fall below Entry; for Short positions, they rise above Entry.',
      unitsAndConventions: 'Long = adverse move down; Short = adverse move up.',
    },
    {
      name: 'Account Currency & Account Equity',
      meaning: 'Base account currency and total current equity backing the position.',
      whatToEnter: 'Select currency and enter non-negative Account Equity.',
      whereToFind: 'Trading platform Account Equity line.',
      impactOnResults:
        'Determines Free Margin (Equity − Required Margin), Margin Level ((Equity ÷ Required Margin) × 100%), Effective Leverage, and adverse pip cushion.',
      unitsAndConventions: 'Account currency units.',
    },
    {
      name: 'Position Size (Lots) & Entry Price',
      meaning: 'Volume of the position and reference execution price.',
      whatToEnter: 'Positive lot size and positive market price.',
      whereToFind: 'Planned ticket size and chart quote.',
      impactOnResults: 'Determines Notional Position Value and Pip Value per move.',
      unitsAndConventions: 'Standard lots and decimal price quote.',
    },
    {
      name: 'Account Leverage Ratio (1 : X)',
      meaning: 'Maximum leverage offered by the broker on this instrument.',
      whatToEnter: 'Ratio denominator X (minimum 1).',
      whereToFind: 'Broker margin schedule for the specific instrument (note: gold and indices usually have lower leverage than major FX).',
      impactOnResults:
        'Sets Margin Rate % (1 ÷ X) and Required Margin (Notional ÷ X). Does NOT change notional exposure or pip value—a 1.00 lot EUR/USD position still moves $10/pip whether leverage is 1:30 or 1:500.',
      unitsAndConventions: 'Ratio 1 : X.',
      commonMisunderstanding:
        'Believing Required Margin is your maximum possible loss. Required Margin is merely a collateral deposit; actual loss depends on position size and price movement, and can consume your entire equity if unmanaged.',
    },
    {
      name: 'Broker Margin Call % & Stop-Out / Close-Out %',
      meaning: 'Operational warning percentage and automated liquidation percentage.',
      whatToEnter: 'Margin Call between 1% and 500% (default 100%); Stop-Out non-negative and strictly lower than Margin Call (default 50%).',
      whereToFind: 'Your broker’s Terms of Business / Order Execution Policy.',
      impactOnResults:
        'Sets the horizontal gold (Margin Call) and red (Stop-Out) thresholds on the decay chart and computes exact adverse pip/price distances.',
      unitsAndConventions: 'Percentage of Required Initial Margin (Equity ÷ Required Margin × 100%).',
    },
  ],
  results: [
    {
      name: 'Required Initial Margin',
      kind: 'Metric Card',
      explanation:
        'Collateral locked by your broker to open the position, with subtext showing Margin Rate % and total Notional Value.',
      interpretation:
        'Compare Notional Value (what you control) against Required Margin (what you deposit) and Account Equity (what you own).',
    },
    {
      name: 'Free Margin',
      kind: 'Metric Card',
      explanation: 'Account Equity minus Required Margin—the remaining buffer available to absorb floating losses or fund new positions.',
      interpretation: 'Turns red if negative, meaning your account lacks enough equity even to open the trade.',
    },
    {
      name: 'Margin Level & Effective Leverage',
      kind: 'Metric Card',
      explanation:
        'Margin Level = (Equity ÷ Required Margin) × 100%. Effective Leverage = Notional Value ÷ Account Equity.',
      interpretation:
        'Effective Leverage is the single cleanest indicator of true balance-sheet gearing regardless of whether your broker advertises 1:30 or 1:500.',
    },
    {
      name: 'Adverse Move to Margin Call & Adverse Move to Stop-Out',
      kind: 'Metric Card',
      explanation:
        'Shows how many adverse pips/points/ticks your position can withstand before hitting your Margin Call % and Stop-Out %, alongside the estimated trigger prices.',
      interpretation:
        'Never rely on Stop-Out as a risk management tool—a protective stop-loss should always sit far closer to entry than the margin liquidation zone.',
    },
    {
      name: 'Margin Level Trajectory Under Adverse Price Move Chart',
      kind: 'Chart',
      explanation:
        'Plots projected Margin Level (%) declining as price moves against your position, marked with horizontal dashed threshold lines for Margin Call (gold) and Stop-Out (red).',
      interpretation:
        'Visualises how rapidly thin free-margin accounts approach automated liquidation during ordinary market swings.',
    },
    {
      name: 'Regulatory Leverage Notice & Statutory Close-Out Box',
      kind: 'Notice',
      explanation:
        'Flags when entered leverage exceeds the retail cap for your selected jurisdiction and clarifies statutory 50% close-out and Negative Balance Protection rules versus broker-specific Margin Call warnings.',
      interpretation:
        'Reminds you to check which contracting legal entity regulates your account before relying on statutory protections.',
    },
  ],
  workedExamples: [
    {
      id: 'ml-eurusd-standard',
      title: '1.00 Lot EUR/USD Long on $10,000 Equity at 1:30 Leverage',
      difficulty: 'Standard',
      scenario:
        'Opening 1.00 standard lot Long EUR/USD at 1.1000 on a $10,000 USD account using 1:30 retail leverage, with 100% Margin Call and 50% Stop-Out.',
      inputsSummary: [
        { label: 'Position', value: 'Long 1.00 lot EUR/USD @ 1.1000' },
        { label: 'Account & Leverage', value: '$10,000 USD Equity · 1:30 Leverage' },
        { label: 'Thresholds', value: 'Margin Call 100% · Stop-Out 50%' },
      ],
      expectedOutputs: [
        { label: 'Notional & Required Margin', value: '$110,000.00 notional · $3,666.67 margin (3.33%)' },
        { label: 'Free Margin & Margin Level', value: '$6,333.33 free · 272.7% level (11.00× eff. lev)' },
        { label: 'Adverse Move to 100% Margin Call', value: '633.3 pips (price 1.03667)' },
        { label: 'Adverse Move to 50% Stop-Out', value: '816.7 pips (price 1.01833)' },
      ],
      explanation:
        'Required margin is $110,000 ÷ 30 = $3,666.67, leaving $6,333.33 free margin. At $10/pip, equity drops to 100% margin ($3,666.67) after 633.3 adverse pips, and to 50% stop-out ($1,833.33) after 816.7 adverse pips.',
      presetPayload: {
        instrumentSymbol: 'EUR/USD',
        direction: 'long',
        accountCurrency: 'USD',
        accountEquity: 10000,
        lots: 1.0,
        instrumentPrice: 1.1,
        leverage: 30,
        marginCallLevel: 100,
        stopOutLevel: 50,
      },
    },
    {
      id: 'ml-gold-short-stress',
      title: 'Gold (XAU/USD) Short Margin Stress Test at 1:20 Leverage',
      difficulty: 'Advanced',
      scenario:
        'Testing a 0.50 lot Short XAU/USD (50 oz Gold) position at $2,400.00 on an $8,000 USD account at 1:20 retail gold leverage (100% MC / 50% SO).',
      inputsSummary: [
        { label: 'Position', value: 'Short 0.50 lots XAU/USD @ 2400.00 (50 oz)' },
        { label: 'Account & Leverage', value: '$8,000 USD Equity · 1:20 Leverage' },
        { label: 'Thresholds', value: 'Margin Call 100% · Stop-Out 50%' },
      ],
      expectedOutputs: [
        { label: 'Notional & Required Margin', value: '$120,000.00 notional · $6,000.00 margin (5.00%)' },
        { label: 'Free Margin & Margin Level', value: '$2,000.00 free · 133.3% level (15.00× eff. lev)' },
        { label: 'Adverse Rise to 100% Margin Call', value: '4,000.0 ticks (rise to 2440.00)' },
        { label: 'Adverse Rise to 50% Stop-Out', value: '10,000.0 ticks (rise to 2500.00)' },
      ],
      explanation:
        'Fifty ounces of gold at $2,400 equals $120,000 notional (15× effective leverage). Because 75% of equity is locked as margin ($6,000), a routine $40 gold rally to $2,440 triggers a 100% Margin Call, and a $100 rally to $2,500 triggers 50% Stop-Out.',
      presetPayload: {
        instrumentSymbol: 'XAU/USD',
        direction: 'short',
        accountCurrency: 'USD',
        accountEquity: 8000,
        lots: 0.5,
        instrumentPrice: 2400,
        leverage: 20,
        marginCallLevel: 100,
        stopOutLevel: 50,
      },
    },
  ],
  commonMistakes: [
    {
      mistake: 'Confusing Required Margin with Capital at Risk',
      consequence: 'Assuming you can only lose the $3,667 margin deposit—whereas an unmanaged position can drain your entire $10,000 equity.',
      prevention: 'Always separate collateral deposit (Margin) from planned stop-loss risk (Position Size Calculator).',
    },
    {
      mistake: 'Ignoring tiered margin rules on larger positions',
      consequence: 'Many brokers automatically step down leverage (raise margin rates) once notional volume exceeds tier thresholds or ahead of weekends.',
      prevention: 'Confirm your broker’s tiered margin schedule and weekend margin hikes before holding large exposure.',
    },
    {
      mistake: 'Confusing statutory Stop-Out rules with broker Margin Call warnings',
      consequence: 'Expecting a mandatory 100% legal protection when statutory retail rules in UK/EU/AU actually enforce 50% close-out.',
      prevention: 'Read your contracting entity’s exact Margin Call and Stop-Out percentages in its client agreement.',
    },
  ],
  faqs: [
    {
      question: 'Does higher leverage make a 1.00 lot trade riskier per pip?',
      answer:
        'No—1.00 lot of EUR/USD moves $10 per pip whether your account leverage is 1:30 or 1:500. Higher leverage is dangerous only because it lowers required margin, tempting traders to open oversized lots (high Effective Leverage) that wipe out equity on small moves.',
    },
    {
      question: 'What is Negative Balance Protection and does every trader receive it?',
      answer:
        'Negative Balance Protection prevents a retail account from owing money below zero after an extreme gap. It is mandatory for retail clients under regulators such as the FCA (UK), ESMA (EU), and ASIC (Australia), but is NOT universal for professional clients or certain offshore jurisdictions.',
    },
    {
      question: 'Why does the adverse curve ignore swaps and spread widening?',
      answer:
        'To give a clean, deterministic price-sensitivity baseline. In live trading, spread widening at rollover or accumulated swap charges will slightly reduce Free Margin and bring Stop-Out slightly closer than the theoretical price.',
    },
  ],
  methodology: {
    overview:
      'Computes notional exposure in account currency, divides by leverage for initial margin, and solves linearly for the adverse pip move and market price at which Equity equals each margin threshold.',
    formulas: [
      {
        label: 'Required Margin, Free Margin & Margin Level',
        expression:
          'RequiredMargin = Notional / Leverage;  FreeMargin = Equity − RequiredMargin;  MarginLevel% = (Equity / RequiredMargin) × 100',
        notes: 'EffectiveLeverage = Notional / Equity.',
      },
      {
        label: 'Adverse Pips & Trigger Price',
        expression:
          'ThresholdEquity = RequiredMargin × (Threshold% / 100);  AdversePips = (Equity − ThresholdEquity) / PositionPipValue;  TriggerPrice = Entry ± (AdversePips × PipSize)',
        notes: 'Sign is minus (−) for Long positions and plus (+) for Short positions.',
      },
    ],
    conventionsAndRounding: [
      'Stop-Out % must be strictly lower than Margin Call %.',
      'Jurisdiction retail caps (e.g., 1:30 major FX, 1:20 minor FX/Gold/major indices, 1:10 commodities under FCA/ESMA/ASIC) update automatically when you switch your country in the top navigation bar.',
    ],
  },
  limitationsAndRisks: [
    'Models a single isolated position; multiple concurrent open trades share Free Margin and can trigger liquidation much earlier.',
    'Market gaps, weekend reopenings, and sudden spread spikes can cause execution well beyond the theoretical Stop-Out price.',
    'Excludes overnight swap accruals, tiered margin step-ups, and weekend margin adjustments.',
  ],
};

export const SWAP_FINANCING_GUIDE: ToolGuideContent = {
  slug: 'swap-financing',
  seoTitle: 'How to Use the Swap & Overnight Financing Calculator',
  seoDescription:
    'Complete guide to calculating overnight forex and CFD swap charges or carry credits: signed +/- rates, pips/night vs annual %, trading nights vs calendar dates, triple-swap rollovers, and ACT/365 vs ACT/360.',
  readingTimeMinutes: 9,
  audienceLevel: 'Intermediate to Advanced',
  keywords: [
    'swap calculator guide',
    'overnight financing forex CFD',
    'triple swap wednesday friday',
    'signed swap rate positive negative',
    'ACT 360 vs ACT 365 financing',
  ],
  relatedToolSlugs: ['pip-value', 'profit-loss', 'margin-leverage'],
  whatIsThisTool: [
    'The Swap & Overnight Financing Calculator estimates the cumulative overnight rollover charge (cost) or positive carry credit accrued when holding a forex, gold, index, or commodity CFD position across daily settlement cutoffs.',
    'It supports both major broker quoting conventions—Pips/Points per Night and Annual Financing %—alongside both Trading Nights and Exact Calendar Dates schedules, customisable triple-swap weekday and multiplier rules, ACT/365 vs ACT/360 day-count conventions, and interactive daily and cumulative financing charts.',
  ],
  whenToUse: [
    'Before holding any leveraged swing or position trade overnight, across Wednesday/Friday triple-swap rollovers, or across multi-week horizons.',
    'When comparing how a negative financing charge erodes target profit—or how a positive interest-rate differential generates carry credit—over exact calendar entry and exit dates.',
    'When converting a broker’s pips-per-night swap table into an implied Annualised Financing Rate (%) so you can compare it transparently against money-market benchmarks or competing brokers.',
    'When verifying why a 7-calendar-day hold across a weekend produces 5 rollover events (including 1 triple-swap night) totalling 7 financed days.',
  ],
  quickStartSteps: [
    {
      stepTitle: 'Select Instrument, Direction, Account Currency, Lots & Price',
      instruction:
        'Pick your instrument (which automatically pre-selects its standard triple-swap weekday, e.g., Wednesday for FX/Metals or Friday for most Equity Indices), choose Long or Short, and enter Account Currency, Lots, and Market Price.',
    },
    {
      stepTitle: 'Choose Your Broker Swap Rate Convention',
      instruction:
        'Select Pips / Points per Night (typical for MT4/MT5 FX brokers) or Annual Financing % (typical for equity indices, commodities, and modern CFD fee schedules).',
    },
    {
      stepTitle: 'Enter Your Broker’s Exact Signed Rate (+ or −)',
      instruction:
        'Enter a NEGATIVE number (e.g., −0.65) for a financing charge, or a POSITIVE number (e.g., +2.00) for a carry credit. Toggling Long/Short intentionally NEVER flips your entered sign.',
    },
    {
      stepTitle: 'Choose Holding Schedule: Trading Nights or Exact Calendar Dates',
      instruction:
        'Select Trading Nights (with Entry Weekday) for quick planning, or Exact Calendar Dates (UTC Entry and Exit dates) to automatically account for Saturday/Sunday non-rollover days and exact weekday alignment.',
    },
    {
      stepTitle: 'Verify Triple-Swap Convention & Day Count',
      instruction:
        'Confirm whether weekend triple-swap applies, check Triple-Swap Day (commonly Wednesday for spot FX, Friday for indices), Multiplier (typically 3×), and Day Count (ACT/365 or ACT/360).',
    },
    {
      stepTitle: 'Review Financing Breakdown, Daily Bar Chart & Cumulative Curve',
      instruction:
        'Inspect Total Estimated Financing, Standard Night (1×) vs Triple-Swap Night (3×), Implied Annualised Rate %, the 4-metric Rollover Summary Strip, and both financing charts.',
    },
  ],
  inputs: [
    {
      name: 'Trading Instrument',
      meaning: 'The financial instrument being held overnight.',
      whatToEnter: 'Select from Major FX, Minor FX, Metals, Equity Indices, or Commodities.',
      whereToFind: 'Broker Market Watch / Contract Specification.',
      impactOnResults:
        'Loads contract size, pip value, and standard Triple-Swap Day (Wednesday for spot FX/Gold/Oil; Friday for most cash equity index CFDs).',
      unitsAndConventions: 'Standard symbol notation.',
    },
    {
      name: 'Position Direction (Long / Short) & Signed Swap Rate Value (+ or −)',
      meaning: 'Records trade direction for summary clarity while strictly honouring the exact signed financing rate you enter.',
      whatToEnter:
        'Look up your broker’s specific "Swap Long" or "Swap Short" figure and type it with its exact sign: negative (−) for a charge you pay, positive (+) for a credit you receive.',
      whereToFind: 'MT4/MT5 Symbol Specification ("Swap Long" / "Swap Short") or broker Financing Rates page.',
      impactOnResults:
        'Why toggling Long/Short never alters your entered sign: real broker swap schedules are asymmetric (both Long and Short are frequently negative simultaneously due to broker financing markups). Silently flipping signs would fabricate fake credits. You remain in complete control of the exact sign.',
      unitsAndConventions: 'Signed decimal: negative = debit/cost, positive = credit/income.',
      commonMisunderstanding:
        'Assuming that if Long swap is −0.65 pips, Short swap must automatically be +0.65 pips. Due to broker admin spreads, Short swap might be +0.10 or even −0.25.',
    },
    {
      name: 'Account Currency, Position Size (Lots) & Reference Market Price',
      meaning: 'Defines account currency conversion, position volume, and notional contract value.',
      whatToEnter: 'Select Account Currency, enter positive lot size, and confirm Reference Market Price.',
      whereToFind: 'Broker platform account summary and live quote.',
      impactOnResults:
        'Directly scales daily financing in both Pips mode (via Position Pip Value) and Annual % mode (via Notional Value), and sets the denominator for Implied Annualised Rate %.',
      unitsAndConventions: 'ISO currency code, standard lots, decimal price.',
    },
    {
      name: 'Broker Swap Rate Convention (Pips/Points per Night vs Annual Financing %)',
      meaning: 'Selects the formula used to convert your rate input into a single standard night (1×) monetary figure.',
      whatToEnter:
        'Choose Pips / Night when your broker quotes rollover in pips/points per standard night; choose Annual Financing % when your broker quotes an annualised benchmark plus admin markup (e.g., −6.5% / yr).',
      whereToFind: 'Broker contract specifications or overnight funding disclosure.',
      impactOnResults:
        'Pips mode: Daily = SwapRate × PositionPipValue. Annual % mode: Daily = (Notional × (Rate% / 100)) ÷ DayCount.',
      unitsAndConventions: 'Pips/points per night OR annual percentage (% / yr).',
      commonMisunderstanding:
        'Entering MT4/MT5 "points" (pipettes, e.g., −6.5 points) into Pips mode without converting to full pips (−0.65 pips). Check whether your broker quotes full pips or fractional points.',
    },
    {
      name: 'Holding Schedule Input (Trading Nights vs Exact Calendar Dates)',
      meaning: 'Two ways to model your holding horizon and count rollover events.',
      whatToEnter:
        'In Trading Nights mode, enter 1–365 trading nights and your Entry Weekday (Monday–Friday). In Exact Calendar Dates mode, enter UTC Entry Date and Exit Date (1–366 calendar days).',
      whereToFind: 'Your planned swing/position holding horizon.',
      impactOnResults:
        'Trading Nights mode walks strictly across Monday–Friday rollover nights. Exact Calendar Dates mode includes Saturdays and Sundays as 0× rollover days (because weekend financing is accrued on the triple-swap weekday) so Calendar Span, Rollover Events, and Effective Financed Days reconcile transparently.',
      unitsAndConventions: 'Integer nights (1–365) or ISO UTC calendar dates (YYYY-MM-DD, up to 366 days).',
    },
    {
      name: 'Weekend Triple-Swap Rollover Checkbox, Triple-Swap Day & Multiplier',
      meaning: 'Models the institutional T+2 spot settlement convention where one night per week accrues 3 days of financing to cover Saturday and Sunday.',
      whatToEnter:
        'Keep enabled for standard spot FX/CFD accounts (disable for swap-free / Islamic accounts where applicable). Confirm Triple-Swap Day (usually Wednesday for FX/Gold, Friday for indices, or Thursday for USD/CAD/USD/TRY at some brokers) and Multiplier (default 3×, configurable 1×–5× for bank-holiday rollovers).',
      whereToFind: 'Broker symbol specification ("3-Days Swap").',
      impactOnResults:
        'Multiplies Daily Financing by the Multiplier whenever the holding schedule crosses the Triple-Swap Day.',
      unitsAndConventions: 'Weekday (Monday–Friday) and integer multiplier (1×–5×).',
    },
    {
      name: 'Day Count Convention (ACT / 365 vs ACT / 360)',
      meaning: 'Annual day-count denominator used to convert Annual Financing % to daily charges and to annualise daily financing.',
      whatToEnter:
        'Select ACT / 365 (common for GBP, AUD, NZD, ZAR, and UK/Australian CFD platforms) or ACT / 360 (common for USD, EUR, JPY, CHF interbank money markets).',
      whereToFind: 'Broker overnight funding methodology document.',
      impactOnResults:
        'At the same annual %, ACT/360 produces a slightly larger daily charge (by 365/360 ≈ 1.39%) than ACT/365.',
      unitsAndConventions: '365 or 360 days per year.',
    },
  ],
  results: [
    {
      name: 'Total Estimated Financing',
      kind: 'Metric Card',
      explanation:
        'Cumulative financing over the entire holding schedule—green for net positive carry credit, red for net financing charge—showing Effective Financed Days and Triple-Swap count.',
      interpretation:
        'Compare this number directly against your planned Take-Profit in the Profit/Loss Calculator to see how much carry eats into (or adds to) your trade.',
    },
    {
      name: 'Standard Night (1×) & Triple-Swap Night (3×)',
      kind: 'Metric Card',
      explanation: 'Displays the monetary credit/charge of a single ordinary rollover night and the heightened triple-swap night.',
      interpretation:
        'Helps you decide whether opening or closing a trade just before the 17:00 New York Wednesday/Friday rollover cutoff is worthwhile.',
    },
    {
      name: 'Implied Annualised Rate (%)',
      kind: 'Metric Card',
      explanation: 'Converts daily financing into an equivalent annual percentage of notional position value using your chosen ACT/365 or ACT/360 basis.',
      interpretation:
        'Makes opaque pip-based swap quotes instantly comparable to transparent percentage financing rates across brokers.',
    },
    {
      name: 'Rollover Event Summary Strip',
      kind: 'Table',
      explanation:
        'Four-column reconciliation showing Calendar Span (days), Rollover Events (chargeable weekday nights), Triple-Swap Nights, and Effective Financed Days.',
      interpretation:
        'Verifies that a 7-calendar-day Mon→Mon hold equals 5 weekday rollover events (4 × 1× plus 1 × 3×) = 7 Effective Financed Days.',
    },
    {
      name: 'Daily Rollover Events Bar Chart (First 31 Days)',
      kind: 'Chart',
      explanation:
        'Plots each day’s rollover event, highlighting Triple-Swap nights in Heritage Gold and displaying zero-height weekend bars in Exact Calendar Dates mode.',
      interpretation: 'Clearly visualises the mid-week (or Friday) financing spike so it never catches you off guard.',
    },
    {
      name: 'Cumulative Financing Over Holding Horizon Chart',
      kind: 'Chart',
      explanation:
        'Plots running cumulative financing across the full holding period (green for carry credit, red for cumulative cost) against a zero reference line.',
      interpretation: 'Shows the stepwise staircase jump on every triple-swap night over multi-week positions.',
    },
  ],
  workedExamples: [
    {
      id: 'sw-standard-charge',
      title: 'Standard 5-Night EUR/USD Long Financing Charge (Wednesday Triple-Swap)',
      difficulty: 'Standard',
      scenario:
        'Holding 1.00 standard lot Long EUR/USD at 1.1000 on a USD account for 5 trading nights starting Monday, with a broker swap rate of −0.65 pips/night and Wednesday 3× triple-swap enabled (ACT/365).',
      inputsSummary: [
        { label: 'Position', value: 'Long 1.00 lot EUR/USD @ 1.1000 · USD account' },
        { label: 'Rate', value: '−0.65 pips / night (financing charge)' },
        { label: 'Schedule', value: '5 Trading Nights starting Monday · Wed 3× · ACT/365' },
      ],
      expectedOutputs: [
        { label: 'Standard Night (1×) / Wed (3×)', value: '-$6.50 / -$19.50' },
        { label: 'Rollover Reconciliation', value: '5 rollover events (1 triple) = 7 financed days' },
        { label: 'Total Estimated Financing', value: '-$45.50' },
        { label: 'Implied Annualised Rate', value: '-2.16% (ACT/365 on $110,000)' },
      ],
      explanation:
        'At $10/pip, −0.65 pips equals −$6.50 per normal night. Mon (1×), Tue (1×), Wed (3× = −$19.50), Thu (1×), and Fri (1×) sum to 7 effective financed days: 7 × −$6.50 = −$45.50.',
      presetPayload: {
        instrumentSymbol: 'EUR/USD',
        direction: 'long',
        accountCurrency: 'USD',
        lots: 1.0,
        instrumentPrice: 1.1,
        rateMode: 'pips',
        swapRateValue: -0.65,
        scheduleMode: 'nights',
        nightsHeld: 5,
        startWeekday: 'Monday',
        includeTripleSwap: true,
        tripleSwapWeekday: 'Wednesday',
        tripleSwapMultiplier: 3,
        annualDayCount: 365,
      },
    },
    {
      id: 'sw-calendar-credit',
      title: 'Positive Carry Credit Over Exact Calendar Dates Across a Weekend (Annual %, ACT/360)',
      difficulty: 'Advanced',
      scenario:
        'Holding 1.00 lot Short EUR/USD at 1.1000 from Monday 2026-06-08 to Monday 2026-06-15 (7 calendar days) earning a positive +2.00% annual financing credit under ACT/360 with Wednesday 3× triple-swap.',
      inputsSummary: [
        { label: 'Position', value: 'Short 1.00 lot EUR/USD @ 1.1000 ($110,000 notional)' },
        { label: 'Rate & Day Count', value: '+2.00% Annual Financing % · ACT/360' },
        { label: 'Exact Calendar Dates', value: '2026-06-08 (Mon) to 2026-06-15 (Mon) · Wed 3×' },
      ],
      expectedOutputs: [
        { label: 'Standard Night (1×) / Wed (3×)', value: '+$6.11 / +$18.33' },
        { label: 'Calendar vs Financed Days', value: '7 calendar days · 5 rollovers (Sat/Sun 0×) · 7 financed days' },
        { label: 'Total Estimated Financing', value: '+$42.78 (positive carry credit)' },
        { label: 'Implied Annualised Rate', value: '+2.00%' },
      ],
      explanation:
        'Daily credit is ($110,000 × 2%) ÷ 360 = +$6.1111. Saturday and Sunday have 0× rollover because Wednesday’s 3× rollover (+$18.33) settles the weekend, yielding 7 × $6.1111 = +$42.78.',
      presetPayload: {
        instrumentSymbol: 'EUR/USD',
        direction: 'short',
        accountCurrency: 'USD',
        lots: 1.0,
        instrumentPrice: 1.1,
        rateMode: 'annual_percent',
        swapRateValue: 2.0,
        scheduleMode: 'dates',
        startDate: '2026-06-08',
        endDate: '2026-06-15',
        includeTripleSwap: true,
        tripleSwapWeekday: 'Wednesday',
        tripleSwapMultiplier: 3,
        annualDayCount: 360,
      },
    },
  ],
  commonMistakes: [
    {
      mistake: 'Forgetting the minus sign (−) when entering a financing charge',
      consequence: 'Turns a −$45.50 cost into a fictitious +$45.50 profit.',
      prevention: 'Double-check whether the Total Estimated Financing card is red (charge) or green (credit) and match your broker’s exact sign.',
    },
    {
      mistake: 'Entering MT4/MT5 fractional points (pipettes) as full pips',
      consequence: 'Overstates swap financing by 10×.',
      prevention: 'Verify whether your broker’s Symbol Specification quotes swaps in full pips or 5th-digit points and divide by 10 if needed.',
    },
    {
      mistake: 'Assuming triple-swap always happens on Wednesday for every asset class',
      consequence: 'Most cash equity index CFDs apply triple-swap on Friday (not Wednesday), and USD/CAD often settles on Thursday.',
      prevention: 'Check your broker’s specific triple-swap weekday and adjust the Triple-Swap Day dropdown accordingly.',
    },
    {
      mistake: 'Expecting switching Long/Short to auto-flip the swap rate',
      consequence: 'Using a Long swap rate on a Short trade without looking up the actual Short swap.',
      prevention: 'Always enter the broker’s actual quoted Swap Long or Swap Short value after switching direction.',
    },
  ],
  faqs: [
    {
      question: 'Why does changing Long to Short NOT flip the sign of my Swap Rate?',
      answer:
        'Because in real retail FX and CFD markets, swap rates are rarely symmetrical—brokers add an administrative financing spread to both sides, so both Long and Short swaps are often negative at the same time. Keeping your entered sign untouched prevents the calculator from inventing inaccurate positive credits.',
    },
    {
      question: 'Why does a 7-day calendar hold from Monday to Monday show 5 rollover events but 7 financed days?',
      answer:
        'Spot FX markets are closed on Saturday and Sunday (0× direct rollover), so only 5 weekday rollovers occur. However, the triple-swap weekday (typically Wednesday) applies a 3× multiplier to cover weekend settlement—so 4 standard nights (1×) + 1 triple-swap night (3×) = 7 financed days.',
    },
    {
      question: 'When is overnight swap actually charged each day?',
      answer:
        'Most international FX brokers apply daily rollover at 17:00 New York time (21:00 UTC during US Daylight Saving Time, or 22:00 UTC during US Standard Time). Closing a trade even one minute before rollover avoids that night’s swap.',
    },
    {
      question: 'How should I model a Swap-Free (Islamic) account?',
      answer:
        'Untick "Apply weekend triple-swap rollover convention" and set Swap Rate to 0 during the grace period. Note that many brokers apply fixed daily/weekly administrative storage fees after a set number of days on swap-free accounts—verify your broker’s exact tariff.',
    },
  ],
  methodology: {
    overview:
      'Calculates single-night financing from either pip value or notional value, maps each day of the chosen schedule (Trading Nights or Exact UTC Calendar Dates) to its rollover multiplier (0× weekend, 1× standard, or N× triple-swap), and accumulates daily and total financing.',
    formulas: [
      {
        label: 'Daily Financing (1× Standard Night)',
        expression:
          'Pips Mode: Daily = SwapRatePips × PositionPipValue  |  Annual % Mode: Daily = (Notional × (AnnualRate% / 100)) / DayCount',
        notes: 'DayCount is 365 (ACT/365) or 360 (ACT/360).',
      },
      {
        label: 'Total Financing & Implied Annualised Rate',
        expression:
          'TotalFinancing = Daily × EffectiveRolloverNights;  ImpliedAnnual% = ((Daily × DayCount) / Notional) × 100',
        notes: 'EffectiveRolloverNights = sum of daily multipliers across the holding schedule.',
      },
    ],
    conventionsAndRounding: [
      'Exact Calendar Dates mode treats Saturday and Sunday as 0× rollover events and checks every weekday against the configured Triple-Swap Day.',
      'Daily Rollover Bar Chart renders up to the first 31 days for visual legibility while the Cumulative Curve and KPI totals reflect the entire schedule (up to 365 nights / 366 calendar days).',
    ],
  },
  limitationsAndRisks: [
    'Broker swap rates change dynamically with central-bank policy rates, interbank tom-next liquidity, and broker markup adjustments—holding a multi-month position at a single fixed rate is an estimate only.',
    'National and currency bank holidays can shift triple-swap days or create 4×/5× holiday rollovers (use the Multiplier override to model known holiday adjustments).',
    'Equity index CFDs also incur separate cash dividend adjustments on ex-dividend dates, which are not included in swap financing.',
  ],
};
