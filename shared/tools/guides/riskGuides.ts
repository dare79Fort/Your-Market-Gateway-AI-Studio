import type { ToolGuideContent } from './types.ts';

export const POSITION_SIZE_GUIDE: ToolGuideContent = {
  slug: 'position-size',
  seoTitle: 'How to Use the Position Size & Risk Calculator',
  seoDescription:
    'Complete step-by-step guide to calculating forex and CFD lot sizes, conservative broker lot-step flooring, execution cost risk budgeting, and margin checks.',
  readingTimeMinutes: 7,
  audienceLevel: 'All Levels',
  keywords: [
    'position size calculator guide',
    'forex lot size formula',
    'risk percentage per trade',
    'conservative lot flooring',
    'stop loss risk budgeting',
  ],
  relatedToolSlugs: ['pip-value', 'margin-leverage', 'profit-loss'],
  whatIsThisTool: [
    'The Position Size & Risk Calculator determines how many lots or contract units you can trade so that a stop-loss hit stays inside your chosen monetary or percentage risk budget.',
    'Unlike basic calculators that display an unrounded decimal lot size, this tool applies conservative floor rounding to your broker’s minimum lot size and lot step, optionally incorporates spread and commission inside your risk cap, and cross-checks required margin against both your equity and your selected jurisdiction’s retail leverage ceiling.',
  ],
  whenToUse: [
    'Before opening any forex, precious metal, equity index, or commodity CFD position to convert a chart-based stop-loss distance into an exact order size.',
    'When comparing how a wider or tighter technical stop-loss changes executable lot size while keeping your monetary risk fixed.',
    'When checking whether a raw-spread commission account or wider spread requires sizing down slightly so all-in execution costs do not push a stopped-out trade above your risk limit.',
    'When verifying that your chosen position size fits within both available free margin and local retail leverage rules (such as FCA, ESMA, ASIC, or CFTC caps).',
  ],
  quickStartSteps: [
    {
      stepTitle: 'Select Account Currency and Enter Account Equity',
      instruction:
        'Choose your trading account base currency (25 supported currencies) and enter your current account balance or equity.',
    },
    {
      stepTitle: 'Choose Your Risk Input Mode',
      instruction:
        'Select either Risk % of Equity (for example, 1.0%) or a Fixed Monetary Amount (for example, $100) to define your maximum planned loss on the trade.',
    },
    {
      stepTitle: 'Pick the Instrument and Stop-Loss Distance',
      instruction:
        'Select the currency pair, metal, index, or commodity, enter your stop-loss distance in pips or points, and verify or override the Entry / Market Price.',
    },
    {
      stepTitle: 'Confirm Leverage and Broker Lot Constraints',
      instruction:
        'Enter your account leverage ratio (1:X) and adjust Min Lot, Lot Step, and Max Ticket if your broker uses non-standard contract increments.',
    },
    {
      stepTitle: 'Optionally Include Spread and Commission',
      instruction:
        'Tick the execution costs checkbox if you want spread and round-turn commission absorbed inside your risk budget rather than paid on top of it.',
    },
    {
      stepTitle: 'Review Executable Lots, Margin, and Sensitivity Table',
      instruction:
        'Use the floored Executable Position (lots/units) as your order sizing reference, confirm no margin or regulatory warnings appear, and click Copy Summary if you keep a trading journal.',
    },
  ],
  inputs: [
    {
      name: 'Account Currency',
      meaning: 'The base denomination of your brokerage trading account.',
      whatToEnter: 'Select one of the 25 supported currencies matching your live or demo account.',
      whereToFind: 'Displayed in your broker client portal and trading platform balance bar.',
      impactOnResults:
        'Determines how quote-currency pip values and notional exposure are converted into your account currency.',
      unitsAndConventions: 'ISO-4217 three-letter currency code (e.g., USD, GBP, EUR, AUD, NGN).',
      commonMisunderstanding:
        'Entering the currency of the pair you are trading instead of the currency your trading account is funded in.',
    },
    {
      name: 'Account Equity / Balance',
      meaning: 'Total trading capital used as the denominator for percentage risk and effective leverage.',
      whatToEnter: 'A positive number representing your current usable equity.',
      whereToFind: 'The Equity (preferred when positions are open) or Balance figure in MetaTrader, cTrader, or your broker platform.',
      impactOnResults:
        'Directly scales your risk budget in Risk % mode, effective leverage, and whether the insufficient-margin alert triggers.',
      unitsAndConventions: 'Account currency units.',
    },
    {
      name: 'Risk Input Mode (Risk % of Equity vs Fixed Amount)',
      meaning: 'Determines whether your risk limit is specified proportionally or as a fixed monetary cap.',
      whatToEnter:
        'Choose Risk % of Equity (e.g., 0.5% to 2.0%) for dynamic compounding risk control, or Fixed Amount for a constant monetary cap.',
      whereToFind: 'Defined by your personal written risk management plan.',
      impactOnResults:
        'Sets the Target Risk Budget numerator used to divide total risk per standard lot.',
      unitsAndConventions: 'Percentage (%) of equity or fixed currency amount.',
    },
    {
      name: 'Trading Instrument',
      meaning: 'The specific forex pair, precious metal, equity index, or commodity CFD being sized.',
      whatToEnter: 'Select the instrument from the grouped dropdown.',
      whereToFind: 'Your broker’s Market Watch / Symbol Specification window.',
      impactOnResults:
        'Loads default contract size (e.g., 100,000 units for FX, 100 oz for XAU/USD), pip/point increment, default lot constraints, and regulatory asset-class leverage category.',
      unitsAndConventions: 'Standard symbol notation (e.g., EUR/USD, USD/JPY, XAU/USD, US500).',
    },
    {
      name: 'Stop-Loss Distance (pips / points / ticks)',
      meaning: 'The price distance between your planned entry and protective stop-loss order.',
      whatToEnter: 'A positive number measured in full pips (FX) or instrument points/ticks.',
      whereToFind: 'Measured on your price chart using the ruler/crosshair tool between entry and invalidation level.',
      impactOnResults:
        'Inversely proportional to position size: doubling your stop-loss distance halves your calculated lot size.',
      unitsAndConventions:
        'For 5-digit FX quotes, 1 pip = 0.0001 (10 pipettes); for JPY pairs, 1 pip = 0.01 (10 pipettes).',
      commonMisunderstanding:
        'Typing 250 instead of 25 because MT4/MT5 crosshair tools display fractional pipettes (points) rather than full pips.',
    },
    {
      name: 'Entry / Market Price',
      meaning: 'Reference price used to convert pip value (when base currency matches account currency) and calculate notional exposure.',
      whatToEnter: 'Accept the daily reference price or type your exact planned entry price.',
      whereToFind: 'Your live trading chart or broker order ticket.',
      impactOnResults:
        'Affects pip value on pairs like USD/JPY (USD account) and determines notional position value and required margin.',
      unitsAndConventions: 'Decimal price quote matching the selected instrument.',
    },
    {
      name: 'Account Leverage (1 : X)',
      meaning: 'The margin ratio applied by your broker for this instrument class.',
      whatToEnter: 'Enter the denominator X (for example, 30 for 1:30 leverage).',
      whereToFind: 'Your broker account specifications and instrument margin tier schedule.',
      impactOnResults:
        'Does NOT change your position size or stop-loss risk; it strictly determines Required Margin and triggers the jurisdiction leverage-cap notice if exceeded.',
      unitsAndConventions: 'Ratio expressed as 1 : X (minimum 1:1).',
      commonMisunderstanding:
        'Assuming higher leverage increases the lot size recommended by a risk-based position sizer. Risk budget and stop-loss distance drive lot size; leverage only governs margin deposit.',
    },
    {
      name: 'Broker Lot Constraints (Min Lot, Lot Step, Max Ticket)',
      meaning: 'The smallest allowed trade size, valid increment step, and maximum single-ticket volume accepted by your broker.',
      whatToEnter: 'Typical retail FX defaults are Min Lot 0.01, Lot Step 0.01, Max Ticket 100.',
      whereToFind: 'Symbol Specification / Contract Details inside your trading platform.',
      impactOnResults:
        'Theoretical lots are conservatively floored downward to the nearest Lot Step so rounding never pushes you above your risk cap. If theoretical lots fall below Min Lot, Executable Lots displays 0 with a warning.',
      unitsAndConventions: 'Standard lots (1.00 = 1 standard lot).',
    },
    {
      name: 'Include Spread & Commission Inside Risk Budget (Checkbox + Spread + Commission / Lot RT)',
      meaning: 'Optional toggle that reserves spread and round-turn commission inside your risk budget.',
      whatToEnter:
        'Tick the box and enter typical spread (in pips/points) and round-turn commission per 1.00 standard lot in your account currency.',
      whereToFind: 'Your broker’s account type fee schedule (e.g., Raw/ECN vs Standard spread-only).',
      impactOnResults:
        'Adds execution cost per lot to stop-loss risk per lot in the denominator, sizing the trade down slightly so all-in loss remains within target.',
      unitsAndConventions: 'Spread in pips/points; commission in Account Currency per 1.00 lot round-turn.',
    },
  ],
  results: [
    {
      name: 'Executable Position (Floored)',
      kind: 'Metric Card',
      explanation:
        'The highest valid broker order size (in standard lots) that respects your Lot Step and Min/Max constraints without exceeding your target risk.',
      interpretation:
        'Use this figure—not the unrounded theoretical number—when entering volume on your broker ticket. Subtext shows both theoretical lots and active step size.',
    },
    {
      name: 'Actual Risk After Rounding',
      kind: 'Metric Card',
      explanation:
        'The exact monetary loss (and % of equity) you will incur at your stop-loss using the floored executable lot size.',
      interpretation:
        'Always less than or equal to your target risk budget (unless capped or below minimum lot), proving conservative sizing.',
    },
    {
      name: 'Executable Position Units',
      kind: 'Metric Card',
      explanation:
        'The contract unit equivalent of your executable lot size (for example, 40,000 EUR or 37,000 EUR) along with micro-lot count.',
      interpretation:
        'Essential for brokers (such as OANDA or Interactive Brokers) that accept order sizes in raw currency units instead of MT4/MT5 lots.',
    },
    {
      name: 'Value per Pip / Point (Position)',
      kind: 'Metric Card',
      explanation: 'How much your open position gains or loses for each 1-pip or 1-point price move.',
      interpretation:
        'Multiplying this figure by your stop-loss pips (plus execution costs if enabled) reproduces your Actual Risk After Rounding.',
    },
    {
      name: 'Estimated Margin (Executable) & Effective Leverage',
      kind: 'Metric Card',
      explanation:
        'Shows the margin collateral locked by your broker at your entered leverage alongside your true account-level Effective Leverage (Notional ÷ Account Equity).',
      interpretation:
        'If Estimated Margin turns red, your account lacks enough equity to open that lot size at the chosen leverage even if the stop-loss risk is small.',
    },
    {
      name: 'Stop-Loss Distance vs Position Size Chart',
      kind: 'Chart',
      explanation:
        'Plots how holding your monetary risk budget constant scales both Theoretical Lots (dashed gold) and Executable Lots (solid navy) from 0.5× to 3.0× your stop-loss distance.',
      interpretation:
        'Demonstrates the non-linear inverse curve: tightening a stop-loss increases lot size rapidly (and therefore margin demand), while widening a stop reduces lot size smoothly.',
    },
    {
      name: 'Risk Tolerance Comparison Table',
      kind: 'Table',
      explanation:
        'Compares 0.5%, 1.0%, 1.5%, 2.0%, and 3.0% risk budgets at your exact stop-loss distance, showing risk budget, theoretical lots, executable lots, and units side by side.',
      interpretation:
        'Helps you immediately see how stepping risk down from 2% to 1% cuts both position exposure and potential drawdown in half.',
    },
    {
      name: 'Regulatory, Min-Lot, Max-Ticket & Insufficient Margin Notices',
      kind: 'Notice',
      explanation:
        'Contextual warning banners displayed when leverage exceeds your jurisdiction’s retail cap, when OTC CFDs are restricted (e.g., US retail), or when broker volume/margin limits are hit.',
      interpretation:
        'Never ignore a Below Minimum Lot warning—forcing 0.01 lots when theoretical size is 0.004 lots means risking 2.5× more than planned.',
    },
  ],
  workedExamples: [
    {
      id: 'ps-standard-eurusd',
      title: 'Standard 1% Risk Sizing on EUR/USD',
      difficulty: 'Standard',
      scenario:
        'A trader with a $10,000 USD account plans a EUR/USD trade at 1.1000 with a 25-pip stop-loss, risking 1.0% ($100) on a 1:30 retail leverage account.',
      inputsSummary: [
        { label: 'Account', value: '$10,000 USD · 1.0% Risk ($100)' },
        { label: 'Instrument & Price', value: 'EUR/USD @ 1.1000' },
        { label: 'Stop-Loss & Leverage', value: '25 pips · 1:30' },
        { label: 'Constraints', value: 'Min 0.01 · Step 0.01 · Execution costs off' },
      ],
      expectedOutputs: [
        { label: 'Executable Position', value: '0.40 lots (40,000 EUR)' },
        { label: 'Actual Risk After Rounding', value: '$100.00 (1.00%)' },
        { label: 'Estimated Margin (1:30)', value: '$1,466.67' },
        { label: 'Effective Leverage', value: '4.40×' },
      ],
      explanation:
        'One standard lot of EUR/USD moves $10.00 per pip, so a 25-pip stop risks $250.00 per lot. Dividing the $100 risk budget by $250 gives exactly 0.4000 lots (40,000 EUR notional = $44,000, requiring $1,466.67 margin at 1:30).',
      presetPayload: {
        accountCurrency: 'USD',
        accountBalance: 10000,
        riskMode: 'percent',
        riskPercent: 1,
        riskAmount: 100,
        instrumentSymbol: 'EUR/USD',
        instrumentPrice: 1.1,
        stopLossPips: 25,
        leverage: 30,
        minLotSize: 0.01,
        lotStep: 0.01,
        maxLotSize: 100,
        includeExecutionCosts: false,
        spreadPips: 0.8,
        commissionPerLot: 7,
      },
    },
    {
      id: 'ps-advanced-exec-costs',
      title: 'Execution-Cost-Adjusted Sizing & Conservative Floor Rounding',
      difficulty: 'Advanced',
      scenario:
        'Same $10,000 USD account and 1.0% ($100) risk budget on EUR/USD @ 1.1000 with a 25-pip stop-loss, now absorbing a 0.8-pip spread and $7.00 round-turn commission inside the risk cap.',
      inputsSummary: [
        { label: 'Account & Risk', value: '$10,000 USD · 1.0% Risk ($100)' },
        { label: 'Instrument & Stop-Loss', value: 'EUR/USD @ 1.1000 · 25 pips' },
        { label: 'Execution Costs Included', value: 'Yes · 0.8 pips spread + $7.00 RT comm' },
        { label: 'Lot Step', value: '0.01 standard lots' },
      ],
      expectedOutputs: [
        { label: 'Theoretical Position', value: '0.3774 lots' },
        { label: 'Executable Position (Floored)', value: '0.37 lots (37,000 EUR)' },
        { label: 'Actual All-In Risk', value: '$98.05 (0.98%)' },
        { label: 'Included Est. Costs', value: '$5.55' },
      ],
      explanation:
        'Total risk per 1.00 lot rises from $250 to $265 ($250 stop + $8 spread + $7 commission). Dividing $100 by $265 yields 0.3774 theoretical lots, which conservatively floors down to 0.37 lots so all-in loss ($98.05) stays strictly below $100.',
      presetPayload: {
        accountCurrency: 'USD',
        accountBalance: 10000,
        riskMode: 'percent',
        riskPercent: 1,
        riskAmount: 100,
        instrumentSymbol: 'EUR/USD',
        instrumentPrice: 1.1,
        stopLossPips: 25,
        leverage: 30,
        minLotSize: 0.01,
        lotStep: 0.01,
        maxLotSize: 100,
        includeExecutionCosts: true,
        spreadPips: 0.8,
        commissionPerLot: 7,
      },
    },
  ],
  commonMistakes: [
    {
      mistake: 'Entering pipettes instead of full pips for Stop-Loss distance',
      consequence: 'Sizes your trade 10× too small (or, if reversed, 10× too large on manual math).',
      prevention: 'Verify the hint under Entry Price showing 1 pip = 0.0001 (or 0.01 for JPY pairs) before typing.',
    },
    {
      mistake: 'Rounding theoretical lots upward instead of downward',
      consequence: 'Silently pushes real stop-loss exposure above your planned percentage risk limit.',
      prevention: 'Always use the floored Executable Position shown in the navy primary card.',
    },
    {
      mistake: 'Ignoring spread and commission on tight scalping stops',
      consequence: 'On a 5-pip stop, 1.5 pips of combined spread and commission adds 30% extra loss beyond your target budget.',
      prevention: 'Enable "Include spread & commission inside risk budget" whenever stop distances are tight.',
    },
    {
      mistake: 'Assuming a standard stop-loss guarantees exact exit price during news or weekend gaps',
      consequence: 'Slippage during illiquid sessions or market reopenings can widen actual loss beyond the calculated budget.',
      prevention: 'Treat calculated risk as a baseline under normal liquidity and size conservatively ahead of tier-1 announcements.',
    },
  ],
  faqs: [
    {
      question: 'Why does changing Account Leverage not change my recommended lot size?',
      answer:
        'Position sizing is governed strictly by your risk budget and stop-loss distance, not by available leverage. Leverage only determines how much margin collateral is locked to hold that position. Increasing leverage lowers required margin, while lowering leverage may trigger an insufficient-margin alert if your stop-loss is very tight.',
    },
    {
      question: 'Why did Executable Position display 0.00 lots?',
      answer:
        'This occurs when your calculated theoretical size is smaller than the broker’s Min Lot constraint (typically 0.01 lots). Opening 0.01 lots anyway would risk more than your target budget, so the calculator flags a Below Minimum Lot warning rather than silently oversizing your trade.',
    },
    {
      question: 'What is the difference between Account Leverage and Effective Leverage?',
      answer:
        'Account Leverage (for example, 1:30) is the maximum ratio your broker permits. Effective Leverage (Notional Position Value ÷ Account Equity) measures the actual multiple of equity deployed on this trade—for instance, $44,000 notional on a $10,000 account equals 4.40× effective leverage.',
    },
    {
      question: 'Should I use Account Balance or Account Equity as my starting figure?',
      answer:
        'Use Account Equity whenever you already have open positions, because equity reflects unrealised floating profits and losses. Sizing off static balance while carrying floating losses can overstate your true risk capacity.',
    },
  ],
  methodology: {
    overview:
      'Position sizing divides your target monetary risk budget by the total per-lot risk (stop-loss pip distance plus optional execution costs), then conservatively floors the resulting lot volume to your broker’s executable step increment.',
    formulas: [
      {
        label: 'Monetary Risk Budget',
        expression: 'RiskBudget = AccountEquity × (Risk% / 100)  [or Fixed Risk Amount]',
        notes: 'Expressed in your chosen Account Currency.',
      },
      {
        label: 'Risk per 1.00 Standard Lot',
        expression:
          'RiskPerLot = (StopLossPips × PipValuePerLot) + [Optional: (SpreadPips × PipValuePerLot) + RoundTurnCommission]',
        notes: 'PipValuePerLot is converted from quote currency to account currency via active reference rates.',
      },
      {
        label: 'Theoretical & Executable Lots',
        expression: 'TheoreticalLots = RiskBudget / RiskPerLot;  ExecutableLots = floor(TheoreticalLots / LotStep) × LotStep',
        notes: 'Returns 0 if TheoreticalLots < MinLot; caps at MaxTicket if exceeded.',
      },
      {
        label: 'Margin & Effective Leverage',
        expression: 'RequiredMargin = ExecutableNotional / AccountLeverage;  EffectiveLeverage = ExecutableNotional / AccountEquity',
        notes: 'Cross-checked against jurisdiction retail leverage limits where applicable.',
      },
    ],
    conventionsAndRounding: [
      'Conservative floor rounding uses a 1e-9 floating-point tolerance strictly to prevent IEEE-754 truncation errors on exact multiples (e.g., 0.40 ÷ 0.01) without ever rounding upward.',
      'Daily FX reference rates are used for cross-currency conversions unless you override Entry / Market Price on base-matched pairs.',
    ],
  },
  limitationsAndRisks: [
    'Standard stop-loss orders are not guaranteed against slippage during fast markets, thin rollover liquidity, or weekend market gaps; actual realised loss can exceed your planned risk budget.',
    'Broker contract specifications (lot sizes, index point multipliers, and tiered margin rules) vary across legal entities—always confirm symbol specifications inside your broker platform.',
    'This tool models a single isolated position and does not aggregate correlated risk across multiple simultaneous open trades.',
    'Provided strictly for educational and mathematical planning purposes—not financial advice or a trade recommendation.',
  ],
};

