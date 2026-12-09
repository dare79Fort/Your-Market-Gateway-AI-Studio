import type { LearningPathway, ToolGuideContent } from './types.ts';

export const PIVOT_FIBONACCI_GUIDE: ToolGuideContent = {
  slug: 'pivot-fibonacci',
  seoTitle: 'How to Use the Pivot Points & Fibonacci Calculator',
  seoDescription:
    'Step-by-step guide to Classic, Woodie, Camarilla, and DeMark pivot points, OHLC validation rules, price decimal precision, and two-point Fibonacci retracements and extensions.',
  readingTimeMinutes: 7,
  audienceLevel: 'All Levels',
  keywords: [
    'pivot points calculator guide',
    'classic woodie camarilla demark pivots',
    'fibonacci retracement extension calculator',
    'two point vs three point fibonacci',
    'support resistance price ladder',
  ],
  relatedToolSlugs: ['market-sessions', 'profit-loss', 'position-size'],
  whatIsThisTool: [
    'The Pivot Points & Fibonacci Calculator provides two mathematical price-level sub-tools: a 4-Method Pivot Points engine (Classic/Floor, Woodie, Camarilla, and DeMark calculated simultaneously from prior-period OHLC prices) and a Fibonacci Retracement & Two-Point Extension engine for uptrend and downtrend swings.',
    'Both modes include an interactive vertical Price Level Ladder chart, configurable decimal precision (2 to 5 decimals for Gold, Indices, JPY, or 5-digit FX), and clean copyable summaries for charting platforms.',
  ],
  whenToUse: [
    'Before the London or New York session open to map prior-day Daily (or Weekly) support and resistance reference levels across all four pivot conventions simultaneously.',
    'When comparing how tighter intraday Camarilla S3/R3 mean-reversion levels align with broader Classic Floor S1/R1 levels.',
    'When identifying mathematical pullback zones (23.6%, 38.2%, 50.0%, 61.8%, 78.6%) and two-point range extension projections (127.2%, 161.8%, 200.0%, 261.8%) after a clear swing move.',
    'When calibrating potential stop-loss and take-profit reference zones before entering them into the Profit/Loss or Position Size Calculator.',
  ],
  quickStartSteps: [
    {
      stepTitle: 'Choose Pivot Points or Fibonacci Mode & Set Price Decimals',
      instruction:
        'Toggle between Pivot Points (4 Methods) and Fibonacci Retracements & Extensions, and pick Price Decimals matching your asset (2 for Gold/Indices, 3 for JPY, 4 or 5 for FX).',
    },
    {
      stepTitle: 'Enter Prior-Period OHLC Prices (Pivot Mode)',
      instruction:
        'Enter Prior High (H), Prior Low (L), Prior Close (C), and Prior Open (O — required by DeMark). Make sure Low ≤ Open ≤ High and Low ≤ Close ≤ High.',
    },
    {
      stepTitle: 'Select Your Chart Ladder Method',
      instruction:
        'Use the Chart Ladder Method switcher (Classic, Woodie, Camarilla, or DeMark) to plot that method on the interactive vertical ladder while all four methods remain visible in the comparison table below.',
    },
    {
      stepTitle: 'Enter Swing Direction & Coordinates (Fibonacci Mode)',
      instruction:
        'Select Uptrend (Low → High) or Downtrend (High → Low), enter Swing High and Swing Low (High must strictly exceed Low), and inspect both the Retracement and Extension tables.',
    },
    {
      stepTitle: 'Inspect Hover Coordinates & Copy Summary',
      instruction:
        'Hover or click levels on the Price Ladder to inspect exact coordinates and click Copy Summary to transfer levels into your charting notes.',
    },
  ],
  inputs: [
    {
      name: 'Mode Selector (Pivot Points vs Fibonacci) & Price Decimals',
      meaning: 'Switches between prior-period OHLC pivots and swing-based Fibonacci ratios, and sets display rounding precision.',
      whatToEnter: 'Pick your mode and choose 2 (Gold/Indices), 3 (JPY Pairs), 4 (Standard FX), or 5 (5-Digit FX) decimals.',
      whereToFind: 'Top toolbar of the calculator.',
      impactOnResults: 'Changes formatted decimal precision across the Price Ladder, tables, and Copy Summary output.',
      unitsAndConventions: 'Integer decimals (2, 3, 4, or 5).',
    },
    {
      name: 'Prior High (H), Prior Low (L), Prior Close (C) & Prior Open (O)',
      meaning: 'Completed candlestick OHLC coordinates from the prior Daily, Weekly, or Monthly session.',
      whatToEnter: 'Positive prices obeying strict OHLC consistency: Low ≤ Close ≤ High and Low ≤ Open ≤ High.',
      whereToFind: 'Hover over the previous completed Daily/Weekly bar on your broker chart (note: use completed New York close candles for standard FX daily pivots).',
      impactOnResults:
        'Feeds Classic, Woodie, Camarilla, and DeMark formulas simultaneously. Prior Open is used exclusively by DeMark’s conditional X formula (comparing Close vs Open).',
      unitsAndConventions: 'Instrument market price units.',
      commonMisunderstanding:
        'Entering an unfinished live candle’s current high/low instead of the completed prior session, or entering a Close higher than the High (which triggers an OHLC validation error).',
    },
    {
      name: 'Chart Ladder Method (Classic / Woodie / Camarilla / DeMark)',
      meaning: 'Selects which of the four calculated pivot sets is drawn on the visual Price Level Ladder.',
      whatToEnter: 'Click any of the 4 methods.',
      whereToFind: 'Bottom of the Pivot input card.',
      impactOnResults: 'Updates the visual ladder and the active formula summary without changing the 4-Method Comparison Table.',
      unitsAndConventions: 'Classic & Woodie (PP, R1–R3, S1–S3), Camarilla (PP, R1–R4, S1–S4), DeMark (PP, R1, S1).',
    },
    {
      name: 'Primary Swing Direction (Uptrend / Downtrend), Swing High & Swing Low',
      meaning: 'Defines the two-point impulse wave used to anchor Fibonacci ratios.',
      whatToEnter:
        'Select Uptrend (Low → High) for a bullish rally pullback or Downtrend (High → Low) for a bearish drop bounce. Swing High must be strictly greater than Swing Low.',
      whereToFind: 'Major chart swing high and swing low wicks or closes.',
      impactOnResults:
        'In Uptrend mode, retracements step downward from Swing High (support zones) and extensions project upward above Swing High. In Downtrend mode, retracements step upward from Swing Low (resistance zones) and extensions project downward below Swing Low.',
      unitsAndConventions: 'Standard ratios: Retracements 23.6%, 38.2%, 50.0%, 61.8%, 78.6%; Two-Point Extensions 127.2%, 161.8%, 200.0%, 261.8%.',
    },
  ],
  results: [
    {
      name: 'Interactive Pivot Support & Resistance Ladder',
      kind: 'Chart',
      explanation:
        'Vertical scaled price ladder plotting Resistance (R1–R4), Central Pivot (PP), Support (S1–S4), and Prior Close proportionally to actual price distance.',
      interpretation:
        'Lets you see immediately whether Prior Close ended above or below the Central Pivot and how tightly Camarilla levels cluster compared with Classic pivots.',
    },
    {
      name: '4-Method Pivot Comparison Table',
      kind: 'Table',
      explanation:
        'Displays Classic, Woodie, Camarilla, and DeMark levels side by side from R4 down to S4 (showing "—" where a method does not define a level, such as DeMark R2–R4).',
      interpretation:
        'Helps identify price confluence zones where multiple mathematical pivot formulas cluster near the same level.',
    },
    {
      name: 'Fibonacci Price Ladder & Schematic Swing Illustration',
      kind: 'Chart',
      explanation:
        'Plots Swing High, Swing Low, Retracement levels, and Two-Point Extension levels alongside a clearly labelled schematic impulse line showing swing orientation only (not historical candlestick data).',
      interpretation:
        'Provides a visual map of pullback support/resistance and upside/downside extension targets.',
    },
    {
      name: 'Retracement & Extension Level Tables',
      kind: 'Table',
      explanation:
        'Two side-by-side numeric tables listing every Fibonacci ratio and its exact calculated price rounded to your chosen decimal setting.',
      interpretation:
        'Note the on-screen methodology notice distinguishing Two-Point swing extensions from Three-Point ABCD projections.',
    },
  ],
  workedExamples: [
    {
      id: 'pf-pivots-eurusd',
      title: '4-Method Pivot Calculation on EUR/USD (Close > Open)',
      difficulty: 'Standard',
      scenario:
        'Computing Classic, Woodie, Camarilla, and DeMark pivot levels from a bullish prior daily session where High = 1.1000, Low = 1.0800, Close = 1.0920, and Open = 1.0850 (4 decimals).',
      inputsSummary: [
        { label: 'Mode & Decimals', value: 'Pivot Points · 4 Decimals' },
        { label: 'Prior OHLC', value: 'H: 1.1000 · L: 1.0800 · C: 1.0920 · O: 1.0850' },
        { label: 'Range & Candle Bias', value: 'Range 0.0200 · Bullish (Close > Open)' },
      ],
      expectedOutputs: [
        { label: 'Classic (PP / R1 / S1)', value: '1.0907 / 1.1013 / 1.0813' },
        { label: 'Woodie (PP / R1 / S1)', value: '1.0910 / 1.1020 / 1.0820' },
        { label: 'Camarilla (R3 / R4 / S3 / S4)', value: '1.0975 / 1.1030 / 1.0865 / 1.0810' },
        { label: 'DeMark (PP / R1 / S1)', value: '1.0930 / 1.1060 / 1.0860' },
      ],
      explanation:
        'Because Close (1.0920) exceeds Open (1.0850), Woodie weights Close twice (PP = 1.0910) and DeMark uses X = 2H + L + C = 4.3720, shifting DeMark PP higher to 1.0930. Camarilla brackets Close tightly around 1.0865–1.0975.',
      presetPayload: {
        mode: 'pivots',
        decimals: 4,
        high: 1.1,
        low: 1.08,
        close: 1.092,
        open: 1.085,
        selectedMethod: 'Classic',
      },
    },
    {
      id: 'pf-fib-uptrend',
      title: 'Uptrend Fibonacci Retracements & Two-Point Extensions',
      difficulty: 'Advanced',
      scenario:
        'Mapping pullback support and upside extension levels after an uptrend swing from Swing Low 1.0500 to Swing High 1.1000 (range = 0.0500, 4 decimals).',
      inputsSummary: [
        { label: 'Mode & Direction', value: 'Fibonacci · Uptrend (Low → High) · 4 Decimals' },
        { label: 'Swing Coordinates', value: 'Swing Low 1.0500 · Swing High 1.1000 (Range 0.0500)' },
      ],
      expectedOutputs: [
        { label: 'Key Retracements (38.2% / 50.0% / 61.8%)', value: '1.0809 / 1.0750 / 1.0691' },
        { label: 'Deep Retracement (78.6%)', value: '1.0607' },
        { label: 'Two-Point Extensions (127.2% / 161.8% / 200.0%)', value: '1.1136 / 1.1309 / 1.1500' },
      ],
      explanation:
        'In an uptrend, retracements subtract (Range × Ratio) from Swing High (e.g., 1.1000 − 0.05 × 0.618 = 1.0691), while two-point extensions project from Swing Low + (Range × Ratio) (e.g., 1.0500 + 0.05 × 1.618 = 1.1309).',
      presetPayload: {
        mode: 'fibonacci',
        decimals: 4,
        fibDirection: 'uptrend',
        swingHigh: 1.1,
        swingLow: 1.05,
      },
    },
  ],
  commonMistakes: [
    {
      mistake: 'Confusing Two-Point Fibonacci Extensions with Three-Point ABCD Projections',
      consequence: 'Expecting extension prices to match a platform’s 3-point trend-based Fibonacci tool anchored at a separate retracement point C.',
      prevention: 'Read the methodology note: two-point extensions project purely off the Swing Low–Swing High range without a third point C.',
    },
    {
      mistake: 'Treating the schematic Fibonacci swing line on the ladder as historical price data',
      consequence: 'Misinterpreting the clean directional diagram as an actual price chart.',
      prevention: 'Use the schematic swing purely as an orientation guide confirming Low→High (Uptrend) vs High→Low (Downtrend).',
    },
    {
      mistake: 'Using different daily candle close times (e.g., midnight GMT vs 17:00 New York close)',
      consequence: 'Produces slightly different Daily Pivot levels from institutional New York-close charts.',
      prevention: 'For spot FX daily pivots, use OHLC values from a New York 17:00 close (UTC+2/UTC+3) daily candle feed.',
    },
  ],
  faqs: [
    {
      question: 'Why does DeMark only show PP, R1, and S1?',
      answer:
        'Tom DeMark’s classic pivot methodology deliberately calculates only a single conditional projected High (R1) and projected Low (S1) for the upcoming session based on whether the prior candle closed above, below, or equal to its open.',
    },
    {
      question: 'What is the practical difference between Classic, Woodie, and Camarilla pivots?',
      answer:
        'Classic weights High, Low, and Close equally; Woodie doubles the weight of Close to emphasise recent momentum; Camarilla anchors levels tightly around Close using Range × 1.1 ÷ {12, 6, 4, 2}, making it popular for intraday range and breakout analysis.',
    },
    {
      question: 'Why did the calculator reject my OHLC inputs?',
      answer:
        'In a valid historical price bar, neither Open nor Close can mathematically occur above the session High or below the session Low. The calculator enforces Low ≤ Open ≤ High and Low ≤ Close ≤ High to catch typos before computing invalid levels.',
    },
  ],
  methodology: {
    overview:
      'Implements standard institutional formulas for Classic Floor, Woodie, Camarilla, and DeMark pivots alongside standard two-point Fibonacci retracement and extension ratios.',
    formulas: [
      {
        label: 'Classic & Woodie Central Pivot',
        expression: 'Classic PP = (H + L + C) / 3  |  Woodie PP = (H + L + 2C) / 4;  R1 = 2·PP − L;  S1 = 2·PP − H',
        notes: 'R2/S2 = PP ± (H − L); R3 = H + 2(PP − L); S3 = L − 2(H − PP).',
      },
      {
        label: 'Camarilla & DeMark Levels',
        expression:
          'Camarilla R_n / S_n = C ± (H − L) × 1.1 ÷ {12, 6, 4, 2}  |  DeMark X = (C<O: H+2L+C | C>O: 2H+L+C | C=O: H+L+2C); PP = X/4',
        notes: 'DeMark R1 = X/2 − L; S1 = X/2 − H.',
      },
      {
        label: 'Two-Point Fibonacci Retracement & Extension',
        expression:
          'Uptrend: Ret = High − Range·r, Ext = Low + Range·e  |  Downtrend: Ret = Low + Range·r, Ext = High − Range·e',
        notes: 'Range = SwingHigh − SwingLow; r ∈ {0.236, 0.382, 0.5, 0.618, 0.786}; e ∈ {1.272, 1.618, 2.0, 2.618}.',
      },
    ],
    conventionsAndRounding: [
      'Internal math preserves full IEEE-754 precision; rounding is applied strictly at display time according to your Price Decimals selector.',
      'Strict OHLC bounds validation enforces Low ≤ Open ≤ High and Low ≤ Close ≤ High (and Swing High > Swing Low in Fibonacci mode) before computing levels.',
    ],
  },
  limitationsAndRisks: [
    'Pivot points and Fibonacci ratios are purely mathematical reference coordinates derived from prior price ranges—they do not predict future price direction or guarantee support/resistance reactions.',
    'Levels can break cleanly during high-impact macroeconomic releases or strong trend days.',
    'Always combine technical reference zones with defined stop-loss risk sizing.',
  ],
};

