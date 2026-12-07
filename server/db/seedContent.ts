export const SEED_PRODUCTS = [
  {
    slug: 'forex',
    name: 'Forex (Spot & Margin Foreign Exchange)',
    category: 'Currencies',
    is_derivative: 1,
    ownership_distinction: 'Retail margin forex contracts are over-the-counter (OTC) leveraged derivatives settled in cash rather than physical currency delivery.',
    description: 'Trading currency exchange rate pairs (EUR/USD, GBP/USD, USD/JPY) across the decentralised global foreign exchange market.',
    how_it_works: 'Traders post collateral (margin) to speculate on relative currency movements, incurring spreads, commissions (on raw tiers), and overnight financing swaps.',
    principal_risks: 'Leverage magnifies both gains and losses rapidly; weekend gaps, central-bank volatility, and slippage can cause rapid stop-outs.',
    regulatory_considerations: 'Retail leverage caps vary sharply: 50:1 (US CFTC), 30:1 (UK FCA / EU ESMA / AU ASIC / DIFC DFSA), 25:1 (Japan JFSA), 20:1 (Singapore MAS).',
    customer_restrictions: 'Appropriateness tests apply in UK/EU/AU/SG; US imposes FIFO and no-hedging rules; India restricts residents to INR exchange-traded currency pairs.',
  },
  {
    slug: 'cfds',
    name: 'Contracts for Difference (CFDs)',
    category: 'Derivatives',
    is_derivative: 1,
    ownership_distinction: 'CFDs are cash-settled bilateral derivatives between client and broker. You do NOT own underlying shares, indices, or commodities and hold no shareholder voting rights.',
    description: 'Leveraged OTC contracts mirroring price movements across indices, equities, commodities, currencies, and bonds.',
    how_it_works: 'You agree to exchange the price difference of an asset between trade open and close using a fraction of notional value as margin.',
    principal_risks: 'Between 65% and 89% of retail investor accounts typically lose money trading CFDs across FCA/EU brokers. Counterparty and overnight holding costs apply.',
    regulatory_considerations: 'Prohibited for US retail investors. Governed by strict leverage caps, 50% margin close-out, and negative balance protection in the UK, EU, Australia, and DIFC.',
    customer_restrictions: 'Prohibited for US retail residents; crypto-asset CFDs banned for UK retail consumers; restricted for retail investors in India and Brazil.',
  },
  {
    slug: 'equities',
    name: 'Equities (Cash Shares)',
    category: 'Cash Securities',
    is_derivative: 0,
    ownership_distinction: 'Unleveraged cash equities confer direct or custodial beneficial ownership of listed company shares, including dividend rights and corporate actions.',
    description: 'Publicly listed company shares traded on regulated exchanges including LSE, NYSE, NASDAQ, Xetra, ASX, SGX, NSE, and TSE.',
    how_it_works: 'Orders execute on regulated exchanges and settle into segregated nominee custody or direct registries (ASX CHESS, Indian CDSL/NSDL Demat).',
    principal_risks: 'Equity price volatility, issuer insolvency, currency conversion fees on foreign listings, and dividend withholding tax.',
    regulatory_considerations: 'Covered by securities custody rules and often protected up to statutory limits by US SIPC, UK FSCS, Canada CIPF, or EU ICF.',
    customer_restrictions: 'Widely accessible via licensed domestic or cross-border securities brokers; tax declarations (e.g., W-8BEN) often required.',
  },
  {
    slug: 'etfs',
    name: 'Exchange-Traded Funds (ETFs)',
    category: 'Cash Securities',
    is_derivative: 0,
    ownership_distinction: 'Cash ETFs confer beneficial ownership of fund units holding underlying securities (distinct from leveraged ETF CFDs).',
    description: 'Exchange-listed funds tracking equity indices, bond baskets, sectors, or commodities with intraday liquidity.',
    how_it_works: 'Bought and sold on exchanges like shares; ongoing fund expenses are deducted via the Total Expense Ratio (TER).',
    principal_risks: 'Market risk, tracking error, bid-ask spreads, and structural decay in leveraged/inverse ETFs.',
    regulatory_considerations: 'UK and EEA PRIIPs KID rules restrict retail access to non-UCITS US-domiciled ETFs unless UCITS equivalents are used.',
    customer_restrictions: 'Subject to regional fund distribution rules (UCITS in UK/EEA vs US 1940 Act funds).',
  },
  {
    slug: 'indices',
    name: 'Stock Market Indices',
    category: 'Derivatives',
    is_derivative: 1,
    ownership_distinction: 'Market indices cannot be owned directly; exposure is achieved through index CFDs, exchange-traded index futures, or index ETFs.',
    description: 'Broad equity benchmarks such as the FTSE 100, S&P 500, NASDAQ 100, DAX 40, Nikkei 225, and ASX 200.',
    how_it_works: 'Allows directional exposure to a weighted equity basket through a single contract with cash dividend adjustments on spot index CFDs.',
    principal_risks: 'Overnight index gaps, leverage amplification, and financing costs.',
    regulatory_considerations: 'Major index CFDs capped at 20:1 retail leverage in UK, EU, and Australia; minor indices at 10:1.',
    customer_restrictions: 'Index CFDs unavailable to US retail traders (use ETFs or CME futures instead).',
  },
  {
    slug: 'commodities',
    name: 'Commodities (Energy & Agriculture)',
    category: 'Derivatives',
    is_derivative: 1,
    ownership_distinction: 'Retail commodity contracts are cash-settled derivatives (CFDs, futures, or ETCs) without physical delivery.',
    description: 'Exposure to global energy (Brent/WTI crude, natural gas) and agricultural benchmarks (coffee, wheat, cocoa, soybeans).',
    how_it_works: 'Contracts mirror underlying futures expiries or continuous spot pricing derived from front-month futures curves.',
    principal_risks: 'Geopolitical shocks, weather volatility, futures contango/backwardation roll costs, and wide spreads.',
    regulatory_considerations: 'Retail commodity CFDs (excluding gold) capped at 10:1 under UK FCA, EU ESMA, and ASIC frameworks.',
    customer_restrictions: 'OTC commodity CFDs prohibited for US retail investors.',
  },
  {
    slug: 'precious-metals',
    name: 'Precious Metals (Gold & Silver)',
    category: 'Derivatives',
    is_derivative: 1,
    ownership_distinction: 'Spot gold (XAU/USD) and silver (XAG/USD) at retail brokers are leveraged OTC derivatives, distinct from allocated physical bullion.',
    description: 'Trading spot and futures prices of gold, silver, platinum, and palladium.',
    how_it_works: 'Quoted like currency pairs (XAU/USD) with continuous electronic liquidity and overnight financing swaps.',
    principal_risks: 'Real-yield sensitivity, central bank macro swings, and leverage liquidation.',
    regulatory_considerations: 'Gold CFDs capped at 20:1 and silver at 10:1 for retail accounts in UK/EU/AU.',
    customer_restrictions: 'OTC retail spot metals unavailable in the US (use COMEX futures or bullion ETFs).',
  },
  {
    slug: 'bonds',
    name: 'Government & Corporate Bonds',
    category: 'Fixed Income',
    is_derivative: 0,
    ownership_distinction: 'Cash bonds represent direct creditor claims on sovereign or corporate issuers; bond CFDs/futures are derivative exposures to yield movements.',
    description: 'Fixed-income debt securities including US Treasuries, UK Gilts, German Bunds, and corporate debt.',
    how_it_works: 'Accessed directly via multi-asset custody brokers (Interactive Brokers, Saxo, Swissquote) or via bond ETFs/futures.',
    principal_risks: 'Interest rate duration risk, issuer credit default, inflation erosion, and secondary market spreads.',
    regulatory_considerations: 'Direct cash bond holdings qualify under securities custody rules and applicable investor compensation schemes.',
    customer_restrictions: 'Direct corporate bonds often carry minimum par denominations; sovereign bond ETFs allow smaller retail sizing.',
  },
  {
    slug: 'futures-options',
    name: 'Exchange-Traded Futures & Options',
    category: 'Listed Derivatives',
    is_derivative: 1,
    ownership_distinction: 'Standardised exchange-cleared derivatives cleared by central counterparties (CME, Eurex, ICE, OCC) rather than bilateral broker OTC quotes.',
    description: 'Regulated listed contracts conferring obligations (futures) or rights (options) to transact underlying assets at defined strike prices and expiries.',
    how_it_works: 'Executed on transparent central order books with daily mark-to-market exchange margining.',
    principal_risks: 'Futures and uncovered short options can lose more than initial margin; purchased options can expire worthless.',
    regulatory_considerations: 'Requires specific exchange-derivatives permissions (e.g., CFTC/NFA FCM in the US).',
    customer_restrictions: 'Brokers enforce tiered options/futures approval based on trading experience and financial profile.',
  },
  {
    slug: 'crypto-derivatives',
    name: 'Cryptocurrency-Related Financial Products',
    category: 'Digital Asset Derivatives',
    is_derivative: 1,
    ownership_distinction: 'Crypto CFDs and listed ETNs track digital asset prices without direct blockchain custody or self-custody private keys.',
    description: 'Regulated derivative or exchange-traded exposure to digital assets strictly where authorised by local regulators.',
    how_it_works: 'Subject to strict jurisdictional bans or low retail leverage ceilings (typically 2:1 where permitted).',
    principal_risks: 'Extreme 24/7 volatility, wide spreads, high financing fees, and sudden regulatory status changes.',
    regulatory_considerations: 'BANNED for UK retail investors by the FCA (PS20/10). Capped at 2:1 in EU and Australia.',
    customer_restrictions: 'Prohibited for UK retail clients; restricted in Singapore, India, and multiple jurisdictions.',
  },
];