export const PROFIT_LOSS_GUIDE: ToolGuideContent = {
  slug: 'profit-loss',
  seoTitle: 'How to Use the Profit / Loss & Risk-Reward Calculator',
  seoDescription:
    'Learn how to calculate gross vs net profit and loss, avoid double-counting Bid/Ask spread, find cost-adjusted breakeven prices, and evaluate statistical expectancy.',
  readingTimeMinutes: 7,
  audienceLevel: 'All Levels',
  keywords: [
    'profit loss calculator guide',
    'risk reward ratio formula',
    'breakeven win rate trading',
    'trading expectancy calculator',
    'cost adjusted breakeven price',
  ],
  relatedToolSlugs: ['position-size', 'pip-value', 'compounding'],
  whatIsThisTool: [
    'The Profit / Loss & Risk-Reward Calculator models the exact financial payoff of a planned Long or Short trade at its Stop-Loss and Take-Profit prices, separating gross price P&L from net P&L after spread and commission.',
    'It calculates your true cost-adjusted breakeven price, net Risk:Reward ratio, minimum breakeven win rate, and per-trade statistical expectancy across your assumed win probability, accompanied by an interactive Gross vs Net Payoff Diagram.',
  ],
  whenToUse: [
    'Before placing an order to confirm that your Take-Profit distance justifies your Stop-Loss risk after deducting broker execution costs.',
    'When evaluating short-term or scalping setups where spread and commission can silently turn a 1:1.5 gross setup into a sub-1:1 net payoff.',
    'When testing what minimum win rate a trading strategy needs to break even mathematically—and whether an assumed win rate produces positive or negative expectancy.',
    'When logging structured pre-trade scenarios into a journal via the Copy Summary feature.',
  ],
  quickStartSteps: [
    {
      stepTitle: 'Choose Trade Direction and Instrument',
      instruction:
        'Select Long (Buy) or Short (Sell) and choose your trading instrument. Switching direction automatically resets indicative SL and TP prices to the correct side of entry.',
    },
    {
      stepTitle: 'Enter Account Details and Position Size',
      instruction:
        'Confirm your Account Currency, Account Balance (for % return calculations), and planned Position Size in standard lots.',
    },
    {
      stepTitle: 'Enter Entry, Stop-Loss, and Take-Profit Prices',
      instruction:
        'Type your exact chart price coordinates for Entry, Stop-Loss, and Take-Profit. Direction warnings alert you automatically if a stop or target sits on the wrong side of entry.',
    },
    {
      stepTitle: 'Configure Spread & Commission Carefully',
      instruction:
        'If your Entry/Exit prices already reflect actual Bid/Ask execution quotes, tick "Entered prices already reflect Bid/Ask spread" to prevent double-counting. Choose Round-Turn or Per Side commission convention.',
    },
    {
      stepTitle: 'Enter Assumed Win Rate and Inspect Expectancy',
      instruction:
        'Set a realistic assumed win rate (%) to inspect Statistical Expectancy per trade and study the Gross vs Net Payoff Diagram.',
    },
  ],
  inputs: [
    {
      name: 'Trade Direction (Long / Short)',
      meaning: 'Indicates whether you are buying (profiting when price rises) or selling (profiting when price falls).',
      whatToEnter: 'Select Long (Buy) or Short (Sell).',
      whereToFind: 'Your trade setup hypothesis.',
      impactOnResults:
        'Determines P&L sign, direction of cost-adjusted breakeven shift, and validates whether SL and TP are positioned on expected sides of entry.',
      unitsAndConventions: 'Long = +1 directional sign; Short = −1 directional sign.',
    },
    {
      name: 'Trading Instrument, Account Currency & Account Balance',
      meaning: 'Defines contract multiplier, pip value conversion, and the equity denominator for percentage P&L impact.',
      whatToEnter: 'Select your instrument and account currency, then enter current account balance.',
      whereToFind: 'Broker platform Market Watch and Account Summary.',
      impactOnResults:
        'Scales currency conversion of pip value and computes Net Profit % and Net Loss % of account.',
      unitsAndConventions: 'Standard symbol, ISO currency code, positive balance.',
    },
    {
      name: 'Position Size (Lots)',
      meaning: 'Planned trade volume in standard lots.',
      whatToEnter: 'A positive lot size (e.g., 0.10, 0.50, 1.00).',
      whereToFind: 'Calculated in the Position Size Calculator or planned directly.',
      impactOnResults:
        'Linearly scales gross P&L, spread cost, commission cost, net P&L, and monetary expectancy; does not alter Risk:Reward ratio or breakeven win rate.',
      unitsAndConventions: 'Standard lots (1.00 = full standard contract).',
    },
    {
      name: 'Entry Price, Stop-Loss & Take-Profit',
      meaning: 'Exact price levels defining trade entry, protective stop, and profit target.',
      whatToEnter: 'Positive decimal prices matching the instrument’s quoting scale.',
      whereToFind: 'Your charting platform or broker order ticket.',
      impactOnResults:
        'Establishes Stop-Loss distance, Take-Profit distance, gross payoff, and payoff chart axis coordinates.',
      unitsAndConventions: 'Instrument market price units.',
      commonMisunderstanding:
        'Forgetting to update Stop-Loss and Take-Profit after manually changing Entry Price, resulting in a directional warning.',
    },
    {
      name: 'Entered Prices Already Reflect Bid/Ask Spread (Checkbox)',
      meaning: 'Controls whether spread cost is deducted separately or treated as already embedded in your entered prices.',
      whatToEnter:
        'Leave unchecked when entering mid-chart prices (so Spread pips are deducted). Tick the checkbox when entering exact Ask entry / Bid exit (Long) or Bid entry / Ask exit (Short) quotes.',
      whereToFind: 'Depends on whether your chart displays Mid, Bid-only, or Bid+Ask lines.',
      impactOnResults:
        'When ticked, Spread Cost is set to 0 so you never accidentally charge yourself the spread twice.',
      unitsAndConventions: 'Boolean toggle.',
    },
    {
      name: 'Commission Convention (Round-Turn vs Per Side ×2) & Spread / Commission Inputs',
      meaning: 'Specifies how your broker quotes trading commissions and typical spread width.',
      whatToEnter:
        'Select Per Side if your broker advertises "$3.50 per side" (automatically doubled to $7.00 round-turn), or Round-Turn if quoting total open+close fee.',
      whereToFind: 'Your broker’s account fee table.',
      impactOnResults:
        'Total Trading Costs are subtracted from Gross Profit and added to Gross Loss, shifting Net Risk:Reward and Breakeven Win Rate.',
      unitsAndConventions: 'Spread in pips/points; commission in Account Currency per 1.00 lot.',
    },
    {
      name: 'Assumed Win Rate (for Expectancy)',
      meaning: 'Hypothetical percentage of similar trades expected to hit Take-Profit rather than Stop-Loss.',
      whatToEnter: 'A number from 0% to 100% (ideally grounded in backtested or journaled data).',
      whereToFind: 'Historical trade journal or strategy backtest.',
      impactOnResults:
        'Feeds the statistical expectancy formula: (Win% × Net Profit) − ((1 − Win%) × Net Loss).',
      unitsAndConventions: 'Percentage (%).',
    },
  ],
  results: [
    {
      name: 'Net Profit at Target & Net Loss at Stop-Loss',
      kind: 'Metric Card',
      explanation:
        'Shows exact net monetary gain at Take-Profit and net monetary loss at Stop-Loss after deducting spread and commission, with gross figures and % of account balance in subtext.',
      interpretation:
        'Notice that execution costs reduce net profit AND enlarge net loss—meaning costs hit both sides of your Risk:Reward equation.',
    },
    {
      name: 'Net Risk : Reward',
      kind: 'Metric Card',
      explanation:
        'Ratio of Net Profit to Net Loss (expressed as 1 : X). Displays "Unfavourable" if execution costs consume or exceed gross target profit.',
      interpretation:
        'Always judge trade quality on Net Risk:Reward rather than Gross chart distance, especially on narrow targets.',
    },
    {
      name: 'Cost-Adjusted Breakeven Price',
      kind: 'Metric Card',
      explanation:
        'The exact market price your trade must reach merely to cover spread and commission (zero net P&L).',
      interpretation:
        'For Long trades, breakeven sits above Entry; for Short trades, breakeven sits below Entry.',
    },
    {
      name: 'Breakeven Win Rate',
      kind: 'Metric Card',
      explanation:
        'The mathematical minimum win percentage required over a large sample of identical trades to achieve zero net expectancy.',
      interpretation:
        'At 1:2 net R:R you need 33.3% wins; at 1:1.83 net R:R you need 35.3%. Displays "Unreachable" if Net Profit ≤ 0.',
    },
    {
      name: 'Statistical Expectancy per Trade',
      kind: 'Metric Card',
      explanation:
        'Average net monetary gain or loss per trade over many repetitions assuming your entered win rate and exact SL/TP outcomes.',
      interpretation:
        'Positive green expectancy means your assumed win rate exceeds the breakeven win rate; red negative expectancy means the setup loses money over time.',
    },
    {
      name: 'Gross vs Net Payoff Diagram',
      kind: 'Chart',
      explanation:
        'Plots linear Gross P&L (dashed steel blue) alongside Net P&L after costs (solid navy) across Stop-Loss, Entry, Cost-Adjusted Breakeven, and Take-Profit, with a gold zero-P&L reference line.',
      interpretation:
        'The vertical gap between the two parallel lines visually reveals the exact monetary drag imposed by spread and commission across the entire trade.',
    },
    {
      name: 'Directional & Cost-Elimination Warnings',
      kind: 'Notice',
      explanation:
        'Highlights if Stop-Loss or Take-Profit is placed on the wrong side of Entry, or if total execution costs completely wipe out gross profit.',
      interpretation:
        'Correct inverted price levels before relying on the risk-reward or expectancy metrics.',
    },
  ],
  workedExamples: [
    {
      id: 'pl-standard-long',
      title: 'Standard EUR/USD Long (1:2 Gross Setup After Costs)',
      difficulty: 'Standard',
      scenario:
        'A 1.00 lot EUR/USD Long trade on a $10,000 USD account entering at 1.1000, Stop-Loss at 1.0975 (25 pips), Take-Profit at 1.1050 (50 pips), with 0.8-pip spread, $7.00 round-turn commission, and 45% assumed win rate.',
      inputsSummary: [
        { label: 'Setup', value: 'Long 1.00 lot EUR/USD · $10,000 USD balance' },
        { label: 'Prices', value: 'Entry 1.1000 · SL 1.0975 (25p) · TP 1.1050 (50p)' },
        { label: 'Costs', value: '0.8 pips spread ($8) + $7 RT comm = $15 total' },
        { label: 'Assumed Win Rate', value: '45%' },
      ],
      expectedOutputs: [
        { label: 'Net Profit / Net Loss', value: '$485.00 (+4.85%) / -$265.00 (-2.65%)' },
        { label: 'Net Risk : Reward', value: '1 : 1.83 (down from 1 : 2.00 gross)' },
        { label: 'Cost-Adjusted Breakeven', value: '1.10015' },
        { label: 'Breakeven Win Rate & Expectancy', value: '35.3% · +$72.50 / trade' },
      ],
      explanation:
        'Gross profit ($500) minus $15 costs leaves $485 net; gross loss ($250) plus $15 costs equals $265 net. That compresses 1:2 gross R:R down to 1:1.83 net, raising breakeven win rate from 33.3% to 35.3%. At 45% wins, expectancy is (0.45 × $485) − (0.55 × $265) = +$72.50.',
      presetPayload: {
        direction: 'long',
        instrumentSymbol: 'EUR/USD',
        accountCurrency: 'USD',
        accountBalance: 10000,
        lots: 1.0,
        entryPrice: 1.1,
        stopLossPrice: 1.0975,
        takeProfitPrice: 1.105,
        spreadPips: 0.8,
        spreadAlreadyInPrices: false,
        commissionMode: 'round_turn',
        commissionPerLot: 7.0,
        expectedWinRate: 45,
      },
    },
    {
      id: 'pl-short-spread-included',
      title: 'Short Setup with Bid/Ask Spread Already in Prices & Per-Side Commission',
      difficulty: 'Advanced',
      scenario:
        'A 0.50 lot EUR/USD Short trade where entered Bid/Ask execution prices already capture the spread, paying $3.50 per side commission, targeting 60 pips against a 30-pip stop.',
      inputsSummary: [
        { label: 'Setup', value: 'Short 0.50 lots EUR/USD · $10,000 USD balance' },
        { label: 'Prices', value: 'Entry 1.1000 · SL 1.1030 (30p) · TP 1.0940 (60p)' },
        { label: 'Costs', value: 'Spread in prices (checked) · $3.50/side comm ($3.50 total)' },
        { label: 'Assumed Win Rate', value: '40%' },
      ],
      expectedOutputs: [
        { label: 'Net Profit / Net Loss', value: '$296.50 / -$153.50' },
        { label: 'Net Risk : Reward', value: '1 : 1.93' },
        { label: 'Cost-Adjusted Breakeven', value: '1.09993' },
        { label: 'Breakeven Win Rate & Expectancy', value: '34.1% · +$26.50 / trade' },
      ],
      explanation:
        'Because spread is already reflected in prices, spread deduction is $0 and only round-turn commission ($3.50 × 2 × 0.50 = $3.50) is deducted. For a Short, breakeven shifts slightly below entry to 1.09993.',
      presetPayload: {
        direction: 'short',
        instrumentSymbol: 'EUR/USD',
        accountCurrency: 'USD',
        accountBalance: 10000,
        lots: 0.5,
        entryPrice: 1.1,
        stopLossPrice: 1.103,
        takeProfitPrice: 1.094,
        spreadPips: 0.8,
        spreadAlreadyInPrices: true,
        commissionMode: 'per_side',
        commissionPerLot: 3.5,
        expectedWinRate: 40,
      },
    },
  ],
  commonMistakes: [
    {
      mistake: 'Double-counting the Bid/Ask spread',
      consequence: 'Understates net profit and overstates net loss if you enter live Ask/Bid prices AND still leave Spread > 0 unchecked.',
      prevention: 'Tick "Entered prices already reflect Bid/Ask spread" whenever your prices come from real Ask/Bid execution lines.',
    },
    {
      mistake: 'Entering per-side commission while Round-Turn mode is selected',
      consequence: 'Halves your real commission expense and artificially inflates expectancy.',
      prevention: 'Check whether your broker quotes "$3.50 per side" or "$7.00 round-turn" and match the segmented toggle.',
    },
    {
      mistake: 'Treating assumed win rate as a guaranteed forecast',
      consequence: 'Overconfidence when real market win rates fluctuate across changing volatility regimes.',
      prevention: 'Stress-test expectancy across a range of lower win rates (e.g., 5–10 percentage points below backtest averages).',
    },
  ],
  faqs: [
    {
      question: 'Why does my net Risk:Reward ratio look worse than my chart’s TP-to-SL distance?',
      answer:
        'Chart rulers measure gross distance only. Real trading costs (spread and commission) simultaneously subtract from your winner and add to your loser, compressing the ratio—especially on tight stop/target distances.',
    },
    {
      question: 'What does "Unreachable" mean for Breakeven Win Rate?',
      answer:
        'If trading costs equal or exceed your gross target profit, even winning 100% of trades cannot produce positive net profit. You must widen the target or reduce transaction costs.',
    },
    {
      question: 'Does this calculator include overnight swap financing?',
      answer:
        'No. This tool models execution-level spread and commission costs. If you intend to hold a position past the daily rollover cutoff (typically 17:00 New York time), estimate carry separately in the Swap & Overnight Financing Calculator.',
    },
  ],
  methodology: {
    overview:
      'Gross P&L is derived from directional pip distance multiplied by position pip value, then adjusted for round-turn execution costs to determine net outcomes, breakeven price, net Risk:Reward, and statistical expectancy.',
    formulas: [
      {
        label: 'Gross Profit & Gross Loss',
        expression: 'GrossProfit = ((TP − Entry) × Sign / PipSize) × PositionPipValue;  GrossLoss = ((Entry − SL) × Sign / PipSize) × PositionPipValue',
        notes: 'Sign = +1 for Long, −1 for Short.',
      },
      {
        label: 'Net Outcomes & Cost-Adjusted Breakeven',
        expression: 'NetProfit = GrossProfit − Costs;  NetLoss = |GrossLoss| + Costs;  Breakeven = Entry + Sign × (Costs / PositionPipValue) × PipSize',
        notes: 'Costs = (SpreadAlreadyInPrices ? 0 : SpreadPips × PositionPipValue) + (Commission × ModeMultiplier × Lots).',
      },
      {
        label: 'Net R:R, Breakeven Win Rate & Expectancy',
        expression: 'RR = NetProfit / NetLoss;  BreakevenWin% = 100 / (1 + RR);  Expectancy = (WinProb × NetProfit) − ((1 − WinProb) × NetLoss)',
        notes: 'Valid when NetProfit > 0 and NetLoss > 0.',
      },
    ],
    conventionsAndRounding: [
      'When Spread Already In Prices is enabled, spread cost is forced to zero without deleting your saved spread input.',
      'Payoff diagram points are automatically sorted ascending by price across Stop-Loss, Entry, Cost-Adjusted Breakeven, and Take-Profit.',
    ],
  },
  limitationsAndRisks: [
    'Assumes exact fills at Entry, Stop-Loss, and Take-Profit without slippage, partial fills, or widened spreads during news releases.',
    'Excludes overnight swap financing, dividend adjustments on equity indices, and account currency conversion spreads on non-account-currency profits.',
    'Expectancy is a mathematical average across many independent trades and says nothing about the outcome or losing streak length of your next few trades.',
  ],
};