export const MARKET_SESSIONS_GUIDE: ToolGuideContent = {
  slug: 'market-sessions',
  seoTitle: 'How to Use the Global Market Sessions & Trading Hours Tool',
  seoDescription:
    'Guide to live Sydney, Tokyo, London, and New York FX session clocks, browser and manual timezone switching, dynamic DST overlap durations, and weekend market closures.',
  readingTimeMinutes: 6,
  audienceLevel: 'All Levels',
  keywords: [
    'forex market sessions guide',
    'london new york overlap hours',
    'forex daylight saving time DST',
    'trading hours timezone converter',
    'fx weekend close reopen time',
  ],
  relatedToolSlugs: ['pivot-fibonacci', 'pip-value', 'swap-financing'],
  whatIsThisTool: [
    'The Global Market Sessions & Trading Hours tool tracks the four major global foreign exchange trading centres—Sydney, Tokyo, London, and New York—in real time, translating every open, close, and liquidity overlap window cleanly into your browser’s local timezone or any of 10 international reference timezones.',
    'Unlike static forex-hours tables that go stale twice a year, this tool uses live IANA timezone offset calculations to automatically reflect Daylight Saving Time (DST) transitions across Australia, Europe, and North America, including non-whole-hour offsets such as India Standard Time (UTC+5:30).',
  ],
  whenToUse: [
    'When planning daily trading routines around peak institutional liquidity windows—particularly the London–New York Overlap and Tokyo–London handoff.',
    'During March/April and October/November DST transition weeks, when North America, Europe, and Australia change clocks on different dates and temporarily alter overlap durations.',
    'When checking exact live countdowns to the next session open/close or to Friday’s global FX weekend close (22:00 UTC) and Sunday’s reopen (21:00 UTC).',
    'When identifying which major currency pairs, gold, and equity indices typically see peak activity during the currently open financial centre.',
  ],
  quickStartSteps: [
    {
      stepTitle: 'Review the Live Clock & Weekend Market Status',
      instruction:
        'Check the top banner showing current time in your Display Timezone, reference UTC time, active vs weekend status, and the countdown to the next weekly close or Sunday reopen.',
    },
    {
      stepTitle: 'Choose Your Preferred Display Timezone',
      instruction:
        'Keep Browser Local Time (detected automatically via IANA timezone) or switch to UTC, London, New York, Lagos, Johannesburg, Dubai, Mumbai/Delhi (UTC+5:30), Singapore, Tokyo, or Sydney.',
    },
    {
      stepTitle: 'Inspect the 4 Financial Centre Cards',
      instruction:
        'Check each centre’s Open/Closed status, Local Time inside that city, session hours translated into your Display Timezone, live Opens/Closes countdown, and primary active pairs.',
    },
    {
      stepTitle: 'Read the 24-Hour Session Timeline',
      instruction:
        'Locate the vertical Heritage Gold current-time line across the 00:00–24:00 bar grid. Dark Midnight Navy bars mark currently open sessions; muted Steel Blue bars mark inactive windows.',
    },
    {
      stepTitle: 'Check High-Liquidity Session Overlap Cards',
      instruction:
        'Review the Sydney–Tokyo, Tokyo–London, and London–New York overlap windows—automatically recalculated for active DST offsets—with active overlaps highlighted in warm gold.',
    },
  ],
  inputs: [
    {
      name: 'Display Timezone Selector',
      meaning: 'Selects the reference clock used to translate all session hours, overlap windows, and the 24-hour timeline.',
      whatToEnter: 'Select Browser Local Time (default) or any of the 10 curated global IANA timezones.',
      whereToFind: 'Top-right corner of the Live Clock header bar.',
      impactOnResults:
        'Immediately shifts all "In Display TZ" ranges, the 24-hour bar segments (splitting cleanly across midnight where needed), the vertical gold current-time marker, and overlap start/end times.',
      unitsAndConventions: 'IANA timezone identifiers (e.g., Europe/London, America/New_York, Asia/Kolkata, UTC) with automatic 30-second live clock refresh.',
    },
  ],
  results: [
    {
      name: 'Live Global FX Clock & Weekend Status Bar',
      kind: 'Metric Card',
      explanation:
        'Displays current time in your chosen Display Timezone alongside UTC, whether spot FX is active or in weekend recess (Fri 22:00 UTC to Sun 21:00 UTC), and the weekly close/reopen countdown.',
      interpretation:
        'Confirms at a glance whether institutional spot FX liquidity is open before checking individual centres.',
    },
    {
      name: '4 Financial Centre Cards (Sydney, Tokyo, London, New York)',
      kind: 'Metric Card',
      explanation:
        'Each card displays Open/Closed state, local financial-centre clock, hours in your Display Timezone, exact countdown until next transition, and typical primary pairs (e.g., AUD/USD, USD/JPY, GBP/USD, EUR/USD, XAU/USD).',
      interpretation:
        'Local banking/market windows are modelled as 08:00–17:00 local time for Sydney, London, and New York, and 09:00–18:00 local time for Tokyo.',
    },
    {
      name: '24-Hour Interactive Session Timeline',
      kind: 'Chart',
      explanation:
        'Maps all four sessions across a 24-hour horizontal scale in your selected Display Timezone, automatically splitting bars that cross midnight and marking current time with a vertical Heritage Gold line.',
      interpretation:
        'Visually exposes overlapping bars where institutional liquidity converges—and quieter late-New York / early-Sydney gaps where spreads tend to widen.',
    },
    {
      name: 'High-Liquidity Session Overlaps (Dynamic DST)',
      kind: 'Metric Card',
      explanation:
        'Computes exact circular overlap start time, end time, duration in hours, and "Active Now" status for Sydney–Tokyo, Tokyo–London, and London–New York.',
      interpretation:
        'During spring/autumn DST transition weeks when the US shifts clocks before the UK, London–New York dynamically reflects a 5-hour overlap instead of 4 hours.',
    },
  ],
  workedExamples: [
    {
      id: 'ms-utc-london-ny',
      title: 'Inspecting the London–New York Peak Liquidity Overlap in UTC',
      difficulty: 'Standard',
      scenario:
        'Switching the Display Timezone to UTC to read institutional global session hours on a universal baseline (illustrated using Northern Hemisphere standard winter time, e.g., Wednesday 14 Jan 2026 at 14:00 UTC).',
      inputsSummary: [
        { label: 'Display Timezone', value: 'UTC (Coordinated Universal Time)' },
        { label: 'Reference Instant (Illustration)', value: 'Wednesday 14 Jan 2026 · 14:00 UTC' },
      ],
      expectedOutputs: [
        { label: 'London Session (UTC)', value: '08:00 – 17:00 UTC (Open)' },
        { label: 'New York Session (UTC)', value: '13:00 – 22:00 UTC (Open)' },
        { label: 'London – New York Overlap', value: '13:00 – 17:00 UTC (4h · Active)' },
        { label: 'Tokyo Session (UTC)', value: '00:00 – 09:00 UTC (Closed)' },
      ],
      explanation:
        'Using UTC removes personal timezone ambiguity when reading economic calendars or coordinating across international broker server clocks. Loading this example switches your live display view to UTC.',
      presetPayload: {
        selectedTz: 'UTC',
        verificationIsoUtc: '2026-01-14T14:00:00.000Z',
      },
    },
    {
      id: 'ms-ist-half-hour-dst',
      title: 'Half-Hour Timezone Offset (India IST, UTC+5:30) & Asymmetric DST Overlap',
      difficulty: 'Advanced',
      scenario:
        'Switching Display Timezone to Mumbai / Delhi (Asia/Kolkata, UTC+5:30) to see exact half-hour session translations—and understanding how asymmetric US/UK Daylight Saving Time changes overlap durations (illustrated on Wednesday 18 Mar 2026 at 14:00 UTC, when New York is on EDT UTC−4 while London is still on GMT UTC+0).',
      inputsSummary: [
        { label: 'Display Timezone', value: 'Asia/Kolkata (IST, UTC+5:30)' },
        { label: 'Asymmetric DST Date (Illustration)', value: 'Wednesday 18 Mar 2026 · 14:00 UTC (US EDT, UK GMT)' },
      ],
      expectedOutputs: [
        { label: 'London Session in IST', value: '13:30 – 22:30 IST (08:00–17:00 UTC)' },
        { label: 'New York Session in IST', value: '17:30 – 02:30 IST (12:00–21:00 UTC)' },
        { label: 'London – New York Overlap', value: '17:30 – 22:30 IST (5h instead of 4h!)' },
      ],
      explanation:
        'Because the US starts Daylight Saving Time earlier in March than the UK, New York opens at 12:00 UTC while London still closes at 17:00 UTC, creating a temporary 5-hour overlap. The tool computes this automatically in real time using live IANA offsets.',
      presetPayload: {
        selectedTz: 'Asia/Kolkata',
        verificationIsoUtc: '2026-03-18T14:00:00.000Z',
      },
    },
  ],
  commonMistakes: [
    {
      mistake: 'Relying on memorised static session hours year-round',
      consequence: 'Missing the London or New York open by an entire hour during March/April and October/November DST shifts.',
      prevention: 'Check this live DST-aware timeline whenever any major centre approaches a clock change.',
    },
    {
      mistake: 'Confusing spot FX trading hours with cash equity exchange hours',
      consequence: 'Expecting NYSE stock cash open (09:30 NY) to match the New York FX desk open (08:00 NY).',
      prevention: 'Remember that FX desks open ahead of cash stock exchanges; check your broker’s instrument-specific schedule for index and commodity CFDs.',
    },
    {
      mistake: 'Ignoring the illiquid 21:00–22:00 UTC daily rollover window',
      consequence: 'Experiencing wide spreads and stop-outs right at the New York close / Sydney open handoff.',
      prevention: 'Avoid placing tight-stop market orders during the daily rollover transition.',
    },
  ],
  faqs: [
    {
      question: 'Why does the London–New York overlap sometimes show 4 hours and sometimes 5 hours?',
      answer:
        'North America switches to Daylight Saving Time roughly two weeks earlier in spring (and one week later in autumn) than the UK/Europe. During those gap weeks, New York opens at 12:00 UTC while London still closes at 17:00 UTC, expanding the overlap from 4 hours to 5 hours automatically.',
    },
    {
      question: 'Why does the market show "Weekend Recess" even if it is Sunday morning locally?',
      answer:
        'Institutional spot FX trading generally closes Friday around 22:00 UTC (17:00 New York) and reopens Sunday around 21:00 UTC (Monday morning in Wellington/Sydney). Individual broker server open times can vary by 5–15 minutes.',
    },
    {
      question: 'Does the tool require internet access to update the live clock?',
      answer:
        'No. Once loaded, all session clocks, DST offsets, and countdowns compute locally in your browser using standard JavaScript Intl IANA timezone rules, refreshing automatically every 30 seconds.',
    },
  ],
  methodology: {
    overview:
      'Evaluates the current instant against IANA local clocks for Australia/Sydney, Asia/Tokyo, Europe/London, and America/New_York, derives exact UTC offsets (supporting half-hour and 45-minute zones), and computes circular 24-hour overlaps.',
    formulas: [
      {
        label: 'Session Hours (Local Centre Conventions)',
        expression: 'Sydney: 08:00–17:00 | Tokyo: 09:00–18:00 | London: 08:00–17:00 | New York: 08:00–17:00',
        notes: 'Converted dynamically to UTC via current IANA offset, then shifted into Display Timezone.',
      },
      {
        label: 'Weekly Spot FX Closure Window',
        expression: 'Weekend Recess: Friday 22:00 UTC through Sunday 21:00 UTC',
        notes: 'All four financial centres show Closed during the weekend recess.',
      },
    ],
    conventionsAndRounding: [
      'Bars crossing 00:00 in the selected Display Timezone split cleanly into two visual segments on the 24-hour timeline.',
      'Does not track individual national public bank holidays (e.g., UK Bank Holidays, Golden Week, US Thanksgiving), which thin regional liquidity.',
    ],
  },
  limitationsAndRisks: [
    'Individual broker server hours, maintenance windows, and specific equity-index or commodity CFD market breaks differ from general spot FX desk hours.',
    'National bank holidays reduce regional liquidity even when a centre appears Open on a weekday.',
    'Intended strictly as a time-planning reference—not a guarantee of broker quote availability or tight spreads.',
  ],
};