export const SEED_PLATFORMS = [
  {
    slug: 'metatrader-4',
    name: 'MetaTrader 4 (MT4)',
    vendor: 'MetaQuotes Software',
    platform_type: 'third_party',
    description: 'Established retail forex and CFD platform featuring MQL4 Expert Advisors (EAs), lightweight desktop execution, and broad third-party indicator compatibility.',
    supported_os_json: JSON.stringify(['Windows', 'WebTrader', 'iOS', 'Android']),
    automated_trading: 1,
    web_trading: 1,
    mobile_trading: 1,
    charting_tools: '30 built-in indicators, 9 timeframes, MQL4 scripting.',
  },
  {
    slug: 'metatrader-5',
    name: 'MetaTrader 5 (MT5)',
    vendor: 'MetaQuotes Software',
    platform_type: 'third_party',
    description: 'Multi-asset successor to MT4 offering 21 timeframes, Depth of Market (DOM), economic calendar integration, and multi-threaded MQL5 backtesting.',
    supported_os_json: JSON.stringify(['Windows', 'macOS', 'WebTerminal', 'iOS', 'Android']),
    automated_trading: 1,
    web_trading: 1,
    mobile_trading: 1,
    charting_tools: '38 technical indicators, 21 timeframes, MQL5 algorithmic engine.',
  },
  {
    slug: 'ctrader',
    name: 'cTrader',
    vendor: 'Spotware Systems',
    platform_type: 'third_party',
    description: 'Execution-centric FX and CFD platform featuring Level II Depth of Market, C# algorithmic cBots, and transparent order-protection tickets.',
    supported_os_json: JSON.stringify(['Windows', 'macOS', 'Web', 'iOS', 'Android']),
    automated_trading: 1,
    web_trading: 1,
    mobile_trading: 1,
    charting_tools: '70+ indicators, detachable charts, tick/Renko charts, C# cBots.',
  },
  {
    slug: 'tradingview',
    name: 'TradingView Broker Integration',
    vendor: 'TradingView Inc.',
    platform_type: 'third_party',
    description: 'Browser-native institutional charting suite allowing direct order routing through API-connected regulated brokers alongside Pine Script analytics.',
    supported_os_json: JSON.stringify(['Web', 'Windows', 'macOS', 'Linux', 'iOS', 'Android']),
    automated_trading: 0,
    web_trading: 1,
    mobile_trading: 1,
    charting_tools: '100+ built-in indicators, Pine Script analytics, synchronised multi-chart layouts.',
  },
  {
    slug: 'proprietary-web',
    name: 'Broker Proprietary Web & Mobile Platforms',
    vendor: 'Broker-Developed',
    platform_type: 'proprietary',
    description: 'Custom platforms engineered by regulated brokerages (IG Web, CMC Next Generation, SaxoTraderGO, xStation 5, Plus500 WebTrader, Zerodha Kite).',
    supported_os_json: JSON.stringify(['Web', 'iOS', 'Android']),
    automated_trading: 0,
    web_trading: 1,
    mobile_trading: 1,
    charting_tools: 'Integrated margin calculators, native funding controls, and guaranteed stop tickets where offered.',
  },
  {
    slug: 'trader-workstation',
    name: 'Trader Workstation (TWS) & Client Portal',
    vendor: 'Interactive Brokers',
    platform_type: 'proprietary',
    description: 'Multi-asset direct market access workstation routing orders to 150+ global exchanges across equities, options, futures, bonds, and FX.',
    supported_os_json: JSON.stringify(['Windows', 'macOS', 'Linux', 'Web', 'iOS', 'Android']),
    automated_trading: 1,
    web_trading: 1,
    mobile_trading: 1,
    charting_tools: 'Options Strategy Lab, Risk Navigator, TWS/FIX API.',
  },
];