export const COMPOUNDING_GUIDE: ToolGuideContent = {
  slug: 'compounding',
  seoTitle: 'How to Use the Compounding & Drawdown Recovery Calculator',
  seoDescription:
    'Guide to multi-frequency capital compounding, nominal vs effective annual rates, beginning vs end-of-period contributions, negative-return stress tests, CSV exports, and drawdown recovery asymmetry.',
  readingTimeMinutes: 8,
  audienceLevel: 'All Levels',
  keywords: [
    'trading compounding calculator guide',
    'drawdown recovery formula',
    'nominal vs effective annual return',
    'annuity due vs ordinary compounding',
    'compounding csv export',
  ],
  relatedToolSlugs: ['position-size', 'profit-loss', 'margin-leverage'],
  whatIsThisTool: [
    'The Compounding & Drawdown Recovery Calculator combines two complementary capital-planning sub-tools: a flexible Capital Compounding Schedule (with recurring contributions, simple non-compounded benchmark, and CSV export) and an Asymmetric Drawdown Recovery Calculator.',
    'Together, they illustrate both sides of geometric account math: how consistent reinvested returns diverge from simple linear growth over time, and why large percentage drawdowns require disproportionately massive percentage gains just to return to breakeven.',
  ],
  whenToUse: [
    'When modelling long-term capital growth trajectories across daily, weekly, monthly, quarterly, semi-annual, annual, or custom compounding cadences.',
    'When comparing how adding recurring deposits at the beginning versus the end of each period affects final equity.',
    'When stress-testing negative per-period returns (e.g., −5% per month) to see how geometric equity decay behaves compared with simple linear losses.',
    'When setting hard maximum drawdown rules by inspecting the exact recovery percentage needed after a −10%, −25%, −50%, or −75% equity drop.',
  ],
  quickStartSteps: [
    {
      stepTitle: 'Choose Sub-Tool Mode',
      instruction:
        'Select either Capital Compounding Schedule or Drawdown Recovery Calculator using the top segmented switch.',
    },
    {
      stepTitle: 'Set Starting Capital, Cadence & Horizon (Compounding Tab)',
      instruction:
        'Pick your Account Currency, Starting Capital, Compounding Frequency (e.g., Monthly 12/yr or Daily Trading 252/yr), and Projection Horizon plus Horizon Unit.',
    },
    {
      stepTitle: 'Choose Return Rate Mode and Rate %',
      instruction:
        'Select whether your return figure is Per Period %, Annual Nominal % (divided by n), or Annual Effective % ((1+r)^(1/n) − 1). Negative percentages are supported for stress testing.',
    },
    {
      stepTitle: 'Configure Optional Recurring Contributions',
      instruction:
        'Enter any Recurring Contribution, select its cadence (Every Period, Monthly, Quarterly, or Annually), and pick End of Period (Ordinary) or Beginning of Period (Annuity Due).',
    },
    {
      stepTitle: 'Inspect Chart, Paginated Schedule, and Export CSV',
      instruction:
        'Review Compounded vs Simple Balance, browse pages of the schedule table (24 rows per page), or click Export CSV for spreadsheet analysis.',
    },
    {
      stepTitle: 'Test Drawdown Asymmetry (Drawdown Tab)',
      instruction:
        'Switch to Drawdown Recovery Calculator, type any drawdown from 0.1% to 100% (or click a quick preset button), and review the non-linear recovery curve and reference table.',
    },
  ],
  inputs: [
    {
      name: 'Sub-Tool Mode (Capital Compounding Schedule / Drawdown Recovery Calculator)',
      meaning: 'Switches between the multi-period growth engine and the drawdown-to-breakeven asymmetry tool.',
      whatToEnter: 'Click the tab matching your analysis.',
      whereToFind: 'Top of the calculator workspace.',
      impactOnResults: 'Switches input panel, KPI cards, chart, and summary text.',
      unitsAndConventions: 'Two independent sub-tools whose inputs persist while switching tabs.',
    },
    {
      name: 'Account Currency & Starting Capital',
      meaning: 'Display currency and initial capital base at Period 0.',
      whatToEnter: 'Choose any of the 25 supported currencies and a positive starting amount.',
      whereToFind: 'Your planned initial trading or investment allocation.',
      impactOnResults: 'Sets the opening balance of Period 1 and scales all monetary figures.',
      unitsAndConventions: 'Currency code and positive monetary amount.',
    },
    {
      name: 'Compounding Frequency & Custom Periods / Year',
      meaning: 'How many times per year returns are compounded onto accumulated equity.',
      whatToEnter:
        'Choose Daily Calendar (365/yr), Daily Trading (252/yr), Weekly (52/yr), Monthly (12/yr), Quarterly (4/yr), Semi-Annual (2/yr), Annual (1/yr), or Custom (1–365/yr).',
      whereToFind: 'Matches your account review or position-resizing frequency.',
      impactOnResults:
        'Determines periodsPerYear (n), converting calendar horizons (Years/Months/Weeks/Days) into total periods and converting annual return rates into per-period rates.',
      unitsAndConventions: 'Periods per year (n ∈ [1, 365]).',
    },
    {
      name: 'Projection Horizon & Horizon Unit',
      meaning: 'Total length of the projection expressed in Compounding Periods, Calendar Days, Weeks, Months, or Years.',
      whatToEnter: 'Enter a positive duration such that the resulting total compounding periods fall between 1 and 2,000.',
      whereToFind: 'Your planning timeframe.',
      impactOnResults: 'Controls how many rows are generated in the schedule and plotted on the growth chart.',
      unitsAndConventions: 'Converted into integer periods (max 2,000 periods).',
    },
    {
      name: 'Return Rate Mode (Per Period % / Annual Nominal % / Annual Effective %) & Rate Input',
      meaning: 'Defines how your entered percentage return is translated into each compounding step.',
      whatToEnter:
        'Use Per Period % when entering e.g. +2% per month directly; use Annual Nominal % for APR divided equally by n; use Annual Effective % (APY/EAR) when targeting an exact yearly compounded rate.',
      whereToFind: 'Your illustrative scenario or benchmark rate.',
      impactOnResults:
        'Nominal 12% monthly gives 1.000%/month (12.68% effective annual); Effective 12% monthly gives 0.949%/month (exact 12.00% annual). Accepts negative values (> −100%) for drawdown decay testing.',
      unitsAndConventions: 'Percentage (%) strictly greater than −100%.',
      commonMisunderstanding:
        'Confusing Annual Nominal % with Annual Effective %—nominal divided by n compounds to a higher effective annual figure when n > 1.',
    },
    {
      name: 'Recurring Contribution, Contribution Cadence & Timing (End vs Beginning)',
      meaning: 'Optional periodic cash deposits added to the account over time.',
      whatToEnter:
        'Enter 0 for no additions, or a positive deposit with its cadence (Every Period, Monthly, Quarterly, Annually) and timing.',
      whereToFind: 'Your planned savings or capital-funding schedule.',
      impactOnResults:
        'Beginning of Period (Annuity Due) deposits participate in that period’s return immediately; End of Period (Ordinary) deposits begin compounding on the next period.',
      unitsAndConventions: 'Non-negative currency amount per contribution event.',
    },
    {
      name: 'Account Drawdown Percentage (Drawdown Tab)',
      meaning: 'Peak-to-trough percentage loss sustained by an account.',
      whatToEnter: 'Any percentage from 0.1% to 100%, or click one of the quick presets (-10% through -100%).',
      whereToFind: 'Account equity curve peak-to-trough decline or max-drawdown rule.',
      impactOnResults:
        'Computes remaining equity (100% − DD) and exact recovery gain required (DD ÷ Remaining). At 100%, explicitly flags mathematical impossibility.',
      unitsAndConventions: 'Percentage (%) between 0.1 and 100.',
    },
  ],
  results: [
    {
      name: 'Projected Final Balance, Total Net Return & Compounding Advantage',
      kind: 'Metric Card',
      explanation:
        'Displays final compounded balance, net monetary profit/loss over total invested capital, and Compounding Advantage (Compounded Balance minus Simple Non-Compounded Balance).',
      interpretation:
        'Under positive returns, Compounding Advantage is positive because gains earn returns on gains. Under negative returns, Compounding Advantage is ALSO positive because geometric losses shrink the base rather than subtracting linearly from original principal.',
    },
    {
      name: 'Compounded Balance vs Non-Compounded Simple Balance Chart',
      kind: 'Chart',
      explanation:
        'Compares the compounded equity curve (solid navy) against a simple non-compounded benchmark (dashed gold). Schedules over 80 periods are cleanly downsampled for chart clarity while retaining all exact rows in the table and CSV.',
      interpretation:
        'Visually separates the contribution of capital additions and linear returns from true compounding acceleration.',
    },
    {
      name: 'Paginated Period-by-Period Schedule & Export CSV',
      kind: 'Table',
      explanation:
        'Lists Period #, Starting Balance, Contribution, Period Profit/Loss, Ending Balance, and Cumulative Net Return % (24 rows per page). Export CSV downloads all periods (up to 2,000 rows) including the Simple Non-Compounded Balance column.',
      interpretation:
        'Allows auditing every single step of the projection in Excel, Google Sheets, or an independent audit.',
    },
    {
      name: 'Drawdown Recovery Metrics, Non-Linear Curve & Reference Table',
      kind: 'Chart',
      explanation:
        'Displays Remaining Capital %, Gain Required to Break Even, a curve from −5% to −90% (highlighting +100% at −50% drawdown), and a quick reference table including the explicit −100% total-loss row.',
      interpretation:
        'Illustrates why protecting against deep drawdowns is mathematically far more powerful than chasing extreme monthly returns.',
    },
  ],
  workedExamples: [
    {
      id: 'cmp-standard-monthly',
      title: '12-Month Compounding at 2% per Month with $500 Contributions',
      difficulty: 'Standard',
      scenario:
        'Starting with $10,000 USD, modelling a hypothetical +2.0% monthly return for 12 months while contributing $500 at the end of every month.',
      inputsSummary: [
        { label: 'Starting Capital & Cadence', value: '$10,000 USD · Monthly (12/yr)' },
        { label: 'Horizon & Return', value: '12 Months · +2.0% Per Period' },
        { label: 'Contributions', value: '$500 Every Period · End of Period (Ordinary)' },
      ],
      expectedOutputs: [
        { label: 'Projected Final Balance', value: '$19,388.46' },
        { label: 'Simple Non-Compounded Balance', value: '$19,060.00' },
        { label: 'Compounding Advantage', value: '$328.46' },
        { label: 'Implied Annual Effective Rate', value: '26.82%' },
      ],
      explanation:
        'Total invested capital is $16,000 ($10,000 initial + $6,000 contributions). Compounding adds $3,388.46 net profit (+21.2% on total invested), outperforming the simple non-compounded equivalent ($19,060.00) by $328.46.',
      presetPayload: {
        activeTab: 'compounding',
        currency: 'USD',
        startingCapital: 10000,
        compoundingFrequency: 'monthly',
        durationValue: 12,
        durationUnit: 'months',
        returnMode: 'per_period',
        returnRateInput: 2,
        periodicContribution: 500,
        contributionFrequency: 'per_period',
        contributionTiming: 'end',
      },
    },
    {
      id: 'cmp-negative-stress',
      title: 'Negative-Return Stress Test (−5% per Month for 6 Months)',
      difficulty: 'Advanced',
      scenario:
        'Stress-testing a $10,000 USD account experiencing six consecutive −5.0% monthly losses with no additional deposits.',
      inputsSummary: [
        { label: 'Starting Capital & Cadence', value: '$10,000 USD · Monthly' },
        { label: 'Horizon & Return', value: '6 Months · −5.0% Per Period' },
        { label: 'Contributions', value: '$0' },
      ],
      expectedOutputs: [
        { label: 'Compounded Ending Balance', value: '$7,350.92 (−26.5%)' },
        { label: 'Simple Linear Equivalent', value: '$7,000.00 (−30.0%)' },
        { label: 'Difference (Geometric Cushion)', value: '+$350.92' },
      ],
      explanation:
        'Because each −5% loss applies to a smaller remaining balance ($10,000 → $9,500 → $9,025…), compounded equity ends at $7,350.92 rather than falling linearly by $500 × 6 to $7,000.00.',
      presetPayload: {
        activeTab: 'compounding',
        currency: 'USD',
        startingCapital: 10000,
        compoundingFrequency: 'monthly',
        durationValue: 6,
        durationUnit: 'months',
        returnMode: 'per_period',
        returnRateInput: -5,
        periodicContribution: 0,
        contributionFrequency: 'per_period',
        contributionTiming: 'end',
      },
    },
    {
      id: 'cmp-drawdown-50',
      title: '50% Drawdown Asymmetry Verification',
      difficulty: 'Standard',
      scenario:
        'Switching to the Drawdown Recovery tab to measure the recovery gain required after losing half (50%) of account equity.',
      inputsSummary: [
        { label: 'Sub-Tool Mode', value: 'Drawdown Recovery Calculator' },
        { label: 'Drawdown Sustained', value: '50%' },
      ],
      expectedOutputs: [
        { label: 'Remaining Capital', value: '50.0% of peak equity' },
        { label: 'Gain Required to Break Even', value: '+100.0%' },
      ],
      explanation:
        'Dropping from $10,000 to $5,000 is a −50% drawdown, but climbing from $5,000 back to $10,000 requires doubling the remaining $5,000 (+100.0%). At −100% drawdown, recovery is mathematically impossible without injecting new capital.',
      presetPayload: {
        activeTab: 'drawdown',
        drawdownInput: 50,
      },
    },
  ],
  commonMistakes: [
    {
      mistake: 'Assuming constant positive monthly returns reflect real trading',
      consequence: 'Real trading returns are volatile; volatility drag reduces realised geometric growth compared with an arithmetic average return.',
      prevention: 'Treat constant-rate schedules as mathematical benchmarks and test negative/drawdown scenarios alongside optimistic ones.',
    },
    {
      mistake: 'Mixing up Annual Nominal % and Annual Effective %',
      consequence: 'Entering 12% in Annual Nominal with Monthly compounding actually compounds at 12.68% effective per year.',
      prevention: 'Always check the "Implied annual effective rate" displayed in the chart subtitle.',
    },
    {
      mistake: 'Ignoring sequence-of-returns risk and contribution timing',
      consequence: 'Early losses on a larger balance hurt far more than late losses.',
      prevention: 'Pair compounding projections with strict per-trade risk limits in the Position Size Calculator.',
    },
  ],
  faqs: [
    {
      question: 'Why is the Compounded Balance higher than the Simple Balance when I enter a negative return?',
      answer:
        'In simple linear math, a −5% return on $10,000 subtracts a constant $500 every period ($7,000 after 6 periods). In compounded math, each −5% loss applies to the smaller remaining balance, leaving $7,350.92. That cushion is why strict proportional risk sizing slows equity decay during losing streaks.',
    },
    {
      question: 'What is the difference between Beginning of Period and End of Period contributions?',
      answer:
        'Beginning of Period (Annuity Due) adds the contribution before applying that period’s return, so every deposit earns one extra period of compounding. End of Period (Ordinary) applies the return to the starting balance first and adds the contribution afterwards.',
    },
    {
      question: 'Why does a 100% drawdown display "Impossible" instead of infinity?',
      answer:
        'When 100% of equity is lost, remaining capital equals zero. Multiplying zero by any finite percentage gain still equals zero, so recovery requires an external capital injection.',
    },
  ],
  methodology: {
    overview:
      'Compounding iterates period-by-period up to 2,000 periods, tracking both compounded equity and a non-compounded simple baseline; Drawdown Recovery computes exact reciprocal break-even math.',
    formulas: [
      {
        label: 'Per-Period Effective Rate (r_p)',
        expression:
          'Per Period: r / 100  |  Annual Nominal: (r / 100) / n  |  Annual Effective: (1 + r / 100)^(1/n) − 1',
        notes: 'Where n is periods per year from the selected Compounding Frequency.',
      },
      {
        label: 'Period Update (End vs Beginning Timing)',
        expression:
          'End: Balance_t = Balance_{t-1} × (1 + r_p) + C_t  |  Beginning: Balance_t = (Balance_{t-1} + C_t) × (1 + r_p)',
        notes: 'Floored at 0 if losses ever wipe out equity.',
      },
      {
        label: 'Drawdown Recovery Formula',
        expression: 'RequiredGain% = [Drawdown% / (100 − Drawdown%)] × 100',
        notes: 'Undefined / mathematically impossible at Drawdown% = 100%.',
      },
    ],
    conventionsAndRounding: [
      'Calendar horizons convert to integer periods via rounding against periodsPerYear (capped at 2,000 periods to preserve browser responsiveness).',
      'CSV exports format monetary columns to 2 decimal places for direct spreadsheet compatibility.',
    ],
  },
  limitationsAndRisks: [
    'Constant-return projections are purely mathematical illustrations; real financial markets experience losing streaks, volatility drag, taxes, brokerage fees, and slippage.',
    'Does not account for capital gains tax, withholding taxes, inflation erosion, or withdrawal liquidity constraints.',
    'Not a forecast, guarantee, or financial planning recommendation.',
  ],
};