export const CURRENCY_CONVERTER_GUIDE: ToolGuideContent = {
  slug: 'currency-converter',
  seoTitle: 'How to Use the FX Currency Converter & Funding Cost Estimator',
  seoDescription:
    'Complete guide with 5 verified worked examples covering mid-market conversion, FX spread markup, source vs destination fixed wire fees, before-vs-after fee timing, and round-trip deposit/withdrawal drag.',
  readingTimeMinutes: 9,
  audienceLevel: 'All Levels',
  keywords: [
    'currency converter markup calculator guide',
    'broker funding conversion cost',
    'fx wire fee before vs after conversion',
    'round trip currency conversion drag',
    '25 currency fx calculator',
  ],
  relatedToolSlugs: ['pip-value', 'compounding', 'position-size'],
  whatIsThisTool: [
    'The Currency Converter & FX Markup Estimator calculates the real-world cost of converting funds across 25 global currencies when funding or withdrawing from an international brokerage account.',
    'Rather than showing only an unattainable interbank mid-rate, it models percentage FX spread markups, fixed wire/transfer fees denominated in either the source or destination currency, before-conversion versus after-conversion fee timing, and full round-trip deposit-plus-withdrawal currency friction—plus a regional cross-rates matrix and markup-tier comparison chart.',
  ],
  whenToUse: [
    'Before funding a USD or EUR brokerage account from a local bank account (such as GBP, AUD, NGN, ZAR, INR, CAD, or SGD) to quantify hidden bank or card FX markups.',
    'When deciding whether to open a brokerage account in your home base currency versus absorbing round-trip conversion friction on every deposit and withdrawal.',
    'When comparing a multi-currency fintech wallet (e.g., 0.35%–0.50% markup) against a traditional retail bank wire (2.0%–3.5% markup plus $25/£25 fixed fee).',
    'When checking exact cross-rates using a Custom Exchange Rate Override—such as a bank’s quoted rate or an unsupported exotic currency pair requiring manual rate entry.',
  ],
  quickStartSteps: [
    {
      stepTitle: 'Enter Deposit / Transfer Amount and Currencies',
      instruction:
        'Type the source amount, choose From Currency and To Currency from the 25 supported global currencies (grouped by region), or click the Swap button to reverse direction.',
    },
    {
      stepTitle: 'Accept Published Reference Rate or Enter Custom Override',
      instruction:
        'Check the FX Reference Source strip at the top. Leave Custom Exchange Rate Override blank to use the published daily reference rate, or type an exact custom rate (for example, 1.30) for deterministic fee testing.',
    },
    {
      stepTitle: 'Enter Percentage FX Spread Markup (%)',
      instruction:
        'Enter the percentage spread markup charged by your bank, card issuer, payment processor, or broker (0% for pure mid-market reference; typically 0.25% to 3.5%).',
    },
    {
      stepTitle: 'Configure Optional Fixed Wire Fee, Currency & Timing',
      instruction:
        'Enter any fixed transfer fee, pick whether it is charged in the From (source) or To (destination) currency, and—when charged in From Currency—select Deducted Before FX or Deducted After FX.',
    },
    {
      stepTitle: 'Optionally Enable Round-Trip Funding Drag',
      instruction:
        'Tick "Model round-trip funding drag" to calculate how much of your original deposit returns if you convert into the brokerage currency and later withdraw back at a constant reference rate.',
    },
    {
      stepTitle: 'Review Final Received, Cost Breakdown, Chart & Regional Matrix',
      instruction:
        'Examine Estimated Final Received, Total Conversion Cost (Markup + Fee), Effective All-In Rate, the optional Round-Trip panel, the Markup Comparison Bar Chart, and the 4-region Cross-Rates Table.',
    },
  ],
  inputs: [
    {
      name: 'Deposit / Transfer Amount',
      meaning: 'The gross sum you are transferring in your From Currency.',
      whatToEnter: 'Any non-negative amount (e.g., 5,000).',
      whereToFind: 'Your planned brokerage deposit or international wire.',
      impactOnResults:
        'Scales converted value and percentage markup linearly; fixed wire fees represent a much higher percentage drag on small transfers than large ones.',
      unitsAndConventions: 'Source (From) currency units.',
    },
    {
      name: 'From Currency, To Currency & Swap Button',
      meaning: 'The origin currency being sent and destination currency being received.',
      whatToEnter: 'Select from 25 currencies across Major/G10, Africa & Middle East, Asia-Pacific, and Europe & Americas. Click the swap icon to invert pairs cleanly.',
      whereToFind: 'Your bank account currency and brokerage account base currency.',
      impactOnResults: 'Determines reference cross-rate, fee currency labels, and highlighted row in the regional cross-rates matrix.',
      unitsAndConventions: 'ISO-4217 currency codes. Currencies absent from the active live feed are clearly tagged "(manual rate needed)".',
    },
    {
      name: 'Custom Exchange Rate Override (Optional)',
      meaning: 'Lets you supply a manual exchange rate (1 From Currency = X To Currency) instead of the daily reference feed.',
      whatToEnter: 'Leave blank for auto reference rate, or enter any positive number (e.g., 1.30 for GBP/USD).',
      whereToFind: 'Your bank quote, live broker platform, or deterministic test scenario.',
      impactOnResults:
        'Overrides the published reference rate cleanly; also allows converting currencies marked unavailable in live strict-rate mode.',
      unitsAndConventions: 'Destination currency units per 1.00 unit of source currency.',
    },
    {
      name: 'Bank / Broker FX Spread Markup (%)',
      meaning: 'Percentage discount applied to the reference exchange rate by the converting institution.',
      whatToEnter: 'A percentage from 0% to 25% (e.g., 0% reference, 0.5% fintech wallet, 2.0%–3.5% retail bank/card).',
      whereToFind: 'Compare your bank’s offered rate against the published mid-rate: Markup% ≈ (1 − OfferedRate / ReferenceRate) × 100.',
      impactOnResults: 'Reduces the applied conversion rate to ReferenceRate × (1 − Markup% / 100).',
      unitsAndConventions: 'Percentage (%).',
    },
    {
      name: 'Fixed Wire / Transfer Fee, Fee Currency (From vs To) & Fixed Fee Timing (Before vs After FX)',
      meaning: 'Captures flat bank wire, SWIFT, or intermediary fees alongside exactly which currency and stage they are deducted in.',
      whatToEnter:
        'Enter fixed fee (0 if none), choose whether it is billed in From Currency or To Currency. When Fixed Fee > 0 and Fee Currency is From Currency, choose Deducted Before FX (fee subtracted before multiplying by the marked-up rate) or Deducted After FX (fee converted at reference rate and subtracted afterwards).',
      whereToFind: 'Your bank or broker international wire fee schedule.',
      impactOnResults:
        'Changing Fee Currency from To ($25) to From (£25) changes real cost dramatically because £25 converts to $31.85 at 1.274. Deducting £25 before FX avoids paying the 2% FX markup on the £25 fee itself!',
      unitsAndConventions: 'Flat amount in selected Fee Currency.',
      commonMisunderstanding:
        'Treating a £25 source fee and a $25 destination fee as identical—in reality, £25 is worth ~30% more than $25 at GBP/USD 1.30.',
    },
    {
      name: 'Model Round-Trip Funding Drag Checkbox',
      meaning: 'Estimates the cumulative cost of converting from source currency into destination currency (Leg 1 deposit) and later converting back to source currency (Leg 2 withdrawal) at a constant reference rate.',
      whatToEnter: 'Tick to display the Round-Trip Returned, Total Round-Trip Friction, and Round-Trip Cost % summary banner.',
      whereToFind: 'Bottom of the Conversion Inputs card.',
      impactOnResults:
        'Applies the same percentage markup and fixed fee on the return leg (keeping the fixed fee in its chosen currency—so a $25 destination fee on Leg 1 becomes a $25 source fee deducted before conversion on Leg 2).',
      unitsAndConventions: 'Boolean toggle.',
    },
  ],
  results: [
    {
      name: 'Estimated Final Received',
      kind: 'Metric Card',
      explanation: 'Net destination-currency amount actually credited after both FX markup and fixed wire fees, with the pure mid-rate reference value shown underneath.',
      interpretation: 'The exact amount you can expect to land in your trading account under your entered assumptions.',
    },
    {
      name: 'Total Conversion Cost',
      kind: 'Metric Card',
      explanation: 'Difference between pure Reference Value and Final Received (expressed in destination currency), itemised into Markup Cost + Fixed Fee Impact.',
      interpretation: 'Shows how much money disappears solely in transfer friction before you place a single trade.',
    },
    {
      name: 'Effective All-In Rate',
      kind: 'Metric Card',
      explanation: 'True blended exchange rate achieved (Final Received ÷ Original Source Amount), compared with the Reference Rate and total percentage drag.',
      interpretation: 'Provides one clean number to benchmark banks, payment processors, and broker conversion desks against each other.',
    },
    {
      name: 'Round-Trip Funding Drag Panel (When Enabled)',
      kind: 'Notice',
      explanation: 'Displays Round-Trip Returned (in source currency), Total Round-Trip Friction, and Round-Trip Cost % across both deposit and withdrawal legs.',
      interpretation:
        'Highlights why depositing and withdrawing in mismatched currencies can cost 4%–5% immediately—a steep hurdle before trading profits even begin.',
    },
    {
      name: 'Total Conversion Cost Across Markup Tiers Chart',
      kind: 'Chart',
      explanation: 'Interactive bar chart comparing total conversion cost at 0.25%, 0.5%, 0.75%, 1.0%, 2.0%, 3.0%, 4.0%, and your exact entered markup (highlighted in Midnight Navy).',
      interpretation: 'Quantifies the exact monetary savings from switching from a 3% bank card to a 0.5% multi-currency account.',
    },
    {
      name: 'Regional Cross-Rates Reference Matrix',
      kind: 'Table',
      explanation:
        'Displays 1 From = Target, Inverse Rate, and converted value of your entered amount across 4 selectable regions (Major/G10, Africa & Middle East, Asia-Pacific, Europe & Americas).',
      interpretation:
        'Honesty safeguard: any currency not present in the active published rate feed explicitly reads "Unavailable — Manual rate required" rather than displaying fabricated numbers.',
    },
  ],
  workedExamples: [
    {
      id: 'cc-ex1-no-fees',
      title: 'Example 1 — No Fees (Pure Reference Rate Baseline)',
      difficulty: 'Standard',
      scenario:
        'Converting £5,000 GBP to USD at a custom reference rate of 1.30 with 0% FX markup and $0 fixed fee to establish a frictionless baseline.',
      inputsSummary: [
        { label: 'Transfer', value: '£5,000 GBP → USD' },
        { label: 'Custom Rate', value: '1.30 (1 GBP = 1.30 USD)' },
        { label: 'Markup & Fixed Fee', value: '0% markup · 0 fixed fee · Round-trip off' },
      ],
      expectedOutputs: [
        { label: 'Estimated Final Received', value: '$6,500.00' },
        { label: 'Total Conversion Cost', value: '$0.00 (0.00% drag)' },
        { label: 'Effective All-In Rate', value: '1.30000' },
      ],
      explanation: '£5,000 × 1.30 = $6,500.00 exactly, with zero spread markup and zero fixed fee.',
      presetPayload: {
        amount: 5000,
        fromCurrency: 'GBP',
        toCurrency: 'USD',
        customRateInput: '1.30',
        markupPercent: 0,
        fixedFee: 0,
        feeCurrency: 'to',
        feeTiming: 'before_conversion',
        includeRoundTrip: false,
      },
    },
    {
      id: 'cc-ex2-dest-fee',
      title: 'Example 2 — 2% Markup + $25 Fixed Fee in Destination Currency (USD)',
      difficulty: 'Standard',
      scenario:
        'Converting £5,000 GBP to USD at 1.30 with a 2.0% FX spread markup and a $25 fixed receiving wire fee billed in USD (destination currency).',
      inputsSummary: [
        { label: 'Transfer & Rate', value: '£5,000 GBP → USD @ 1.30' },
        { label: 'FX Markup', value: '2.0% (effective FX rate = 1.30 × 0.98 = 1.274)' },
        { label: 'Fixed Fee', value: '$25 in Destination Currency (USD)' },
      ],
      expectedOutputs: [
        { label: 'Estimated Final Received', value: '$6,345.00' },
        { label: 'Total Conversion Cost', value: '$155.00 ($130.00 markup + $25.00 fee · 2.38%)' },
        { label: 'Effective All-In Rate', value: '1.26900' },
      ],
      explanation:
        'First, £5,000 converts at the marked-up rate 1.274 to $6,370.00 ($130 markup cost vs $6,500 reference). Then the $25 destination wire fee is deducted, leaving $6,345.00 received ($155.00 total cost).',
      presetPayload: {
        amount: 5000,
        fromCurrency: 'GBP',
        toCurrency: 'USD',
        customRateInput: '1.30',
        markupPercent: 2,
        fixedFee: 25,
        feeCurrency: 'to',
        feeTiming: 'before_conversion',
        includeRoundTrip: false,
      },
    },
    {
      id: 'cc-ex3-source-fee-before',
      title: 'Example 3 — 2% Markup + £25 Fixed Fee in Source Currency (Before Conversion)',
      difficulty: 'Advanced',
      scenario:
        'Converting £5,000 GBP to USD at 1.30 with a 2.0% FX markup and a £25 wire fee charged in GBP (source currency) deducted BEFORE conversion.',
      inputsSummary: [
        { label: 'Transfer & Rate', value: '£5,000 GBP → USD @ 1.30' },
        { label: 'FX Markup', value: '2.0% (marked-up rate = 1.274)' },
        { label: 'Fixed Fee & Timing', value: '£25 in Source Currency (GBP) · Deducted Before FX' },
      ],
      expectedOutputs: [
        { label: 'Estimated Final Received', value: '$6,338.15' },
        { label: 'Total Conversion Cost', value: '$161.85 ($130.00 markup + $31.85 fee · 2.49%)' },
        { label: 'Effective All-In Rate', value: '1.26763' },
      ],
      explanation:
        'Deducting £25 before FX leaves £4,975 to convert at 1.274 (1.30 × 0.98): £4,975 × 1.274 = $6,338.15. Because £25 is worth $31.85 at the marked-up rate, total cost ($161.85) is $6.85 higher than a $25 destination fee.',
      presetPayload: {
        amount: 5000,
        fromCurrency: 'GBP',
        toCurrency: 'USD',
        customRateInput: '1.30',
        markupPercent: 2,
        fixedFee: 25,
        feeCurrency: 'from',
        feeTiming: 'before_conversion',
        includeRoundTrip: false,
      },
    },
    {
      id: 'cc-ex4-roundtrip-nofee',
      title: 'Example 4 — Round-Trip Deposit & Withdrawal (2% Markup, No Fixed Fees)',
      difficulty: 'Standard',
      scenario:
        'Depositing £5,000 GBP into a USD account at 1.30 with 2% markup and later withdrawing the full balance back to GBP at the unchanged reference rate (1/1.30) with another 2% markup and zero fixed fees.',
      inputsSummary: [
        { label: 'Transfer & Rate', value: '£5,000 GBP → USD → GBP @ 1.30' },
        { label: 'FX Markup & Fees', value: '2.0% markup each leg · $0 fixed fee' },
        { label: 'Round-Trip Modelling', value: 'Enabled' },
      ],
      expectedOutputs: [
        { label: 'Leg 1 Received (USD)', value: '$6,370.00' },
        { label: 'Round-Trip Returned (GBP)', value: '£4,802.00' },
        { label: 'Total Round-Trip Friction', value: '-£198.00 (3.96%)' },
      ],
      explanation:
        'Leg 1 converts £5,000 × 1.30 × 0.98 = $6,370.00. Leg 2 reconverts $6,370.00 × (1 / 1.30) × 0.98 = £4,802.00. Compounded drag is 1 − (0.98 × 0.98) = 3.96% (£198.00 lost purely to currency conversion).',
      presetPayload: {
        amount: 5000,
        fromCurrency: 'GBP',
        toCurrency: 'USD',
        customRateInput: '1.30',
        markupPercent: 2,
        fixedFee: 0,
        feeCurrency: 'to',
        feeTiming: 'before_conversion',
        includeRoundTrip: true,
      },
    },
    {
      id: 'cc-ex5-roundtrip-with-fees',
      title: 'Example 5 — Round-Trip Deposit & Withdrawal (2% Markup + $25 Fixed Fee Each Leg)',
      difficulty: 'Advanced',
      scenario:
        'Depositing £5,000 GBP into USD at 1.30 with 2% markup and a $25 USD wire fee on deposit, then withdrawing back to GBP with the same 2% markup and $25 USD wire fee deducted before reconversion.',
      inputsSummary: [
        { label: 'Transfer & Rate', value: '£5,000 GBP → USD → GBP @ 1.30' },
        { label: 'Markup & Fixed Fee', value: '2.0% markup · $25 USD fee each leg (before FX on return)' },
        { label: 'Round-Trip Modelling', value: 'Enabled' },
      ],
      expectedOutputs: [
        { label: 'Leg 1 Received (USD)', value: '$6,345.00' },
        { label: 'Leg 2 Returned (GBP)', value: '£4,764.31' },
        { label: 'Total Round-Trip Friction', value: '-£235.69 (4.71%)' },
      ],
      explanation:
        'Leg 1 delivers $6,345.00 (£5,000 × 1.30 × 0.98 − $25). On Leg 2, the $25 USD fee is deducted first leaving $6,320.00, which converts back at (1 / 1.30) × 0.98 = £4,764.31 (£4,764.3077 exact). Total funding drag reaches £235.69 (4.71%).',
      presetPayload: {
        amount: 5000,
        fromCurrency: 'GBP',
        toCurrency: 'USD',
        customRateInput: '1.30',
        markupPercent: 2,
        fixedFee: 25,
        feeCurrency: 'to',
        feeTiming: 'before_conversion',
        includeRoundTrip: true,
      },
    },
  ],
  commonMistakes: [
    {
      mistake: 'Assuming a "Zero Commission" bank transfer means zero conversion cost',
      consequence: 'Hidden 2%–4% FX spread markups embedded inside the exchange rate often cost far more than a transparent $25 wire fee.',
      prevention: 'Always compare your bank’s offered rate against the published Reference Rate to uncover the true percentage markup.',
    },
    {
      mistake: 'Confusing Source-Currency fees with Destination-Currency fees',
      consequence: 'Underestimating or overestimating wire fee impact by 20%–35% on pairs like GBP/USD or EUR/USD.',
      prevention: 'Verify which currency your sending bank or receiving broker bills its flat fee in and match the Fee Currency toggle.',
    },
    {
      mistake: 'Evaluating only one-way deposit cost and ignoring withdrawal reconversion',
      consequence: 'Forgetting that bringing capital home incurs a second spread markup and second wire fee.',
      prevention: 'Tick "Model round-trip funding drag" whenever funding a brokerage account in a foreign currency.',
    },
  ],
  faqs: [
    {
      question: 'Why does a 2% round-trip markup cost 3.96% instead of exactly 4.00%?',
      answer:
        'Because the second 2% markup applies to the 98% of funds remaining after Leg 1: 0.98 × 0.98 = 0.9604, leaving 96.04% returned and a 3.96% total loss.',
    },
    {
      question: 'Why does the Fixed Fee Timing control appear only when Fee Currency equals From Currency?',
      answer:
        'When a fixed fee is billed in the destination (To) currency (e.g., a $25 receiving wire fee on GBP→USD), it is always subtracted from the converted destination proceeds. Timing (Before FX vs After FX) only creates a mathematical difference when a fee is denominated in the source (From) currency.',
    },
    {
      question: 'Why do some currencies show "Manual rate required" in the dropdown or matrix?',
      answer:
        'Our live daily FX reference feed covers major and liquid global currencies published by central-bank / open reference sources. When a currency (such as NGN, KES, or PKR) is absent from the published daily feed, the calculator refuses to fabricate a stale rate and invites you to enter your exact Custom Exchange Rate Override.',
    },
    {
      question: 'Are the daily FX rates executable live quotes?',
      answer:
        'No. Published daily reference rates (such as ECB/Frankfurter reference data) are strictly educational planning benchmarks. Actual executable conversion rates depend on your bank, card network, or broker at the exact moment of settlement.',
    },
  ],
  methodology: {
    overview:
      'Models single-leg and round-trip currency conversion transparently across percentage spread markups, source/destination fixed fees, and before-vs-after conversion fee timing.',
    formulas: [
      {
        label: 'Marked-Up Exchange Rate & Destination-Currency Fee',
        expression: 'EffectiveFxRate = RefRate × (1 − Markup% / 100);  Received = Amount × EffectiveFxRate − FixedFee_To',
        notes: 'Reference value without fees = Amount × RefRate.',
      },
      {
        label: 'Source-Currency Fee Timing (Before vs After FX)',
        expression:
          'Before FX: Received = (Amount − Fee_From) × EffectiveFxRate  |  After FX: Received = (Amount × EffectiveFxRate) − (Fee_From × RefRate)',
        notes: 'Floored at 0 if fees exceed transfer amount.',
      },
      {
        label: 'Round-Trip Return Leg',
        expression: 'Leg 2 converts Leg 1 Received at InverseRate (1 / RefRate) with identical Markup% and FixedFee currency preserved',
        notes: 'RoundTripCost% = ((OriginalAmount − ReturnedAmount) / OriginalAmount) × 100.',
      },
    ],
    conventionsAndRounding: [
      'When live strict-rate mode is active and a currency is absent from the published feed, the calculator blocks silent fallback and requests a Custom Exchange Rate Override.',
      'All-In Effective Rate = FinalAmountReceived ÷ OriginalAmount.',
    ],
  },
  limitationsAndRisks: [
    'Round-trip estimates hold the underlying market exchange rate constant; real-world FX rate movements between deposit and withdrawal can either amplify or offset conversion costs.',
    'Intermediary (correspondent) SWIFT banks may deduct unpredictable third-party lifting fees on international wire transfers.',
    'Daily reference rates are informational planning guides—always verify final settlement quotes with your bank, payment provider, or broker prior to initiating transfers.',
  ],
};