export const SEED_EDUCATION = [
  {
    slug: 'why-your-brokers-legal-entity-matters',
    title: 'Why Your Broker’s Legal Entity Matters More Than Its Brand Name',
    category: 'Regulatory Awareness',
    content_type: 'protection',
    reading_time_minutes: 6,
    summary: 'Global broker brands routinely operate 4 to 10 separate legal entities across different countries. Learn why your actual consumer protections depend entirely on the specific contracting entity in your Client Agreement.',
    key_takeaways_json: JSON.stringify([
      'A UK FCA licence held by a broker’s London subsidiary provides zero legal protection if your account is opened under an offshore sister company.',
      'Investor compensation schemes (FSCS, SIPC, ICF, CIPF) apply strictly to the specific licensed entity and eligible asset class.',
      'Representative Offices (such as certain DIFC listings) cannot execute client trades or hold client deposits.',
    ]),
    body_markdown: `When consumers compare online brokers, they naturally search by consumer brand name. Yet in international financial regulation, brand names are not licensed — specific corporate legal entities are.

A single multinational brokerage group may simultaneously operate an FCA-authorised company in London, an ASIC-licensed company in Melbourne, a CySEC Cyprus Investment Firm in Limassol, a DFSA entity in Dubai, and an offshore International Business Company in a Caribbean or Indian Ocean territory.

## Protections Do Not Transfer Between Sister Companies

Regulatory safeguards — including client-money segregation audits, mandatory negative balance protection, retail leverage ceilings, ombudsman dispute access, and statutory insolvency compensation funds — are legally bound to the contracting entity named in your Terms of Business.

For example, an EU resident onboarded via a CySEC entity receives ICF protection up to €20,000 and ESMA 30:1 leverage limits. If that same trader voluntarily bypasses European onboarding to open an account with an offshore sister entity offering 500:1 leverage, they forfeit EU statutory compensation, European ombudsman recourse, and EU conduct supervision.

## Special Cases: Cross-Border Clearing & Representative Offices

Even among top-tier jurisdictions, corporate architecture requires careful reading:

1. **Cross-border carrying brokers:** Some FCA-authorised UK entities introduce accounts that are legally cleared and carried by a US parent broker-dealer. In those cases, securities protection may flow from US SIPC rules rather than UK FSCS.
2. **Representative Offices:** A regulator register may list a well-known broker under a "Representative Office" permission (for example in the DIFC). A Representative Office is authorised only to market the wider corporate group — it cannot accept deposits, hold client money, or execute trades.

## Practical Verification Checklist

Before funding any brokerage account, confirm four items directly inside the Client Agreement:
- The exact legal corporate name and company registration number.
- The named financial regulator and licence/reference number.
- Whether the licence covers the exact financial product you intend to trade (e.g., cash equities vs OTC CFDs).
- Whether the official website domain matches the approved domains listed on the regulator’s public register.`,
  },
  {
    slug: 'how-to-verify-a-broker-licence-on-official-registers',
    title: 'How to Verify a Financial Broker Licence on Official Regulatory Registers',
    category: 'Consumer Protection',
    content_type: 'guide',
    reading_time_minutes: 5,
    summary: 'A step-by-step verification protocol for checking FCA, ASIC, MAS, CySEC, NFA, FSCA, and CMA registers — and spotting sophisticated clone firms before depositing funds.',
    key_takeaways_json: JSON.stringify([
      'Never rely solely on a licence number printed in a website footer; always navigate independently to the regulator’s official domain.',
      'Cross-check the approved website URLs and contact details listed on the official register to detect clone firms.',
      'Distinguish mere corporate incorporation or FSPR listing from an active derivatives or investment dealing licence.',
    ]),
    body_markdown: `Fraudulent trading websites routinely copy genuine Firm Reference Numbers, company names, and registered addresses from legitimate regulated brokers — a tactic regulators call "clone firm fraud."

## Five-Step Register Verification Process

1. **Navigate independently to the regulator’s official portal.** Do not click a "Verify Licence" badge hosted on an unfamiliar broker’s page; open the official government/statutory register directly (such as register.fca.org.uk, brokercheck.finra.org, nfa.futures.org/basicnet, or eservices.mas.gov.sg/fid).
2. **Search by both legal entity name and licence number.** Confirm the exact spelling matches the entity named in the broker’s legal terms.
3. **Inspect licence status and permissions.** Confirm the status is "Authorised" or "Active" — not "Revoked", "Suspended", "Lapsed", or "Representative Office only". Verify the entity is permitted to deal with **Retail** clients for your chosen instrument.
4. **Match approved domains and contact details.** Many regulators (including the FCA and CySEC) explicitly publish approved trading domains. If the website you are visiting is not listed or uses a subtle spelling variation, treat it as a red flag.
5. **Check the regulator’s Warning List.** Cross-reference the brand name against the FCA Warning List, IOSCO Investor Alerts Portal, MAS Investor Alert List, or RBI/CVM/BaFin alerts.`,
  },
  {
    slug: 'understanding-cfds-vs-underlying-asset-ownership',
    title: 'CFDs vs Underlying Equities: Understanding Asset Ownership and Counterparty Risk',
    category: 'CFD Education',
    content_type: 'article',
    reading_time_minutes: 6,
    summary: 'Clarifying the fundamental legal and financial difference between owning real cash shares/ETFs and trading leveraged Contracts for Difference.',
    key_takeaways_json: JSON.stringify([
      'Cash shares confer beneficial ownership, dividend entitlements, and ring-fenced custody; CFDs are bilateral derivative contracts.',
      'CFD positions incur daily overnight financing (swap) costs, making them structurally different from long-term buy-and-hold investing.',
      'US federal law prohibits retail OTC CFDs; UK FCA prohibits retail crypto-asset CFDs.',
    ]),
    body_markdown: `Many multi-asset platforms display "Buy Apple" or "Buy S&P 500" buttons without making it immediately obvious whether you are purchasing a cash security or opening a leveraged Contract for Difference (CFD).

## Direct Ownership (Cash Equities & ETFs)

When you purchase unleveraged cash shares through an appropriately licensed securities broker:
- Your shares are held in segregated nominee custody or direct central depository registries (such as ASX CHESS or Indian CDSL/NSDL).
- If the broker becomes insolvent, ring-fenced securities remain client property rather than general creditor assets.
- You pay no daily overnight financing interest on unleveraged cash holdings.

## Derivative Exposure (CFDs)

A Contract for Difference is an agreement between you and the broker to settle the difference in price of an asset from open to close:
- You never own the underlying asset and hold no shareholder voting rights.
- Leverage lets you control a larger notional position with smaller initial margin, magnifying both profits and losses proportionally.
- Holding leveraged positions overnight incurs financing charges (swaps), which compound significantly over weeks or months.
- Because the contract is bilateral, you carry direct counterparty exposure to the broker’s solvency and execution quality.`,
  },
  {
    slug: 'forex-margin-leverage-and-stop-out-mechanics',
    title: 'Forex Margin, Leverage Ceilings, and Stop-Out Mechanics Explained',
    category: 'Forex Education',
    content_type: 'tutorial',
    reading_time_minutes: 7,
    summary: 'How initial margin, maintenance margin, margin close-out rules, and regional leverage caps operate in live currency markets.',
    key_takeaways_json: JSON.stringify([
      '30:1 leverage requires 3.33% initial margin; a 3.33% adverse move wipes out 100% of posted margin before close-out.',
      'Regulated UK, EU, and Australian brokers must enforce a 50% margin close-out rule and negative balance protection for retail accounts.',
      'Using lower effective leverage through disciplined position sizing is independent of the maximum leverage your broker offers.',
    ]),
    body_markdown: `Leverage is frequently misunderstood as a feature that improves trading outcomes. Mathematically, leverage is strictly a position-sizing multiplier that reduces required collateral while leaving market volatility unchanged.

## The Mathematics of Margin and Drawdown

Suppose a retail trader posts $1,000 of account equity and opens a $30,000 EUR/USD position (30:1 effective leverage):
- A 1% adverse exchange rate move equals a $300 loss — 30% of total account equity.
- Under FCA, ESMA, and ASIC retail rules, once account equity falls to 50% of required initial margin ($500 in this example), the broker’s automated system begins liquidating open positions ("50% margin close-out").

## Why Regulators Cap Retail Leverage

Empirical regulatory studies by ESMA, the FCA, and ASIC demonstrated that higher retail leverage strongly correlates with higher account loss rates and faster capital depletion. Consequently, major jurisdictions enforce strict ceilings:
- **United States (CFTC/NFA):** 50:1 major FX, 20:1 minor FX.
- **UK (FCA), EEA (ESMA/BaFin/CySEC), Australia (ASIC), DIFC (DFSA):** 30:1 major FX, 20:1 minor FX/gold/major indices.
- **Japan (JFSA):** 25:1 retail FX.
- **Singapore (MAS):** 20:1 retail FX (5% margin).

## Controlling Effective Leverage

Even when an entity permits 30:1 or higher maximum leverage, prudent traders control risk by sizing positions so that a defined stop-loss represents no more than 1%–2% of total account equity.`,
  },
  {
    slug: 'investor-compensation-schemes-compared-globally',
    title: 'Investor Compensation Schemes Compared: FSCS, SIPC, ICF, CIPF, and esisuisse',
    category: 'Consumer Protection',
    content_type: 'article',
    reading_time_minutes: 6,
    summary: 'An evidence-based breakdown of statutory broker insolvency protection schemes across major financial jurisdictions — and what they do NOT cover.',
    key_takeaways_json: JSON.stringify([
      'Compensation schemes protect against broker insolvency and missing client assets — NEVER against market trading losses.',
      'Coverage limits vary widely: CAD $1,000,000 (CIPF), $500,000 securities (SIPC), CHF 100,000 cash (esisuisse), £85,000 (FSCS), €20,000 (EU ICF/ICCL/EdW).',
      'Australia (ASIC), Singapore (MAS), DIFC (DFSA), and South Africa (FSCA) do not operate statutory OTC CFD insolvency funds.',
    ]),
    body_markdown: `One of the most important distinctions across global jurisdictions is whether a statutory investor compensation scheme applies if a regulated broker fails.

## Key Misconception: Market Losses Are Never Insured

No statutory investor compensation scheme reimburses traders for unprofitable trades, slippage, or adverse market moves. Compensation funds activate strictly when an authorised financial firm becomes insolvent and a shortfall exists in segregated client money or securities.

## Major Statutory Schemes Worldwide

- **United Kingdom (FSCS):** Up to £85,000 per eligible person per FCA-authorised firm.
- **United States (SIPC):** Up to $500,000 per customer (including $250,000 cash limit) for SEC/FINRA securities accounts. *Important:* SIPC does NOT cover spot foreign exchange or futures accounts.
- **Canada (CIPF):** Up to CAD $1,000,000 per separate account category for CIRO Investment Dealer Members.
- **European Union (ICF Cyprus, ICCL Ireland, EdW Germany, KDPW Poland):** Generally covers up to €20,000 per eligible retail investor (90% of net claim in most EEA implementations).
- **Switzerland (esisuisse):** Protects cash deposits up to CHF 100,000 at FINMA-licensed Swiss banks, while custodied securities remain ring-fenced.
- **Jurisdictions without statutory OTC CFD funds:** Australia (ASIC), Singapore (MAS), UAE DIFC (DFSA), South Africa (FSCA), and Kenya (CMA) rely primarily on strict statutory client-money trust segregation and capital adequacy rules rather than an OTC CFD insolvency pool.`,
  },
  {
    slug: 'trading-costs-spreads-commissions-and-swaps',
    title: 'Evaluating True Trading Costs: Spreads, Commissions, Swaps, and Conversion Fees',
    category: 'Trading Costs',
    content_type: 'guide',
    reading_time_minutes: 5,
    summary: 'Why advertised "0% commission" or "0.0 pip spread" headlines never tell the complete cost story when comparing brokers.',
    key_takeaways_json: JSON.stringify([
      'Compare total all-in round-turn cost: average spread + round-turn commission + FX conversion fee + overnight financing.',
      'Currency conversion fees (often 0.25%–1.5%) frequently outweigh explicit equity commissions on international share trades.',
      'Check dormancy/inactivity fees and withdrawal thresholds before opening an account.',
    ]),
    body_markdown: `Marketing slogans focusing on a single fee component — such as "Zero Commission" or "Raw Spreads from 0.0" — can obscure the actual total cost of trading.

## The Five Cost Layers to Audit

1. **Bid-Ask Spread:** On spread-only accounts, the broker’s markup is embedded directly into the spread. Always examine *typical* or *average* spreads during normal liquidity rather than theoretical minimum spreads.
2. **Explicit Commissions:** Raw-spread accounts quote tight interbank spreads plus a fixed commission per lot (e.g., $3.00–$3.50 per side per 100,000 units). Calculate the pip-equivalent commission ($7 round-turn on EUR/USD ≈ 0.7 pips) before comparing against a spread-only tier.
3. **Overnight Financing (Swaps):** Holding leveraged FX or CFD positions past 5:00 PM New York time incurs interest-rate differential adjustments plus a broker markup (with triple swaps typically charged mid-week for weekend settlement).
4. **Currency Conversion Fees:** Buying USD-listed equities from a GBP, EUR, or CAD base account without multi-currency sub-accounts can trigger 0.25% to 1.50% FX conversion fees on both entry and exit.
5. **Non-Trading Fees:** Review inactivity/dormancy fees (ranging from $0 to $10/month after 3–24 months), live exchange data fees, and international wire withdrawal charges.`,
  },
  {
    slug: 'spotting-scam-brokers-and-recovery-room-frauds',
    title: 'Trader Protection: Spotting Unlicensed Brokers, Fake Returns, and Recovery Scams',
    category: 'Scam Prevention',
    content_type: 'protection',
    reading_time_minutes: 6,
    summary: 'Common red flags used by fraudulent trading platforms, social-media finfluencer funnels, and advance-fee "fund recovery" scammers.',
    key_takeaways_json: JSON.stringify([
      'No legitimate regulated broker guarantees fixed monthly profits or manages retail accounts via WhatsApp/Telegram groups.',
      'Withdrawal "tax" or "unlock fee" demands prior to releasing your own balance are a definitive indicator of fraud.',
      'Be equally wary of secondary "fund recovery agencies" charging upfront fees to trace lost crypto or forex deposits.',
    ]),
    body_markdown: `Retail trading fraud costs global consumers billions each year. Recognising structural warning signs early is the single most effective consumer safeguard.

## Definitive Fraud Indicators

- **Guaranteed returns or "AI auto-profit" dashboards:** Real financial markets cannot guarantee positive returns. Fabricated web dashboards often display simulated profits to persuade victims to deposit larger sums.
- **Requests to pay "tax", "AML clearance", or "liquidity fees" to unlock withdrawals:** Legitimate brokers never require an additional external wire or crypto deposit to release your own account balance.
- **Pressure to install remote-desktop software (AnyDesk / TeamViewer):** Never grant remote access to your computer or online banking session to an "account manager."
- **Crypto-only deposit rails to anonymous wallets:** Regulated retail brokers accept traceable banking rails matching the account holder’s verified legal name.

## Beware Secondary "Recovery Room" Scams

Victims of unlicensed platforms are frequently targeted months later by fraudulent "chargeback specialists" or fake legal recovery firms claiming they can retrieve lost funds for an upfront retainer or cryptocurrency transfer. Report suspected fraud solely to your national financial regulator (FCA, CFTC, ASIC, FSCA, MAS, etc.) and law enforcement.`,
  },
  {
    slug: 'risk-management-and-position-sizing-fundamentals',
    title: 'Risk Management Fundamentals: Position Sizing, Stop-Losses, and Drawdown Math',
    category: 'Risk Management',
    content_type: 'article',
    reading_time_minutes: 5,
    summary: 'Core quantitative principles for protecting trading capital, understanding asymmetric recovery math, and distinguishing standard stops from guaranteed stop-loss orders.',
    key_takeaways_json: JSON.stringify([
      'A 50% drawdown requires a 100% return just to break even; capital preservation precedes strategy selection.',
      'Standard stop-loss orders can suffer slippage during fast markets or weekend gaps; Guaranteed Stop-Loss Orders (GSLOs) eliminate slippage for a stated premium where offered.',
      'Correlated positions (e.g., long EUR/USD and GBP/USD simultaneously) multiply effective exposure to a single currency driver.',
    ]),
    body_markdown: `Sound risk management determines whether a trader survives inevitable losing streaks long enough to evaluate any market methodology objectively.

## Asymmetric Drawdown Mathematics

Losses and gains are asymmetric:
- A 10% loss requires an 11.1% gain to recover.
- A 25% loss requires a 33.3% gain to recover.
- A 50% loss requires a 100% gain to recover.
- An 80% loss requires a 400% gain to recover.

## Standard vs Guaranteed Stop-Loss Orders

A **standard stop-loss** becomes a market order once triggered. During central bank rate surprises, earnings releases, or Sunday market re-opens, price can gap past your stop level, resulting in execution at a worse price (slippage).

Certain regulated brokers (such as IG, CMC Markets, and Plus500 on selected markets) offer **Guaranteed Stop-Loss Orders (GSLOs)** that guarantee execution at your exact chosen price regardless of market gapping, in exchange for a clearly disclosed fee or wider spread if triggered.`,
  },
];