export const LEARNING_PATHWAYS: LearningPathway[] = [
  {
    id: 'risk-and-sizing-foundations',
    title: 'Pathway 1 — Risk Control & Position Sizing Foundations',
    audience: 'New & Developing Traders',
    summary:
      'Master the core quantitative workflow every disciplined trader runs before entering a trade: converting stop-loss distance into executable lots, understanding pip value and spread drag, and verifying net Risk:Reward.',
    steps: [
      {
        toolSlug: 'pip-value',
        focus: 'Learn how 1 pip or point translates into your account currency and how spread + commission create your breakeven hurdle.',
      },
      {
        toolSlug: 'position-size',
        focus: 'Turn a chart stop-loss and 0.5%–2.0% risk budget into conservatively floored executable lots.',
      },
      {
        toolSlug: 'profit-loss',
        focus: 'Check net payoff after costs, cost-adjusted breakeven price, and the minimum win rate required for positive expectancy.',
      },
    ],
  },
  {
    id: 'margin-financing-and-capital-longevity',
    title: 'Pathway 2 — Leverage Safety, Overnight Carry & Drawdown Survival',
    audience: 'Active & Multi-Day Traders',
    summary:
      'Understand the mechanics that protect trading accounts over weeks and months: margin call buffers, statutory retail close-out rules, overnight triple-swap carry, and drawdown recovery asymmetry.',
    steps: [
      {
        toolSlug: 'margin-leverage',
        focus: 'Separate notional exposure, required collateral, and effective leverage—and stress-test adverse moves to Stop-Out.',
      },
      {
        toolSlug: 'swap-financing',
        focus: 'Model signed overnight charges or carry credits across exact calendar dates, triple-swap nights, and ACT/365 vs ACT/360.',
      },
      {
        toolSlug: 'compounding',
        focus: 'Compare geometric compounding against simple returns and internalise why deep drawdowns demand exponential recovery gains.',
      },
    ],
  },
  {
    id: 'execution-timing-levels-and-funding',
    title: 'Pathway 3 — Session Timing, Technical Levels & Cross-Currency Funding',
    audience: 'International Traders',
    summary:
      'Align execution with global liquidity windows, map objective prior-session price reference zones, and minimise bank/broker FX conversion friction when funding international accounts.',
    steps: [
      {
        toolSlug: 'market-sessions',
        focus: 'Track live DST-adjusted Sydney, Tokyo, London, and New York hours plus peak overlap windows in your own timezone.',
      },
      {
        toolSlug: 'pivot-fibonacci',
        focus: 'Calculate Classic, Woodie, Camarilla, and DeMark pivots alongside two-point Fibonacci retracements and extensions.',
      },
      {
        toolSlug: 'currency-converter',
        focus: 'Quantify FX spread markups, source vs destination wire fees, and round-trip deposit/withdrawal currency drag across 25 currencies.',
      },
    ],
  },
];