export const SEED_GLOSSARY = [
  { slug: 'afsl', term: 'AFSL (Australian Financial Services Licence)', category: 'Regulation', definition: 'Statutory licence issued by ASIC authorising an entity to carry on a financial services business in Australia.', example_context: 'Pepperstone Group Limited holds AFSL 414530.', related_product_slug: 'cfds' },
  { slug: 'cfd', term: 'Contract for Difference (CFD)', category: 'Financial Products', definition: 'A leveraged over-the-counter derivative contract settling the price difference between opening and closing levels without conferring ownership of the underlying asset.', example_context: 'Prohibited for US retail investors; regulated with leverage caps in UK, EU, and Australia.', related_product_slug: 'cfds' },
  { slug: 'cass', term: 'CASS (Client Assets Sourcebook)', category: 'Consumer Protection', definition: 'UK FCA rulebook requiring authorised firms to segregate retail client money in ring-fenced trust accounts reconciled daily.', example_context: 'Applies strictly to FCA-authorised UK legal entities.', related_product_slug: 'forex' },
  { slug: 'cipf', term: 'CIPF (Canadian Investor Protection Fund)', category: 'Consumer Protection', definition: 'Insolvency protection fund covering eligible client accounts held at CIRO Investment Dealer Members up to CAD $1,000,000 per account category.', example_context: 'Covers Canadian accounts at CIRO members such as CMC Markets Canada and Questrade.', related_product_slug: 'equities' },
  { slug: 'dma', term: 'Direct Market Access (DMA)', category: 'Execution', definition: 'Execution model routing client orders directly onto an exchange’s central order book or institutional liquidity venues without broker dealing-desk repricing.', example_context: 'Common for cash equities and institutional share CFDs.', related_product_slug: 'equities' },
  { slug: 'fcs-frn', term: 'FRN (Firm Reference Number)', category: 'Regulation', definition: 'Unique six- or seven-digit identifier assigned by the UK Financial Conduct Authority to every authorised or registered financial firm.', example_context: 'Verify FRNs independently on register.fca.org.uk.', related_product_slug: 'forex' },
  { slug: 'fscs', term: 'FSCS (Financial Services Compensation Scheme)', category: 'Consumer Protection', definition: 'UK statutory compensation fund protecting eligible investment claims up to £85,000 per person per FCA-authorised firm upon firm insolvency.', example_context: 'Does not protect against ordinary trading losses or offshore sister entities.', related_product_slug: 'equities' },
  { slug: 'fifo-rule', term: 'FIFO (First-In, First-Out Rule)', category: 'Regulation', definition: 'US NFA compliance rule requiring retail forex traders holding multiple positions in the same currency pair to close the oldest position first.', example_context: 'Enforced across US CFTC/NFA-regulated RFEDs such as OANDA Corporation.', related_product_slug: 'forex' },
  { slug: 'gslo', term: 'Guaranteed Stop-Loss Order (GSLO)', category: 'Risk Management', definition: 'Order type guaranteeing position closure at the exact specified price even during market gaps, typically subject to a disclosed premium if triggered.', example_context: 'Available on selected instruments at brokers such as IG and CMC Markets.', related_product_slug: 'cfds' },
  { slug: 'icf', term: 'ICF (Investor Compensation Fund)', category: 'Consumer Protection', definition: 'Cyprus statutory fund compensating eligible retail clients of insolvent CySEC-regulated Cyprus Investment Firms up to €20,000.', example_context: 'Applies to EU retail clients onboarded under CySEC CIF entities.', related_product_slug: 'cfds' },
  { slug: 'margin-close-out', term: 'Margin Close-Out (Stop-Out)', category: 'Risk Management', definition: 'Automated liquidation of open leveraged positions when account equity falls below a mandatory percentage (commonly 50%) of required initial margin.', example_context: 'Standardised at 50% for retail CFD accounts across UK FCA, EU ESMA, and ASIC.', related_product_slug: 'forex' },
  { slug: 'mifid-ii', term: 'MiFID II', category: 'Regulation', definition: 'Markets in Financial Instruments Directive II — European Union legislative framework governing investment firms, transparency, best execution, and cross-border EEA passporting.', example_context: 'Enables regulated entities in Ireland, Germany, Cyprus, or Poland to serve EEA residents.', related_product_slug: 'cfds' },
  { slug: 'nbp', term: 'Negative Balance Protection (NBP)', category: 'Consumer Protection', definition: 'Regulatory safeguard ensuring a retail client’s account balance cannot fall below zero, capping total possible loss at deposited funds.', example_context: 'Mandatory for retail CFD accounts under FCA, ESMA, ASIC, and DFSA rules.', related_product_slug: 'cfds' },
  { slug: 'odp', term: 'ODP (Over-the-Counter Derivative Provider)', category: 'Regulation', definition: 'Specific South African FSCA authorisation required under the Financial Markets Act for entities issuing OTC derivatives such as CFDs locally.', example_context: 'South African traders should verify ODP status in addition to FSP numbers.', related_product_slug: 'cfds' },
  { slug: 'pip', term: 'Pip (Percentage in Point)', category: 'Trading Mechanics', definition: 'Standardised smallest price increment in currency quoting — 0.0001 for most currency pairs (e.g., EUR/USD) and 0.01 for JPY pairs.', example_context: 'A 0.8 pip spread on EUR/USD equals $8 per standard 100,000-unit lot.', related_product_slug: 'forex' },
  { slug: 'rep-office', term: 'Representative Office', category: 'Regulation', definition: 'Limited regulatory permission allowing a foreign financial group to conduct local marketing or liaison activities without executing trades or holding client deposits.', example_context: 'Check DIFC DFSA registers carefully to distinguish Representative Offices from Dealing Firms.', related_product_slug: 'forex' },
  { slug: 'sipc', term: 'SIPC (Securities Investor Protection Corporation)', category: 'Consumer Protection', definition: 'US non-profit corporation protecting customer securities up to $500,000 ($250,000 cash limit) if a member SEC/FINRA broker-dealer fails.', example_context: 'Covers US equities/options at IBKR LLC; does NOT cover spot FX or futures.', related_product_slug: 'equities' },
  { slug: 'swap-fee', term: 'Overnight Swap / Rollover Fee', category: 'Trading Costs', definition: 'Daily financing interest credited or debited when holding a leveraged FX or CFD position past the daily market close.', example_context: 'Swap-free (Islamic) accounts replace interest swaps with alternative administrative fee structures where offered.', related_product_slug: 'forex' },
];

export const SEED_FAQS = [
  { category: 'About YMG', question: 'Is Your Market Gateway a financial broker or investment adviser?', answer: 'No. Your Market Gateway (operated by Topquest Limited, United Kingdom) is an independent global financial markets information, broker comparison, regulatory intelligence, and trader education platform. We do not execute trades, hold client funds, open brokerage accounts, or provide personalised investment advice.', display_order: 1 },
  { category: 'Regulation & Entities', question: 'Why does Your Market Gateway show different brokers and protections when I change my country?', answer: 'Financial broker licensing is strictly territorial. A multinational broker brand operates separate legal entities under different regulators (such as FCA in the UK, ASIC in Australia, MAS in Singapore, or CFTC/NFA in the US). Your country of residence determines which legal entity can lawfully onboard you, which products are permitted, what leverage caps apply, and whether statutory compensation schemes cover your account.', display_order: 2 },
  { category: 'Comparison Methodology', question: 'Why are some fields marked "Not verified" instead of showing an estimate?', answer: 'Your Market Gateway strictly prohibits inventing or copying unverified broker data. When an optional descriptive field (such as a regional spread or local funding fee) has not been independently verified from primary broker documentation, we display it transparently as "Not verified" rather than fabricating a figure.', display_order: 3 },
  { category: 'Comparison Methodology', question: 'What is the difference between a Verified Comparison Profile, Informational Listing, and Research Candidate?', answer: 'A Verified Comparison Profile has current primary evidence establishing the legal entity, regulatory licence, financial products, and jurisdiction-specific eligibility. An Informational Listing has verified core identity and licensing facts for educational reference, while a Research Candidate is a newly discovered broker awaiting complete primary verification and is excluded from verified consumer comparisons.', display_order: 4 },
  { category: 'Commercial Independence', question: 'How does Your Market Gateway handle affiliate links and broker referrals?', answer: 'All commercial referral functionality is disabled by default and strictly controlled server-side. No broker requires a commercial agreement to appear in our directory or comparisons, and commercial relationships never influence organic editorial assessments. If a referral link is ever enabled after passing legal, compliance, and jurisdictional verification gates, it is accompanied by explicit affiliate disclosures and risk warnings.', display_order: 5 },
  { category: 'Financial Products', question: 'Why are CFDs unavailable when I select the United States?', answer: 'Over-the-counter (OTC) Contracts for Difference (CFDs) are prohibited for US retail investors under federal securities and commodities laws. US residents can instead explore CFTC/NFA-regulated spot forex dealers or SEC/FINRA-regulated equities, ETF, options, and futures brokers.', display_order: 6 },
  { category: 'Financial Products', question: 'Why are cryptocurrency CFDs hidden for United Kingdom retail residents?', answer: 'The UK Financial Conduct Authority (FCA) permanently banned the sale, marketing, and distribution of crypto-asset derivatives (including crypto CFDs) to UK retail consumers under Policy Statement PS20/10.', display_order: 7 },
  { category: 'Consumer Protection', question: 'Does a broker’s UK FCA licence protect me if I live outside the UK?', answer: 'Not automatically. If you reside outside the UK, a multinational broker group will typically onboard you through a different regional or offshore subsidiary governed by a different regulator. Always verify the exact legal entity named in your Client Agreement before funding an account.', display_order: 8 },
];
