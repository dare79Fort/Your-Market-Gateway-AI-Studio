import type Database from 'better-sqlite3';

export const COVERAGE_VERIFICATION_DATE = '2026-12-28';
export const COVERAGE_EXPIRY_DATE = '2027-06-28';

export interface NewJurisdictionSeed {
  slug: string;
  name: string;
  official_name: string;
  iso2: string;
  iso3: string;
  flag_emoji: string;
  region: string;
  continent: string;
  local_currency: string;
  official_languages: string[];
  forex_regulation: string;
  cfd_regulation: string;
  other_products_regulation: string;
  local_licensing_requirements: string;
  international_broker_access: string;
  account_opening_restrictions: string;
  leverage_restrictions: string;
  consumer_protection: string;
  investor_compensation: string;
  marketing_restrictions: string;
  regulatory_warnings: string;
  local_payment_considerations: string;
  research_status:
    | 'discovered'
    | 'research_only'
    | 'verified_info'
    | 'verified_brokers'
    | 'verified_comparison'
    | 'commercial_permitted'
    | 'restricted';
  publication_status: 'draft' | 'published' | 'archived';
}

export interface NewRegulatorSeed {
  slug: string;
  official_name: string;
  abbreviation: string;
  jurisdiction_iso2: string;
  official_website: string;
  register_url: string;
  responsibilities: string;
  financial_products: string[];
  licensing_framework: string;
  consumer_protection: string;
  investor_compensation: string;
  enforcement_warnings: string;
  verification_status: 'unverified' | 'verified' | 'needs_review';
}

export interface JurisdictionUpgradeSeed {
  iso2: string;
  research_status:
    | 'verified_info'
    | 'verified_brokers'
    | 'verified_comparison'
    | 'restricted';
  forex_regulation: string;
  cfd_regulation: string;
  other_products_regulation: string;
  local_licensing_requirements: string;
  international_broker_access: string;
  account_opening_restrictions: string;
  leverage_restrictions: string;
  consumer_protection: string;
  investor_compensation: string;
  marketing_restrictions: string;
  regulatory_warnings: string;
  local_payment_considerations: string;
}

export interface Stage2EntitySeed {
  slug: string;
  broker_slug: string;
  legal_name: string;
  jurisdiction_iso2: string;
  regulator_slug: string;
  licence_number: string;
  licence_type: string;
  permissions: string[];
  licence_status: 'active' | 'suspended' | 'revoked' | 'unverified' | 'representative_office';
  register_entry_url: string;
  negative_balance_protection: string;
  client_fund_segregation: string;
  compensation_scheme: string;
  max_retail_leverage: string;
  notes: string;
}

export interface CoverageEligibilitySeed {
  broker_slug: string;
  entity_slug: string | null;
  jurisdiction_iso2: string;
  customer_category: 'retail' | 'professional' | 'institutional';
  eligibility_status:
    | 'verified_available'
    | 'informational_only'
    | 'unverified'
    | 'restricted'
    | 'prohibited';
  products: string[];
  leverage_cap: string;
  consumer_protection_summary: string;
  explanation: string;
  /** When true, updates an existing row (e.g. upgrading xp-investimentos unverified -> informational_only). Otherwise INSERT OR IGNORE. */
  allowUpdateExisting?: boolean;
}

export interface CoverageEvidenceSeed {
  entity_type: string;
  broker_slug: string | null;
  entity_slug: string | null;
  jurisdiction_iso2: string | null;
  source_url: string;
  source_organisation: string;
  verified_fact: string;
  evidence_status: 'verified' | 'unverified' | 'expired' | 'conflicting';
  conflicting_notes?: string;
}

export const NEW_JURISDICTIONS: readonly NewJurisdictionSeed[] = [
  {
    slug: 'bermuda',
    name: 'Bermuda',
    official_name: 'Bermuda',
    iso2: 'BM',
    iso3: 'BMU',
    flag_emoji: '🇧🇲',
    region: 'Northern America',
    continent: 'North America',
    local_currency: 'BMD',
    official_languages: ['English'],
    forex_regulation:
      'Investment business, including margin FX and CFD dealing, is licensed and supervised by the Bermuda Monetary Authority (BMA) under the Investment Business Act 2003.',
    cfd_regulation:
      'Licensed BMA Investment Business entities (such as IG International Limited) serve eligible international clients outside restricted jurisdictions under BMA prudential and conduct rules.',
    other_products_regulation:
      'Securities dealing, custody, digital asset business (DABA), and insurance/reinsurance are supervised by the BMA.',
    local_licensing_requirements:
      'BMA Investment Business Licence with audited financials, capital adequacy requirements, and senior corporate governance.',
    international_broker_access:
      'Recognised international booking jurisdiction used by FTSE-listed IG Group (IG International Limited) to onboard eligible international retail clients.',
    account_opening_restrictions:
      'Full international AML/KYC verification; prohibited from soliciting restricted markets such as the United States or sanctioned jurisdictions.',
    leverage_restrictions:
      'No EU/UK-style 30:1 statutory cap; BMA-licensed CFD entities publish internal risk-tiered margin requirements (typically up to 200:1 on major FX).',
    consumer_protection:
      'Statutory client asset segregation under BMA Investment Business (Client Money) Rules and broker-level negative balance protection where provided in client terms.',
    investor_compensation:
      'No statutory retail brokerage insolvency compensation fund equivalent to UK FSCS or US SIPC.',
    marketing_restrictions:
      'Licensees must comply with BMA conduct rules and respect local marketing bans in clients’ home countries.',
    regulatory_warnings:
      'Verify active Investment Business licences directly on the Bermuda Monetary Authority Regulated Entities register.',
    local_payment_considerations:
      'International USD/GBP/EUR SWIFT wires and international debit/credit cards.',
    research_status: 'verified_brokers',
    publication_status: 'published',
  },
];

export const NEW_REGULATORS: readonly NewRegulatorSeed[] = [
  {
    slug: 'bma-bm',
    official_name: 'Bermuda Monetary Authority',
    abbreviation: 'BMA',
    jurisdiction_iso2: 'BM',
    official_website: 'https://www.bma.bm',
    register_url: 'https://www.bma.bm/regulated-entities',
    responsibilities:
      'Integrated financial services regulator of Bermuda supervising banks, investment business firms, digital asset businesses, and insurance institutions.',
    financial_products: ['Forex', 'CFDs', 'Equities', 'Indices', 'Commodities', 'Digital Assets'],
    licensing_framework:
      'Investment Business Act 2003 (IBA) Licence for dealing in and arranging investments.',
    consumer_protection:
      'Client money segregation under BMA Client Money Rules, annual external audits, and ongoing prudential supervision.',
    investor_compensation:
      'No statutory retail OTC derivatives compensation scheme equivalent to UK FSCS.',
    enforcement_warnings:
      'Verify active Investment Business registration on the BMA Regulated Entities directory before funding an account.',
    verification_status: 'verified',
  },
];

export const JURISDICTION_UPGRADES: readonly JurisdictionUpgradeSeed[] = [
  {
    iso2: 'NG',
    research_status: 'verified_comparison',
    forex_regulation:
      'Domestic capital markets are supervised by SEC Nigeria (under the Investments and Securities Act 2025) and foreign-exchange monetary policy by the Central Bank of Nigeria (CBN). SEC Nigeria has published draft frameworks for online FX/CFD intermediation, but no dedicated standalone domestic retail OTC forex broker licence tier is yet operational.',
    cfd_regulation:
      'Retail OTC forex and CFD trading for Nigerian residents operates primarily cross-border via internationally regulated overseas legal entities (e.g., FSA Seychelles, FSC Mauritius, SCB Bahamas, BVI FSC, FSC Belize, VFSC Vanuatu, CIMA Cayman, BMA Bermuda, US SEC/FINRA, and Swiss FINMA). Acceptance by an overseas broker does NOT constitute local SEC Nigeria authorisation.',
    other_products_regulation:
      'NGX equities, fixed income, collective investment schemes, and domestic capital market operators are licensed and supervised by SEC Nigeria.',
    local_licensing_requirements:
      'SEC Nigeria registration is mandatory for domestic capital market operators and local solicitation. Overseas brokers listed on Your Market Gateway are clearly identified by their actual overseas contracting entity and home regulator.',
    international_broker_access:
      'Following Nigeria’s exit from the FATF Grey List (24 October 2025) and removal from the EU high-risk AML third-country list (29 January 2026), numerous well-capitalised global broker groups onboard Nigerian retail residents via regulated international subsidiaries. Several Tier-1 retail brands (including eToro, OANDA, FOREX.com, Swissquote, CMC Markets, City Index, and Saxo) remain restricted for Nigerian retail clients.',
    account_opening_restrictions:
      'Requires international passport or NIN/National ID plus proof of Nigerian address; international banks and Swiss entities may apply enhanced AML/source-of-funds checks.',
    leverage_restrictions:
      'No domestic statutory retail CFD leverage cap is currently enforced; leverage is governed by the contracting overseas legal entity’s home regulator (commonly 200:1 to 500:1+, or 50:1/lower on US/Swiss entities).',
    consumer_protection:
      'SEC Nigeria’s Investor Protection Fund (IPF) applies strictly to domestic SEC-registered capital market operators. Clients using overseas regulated brokers rely solely on the client-money segregation and negative balance protection policies of that overseas legal entity.',
    investor_compensation:
      'Overseas retail OTC CFD accounts are outside Nigerian statutory compensation schemes and generally lack UK FSCS / US SIPC-style insolvency insurance (except US SIPC securities coverage where applicable on US broker-dealers like Interactive Brokers LLC).',
    marketing_restrictions:
      'SEC Nigeria actively publishes enforcement alerts against unregistered domestic investment schemes and unauthorised promoters.',
    regulatory_warnings:
      'Always distinguish regulated overseas subsidiaries (holding verifiable FSA, FSC, SCB, CIMA, BVI FSC, VFSC, or BMA licences) from unregulated IBCs (such as St. Vincent & the Grenadines or Saint Lucia registrations) or warning-listed firms like ModMount.',
    local_payment_considerations:
      'Local NGN bank transfer gateways (via regulated payment processors), USD domiciliary bank wires, Visa/Mastercard, and global e-wallets (Skrill/Neteller).',
  },
  {
    iso2: 'MX',
    research_status: 'verified_comparison',
    forex_regulation:
      'Domestic securities brokerages (Casas de Bolsa) are supervised by the Comisión Nacional Bancaria y de Valores (CNBV) and Banco de México. No dedicated domestic retail OTC forex/CFD broker licensing tier exists in Mexico.',
    cfd_regulation:
      'Mexican retail traders accessing leveraged OTC forex and CFDs contract cross-border with internationally regulated overseas legal entities (e.g., SCB Bahamas, FSA Seychelles, FSC Belize, BVI FSC, CIMA Cayman, FSC Mauritius, VFSC Vanuatu, BMA Bermuda, US SEC/FINRA, and Swiss FINMA). Overseas acceptance is NOT local CNBV authorisation.',
    other_products_regulation:
      'BMV and BIVA equities, ETFs, SIC global stocks, and MexDer exchange-traded derivatives are regulated locally by CNBV.',
    local_licensing_requirements:
      'CNBV authorisation is required to operate as a Mexican Casa de Bolsa or solicit domestic securities brokerage locally. Cross-border international brokers are identified by their actual overseas contracting legal entity.',
    international_broker_access:
      'Broad international broker coverage: major global multi-asset and CFD groups onboard Mexican residents through regulated international subsidiaries (including Interactive Brokers LLC, IG International, Pepperstone, Tickmill, FP Markets, Capital.com, OANDA, eToro, XTB, Plus500, FOREX.com, Exness, XM, IC Markets, and Vantage).',
    account_opening_restrictions:
      'INE voter card or Mexican passport plus proof of residence (comprobante de domicilio); RFC and CURP are required for domestic Mexican brokerages and W-8BEN for US equity access.',
    leverage_restrictions:
      'Exchange-set margins apply on MexDer; OTC forex/CFD leverage is determined by the overseas contracting entity’s home regulator (typically 200:1 to 500:1 offshore, or lower under US/Swiss banking supervision).',
    consumer_protection:
      'CONDUSEF mediation and oversight apply exclusively to locally authorised Mexican financial institutions. Overseas CFD accounts rely on the contracting foreign regulator’s client-money segregation and negative balance rules.',
    investor_compensation:
      'IPAB bank deposit insurance does not cover brokerage or foreign CFD accounts. Overseas offshore entities carry no statutory insolvency compensation fund (US SIPC covers eligible securities at US broker-dealers such as Interactive Brokers LLC).',
    marketing_restrictions:
      'CNBV and CONDUSEF publish alerts against unauthorised entities operating domestically in Mexico.',
    regulatory_warnings:
      'Confirm the exact overseas legal entity named in your client agreement and verify its licence directly on its home regulator’s public register.',
    local_payment_considerations:
      'SPEI instant MXN interbank transfers (where supported by international brokers), Mexican debit/credit cards, SWIFT USD wires, and international e-wallets.',
  },
  {
    iso2: 'BR',
    research_status: 'verified_comparison',
    forex_regulation:
      'The Comissão de Valores Mobiliários (CVM) and Banco Central do Brasil supervise domestic capital markets. CVM does NOT license domestic retail OTC forex brokers; regulated domestic currency exposure trades via exchange-cleared futures on B3.',
    cfd_regulation:
      'Domestic Brazilian brokerages (corretoras) do not offer retail OTC CFDs. CVM strictly prohibits foreign brokers from actively soliciting or advertising OTC forex/CFDs in Brazil and routinely issues public Stop Orders (Atos Declaratórios). Brazilian residents who open accounts with overseas regulated brokers do so strictly on a reverse-solicitation basis under foreign law.',
    other_products_regulation:
      'B3 equities, BDRs, FIIs, fixed income, and listed futures/options are supervised by CVM and Banco Central do Brasil (e.g., domestic brokers such as XP Investimentos).',
    local_licensing_requirements:
      'CVM and Banco Central do Brasil authorisation is mandatory to offer or market securities or brokerage services within Brazil.',
    international_broker_access:
      'Your Market Gateway strictly separates: (1) clean overseas regulated brokers available cross-border via reverse solicitation with no active CVM Stop Order identified (including US SEC/FINRA-regulated Interactive Brokers LLC for global equities, ETFs, options, futures, bonds, and spot FX—without retail OTC CFDs—plus regulated multi-asset overseas entities), (2) international brokers subject to public CVM Declaratory Acts / Stop Orders (marked Informational Only with explicit CVM warnings — including XM, Exness, IC Markets, Pepperstone, Tickmill, Vantage, OANDA, FxPro, Deriv, and ATFX), and (3) brokers restricted in Brazil (Capital.com, XTB, IG, Saxo).',
    account_opening_restrictions:
      'CPF tax ID and Brazilian KYC for domestic B3 brokerages; passport/RG, CPF, and proof of address plus Brazilian Central Bank / Receita Federal cross-border remittance & tax declarations for overseas accounts.',
    leverage_restrictions:
      'B3 sets exchange-cleared margin rules domestically; overseas reverse-solicitation accounts follow the foreign entity’s home regulator.',
    consumer_protection:
      'B3 central asset custody and BSM supervision apply strictly to domestic CVM-authorised brokerages. Overseas accounts fall outside CVM jurisdiction.',
    investor_compensation:
      'BSM MRP covers eligible domestic B3 exchange claims up to R$200,000. Overseas brokerage accounts have zero Brazilian statutory compensation protection.',
    marketing_restrictions:
      'Active CVM enforcement against unauthorised foreign retail forex/CFD marketing in Portuguese or targeting Brazilian residents; Stop Orders carry daily statutory fines.',
    regulatory_warnings:
      'Check CVM Consulta Consolidada and the CVM Atos Declaratórios (Stop Orders) registry before engaging any foreign trading platform. Never confuse overseas acceptance with CVM authorisation.',
    local_payment_considerations:
      'PIX instant BRL payments and TED transfers domestically; international FX remittance (IOF tax considerations) or international cards/e-wallets for foreign accounts.',
  },
  {
    iso2: 'MY',
    research_status: 'verified_comparison',
    forex_regulation:
      'Onshore Malaysian capital markets are supervised by the Securities Commission Malaysia (SC) and foreign exchange administration by Bank Negara Malaysia (BNM). Separately, the Labuan Financial Services Authority (Labuan FSA) regulates the Labuan International Business and Financial Centre (Labuan IBFC).',
    cfd_regulation:
      'SC Malaysia does not issue broad retail OTC spot forex licences to offshore CFD brokers and maintains an Investor Alert List for unauthorised local solicitation. Labuan FSA licenses Money Brokers (MB prefix) under Labuan IBFC rules (generally oriented toward foreign-currency / non-onshore frameworks). Malaysian retail traders frequently access global FX/CFD markets cross-border via internationally regulated overseas legal entities.',
    other_products_regulation:
      'Bursa Malaysia equities, derivatives (Bursa Malaysia Derivatives), and onshore funds are supervised by SC Malaysia.',
    local_licensing_requirements:
      'Onshore Capital Markets Services Licence (CMSL) from SC Malaysia for domestic solicitation, or Labuan Money Broking Licence (MB prefix) for Labuan IBFC entities.',
    international_broker_access:
      'Your Market Gateway clearly distinguishes Labuan FSA entities (Deriv, Amana Capital, Tradeview — informational) from internationally regulated overseas entities accepting Malaysian residents cross-border (regulated by FSA Seychelles, FSC Mauritius, SCB Bahamas, BVI FSC, FSC Belize, VFSC Vanuatu, CIMA Cayman, US SEC/FINRA, or Swiss FINMA). Overseas acceptance does NOT constitute onshore SC Malaysia authorisation.',
    account_opening_restrictions:
      'Malaysian MyKad / passport and proof of residence; residents should verify compliance with Bank Negara Malaysia Foreign Exchange Policy rules on cross-border remittances.',
    leverage_restrictions:
      'No domestic retail OTC CFD statutory cap for overseas accounts; leverage follows the contracting overseas legal entity’s home regulator.',
    consumer_protection:
      'SC Malaysia oversight and Securities Industry Dispute Resolution Center (SIDREC) apply only to onshore SC-licensed intermediaries, not overseas CFD entities.',
    investor_compensation:
      'Capital Market Compensation Fund (CMCF) applies strictly to onshore SC Malaysia licensed participants. Overseas and Labuan OTC FX accounts carry no Malaysian statutory compensation fund.',
    marketing_restrictions:
      'SC Malaysia actively enforces against unauthorised domestic solicitation and publishes firms on the SC Investor Alert List.',
    regulatory_warnings:
      'Always verify onshore licensing on the SC Malaysia Public Register, Labuan licences on the Labuan FSA directory, and cross-border overseas licences directly with the contracting foreign regulator.',
    local_payment_considerations:
      'Local MYR online banking (FPX / DuitNow via supported international payment gateways), international USD wires, Visa/Mastercard, and e-wallets.',
  },
];

export const STAGE2_LEGAL_ENTITIES: readonly Stage2EntitySeed[] = [
  {
    slug: 'pepperstone-bs',
    broker_slug: 'pepperstone',
    legal_name: 'Pepperstone Markets Limited',
    jurisdiction_iso2: 'BS',
    regulator_slug: 'scb-bs',
    licence_number: 'SIA-F217',
    licence_type: 'Securities Firm (Securities Industry Act)',
    permissions: ['Forex', 'CFDs', 'Indices', 'Commodities', 'Crypto CFDs'],
    licence_status: 'active',
    register_entry_url: 'https://www.scb.gov.bs/registrants-and-licensees/',
    negative_balance_protection: 'yes',
    client_fund_segregation: 'yes',
    compensation_scheme: 'No statutory compensation fund (SCB Bahamas)',
    max_retail_leverage: '200:1',
    notes:
      'Bahamas SCB-regulated international entity of Pepperstone Group serving eligible non-UK, non-EEA, non-AU international clients including Nigeria, Mexico, and Malaysia.',
  },
  {
    slug: 'tickmill-sc',
    broker_slug: 'tickmill',
    legal_name: 'Tickmill Ltd',
    jurisdiction_iso2: 'SC',
    regulator_slug: 'fsa-sc',
    licence_number: 'SD008',
    licence_type: 'Securities Dealer Licence',
    permissions: ['Forex', 'CFDs', 'Indices', 'Commodities', 'Bonds', 'Crypto CFDs'],
    licence_status: 'active',
    register_entry_url: 'https://fsaseychelles.sc/search-business',
    negative_balance_protection: 'yes',
    client_fund_segregation: 'yes',
    compensation_scheme: 'No statutory compensation fund (FSA Seychelles)',
    max_retail_leverage: '1000:1',
    notes:
      'Seychelles FSA-regulated international entity of Tickmill Group serving eligible international retail clients across Africa, Latin America, and Asia.',
  },
  {
    slug: 'fp-markets-sc',
    broker_slug: 'fp-markets',
    legal_name: 'First Prudential Markets Ltd',
    jurisdiction_iso2: 'SC',
    regulator_slug: 'fsa-sc',
    licence_number: 'SD130',
    licence_type: 'Securities Dealer Licence',
    permissions: ['Forex', 'CFDs', 'Equities CFDs', 'Indices', 'Commodities', 'Crypto CFDs'],
    licence_status: 'active',
    register_entry_url: 'https://fsaseychelles.sc/search-business',
    negative_balance_protection: 'yes',
    client_fund_segregation: 'yes',
    compensation_scheme: 'No statutory compensation fund (FSA Seychelles)',
    max_retail_leverage: '500:1',
    notes:
      'Seychelles FSA-regulated international entity of FP Markets onboarding eligible global clients outside Australia and the EEA.',
  },
  {
    slug: 'capital-com-bs',
    broker_slug: 'capital-com',
    legal_name: 'Capital Com Online Investments Ltd',
    jurisdiction_iso2: 'BS',
    regulator_slug: 'scb-bs',
    licence_number: 'SIA-F245',
    licence_type: 'Securities Firm (Securities Industry Act)',
    permissions: ['Forex', 'CFDs', 'Equities CFDs', 'Indices', 'Commodities', 'Crypto CFDs'],
    licence_status: 'active',
    register_entry_url: 'https://www.scb.gov.bs/registrants-and-licensees/',
    negative_balance_protection: 'yes',
    client_fund_segregation: 'yes',
    compensation_scheme: 'No statutory compensation fund (SCB Bahamas)',
    max_retail_leverage: '200:1',
    notes:
      'Bahamas SCB-regulated international entity of Capital.com serving eligible non-UK, non-EEA, non-AU clients including Nigeria, Mexico, and Malaysia.',
  },
  {
    slug: 'oanda-vg',
    broker_slug: 'oanda',
    legal_name: 'OANDA Global Markets Ltd',
    jurisdiction_iso2: 'VG',
    regulator_slug: 'bvifsc-vg',
    licence_number: 'SIBA/L/20/1130',
    licence_type: 'Investment Business Licence (SIBA)',
    permissions: ['Forex', 'CFDs', 'Indices', 'Commodities', 'Metals'],
    licence_status: 'active',
    register_entry_url: 'https://www.bvifsc.vg/regulated-entities',
    negative_balance_protection: 'yes',
    client_fund_segregation: 'yes',
    compensation_scheme: 'No statutory compensation fund (BVI FSC)',
    max_retail_leverage: '888:1',
    notes:
      'BVI FSC-regulated global entity of OANDA Group serving eligible international clients in Latin America and Asia (does not onboard Nigeria retail residents).',
  },
  {
    slug: 'etoro-sc',
    broker_slug: 'etoro',
    legal_name: 'eToro (Seychelles) Limited',
    jurisdiction_iso2: 'SC',
    regulator_slug: 'fsa-sc',
    licence_number: 'SD076',
    licence_type: 'Securities Dealer Licence',
    permissions: ['Equities', 'ETFs', 'Forex', 'CFDs', 'Indices', 'Commodities', 'Copy Trading'],
    licence_status: 'active',
    register_entry_url: 'https://fsaseychelles.sc/search-business',
    negative_balance_protection: 'yes',
    client_fund_segregation: 'yes',
    compensation_scheme: 'No statutory compensation fund (FSA Seychelles)',
    max_retail_leverage: '400:1',
    notes:
      'Seychelles FSA-regulated international entity of eToro Group serving eligible international jurisdictions including Mexico, Malaysia, and Brazil (non-CFD equities/ETFs in Brazil; restricted in Nigeria).',
  },
  {
    slug: 'xtb-bz',
    broker_slug: 'xtb',
    legal_name: 'XTB International Limited',
    jurisdiction_iso2: 'BZ',
    regulator_slug: 'fsc-bz',
    licence_number: '000302/438',
    licence_type: 'Securities Industry Act Licence (Derivatives)',
    permissions: ['Forex', 'CFDs', 'Equities', 'ETFs', 'Indices', 'Commodities'],
    licence_status: 'active',
    register_entry_url: 'https://www.belizefsc.org.bz/license-verification/',
    negative_balance_protection: 'yes',
    client_fund_segregation: 'yes',
    compensation_scheme: 'No statutory compensation fund (FSC Belize)',
    max_retail_leverage: '500:1',
    notes:
      'Belize FSC-regulated international subsidiary of Warsaw-listed XTB S.A. serving eligible Latin American and international markets including Mexico.',
  },
  {
    slug: 'vantage-vu',
    broker_slug: 'vantage-fx',
    legal_name: 'Vantage Global Limited',
    jurisdiction_iso2: 'VU',
    regulator_slug: 'vfsc-vu',
    licence_number: '700271',
    licence_type: 'Financial Dealers Licence (VFSC)',
    permissions: ['Forex', 'CFDs', 'Indices', 'Commodities', 'Equities CFDs', 'Crypto CFDs'],
    licence_status: 'active',
    register_entry_url: 'https://www.vfsc.vu/',
    negative_balance_protection: 'yes',
    client_fund_segregation: 'yes',
    compensation_scheme: 'No statutory compensation fund (VFSC Vanuatu)',
    max_retail_leverage: '500:1',
    notes:
      'Vanuatu VFSC-regulated international operating entity of Vantage Markets alongside Vantage International Group Limited (Mauritius FSC GB20026165).',
  },
  {
    slug: 'admirals-sc',
    broker_slug: 'admirals',
    legal_name: 'Admirals Seychelles Ltd',
    jurisdiction_iso2: 'SC',
    regulator_slug: 'fsa-sc',
    licence_number: 'SD073',
    licence_type: 'Securities Dealer Licence',
    permissions: ['Forex', 'CFDs', 'Indices', 'Commodities', 'Equities CFDs'],
    licence_status: 'active',
    register_entry_url: 'https://fsaseychelles.sc/search-business',
    negative_balance_protection: 'yes',
    client_fund_segregation: 'yes',
    compensation_scheme: 'No statutory compensation fund (FSA Seychelles)',
    max_retail_leverage: '1000:1',
    notes:
      'Seychelles FSA-regulated international entity of Admirals Group serving eligible international retail clients across Africa, Latin America, and Asia.',
  },
  {
    slug: 'plus500-sc',
    broker_slug: 'plus500',
    legal_name: 'Plus500SEY Ltd',
    jurisdiction_iso2: 'SC',
    regulator_slug: 'fsa-sc',
    licence_number: 'SD039',
    licence_type: 'Securities Dealer Licence',
    permissions: ['Forex', 'CFDs', 'Indices', 'Commodities', 'Equities CFDs', 'Crypto CFDs'],
    licence_status: 'active',
    register_entry_url: 'https://fsaseychelles.sc/search-business',
    negative_balance_protection: 'yes',
    client_fund_segregation: 'yes',
    compensation_scheme: 'No statutory compensation fund (FSA Seychelles)',
    max_retail_leverage: '300:1',
    notes:
      'Seychelles FSA-regulated international CFD subsidiary of LSE-listed Plus500 Ltd serving eligible international jurisdictions alongside Plus500BHS Ltd (Bahamas SCB SIA-F250).',
  },
  {
    slug: 'ig-bm',
    broker_slug: 'ig',
    legal_name: 'IG International Limited',
    jurisdiction_iso2: 'BM',
    regulator_slug: 'bma-bm',
    licence_number: 'BMA Class F Investment Business Licence',
    licence_type: 'Investment Business Act 2003 Licence',
    permissions: ['Forex', 'CFDs', 'Indices', 'Commodities', 'Equities CFDs'],
    licence_status: 'active',
    register_entry_url: 'https://www.bma.bm/regulated-entities',
    negative_balance_protection: 'yes',
    client_fund_segregation: 'yes',
    compensation_scheme: 'No statutory compensation fund (BMA Bermuda)',
    max_retail_leverage: '200:1',
    notes:
      'Bermuda Monetary Authority-licensed international entity of FTSE 250-listed IG Group plc serving eligible international clients including Nigeria and Mexico.',
  },
];

interface CrossBorderBrokerSpec {
  broker_slug: string;
  entity_slug: string;
  entity_label: string;
  regulator_label: string;
  leverage_cap: string;
  products: string[];
  extra_protection?: string;
}

const STANDARD_FX_CFD = ['forex', 'cfds', 'indices', 'commodities', 'precious-metals'];
const MULTI_ASSET_CFD = ['forex', 'cfds', 'indices', 'commodities', 'precious-metals', 'equities'];

/** Reusable catalog of verified regulated overseas contracting entities */
const OVERSEAS_ENTITIES: Record<string, CrossBorderBrokerSpec> = {
  exness: {
    broker_slug: 'exness',
    entity_slug: 'exness-sc',
    entity_label: 'Exness (SC) Ltd',
    regulator_label: 'FSA Seychelles (SD025)',
    leverage_cap: 'Up to 2000:1 (dynamic)',
    products: [...MULTI_ASSET_CFD, 'crypto-derivatives'],
  },
  xm: {
    broker_slug: 'xm',
    entity_slug: 'xm-bz',
    entity_label: 'XM Global Limited',
    regulator_label: 'FSC Belize (8557558)',
    leverage_cap: '1000:1',
    products: MULTI_ASSET_CFD,
  },
  fxtm: {
    broker_slug: 'fxtm',
    entity_slug: 'fxtm-mu',
    entity_label: 'Exinity Limited',
    regulator_label: 'FSC Mauritius (C113012295)',
    leverage_cap: '2000:1 (floating)',
    products: MULTI_ASSET_CFD,
  },
  exinity: {
    broker_slug: 'exinity',
    entity_slug: 'exinity-mu',
    entity_label: 'Exinity Limited',
    regulator_label: 'FSC Mauritius (C113012295)',
    leverage_cap: '1000:1',
    products: MULTI_ASSET_CFD,
  },
  'ic-markets': {
    broker_slug: 'ic-markets',
    entity_slug: 'ic-markets-sc',
    entity_label: 'Raw Trading Ltd',
    regulator_label: 'FSA Seychelles (SD018)',
    leverage_cap: '500:1',
    products: [...MULTI_ASSET_CFD, 'bonds', 'crypto-derivatives'],
  },
  pepperstone: {
    broker_slug: 'pepperstone',
    entity_slug: 'pepperstone-bs',
    entity_label: 'Pepperstone Markets Limited',
    regulator_label: 'SCB Bahamas (SIA-F217)',
    leverage_cap: '200:1',
    products: [...MULTI_ASSET_CFD, 'crypto-derivatives'],
  },
  tickmill: {
    broker_slug: 'tickmill',
    entity_slug: 'tickmill-sc',
    entity_label: 'Tickmill Ltd',
    regulator_label: 'FSA Seychelles (SD008)',
    leverage_cap: '1000:1',
    products: [...STANDARD_FX_CFD, 'bonds', 'crypto-derivatives'],
  },
  'fp-markets': {
    broker_slug: 'fp-markets',
    entity_slug: 'fp-markets-sc',
    entity_label: 'First Prudential Markets Ltd',
    regulator_label: 'FSA Seychelles (SD130)',
    leverage_cap: '500:1',
    products: [...MULTI_ASSET_CFD, 'etfs', 'bonds', 'crypto-derivatives'],
  },
  'capital-com': {
    broker_slug: 'capital-com',
    entity_slug: 'capital-com-bs',
    entity_label: 'Capital Com Online Investments Ltd',
    regulator_label: 'SCB Bahamas (SIA-F245)',
    leverage_cap: '200:1',
    products: [...MULTI_ASSET_CFD, 'etfs', 'crypto-derivatives'],
  },
  oanda: {
    broker_slug: 'oanda',
    entity_slug: 'oanda-vg',
    entity_label: 'OANDA Global Markets Ltd',
    regulator_label: 'BVI FSC (SIBA/L/20/1130)',
    leverage_cap: '888:1',
    products: [...STANDARD_FX_CFD, 'bonds'],
  },
  etoro: {
    broker_slug: 'etoro',
    entity_slug: 'etoro-sc',
    entity_label: 'eToro (Seychelles) Limited',
    regulator_label: 'FSA Seychelles (SD076)',
    leverage_cap: '400:1',
    products: ['equities', 'etfs', 'forex', 'cfds', 'indices', 'commodities', 'crypto-derivatives'],
  },
  xtb: {
    broker_slug: 'xtb',
    entity_slug: 'xtb-bz',
    entity_label: 'XTB International Limited',
    regulator_label: 'FSC Belize (000302/438)',
    leverage_cap: '500:1',
    products: ['forex', 'cfds', 'equities', 'etfs', 'indices', 'commodities', 'precious-metals'],
  },
  'vantage-fx': {
    broker_slug: 'vantage-fx',
    entity_slug: 'vantage-vu',
    entity_label: 'Vantage Global Limited',
    regulator_label: 'VFSC Vanuatu (700271)',
    leverage_cap: '500:1',
    products: [...MULTI_ASSET_CFD, 'etfs', 'bonds', 'crypto-derivatives'],
  },
  admirals: {
    broker_slug: 'admirals',
    entity_slug: 'admirals-sc',
    entity_label: 'Admirals Seychelles Ltd',
    regulator_label: 'FSA Seychelles (SD073)',
    leverage_cap: '1000:1',
    products: [...MULTI_ASSET_CFD, 'etfs', 'bonds'],
  },
  ig: {
    broker_slug: 'ig',
    entity_slug: 'ig-bm',
    entity_label: 'IG International Limited',
    regulator_label: 'BMA Bermuda (Class F IBA)',
    leverage_cap: '200:1',
    products: [...MULTI_ASSET_CFD, 'etfs', 'bonds'],
  },
  plus500: {
    broker_slug: 'plus500',
    entity_slug: 'plus500-bs',
    entity_label: 'Plus500BHS Ltd',
    regulator_label: 'SCB Bahamas (SIA-F250)',
    leverage_cap: '200:1',
    products: [...MULTI_ASSET_CFD, 'etfs', 'crypto-derivatives'],
  },
  'forex-com': {
    broker_slug: 'forex-com',
    entity_slug: 'forexcom-ky',
    entity_label: 'GAIN Global Markets Inc.',
    regulator_label: 'CIMA Cayman Islands (25033)',
    leverage_cap: '400:1',
    products: MULTI_ASSET_CFD,
  },
  'blackbull-markets': {
    broker_slug: 'blackbull-markets',
    entity_slug: 'blackbull-sc',
    entity_label: 'BBG Limited',
    regulator_label: 'FSA Seychelles (SD045)',
    leverage_cap: '500:1',
    products: [...MULTI_ASSET_CFD, 'etfs', 'crypto-derivatives'],
  },
  avatrade: {
    broker_slug: 'avatrade',
    entity_slug: 'avatrade-vg',
    entity_label: 'Ava Trade Markets Ltd',
    regulator_label: 'BVI FSC (SIBA Licensed)',
    leverage_cap: '400:1',
    products: [...MULTI_ASSET_CFD, 'etfs', 'bonds', 'futures-options'],
  },
  fxpro: {
    broker_slug: 'fxpro',
    entity_slug: 'fxpro-bs',
    entity_label: 'FxPro Global Markets Limited',
    regulator_label: 'SCB Bahamas (SIA-F184)',
    leverage_cap: '200:1',
    products: [...MULTI_ASSET_CFD, 'futures-options'],
  },
  deriv: {
    broker_slug: 'deriv',
    entity_slug: 'deriv-mu',
    entity_label: 'Deriv (Mauritius) Ltd',
    regulator_label: 'FSC Mauritius (GB23202290)',
    leverage_cap: '1000:1',
    products: [...STANDARD_FX_CFD, 'crypto-derivatives'],
  },
  'interactive-brokers': {
    broker_slug: 'interactive-brokers',
    entity_slug: 'ibkr-llc-us',
    entity_label: 'Interactive Brokers LLC',
    regulator_label: 'US SEC / FINRA (CRD 36418)',
    leverage_cap: 'Reg T / Portfolio Margin (no retail OTC CFDs)',
    products: ['equities', 'etfs', 'futures-options', 'bonds', 'forex'],
    extra_protection:
      'US SIPC protection up to $500,000 ($250,000 cash limit) on eligible securities; SIPC does not cover spot FX or futures.',
  },
  dukascopy: {
    broker_slug: 'dukascopy',
    entity_slug: 'dukascopy-ch',
    entity_label: 'Dukascopy Bank SA',
    regulator_label: 'FINMA Switzerland (Swiss Bank)',
    leverage_cap: '200:1',
    products: [...STANDARD_FX_CFD, 'equities', 'etfs', 'bonds', 'crypto-derivatives'],
    extra_protection:
      'Swiss banking supervision by FINMA with esisuisse cash deposit protection up to CHF 100,000; enhanced international KYC applies.',
  },
  swissquote: {
    broker_slug: 'swissquote',
    entity_slug: 'swissquote-ch',
    entity_label: 'Swissquote Bank Ltd',
    regulator_label: 'FINMA Switzerland (Swiss Bank)',
    leverage_cap: '100:1',
    products: ['equities', 'etfs', 'forex', 'cfds', 'indices', 'commodities', 'precious-metals', 'bonds', 'crypto-derivatives'],
    extra_protection:
      'Swiss banking supervision by FINMA with esisuisse cash deposit protection up to CHF 100,000.',
  },
  eightcap: {
    broker_slug: 'eightcap',
    entity_slug: 'eightcap-bs',
    entity_label: 'Eightcap Global Limited',
    regulator_label: 'SCB Bahamas (SIA-F220)',
    leverage_cap: '200:1',
    products: [...MULTI_ASSET_CFD, 'crypto-derivatives'],
  },
  tmgm: {
    broker_slug: 'tmgm',
    entity_slug: 'tmgm-vu',
    entity_label: 'Trademax Global Limited',
    regulator_label: 'VFSC Vanuatu (40356)',
    leverage_cap: '500:1',
    products: MULTI_ASSET_CFD,
  },
  'multibank-group': {
    broker_slug: 'multibank-group',
    entity_slug: 'multibank-ky',
    entity_label: 'MEX Atlantic Corporation',
    regulator_label: 'CIMA Cayman Islands (1811316)',
    leverage_cap: '500:1',
    products: MULTI_ASSET_CFD,
  },
  atfx: {
    broker_slug: 'atfx',
    entity_slug: 'atfx-mu',
    entity_label: 'AT Global Markets Intl Ltd',
    regulator_label: 'FSC Mauritius (C118023331)',
    leverage_cap: '400:1',
    products: STANDARD_FX_CFD,
  },
  justmarkets: {
    broker_slug: 'justmarkets',
    entity_slug: 'justmarkets-sc',
    entity_label: 'Just Global Markets Ltd.',
    regulator_label: 'FSA Seychelles (SD088)',
    leverage_cap: '3000:1 (tiered)',
    products: MULTI_ASSET_CFD,
  },
  fbs: {
    broker_slug: 'fbs',
    entity_slug: 'fbs-bz',
    entity_label: 'FBS Markets Inc.',
    regulator_label: 'FSC Belize (4077102)',
    leverage_cap: '3000:1 (tiered)',
    products: STANDARD_FX_CFD,
  },
  thinkmarkets: {
    broker_slug: 'thinkmarkets',
    entity_slug: 'thinkmarkets-sc',
    entity_label: 'Think Capital Limited',
    regulator_label: 'FSA Seychelles (SD060)',
    leverage_cap: '500:1',
    products: MULTI_ASSET_CFD,
  },
  activtrades: {
    broker_slug: 'activtrades',
    entity_slug: 'activtrades-bs',
    entity_label: 'ActivTrades Corp',
    regulator_label: 'SCB Bahamas (SIA-F205)',
    leverage_cap: '200:1',
    products: MULTI_ASSET_CFD,
  },
  'ebc-financial-group': {
    broker_slug: 'ebc-financial-group',
    entity_slug: 'ebc-ky',
    entity_label: 'EBC Financial Group (Cayman) Limited',
    regulator_label: 'CIMA Cayman Islands (2038223)',
    leverage_cap: '500:1',
    products: STANDARD_FX_CFD,
  },
  'trade-nation': {
    broker_slug: 'trade-nation',
    entity_slug: 'trade-nation-bs',
    entity_label: 'Trade Nation Ltd',
    regulator_label: 'SCB Bahamas (SIA-F216)',
    leverage_cap: '200:1',
    products: MULTI_ASSET_CFD,
  },
  easymarkets: {
    broker_slug: 'easymarkets',
    entity_slug: 'easymarkets-vg',
    entity_label: 'EF Worldwide Ltd',
    regulator_label: 'BVI FSC (SIBA/L/20/1135)',
    leverage_cap: '400:1',
    products: [...STANDARD_FX_CFD, 'futures-options'],
  },
  'blueberry-markets': {
    broker_slug: 'blueberry-markets',
    entity_slug: 'blueberry-vu',
    entity_label: 'Blueberry Markets (V) Ltd',
    regulator_label: 'VFSC Vanuatu (700697)',
    leverage_cap: '500:1',
    products: MULTI_ASSET_CFD,
  },
  'fusion-markets': {
    broker_slug: 'fusion-markets',
    entity_slug: 'fusion-markets-vu',
    entity_label: 'Gleneagle Securities Pty Limited (Vanuatu)',
    regulator_label: 'VFSC Vanuatu (40256)',
    leverage_cap: '500:1',
    products: MULTI_ASSET_CFD,
  },
  'pu-prime': {
    broker_slug: 'pu-prime',
    entity_slug: 'pu-prime-sc',
    entity_label: 'PU Prime Limited',
    regulator_label: 'FSA Seychelles (SD050)',
    leverage_cap: '500:1',
    products: MULTI_ASSET_CFD,
  },
  startrader: {
    broker_slug: 'startrader',
    entity_slug: 'startrader-mu',
    entity_label: 'STARTRADER Financial Markets Limited',
    regulator_label: 'FSC Mauritius (GB24203371)',
    leverage_cap: '500:1',
    products: MULTI_ASSET_CFD,
  },
  'moneta-markets': {
    broker_slug: 'moneta-markets',
    entity_slug: 'moneta-sc',
    entity_label: 'Moneta Markets Ltd',
    regulator_label: 'FSA Seychelles (SD144)',
    leverage_cap: '1000:1',
    products: MULTI_ASSET_CFD,
  },
  fxgt: {
    broker_slug: 'fxgt',
    entity_slug: 'fxgt-sc',
    entity_label: '360 Degrees Markets Ltd',
    regulator_label: 'FSA Seychelles (SD019)',
    leverage_cap: '1000:1',
    products: [...MULTI_ASSET_CFD, 'crypto-derivatives'],
  },
  headway: {
    broker_slug: 'headway',
    entity_slug: 'headway-za',
    entity_label: 'JAROCEL PTY LTD',
    regulator_label: 'FSCA South Africa (FSP 52108)',
    leverage_cap: 'Unlimited / dynamic',
    products: STANDARD_FX_CFD,
  },
  iux: {
    broker_slug: 'iux',
    entity_slug: 'iux-mu',
    entity_label: 'IUX Markets (MU) Ltd',
    regulator_label: 'FSC Mauritius (GB22200605)',
    leverage_cap: '3000:1 (tiered)',
    products: STANDARD_FX_CFD,
  },
  'ec-markets': {
    broker_slug: 'ec-markets',
    entity_slug: 'ec-markets-mu',
    entity_label: 'EC Markets Limited',
    regulator_label: 'FSC Mauritius (GB21200130)',
    leverage_cap: '500:1',
    products: STANDARD_FX_CFD,
  },
  forex4you: {
    broker_slug: 'forex4you',
    entity_slug: 'forex4you-bvi',
    entity_label: 'E-Global Trade & Finance Group, Inc.',
    regulator_label: 'BVI FSC (SIBA/L/12/1027)',
    leverage_cap: '2000:1 (tiered)',
    products: STANDARD_FX_CFD,
  },
  litefinance: {
    broker_slug: 'litefinance',
    entity_slug: 'litefinance-mu',
    entity_label: 'LiteFinance Investment Limited',
    regulator_label: 'FSC Mauritius (GB20025921)',
    leverage_cap: '1000:1',
    products: STANDARD_FX_CFD,
  },
  'windsor-brokers': {
    broker_slug: 'windsor-brokers',
    entity_slug: 'windsor-sc',
    entity_label: 'Windsor Brokers International Ltd',
    regulator_label: 'FSA Seychelles (SD072)',
    leverage_cap: '1000:1',
    products: STANDARD_FX_CFD,
  },
  'anzo-capital': {
    broker_slug: 'anzo-capital',
    entity_slug: 'anzo-capital-bz',
    entity_label: 'Anzo Capital Limited',
    regulator_label: 'FSC Belize (000331/469)',
    leverage_cap: '500:1',
    products: STANDARD_FX_CFD,
  },
  fxprimus: {
    broker_slug: 'fxprimus',
    entity_slug: 'fxprimus-vu',
    entity_label: 'Primus Markets INTL LTD',
    regulator_label: 'VFSC Vanuatu (14595)',
    leverage_cap: '1000:1',
    products: STANDARD_FX_CFD,
  },
  robomarkets: {
    broker_slug: 'robomarkets',
    entity_slug: 'robomarkets-sc',
    entity_label: 'RoboMarkets Global Ltd',
    regulator_label: 'FSA Seychelles (SD048)',
    leverage_cap: '2000:1 (tiered)',
    products: MULTI_ASSET_CFD,
  },
  cfi: {
    broker_slug: 'cfi',
    entity_slug: 'cfi-mu',
    entity_label: 'CFI International Ltd',
    regulator_label: 'FSC Mauritius (C161178)',
    leverage_cap: '500:1',
    products: MULTI_ASSET_CFD,
  },
  iforex: {
    broker_slug: 'iforex',
    entity_slug: 'iforex-vg',
    entity_label: 'Formula Investment House Ltd.',
    regulator_label: 'BVI FSC (SIBA/L/13/1060)',
    leverage_cap: '400:1',
    products: MULTI_ASSET_CFD,
  },
  'tradeview-forex': {
    broker_slug: 'tradeview-forex',
    entity_slug: 'tradeview-ky',
    entity_label: 'Tradeview Ltd',
    regulator_label: 'CIMA Cayman Islands (585163)',
    leverage_cap: '400:1',
    products: STANDARD_FX_CFD,
  },
  'go-markets': {
    broker_slug: 'go-markets',
    entity_slug: 'go-markets-mu',
    entity_label: 'GO Markets Pty Ltd (Mauritius)',
    regulator_label: 'FSC Mauritius (GB19024896)',
    leverage_cap: '500:1',
    products: MULTI_ASSET_CFD,
  },
  ironfx: {
    broker_slug: 'ironfx',
    entity_slug: 'ironfx-vg',
    entity_label: 'Notesco (BVI) Limited',
    regulator_label: 'BVI FSC (SIBA/L/24/1175)',
    leverage_cap: '1000:1',
    products: STANDARD_FX_CFD,
  },
  topfx: {
    broker_slug: 'topfx',
    entity_slug: 'topfx-sc',
    entity_label: 'TopFX Global Ltd',
    regulator_label: 'FSA Seychelles (SD037)',
    leverage_cap: '1000:1',
    products: STANDARD_FX_CFD,
  },
  t4trade: {
    broker_slug: 't4trade',
    entity_slug: 't4trade-sc',
    entity_label: 'Tradeco Limited',
    regulator_label: 'FSA Seychelles (SD029)',
    leverage_cap: '1000:1',
    products: STANDARD_FX_CFD,
  },
  triomarkets: {
    broker_slug: 'triomarkets',
    entity_slug: 'triomarkets-mu',
    entity_label: 'Triomarkets Capital Ltd',
    regulator_label: 'FSC Mauritius (C118023678)',
    leverage_cap: '500:1',
    products: STANDARD_FX_CFD,
  },
  accuindex: {
    broker_slug: 'accuindex',
    entity_slug: 'accuindex-mu',
    entity_label: 'Accuindex Ltd (Mauritius)',
    regulator_label: 'FSC Mauritius (GB19024778)',
    leverage_cap: '400:1',
    products: STANDARD_FX_CFD,
  },
  smartfx: {
    broker_slug: 'smartfx',
    entity_slug: 'smartfx-vu',
    entity_label: 'Smart Securities and Commodities Limited',
    regulator_label: 'VFSC Vanuatu (40491)',
    leverage_cap: '400:1',
    products: STANDARD_FX_CFD,
  },
  nordfx: {
    broker_slug: 'nordfx',
    entity_slug: 'nordfx-mu',
    entity_label: 'Nord Premium LTD',
    regulator_label: 'FSC Mauritius (GB24204016)',
    leverage_cap: '1000:1',
    products: STANDARD_FX_CFD,
  },
  simplefx: {
    broker_slug: 'simplefx',
    entity_slug: 'simplefx-mu',
    entity_label: '8Tech Ltd (Mauritius)',
    regulator_label: 'FSC Mauritius',
    leverage_cap: '500:1',
    products: [...STANDARD_FX_CFD, 'crypto-derivatives'],
  },
  tradequo: {
    broker_slug: 'tradequo',
    entity_slug: 'tradequo-sc',
    entity_label: 'Trade Quo Global Ltd',
    regulator_label: 'FSA Seychelles (SD140)',
    leverage_cap: '1000:1',
    products: STANDARD_FX_CFD,
  },
  bullwaves: {
    broker_slug: 'bullwaves',
    entity_slug: 'bullwaves-sc',
    entity_label: 'Equitex Capital Limited',
    regulator_label: 'FSA Seychelles (SD185)',
    leverage_cap: '500:1',
    products: STANDARD_FX_CFD,
  },
  'acy-securities': {
    broker_slug: 'acy-securities',
    entity_slug: 'acy-vu',
    entity_label: 'ACY Capital Australia Limited (Vanuatu)',
    regulator_label: 'VFSC Vanuatu (012868)',
    leverage_cap: '500:1',
    products: MULTI_ASSET_CFD,
  },
  'focus-markets': {
    broker_slug: 'focus-markets',
    entity_slug: 'focus-markets-mu',
    entity_label: 'Focus Markets (Mauritius) Ltd',
    regulator_label: 'FSC Mauritius (GB25205284)',
    leverage_cap: '500:1',
    products: MULTI_ASSET_CFD,
  },
};

function makeCrossBorderRow(
  iso2: 'NG' | 'MX' | 'BR' | 'MY',
  brokerKey: string,
  overrides?: Partial<CoverageEligibilitySeed>
): CoverageEligibilitySeed {
  const spec = OVERSEAS_ENTITIES[brokerKey];
  if (!spec) {
    throw new Error(`Unknown overseas broker spec: ${brokerKey}`);
  }

  const baseDisclosureByCountry: Record<'NG' | 'MX' | 'BR' | 'MY', { protection: string; explanation: string }> = {
    NG: {
      protection:
        spec.extra_protection ??
        `Cross-border overseas regulated entity (${spec.regulator_label}). NOT locally licensed by SEC Nigeria; outside SEC Nigeria Investor Protection Fund coverage. Client protections rely on ${spec.entity_label}’s overseas regulator.`,
      explanation: `Accepts Nigerian retail residents cross-border via regulated overseas legal entity ${spec.entity_label} (${spec.regulator_label}). Does not hold a domestic SEC Nigeria retail OTC FX licence.`,
    },
    MX: {
      protection:
        spec.extra_protection ??
        `Cross-border overseas regulated entity (${spec.regulator_label}). NOT locally licensed by CNBV Mexico; outside CONDUSEF and IPAB coverage. Client protections depend strictly on ${spec.entity_label}’s home regulator.`,
      explanation: `Accepts Mexican retail residents cross-border via regulated overseas legal entity ${spec.entity_label} (${spec.regulator_label}). Does not hold a local CNBV Casa de Bolsa licence.`,
    },
    BR: {
      protection:
        spec.extra_protection ??
        `Cross-border reverse-solicitation access via overseas regulated entity (${spec.regulator_label}). NOT authorised by CVM Brazil and excluded from BSM MRP (R$200,000) domestic protection.`,
      explanation: `Accepts Brazilian residents cross-border on a reverse-solicitation basis via regulated overseas legal entity ${spec.entity_label} (${spec.regulator_label}). No active CVM Stop Order identified; not locally licensed by CVM.`,
    },
    MY: {
      protection:
        spec.extra_protection ??
        `Cross-border overseas regulated entity (${spec.regulator_label}). NOT licensed onshore by SC Malaysia; outside SIDREC and CMCF domestic protection.`,
      explanation: `Accepts Malaysian residents cross-border via regulated overseas legal entity ${spec.entity_label} (${spec.regulator_label}). Does not hold an onshore SC Malaysia retail OTC FX licence.`,
    },
  };

  const base = baseDisclosureByCountry[iso2];
  return {
    broker_slug: spec.broker_slug,
    entity_slug: spec.entity_slug,
    jurisdiction_iso2: iso2,
    customer_category: 'retail',
    eligibility_status: 'verified_available',
    products: spec.products,
    leverage_cap: spec.leverage_cap,
    consumer_protection_summary: base.protection,
    explanation: base.explanation,
    ...overrides,
  };
}

// 1. NIGERIA (NG) — 55 verified_available overseas-regulated + 1 informational_only (HFM) + 1 unverified/deferred (XTB) + 7 restricted (+ ModMount preserved as prohibited)
const NG_VERIFIED_KEYS = [
  'exness',
  'xm',
  'fxtm',
  'exinity',
  'ic-markets',
  'pepperstone',
  'tickmill',
  'fp-markets',
  'capital-com',
  'vantage-fx',
  'admirals',
  'ig',
  'blackbull-markets',
  'avatrade',
  'fxpro',
  'deriv',
  'interactive-brokers',
  'dukascopy',
  'eightcap',
  'tmgm',
  'multibank-group',
  'atfx',
  'justmarkets',
  'fbs',
  'thinkmarkets',
  'activtrades',
  'ebc-financial-group',
  'trade-nation',
  'easymarkets',
  'blueberry-markets',
  'fusion-markets',
  'pu-prime',
  'startrader',
  'moneta-markets',
  'fxgt',
  'headway',
  'iux',
  'ec-markets',
  'forex4you',
  'litefinance',
  'windsor-brokers',
  'anzo-capital',
  'fxprimus',
  'robomarkets',
  'cfi',
  'iforex',
  'tradeview-forex',
  'go-markets',
  'ironfx',
  'topfx',
  't4trade',
  'triomarkets',
  'accuindex',
  'smartfx',
  'nordfx',
  'simplefx',
  'tradequo',
  'bullwaves',
  'acy-securities',
  'focus-markets',
];

// 2. MEXICO (MX) — 60 verified_available overseas-regulated + 1 informational_only (HFM) + 1 restricted (Saxo)
const MX_VERIFIED_KEYS = [
  'exness',
  'xm',
  'fxtm',
  'exinity',
  'ic-markets',
  'pepperstone',
  'tickmill',
  'fp-markets',
  'capital-com',
  'oanda',
  'etoro',
  'xtb',
  'vantage-fx',
  'admirals',
  'ig',
  'plus500',
  'forex-com',
  'blackbull-markets',
  'avatrade',
  'fxpro',
  'deriv',
  'interactive-brokers',
  'dukascopy',
  'swissquote',
  'eightcap',
  'tmgm',
  'multibank-group',
  'atfx',
  'justmarkets',
  'fbs',
  'thinkmarkets',
  'activtrades',
  'ebc-financial-group',
  'trade-nation',
  'easymarkets',
  'blueberry-markets',
  'fusion-markets',
  'pu-prime',
  'startrader',
  'moneta-markets',
  'fxgt',
  'iux',
  'ec-markets',
  'forex4you',
  'litefinance',
  'windsor-brokers',
  'anzo-capital',
  'fxprimus',
  'robomarkets',
  'cfi',
  'iforex',
  'tradeview-forex',
  'go-markets',
  'ironfx',
  'topfx',
  't4trade',
  'triomarkets',
  'accuindex',
  'smartfx',
  'nordfx',
  'simplefx',
  'tradequo',
  'bullwaves',
];

// 3. BRAZIL (BR) — 37 clean verified_available overseas-regulated (reverse solicitation; includes IBKR LLC securities/no OTC CFDs) + 10 CVM Stop-Order informational_only + 1 domestic XP Investimentos informational_only + 4 restricted
const BR_VERIFIED_KEYS = [
  'interactive-brokers',
  'fp-markets',
  'admirals',
  'etoro',
  'plus500',
  'forex-com',
  'swissquote',
  'dukascopy',
  'blackbull-markets',
  'avatrade',
  'eightcap',
  'tmgm',
  'multibank-group',
  'justmarkets',
  'fbs',
  'thinkmarkets',
  'activtrades',
  'ebc-financial-group',
  'trade-nation',
  'easymarkets',
  'blueberry-markets',
  'fusion-markets',
  'pu-prime',
  'startrader',
  'moneta-markets',
  'fxgt',
  'iux',
  'ec-markets',
  'forex4you',
  'litefinance',
  'fxtm',
  'exinity',
  'robomarkets',
  'tradeview-forex',
  'go-markets',
  'ironfx',
  'topfx',
];

const BR_CVM_STOP_ORDER_SPECS: Array<{ brokerKey: string; actNote: string }> = [
  {
    brokerKey: 'vantage-fx',
    actNote: 'CVM Declaratory Act (Ato Declaratório) 23.510 prohibits active solicitation of Brazilian residents without CVM authorisation.',
  },
  {
    brokerKey: 'oanda',
    actNote: 'CVM Declaratory Act (Ato Declaratório) 19.514 prohibits active solicitation of Brazilian residents without CVM authorisation.',
  },
  {
    brokerKey: 'fxpro',
    actNote: 'Subject to a public CVM Declaratory Act / Stop Order barring unauthorised marketing or solicitation of OTC forex/CFDs to Brazilian residents.',
  },
  {
    brokerKey: 'deriv',
    actNote: 'Subject to a public CVM Declaratory Act / Stop Order barring unauthorised solicitation of Brazilian retail investors.',
  },
  {
    brokerKey: 'xm',
    actNote: 'Subject to a public CVM Declaratory Act / Stop Order prohibiting active solicitation of Brazilian residents without CVM registration.',
  },
  {
    brokerKey: 'exness',
    actNote: 'Subject to a public CVM Declaratory Act / Stop Order prohibiting active solicitation of Brazilian residents without CVM registration.',
  },
  {
    brokerKey: 'ic-markets',
    actNote: 'Subject to a public CVM Declaratory Act / Stop Order prohibiting active solicitation of Brazilian residents without CVM registration.',
  },
  {
    brokerKey: 'pepperstone',
    actNote: 'Subject to a public CVM Declaratory Act / Stop Order prohibiting active solicitation of Brazilian residents without CVM registration.',
  },
  {
    brokerKey: 'tickmill',
    actNote: 'Subject to a public CVM Declaratory Act / Stop Order prohibiting active solicitation of Brazilian residents without CVM registration.',
  },
  {
    brokerKey: 'atfx',
    actNote: 'Subject to a public CVM Declaratory Act / Stop Order prohibiting active solicitation of Brazilian residents without CVM registration.',
  },
];

// 4. MALAYSIA (MY) — 38 verified_available overseas-regulated (preserving existing 3 Labuan FSA informational_only rows: deriv, amana-capital, tradeview-forex + Juno prohibited)
const MY_VERIFIED_KEYS = [
  'exness',
  'xm',
  'fxtm',
  'exinity',
  'ic-markets',
  'pepperstone',
  'tickmill',
  'fp-markets',
  'vantage-fx',
  'blackbull-markets',
  'avatrade',
  'fxpro',
  'capital-com',
  'oanda',
  'etoro',
  'admirals',
  'forex-com',
  'swissquote',
  'interactive-brokers',
  'dukascopy',
  'eightcap',
  'tmgm',
  'multibank-group',
  'atfx',
  'justmarkets',
  'fbs',
  'thinkmarkets',
  'activtrades',
  'pu-prime',
  'startrader',
  'moneta-markets',
  'blueberry-markets',
  'fusion-markets',
  'ebc-financial-group',
  'iux',
  'ec-markets',
  'forex4you',
  'litefinance',
];

export const COVERAGE_ELIGIBILITY_MAPPINGS: readonly CoverageEligibilitySeed[] = [
  // Bermuda local verification for IG International Limited
  {
    broker_slug: 'ig',
    entity_slug: 'ig-bm',
    jurisdiction_iso2: 'BM',
    customer_category: 'retail',
    eligibility_status: 'verified_available',
    products: MULTI_ASSET_CFD,
    leverage_cap: '200:1',
    consumer_protection_summary:
      'Locally licensed in Bermuda by the Bermuda Monetary Authority (BMA Class F Investment Business Licence). Client money segregated under BMA rules; no statutory insolvency compensation fund.',
    explanation:
      'IG International Limited is incorporated and directly regulated in Bermuda by the Bermuda Monetary Authority.',
  },

  // === NIGERIA (NG) ===
  ...NG_VERIFIED_KEYS.map((key) => makeCrossBorderRow('NG', key)),
  {
    broker_slug: 'hfm',
    entity_slug: 'hfm-za',
    jurisdiction_iso2: 'NG',
    customer_category: 'retail',
    eligibility_status: 'informational_only',
    products: STANDARD_FX_CFD,
    leverage_cap: 'Varies by entity (up to 2000:1 offshore)',
    consumer_protection_summary:
      'Informational only: while HFM Group holds regulated subsidiaries (including FSCA South Africa FSP 46632 and CMA Kenya), Nigerian retail accounts are frequently routed through unregulated St. Vincent & the Grenadines IBC HF Markets (SV) Ltd.',
    explanation:
      'Deferred from verified_available until regulated-entity onboarding for Nigerian residents is unambiguously confirmed; verify the contracting legal entity before funding.',
  },
  {
    broker_slug: 'xtb',
    entity_slug: 'xtb-bz',
    jurisdiction_iso2: 'NG',
    customer_category: 'retail',
    eligibility_status: 'unverified',
    products: [],
    leverage_cap: 'Not verified for NG',
    consumer_protection_summary:
      'Deferred: XTB International Limited (FSC Belize 000302/438) serves international markets, but consistent retail onboarding availability for Nigerian residents remains unverified.',
    explanation:
      'Independently deferred for Nigeria pending direct confirmation of onboarding eligibility from XTB International Limited.',
  },
  ...([
    {
      broker_slug: 'etoro',
      entity_slug: 'etoro-sc',
      note: 'eToro explicitly excludes Nigerian residents from retail account onboarding under its supported countries list.',
    },
    {
      broker_slug: 'oanda',
      entity_slug: 'oanda-vg',
      note: 'OANDA Global Markets Ltd does not currently onboard retail clients residing in Nigeria.',
    },
    {
      broker_slug: 'forex-com',
      entity_slug: 'forexcom-ky',
      note: 'StoneX / FOREX.com (GAIN Global Markets Inc.) restricts retail onboarding for Nigerian residents.',
    },
    {
      broker_slug: 'city-index',
      entity_slug: 'cityindex-uk',
      note: 'City Index (StoneX) restricts retail onboarding to supported core regulated territories and does not onboard Nigerian residents.',
    },
    {
      broker_slug: 'cmc-markets',
      entity_slug: 'cmc-uk',
      note: 'CMC Markets does not onboard retail residents of Nigeria across its regulated subsidiaries.',
    },
    {
      broker_slug: 'swissquote',
      entity_slug: 'swissquote-ch',
      note: 'Swissquote Bank Ltd restricts retail FX/CFD onboarding for residents of Nigeria under its country-risk acceptance matrix.',
    },
    {
      broker_slug: 'saxo',
      entity_slug: 'saxo-uk',
      note: 'Saxo Bank does not accept retail brokerage applications from residents of Nigeria.',
    },
  ] as const).map(
    (r): CoverageEligibilitySeed => ({
      broker_slug: r.broker_slug,
      entity_slug: r.entity_slug,
      jurisdiction_iso2: 'NG',
      customer_category: 'retail',
      eligibility_status: 'restricted',
      products: [],
      leverage_cap: 'Not available',
      consumer_protection_summary: `Restricted in Nigeria: ${r.note}`,
      explanation: r.note,
    })
  ),

  // === MEXICO (MX) ===
  ...MX_VERIFIED_KEYS.map((key) => makeCrossBorderRow('MX', key)),
  {
    broker_slug: 'hfm',
    entity_slug: 'hfm-za',
    jurisdiction_iso2: 'MX',
    customer_category: 'retail',
    eligibility_status: 'informational_only',
    products: STANDARD_FX_CFD,
    leverage_cap: 'Varies by entity',
    consumer_protection_summary:
      'Informational only: Latin American accounts with HFM are commonly routed to unregulated SVG entity HF Markets (SV) Ltd rather than a regulated group subsidiary.',
    explanation:
      'Marked informational_only pending confirmation of onboarding under a regulated HFM legal entity for Mexican residents.',
  },
  {
    broker_slug: 'saxo',
    entity_slug: 'saxo-uk',
    jurisdiction_iso2: 'MX',
    customer_category: 'retail',
    eligibility_status: 'restricted',
    products: [],
    leverage_cap: 'Not available',
    consumer_protection_summary:
      'Restricted in Mexico: Saxo Bank does not currently onboard retail clients residing in Mexico.',
    explanation: 'Saxo Bank restricts retail onboarding for Mexican residents.',
  },

  // === BRAZIL (BR) ===
  ...BR_VERIFIED_KEYS.map((key) => {
    if (key === 'interactive-brokers') {
      return makeCrossBorderRow('BR', key, {
        products: ['equities', 'etfs', 'futures-options', 'bonds', 'forex'],
        leverage_cap: 'Reg T / Portfolio Margin (no retail OTC CFDs)',
        consumer_protection_summary:
          'Cross-border reverse-solicitation access via Interactive Brokers LLC (US SEC/FINRA CRD 36418). US SIPC covers eligible securities up to $500,000 ($250,000 cash limit; excludes spot FX/futures). Retail OTC CFDs are NOT offered; no direct BRL deposits (fund via USD/EUR wire or transfer partners). NOT authorised by CVM Brazil; outside BSM MRP (R$200,000) domestic protection; commercial promotion prohibited.',
        explanation:
          'Interactive Brokers officially includes Brazil on its supported open-account country list and confirms cross-border funding workflows for Brazilian residents via Interactive Brokers LLC (US SEC/FINRA) for equities, ETFs, exchange-traded options/futures, bonds, and spot FX (no retail OTC CFDs; reverse solicitation only; commercial promotion disabled).',
        allowUpdateExisting: true,
      });
    }
    if (key === 'etoro') {
      return makeCrossBorderRow('BR', key, {
        products: ['equities', 'etfs'],
        leverage_cap: '1:1 (FX/CFDs disabled for Brazil retail)',
        consumer_protection_summary:
          'Cross-border reverse-solicitation access via eToro (Seychelles) Limited (FSA Seychelles SD076). Offers non-leveraged stocks/ETFs; retail FX/CFDs are disabled for Brazilian residents. Not CVM authorised.',
        explanation:
          'Accepts Brazilian residents via eToro (Seychelles) Limited for non-CFD equities and ETFs only (FX CFDs disabled). Not authorised by CVM Brazil.',
      });
    }
    return makeCrossBorderRow('BR', key);
  }),
  // 10 CVM Stop-Order brokers marked informational_only with explicit CVM warning
  ...BR_CVM_STOP_ORDER_SPECS.map(({ brokerKey, actNote }) => {
    const spec = OVERSEAS_ENTITIES[brokerKey];
    return makeCrossBorderRow('BR', brokerKey, {
      eligibility_status: 'informational_only',
      consumer_protection_summary: `CVM STOP ORDER WARNING: ${actNote} Overseas entity ${spec.entity_label} (${spec.regulator_label}) is NOT authorised by CVM Brazil and is outside BSM MRP coverage.`,
      explanation: `Listed for informational transparency only due to public CVM enforcement notice. ${actNote}`,
    });
  }),
  // Domestic XP Investimentos updated from unverified -> informational_only (domestic B3/CVM securities, no OTC CFDs)
  {
    broker_slug: 'xp-investimentos',
    entity_slug: 'xp-cctvm-br',
    jurisdiction_iso2: 'BR',
    customer_category: 'retail',
    eligibility_status: 'informational_only',
    products: ['equities', 'etfs', 'bonds', 'futures-options'],
    leverage_cap: 'B3 exchange-cleared margin (no OTC CFDs)',
    consumer_protection_summary:
      'Domestic Brazilian brokerage supervised by CVM and Banco Central do Brasil with B3 central custody and BSM MRP up to R$200,000. Does NOT offer retail OTC forex or CFDs.',
    explanation:
      'Domestic Brazilian CVM/B3 brokerage listed for informational context on local Brazilian securities and exchange-traded futures; does not provide retail OTC FX/CFD accounts.',
    allowUpdateExisting: true,
  },
  // 4 confirmed restricted brokers in Brazil
  ...([
    {
      broker_slug: 'capital-com',
      entity_slug: 'capital-com-bs',
      note: 'Capital Com Online Investments Ltd lists Brazil among its restricted / unsupported jurisdictions.',
    },
    {
      broker_slug: 'xtb',
      entity_slug: 'xtb-bz',
      note: 'XTB suspended / withdrew new retail account onboarding for residents of Brazil.',
    },
    {
      broker_slug: 'ig',
      entity_slug: 'ig-bm',
      note: 'IG International Limited does not onboard retail clients residing in Brazil.',
    },
    {
      broker_slug: 'saxo',
      entity_slug: 'saxo-uk',
      note: 'Saxo Bank does not accept retail brokerage applications from residents of Brazil.',
    },
  ] as const).map(
    (r): CoverageEligibilitySeed => ({
      broker_slug: r.broker_slug,
      entity_slug: r.entity_slug,
      jurisdiction_iso2: 'BR',
      customer_category: 'retail',
      eligibility_status: 'restricted',
      products: [],
      leverage_cap: 'Not available',
      consumer_protection_summary: `Restricted in Brazil: ${r.note}`,
      explanation: r.note,
    })
  ),

  // === MALAYSIA (MY) ===
  // Preserves existing Labuan FSA informational_only rows (deriv, amana-capital, tradeview-forex) & Juno Markets prohibited
  ...MY_VERIFIED_KEYS.map((key) => makeCrossBorderRow('MY', key)),
];

export const COVERAGE_EVIDENCE_RECORDS: readonly CoverageEvidenceSeed[] = [
  // Jurisdiction-level primary regulatory evidence
  {
    entity_type: 'jurisdiction_regulation',
    broker_slug: null,
    entity_slug: null,
    jurisdiction_iso2: 'NG',
    source_url: 'https://sec.gov.ng/',
    source_organisation: 'Securities and Exchange Commission (SEC Nigeria)',
    verified_fact:
      'SEC Nigeria supervises Nigerian capital markets under the Investments and Securities Act 2025; no standalone domestic retail OTC forex/CFD broker licence tier is yet operational, so retail traders access international markets through overseas regulated entities.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'jurisdiction_regulation',
    broker_slug: null,
    entity_slug: null,
    jurisdiction_iso2: 'NG',
    source_url: 'https://www.fatf-gafi.org/en/publications/High-risk-and-other-monitored-jurisdictions/increased-monitoring-october-2025.html',
    source_organisation: 'Financial Action Task Force (FATF)',
    verified_fact:
      'Nigeria was formally removed from the FATF Grey List (jurisdictions under increased monitoring) on 24 October 2025, followed by EU AML high-risk third-country delisting on 29 January 2026.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'jurisdiction_regulation',
    broker_slug: null,
    entity_slug: null,
    jurisdiction_iso2: 'MX',
    source_url: 'https://www.gob.mx/cnbv',
    source_organisation: 'Comisión Nacional Bancaria y de Valores (CNBV Mexico)',
    verified_fact:
      'CNBV supervises Mexican Casas de Bolsa and domestic BMV/BIVA/MexDer markets; retail OTC forex and CFD access by Mexican residents takes place cross-border via internationally regulated overseas legal entities outside CONDUSEF/IPAB coverage.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'jurisdiction_regulation',
    broker_slug: null,
    entity_slug: null,
    jurisdiction_iso2: 'BR',
    source_url: 'https://www.gov.br/cvm/pt-br/assuntos/regulados/consultas-por-participante/atos-declaratorios-stop-orders',
    source_organisation: 'Comissão de Valores Mobiliários (CVM Brazil)',
    verified_fact:
      'CVM does not license domestic retail OTC forex/CFD brokers and enforces public Stop Orders (Atos Declaratórios) against unauthorised foreign solicitation in Brazil, including Declaratory Acts covering Vantage (23.510), OANDA (19.514), XM, Exness, IC Markets, Pepperstone, Tickmill, FxPro, Deriv, and ATFX.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'jurisdiction_regulation',
    broker_slug: null,
    entity_slug: null,
    jurisdiction_iso2: 'MY',
    source_url: 'https://www.sc.com.my/regulation/enforcement/investor-alerts/sc-investor-alerts/investor-alert-list',
    source_organisation: 'Securities Commission Malaysia (SC)',
    verified_fact:
      'SC Malaysia supervises onshore Malaysian capital markets while Labuan FSA licenses Labuan IBFC Money Brokers; international brokers accepting Malaysian residents via overseas regulated entities do not hold onshore SC Malaysia CMSL authorisation.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'jurisdiction_regulation',
    broker_slug: null,
    entity_slug: null,
    jurisdiction_iso2: 'BM',
    source_url: 'https://www.bma.bm/regulated-entities',
    source_organisation: 'Bermuda Monetary Authority (BMA)',
    verified_fact:
      'Bermuda Monetary Authority licences and supervises investment business firms under the Investment Business Act 2003, including IG International Limited.',
    evidence_status: 'verified',
  },

  // Stage 2 newly added regulated overseas legal entities evidence
  {
    entity_type: 'broker_licence',
    broker_slug: 'pepperstone',
    entity_slug: 'pepperstone-bs',
    jurisdiction_iso2: 'BS',
    source_url: 'https://www.scb.gov.bs/registrants-and-licensees/',
    source_organisation: 'Securities Commission of The Bahamas (SCB)',
    verified_fact:
      'Pepperstone Markets Limited holds active SCB Securities Firm registration SIA-F217 and serves eligible international residents including Nigeria, Mexico, and Malaysia.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'tickmill',
    entity_slug: 'tickmill-sc',
    jurisdiction_iso2: 'SC',
    source_url: 'https://fsaseychelles.sc/search-business',
    source_organisation: 'Financial Services Authority (FSA Seychelles)',
    verified_fact:
      'Tickmill Ltd holds active FSA Seychelles Securities Dealer Licence SD008 serving eligible international residents including Nigeria, Mexico, and Malaysia.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'fp-markets',
    entity_slug: 'fp-markets-sc',
    jurisdiction_iso2: 'SC',
    source_url: 'https://fsaseychelles.sc/search-business',
    source_organisation: 'Financial Services Authority (FSA Seychelles)',
    verified_fact:
      'First Prudential Markets Ltd holds active FSA Seychelles Securities Dealer Licence SD130 serving eligible international residents including Nigeria, Mexico, Brazil (reverse solicitation), and Malaysia.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'capital-com',
    entity_slug: 'capital-com-bs',
    jurisdiction_iso2: 'BS',
    source_url: 'https://www.scb.gov.bs/registrants-and-licensees/',
    source_organisation: 'Securities Commission of The Bahamas (SCB)',
    verified_fact:
      'Capital Com Online Investments Ltd holds active SCB registration SIA-F245 serving eligible international residents including Nigeria, Mexico, and Malaysia (Brazil restricted).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'oanda',
    entity_slug: 'oanda-vg',
    jurisdiction_iso2: 'VG',
    source_url: 'https://www.bvifsc.vg/regulated-entities',
    source_organisation: 'BVI Financial Services Commission (BVI FSC)',
    verified_fact:
      'OANDA Global Markets Ltd holds active BVI FSC SIBA Investment Business Licence SIBA/L/20/1130 serving Mexico and Malaysia (Nigeria restricted; Brazil CVM Declaratory Act 19.514).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'etoro',
    entity_slug: 'etoro-sc',
    jurisdiction_iso2: 'SC',
    source_url: 'https://fsaseychelles.sc/search-business',
    source_organisation: 'Financial Services Authority (FSA Seychelles)',
    verified_fact:
      'eToro (Seychelles) Limited holds active FSA Seychelles Securities Dealer Licence SD076 serving Mexico, Malaysia, and Brazil non-CFD equities/ETFs (Nigeria restricted).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'xtb',
    entity_slug: 'xtb-bz',
    jurisdiction_iso2: 'BZ',
    source_url: 'https://www.belizefsc.org.bz/license-verification/',
    source_organisation: 'Financial Services Commission of Belize (FSC Belize)',
    verified_fact:
      'XTB International Limited holds active FSC Belize Securities Industry Act Licence 000302/438 serving Mexico (Brazil onboarding withdrawn; Nigeria deferred pending confirmation).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'vantage-fx',
    entity_slug: 'vantage-vu',
    jurisdiction_iso2: 'VU',
    source_url: 'https://www.vfsc.vu/',
    source_organisation: 'Vanuatu Financial Services Commission (VFSC)',
    verified_fact:
      'Vantage Global Limited holds active VFSC Financial Dealers Licence 700271 serving international residents including Nigeria, Mexico, and Malaysia (Brazil CVM Declaratory Act 23.510).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'admirals',
    entity_slug: 'admirals-sc',
    jurisdiction_iso2: 'SC',
    source_url: 'https://fsaseychelles.sc/search-business',
    source_organisation: 'Financial Services Authority (FSA Seychelles)',
    verified_fact:
      'Admirals Seychelles Ltd holds active FSA Seychelles Securities Dealer Licence SD073 serving eligible international residents including Nigeria, Mexico, Brazil (reverse solicitation), and Malaysia.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'plus500',
    entity_slug: 'plus500-sc',
    jurisdiction_iso2: 'SC',
    source_url: 'https://fsaseychelles.sc/search-business',
    source_organisation: 'Financial Services Authority (FSA Seychelles)',
    verified_fact:
      'Plus500SEY Ltd holds active FSA Seychelles Securities Dealer Licence SD039 as an international subsidiary of LSE-listed Plus500 Ltd alongside Plus500BHS Ltd (SCB SIA-F250).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'ig',
    entity_slug: 'ig-bm',
    jurisdiction_iso2: 'BM',
    source_url: 'https://www.bma.bm/regulated-entities',
    source_organisation: 'Bermuda Monetary Authority (BMA)',
    verified_fact:
      'IG International Limited holds a Bermuda Monetary Authority Investment Business Act licence and onboards eligible international residents including Nigeria and Mexico (Brazil restricted).',
    evidence_status: 'verified',
  },

  // Interactive Brokers official supported country list confirming Brazil, Nigeria, Mexico & Malaysia cross-border eligibility via Interactive Brokers LLC
  {
    entity_type: 'broker_jurisdiction_acceptance',
    broker_slug: 'interactive-brokers',
    entity_slug: 'ibkr-llc-us',
    jurisdiction_iso2: 'BR',
    source_url: 'https://www.interactivebrokers.com/en/accounts/open-account-country-list.php',
    source_organisation: 'Interactive Brokers LLC (Official Country Eligibility List)',
    verified_fact:
      'Interactive Brokers official open-account country list and funding documentation confirm eligibility for residents of Brazil (as well as Nigeria, Mexico, and Malaysia) via Interactive Brokers LLC (US SEC/FINRA CRD 36418) for equities, ETFs, options, futures, bonds, and spot FX (no retail OTC CFDs; funded via USD/EUR wire or transfer partners; reverse solicitation only in Brazil with commercial promotion disabled).',
    evidence_status: 'verified',
  },

  // Contracting-entity & cross-border acceptance traceability evidence for all remaining Stage 1 verified_available overseas entities (ensures 100% entity-level evidence linkage across NG, MX, BR, MY)
  {
    entity_type: 'broker_licence',
    broker_slug: 'xm',
    entity_slug: 'xm-bz',
    jurisdiction_iso2: 'BZ',
    source_url: 'https://www.belizefsc.org.bz/license-verification/',
    source_organisation: 'Financial Services Commission of Belize (FSC Belize)',
    verified_fact:
      'XM Global Limited holds active FSC Belize Licence 8557558 and serves as the regulated overseas contracting entity for eligible residents in Nigeria, Mexico, and Malaysia (Brazil marked informational_only due to CVM Stop Order).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'avatrade',
    entity_slug: 'avatrade-vg',
    jurisdiction_iso2: 'VG',
    source_url: 'https://www.bvifsc.vg/regulated-entities',
    source_organisation: 'BVI Financial Services Commission (BVI FSC)',
    verified_fact:
      'Ava Trade Markets Ltd holds an active BVI FSC SIBA Investment Business Licence and serves as the regulated overseas contracting entity for eligible international clients in Nigeria, Mexico, Brazil (reverse solicitation), and Malaysia.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'eightcap',
    entity_slug: 'eightcap-bs',
    jurisdiction_iso2: 'BS',
    source_url: 'https://www.scb.gov.bs/registrants-and-licensees/',
    source_organisation: 'Securities Commission of The Bahamas (SCB)',
    verified_fact:
      'Eightcap Global Limited holds active SCB Bahamas registration SIA-F220 and serves as the regulated overseas contracting entity for eligible clients in Nigeria, Mexico, Brazil (reverse solicitation), and Malaysia.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'deriv',
    entity_slug: 'deriv-mu',
    jurisdiction_iso2: 'MU',
    source_url: 'https://opr.fscmauritius.org',
    source_organisation: 'Financial Services Commission (FSC Mauritius)',
    verified_fact:
      'Deriv (Mauritius) Ltd holds active FSC Mauritius Investment Dealer Licence GB23202290 and serves as a regulated overseas contracting entity for eligible clients in Nigeria and Mexico (Brazil marked informational_only due to CVM Stop Order; Malaysia Labuan FSA row preserved separately).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'exinity',
    entity_slug: 'exinity-mu',
    jurisdiction_iso2: 'MU',
    source_url: 'https://opr.fscmauritius.org',
    source_organisation: 'Financial Services Commission (FSC Mauritius)',
    verified_fact:
      'Exinity Limited (Mauritius) holds active FSC Mauritius Investment Dealer Licence C113012295 and serves as the regulated overseas contracting entity for eligible international residents in Nigeria, Mexico, Brazil (reverse solicitation), and Malaysia.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'thinkmarkets',
    entity_slug: 'thinkmarkets-sc',
    jurisdiction_iso2: 'SC',
    source_url: 'https://fsaseychelles.sc/search-business',
    source_organisation: 'Financial Services Authority (FSA Seychelles)',
    verified_fact:
      'Think Capital Limited (Seychelles) holds active FSA Seychelles Securities Dealer Licence SD060 and serves as the regulated overseas contracting entity for eligible residents in Nigeria, Mexico, Brazil (reverse solicitation), and Malaysia.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'pu-prime',
    entity_slug: 'pu-prime-sc',
    jurisdiction_iso2: 'SC',
    source_url: 'https://fsaseychelles.sc/search-business',
    source_organisation: 'Financial Services Authority (FSA Seychelles)',
    verified_fact:
      'PU Prime Limited (Seychelles) holds active FSA Seychelles Securities Dealer Licence SD050 and serves as the regulated overseas contracting entity for eligible residents in Nigeria, Mexico, Brazil (reverse solicitation), and Malaysia.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'plus500',
    entity_slug: 'plus500-bs',
    jurisdiction_iso2: 'BS',
    source_url: 'https://www.scb.gov.bs/registrants-and-licensees/',
    source_organisation: 'Securities Commission of The Bahamas (SCB)',
    verified_fact:
      'Plus500BHS Ltd holds active SCB Bahamas registration SIA-F250 and serves as the regulated overseas contracting entity for eligible clients in Mexico and Brazil (reverse solicitation).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'trade-nation',
    entity_slug: 'trade-nation-bs',
    jurisdiction_iso2: 'BS',
    source_url: 'https://www.scb.gov.bs/registrants-and-licensees/',
    source_organisation: 'Securities Commission of The Bahamas (SCB)',
    verified_fact:
      'Trade Nation Ltd holds active SCB Bahamas registration SIA-F216 and serves as the regulated overseas contracting entity for eligible international clients in Nigeria, Mexico, and Brazil (reverse solicitation).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'easymarkets',
    entity_slug: 'easymarkets-vg',
    jurisdiction_iso2: 'VG',
    source_url: 'https://www.bvifsc.vg/regulated-entities',
    source_organisation: 'BVI Financial Services Commission (BVI FSC)',
    verified_fact:
      'EF Worldwide Ltd (BVI) holds active BVI FSC Investment Business Licence SIBA/L/20/1135 and serves as the regulated overseas contracting entity for eligible clients in Nigeria, Mexico, and Brazil (reverse solicitation).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'fxgt',
    entity_slug: 'fxgt-sc',
    jurisdiction_iso2: 'SC',
    source_url: 'https://fsaseychelles.sc/search-business',
    source_organisation: 'Financial Services Authority (FSA Seychelles)',
    verified_fact:
      '360 Degrees Markets Ltd holds active FSA Seychelles Securities Dealer Licence SD019 and serves as the regulated overseas contracting entity for eligible FXGT clients in Nigeria, Mexico, and Brazil (reverse solicitation).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'startrader',
    entity_slug: 'startrader-mu',
    jurisdiction_iso2: 'MU',
    source_url: 'https://opr.fscmauritius.org',
    source_organisation: 'Financial Services Commission (FSC Mauritius)',
    verified_fact:
      'STARTRADER Financial Markets Limited holds active FSC Mauritius Licence GB24203371 and serves as the regulated overseas contracting entity for eligible clients in Nigeria, Mexico, Brazil (reverse solicitation), and Malaysia.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'forex4you',
    entity_slug: 'forex4you-bvi',
    jurisdiction_iso2: 'VG',
    source_url: 'https://www.bvifsc.vg/regulated-entities',
    source_organisation: 'BVI Financial Services Commission (BVI FSC)',
    verified_fact:
      'E-Global Trade & Finance Group, Inc. holds active BVI FSC Licence SIBA/L/12/1027 and serves as the regulated overseas contracting entity for eligible Markets4you/Forex4you clients in Nigeria, Mexico, Brazil (reverse solicitation), and Malaysia.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'go-markets',
    entity_slug: 'go-markets-mu',
    jurisdiction_iso2: 'MU',
    source_url: 'https://opr.fscmauritius.org',
    source_organisation: 'Financial Services Commission (FSC Mauritius)',
    verified_fact:
      'GO Markets Pty Ltd (Mauritius) holds active FSC Mauritius Licence GB19024896 and serves as the regulated overseas contracting entity for eligible clients in Nigeria, Mexico, and Brazil (reverse solicitation).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'iux',
    entity_slug: 'iux-mu',
    jurisdiction_iso2: 'MU',
    source_url: 'https://opr.fscmauritius.org',
    source_organisation: 'Financial Services Commission (FSC Mauritius)',
    verified_fact:
      'IUX Markets (MU) Ltd holds active FSC Mauritius Licence GB22200605 and serves as the regulated overseas contracting entity for eligible clients in Nigeria, Mexico, Brazil (reverse solicitation), and Malaysia.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'litefinance',
    entity_slug: 'litefinance-mu',
    jurisdiction_iso2: 'MU',
    source_url: 'https://opr.fscmauritius.org',
    source_organisation: 'Financial Services Commission (FSC Mauritius)',
    verified_fact:
      'LiteFinance Investment Limited holds active FSC Mauritius Licence GB20025921 and serves as the regulated overseas contracting entity for eligible clients in Nigeria, Mexico, Brazil (reverse solicitation), and Malaysia.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'windsor-brokers',
    entity_slug: 'windsor-sc',
    jurisdiction_iso2: 'SC',
    source_url: 'https://fsaseychelles.sc/search-business',
    source_organisation: 'Financial Services Authority (FSA Seychelles)',
    verified_fact:
      'Windsor Brokers International Ltd holds active FSA Seychelles Securities Dealer Licence SD072 and serves as the regulated overseas contracting entity for eligible clients in Nigeria and Mexico.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'anzo-capital',
    entity_slug: 'anzo-capital-bz',
    jurisdiction_iso2: 'BZ',
    source_url: 'https://www.belizefsc.org.bz/license-verification/',
    source_organisation: 'Financial Services Commission of Belize (FSC Belize)',
    verified_fact:
      'Anzo Capital Limited (Belize) holds active FSC Belize Licence 000331/469 and serves as the regulated overseas contracting entity for eligible clients in Nigeria and Mexico.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'cfi',
    entity_slug: 'cfi-mu',
    jurisdiction_iso2: 'MU',
    source_url: 'https://opr.fscmauritius.org',
    source_organisation: 'Financial Services Commission (FSC Mauritius)',
    verified_fact:
      'CFI International Ltd holds active FSC Mauritius Investment Dealer Licence C161178 and serves as the regulated overseas contracting entity for eligible clients in Nigeria and Mexico.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'topfx',
    entity_slug: 'topfx-sc',
    jurisdiction_iso2: 'SC',
    source_url: 'https://fsaseychelles.sc/search-business',
    source_organisation: 'Financial Services Authority (FSA Seychelles)',
    verified_fact:
      'TopFX Global Ltd holds active FSA Seychelles Securities Dealer Licence SD037 and serves as the regulated overseas contracting entity for eligible clients in Nigeria, Mexico, and Brazil (reverse solicitation).',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 't4trade',
    entity_slug: 't4trade-sc',
    jurisdiction_iso2: 'SC',
    source_url: 'https://fsaseychelles.sc/search-business',
    source_organisation: 'Financial Services Authority (FSA Seychelles)',
    verified_fact:
      'Tradeco Limited holds active FSA Seychelles Securities Dealer Licence SD029 and serves as the regulated overseas contracting entity for eligible T4Trade clients in Nigeria and Mexico.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'accuindex',
    entity_slug: 'accuindex-mu',
    jurisdiction_iso2: 'MU',
    source_url: 'https://opr.fscmauritius.org',
    source_organisation: 'Financial Services Commission (FSC Mauritius)',
    verified_fact:
      'Accuindex Ltd (Mauritius) holds active FSC Mauritius Licence GB19024778 and serves as the regulated overseas contracting entity for eligible clients in Nigeria and Mexico.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'smartfx',
    entity_slug: 'smartfx-vu',
    jurisdiction_iso2: 'VU',
    source_url: 'https://www.vfsc.vu/',
    source_organisation: 'Vanuatu Financial Services Commission (VFSC)',
    verified_fact:
      'Smart Securities and Commodities Limited holds active VFSC Licence 40491 and serves as the regulated overseas contracting entity for eligible SmartFX clients in Nigeria and Mexico.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'nordfx',
    entity_slug: 'nordfx-mu',
    jurisdiction_iso2: 'MU',
    source_url: 'https://opr.fscmauritius.org',
    source_organisation: 'Financial Services Commission (FSC Mauritius)',
    verified_fact:
      'Nord Premium LTD holds active FSC Mauritius Licence GB24204016 and serves as the regulated overseas contracting entity for eligible NordFX clients in Nigeria and Mexico.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'simplefx',
    entity_slug: 'simplefx-mu',
    jurisdiction_iso2: 'MU',
    source_url: 'https://opr.fscmauritius.org',
    source_organisation: 'Financial Services Commission (FSC Mauritius)',
    verified_fact:
      '8Tech Ltd (Mauritius) holds an active FSC Mauritius Investment Dealer licence and serves as the regulated overseas contracting entity for eligible SimpleFX clients in Nigeria and Mexico.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'tradequo',
    entity_slug: 'tradequo-sc',
    jurisdiction_iso2: 'SC',
    source_url: 'https://fsaseychelles.sc/search-business',
    source_organisation: 'Financial Services Authority (FSA Seychelles)',
    verified_fact:
      'Trade Quo Global Ltd holds active FSA Seychelles Securities Dealer Licence SD140 and serves as the regulated overseas contracting entity for eligible clients in Nigeria and Mexico.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'bullwaves',
    entity_slug: 'bullwaves-sc',
    jurisdiction_iso2: 'SC',
    source_url: 'https://fsaseychelles.sc/search-business',
    source_organisation: 'Financial Services Authority (FSA Seychelles)',
    verified_fact:
      'Equitex Capital Limited holds active FSA Seychelles Securities Dealer Licence SD185 and serves as the regulated overseas contracting entity for eligible Bullwaves clients in Nigeria and Mexico.',
    evidence_status: 'verified',
  },
  {
    entity_type: 'broker_licence',
    broker_slug: 'headway',
    entity_slug: 'headway-za',
    jurisdiction_iso2: 'ZA',
    source_url: 'https://www.fsca.co.za/Fais/Search_FSP.htm',
    source_organisation: 'Financial Sector Conduct Authority (FSCA South Africa)',
    verified_fact:
      'JAROCEL PTY LTD holds active FSCA South Africa FSP Licence 52108 and serves as the regulated overseas contracting entity for eligible Headway clients in Nigeria.',
    evidence_status: 'verified',
  },
];

/**
 * Applies Stage 1 & Stage 2 Jurisdiction Coverage Improvement strictly additively and idempotently.
 * Preserves ALL existing partnerships, referral links, commercial_enabled switches, and unrelated verification dates.
 */
export function seedJurisdictionCoverageExpansion(db: Database.Database): void {
  const apply = db.transaction(() => {
    // 1. Insert additive jurisdictions (e.g., Bermuda BM)
    const selectJurisdictionByIso2 = db.prepare('SELECT id FROM jurisdictions WHERE UPPER(iso2) = UPPER(?)');
    const insertJurisdiction = db.prepare(`
      INSERT INTO jurisdictions (
        slug, name, official_name, iso2, iso3, flag_emoji, region, continent,
        local_currency, official_languages, forex_regulation, cfd_regulation,
        other_products_regulation, local_licensing_requirements, international_broker_access,
        account_opening_restrictions, leverage_restrictions, consumer_protection,
        investor_compensation, marketing_restrictions, regulatory_warnings,
        local_payment_considerations, research_status, publication_status,
        commercial_enabled, last_verified_at
      ) VALUES (
        @slug, @name, @official_name, @iso2, @iso3, @flag_emoji, @region, @continent,
        @local_currency, @official_languages, @forex_regulation, @cfd_regulation,
        @other_products_regulation, @local_licensing_requirements, @international_broker_access,
        @account_opening_restrictions, @leverage_restrictions, @consumer_protection,
        @investor_compensation, @marketing_restrictions, @regulatory_warnings,
        @local_payment_considerations, @research_status, @publication_status,
        0, @last_verified_at
      )
    `);

    for (const j of NEW_JURISDICTIONS) {
      if (!selectJurisdictionByIso2.get(j.iso2)) {
        insertJurisdiction.run({
          ...j,
          official_languages: JSON.stringify(j.official_languages),
          last_verified_at: COVERAGE_VERIFICATION_DATE,
        });
      }
    }

    // Build lookup maps
    const jIdByIso2 = new Map<string, number>();
    for (const row of db.prepare('SELECT id, iso2 FROM jurisdictions').all() as Array<{ id: number; iso2: string }>) {
      jIdByIso2.set(row.iso2.toUpperCase(), row.id);
    }

    // 2. Insert additive regulators (e.g., Bermuda Monetary Authority)
    const selectRegBySlug = db.prepare('SELECT id FROM regulators WHERE slug = ?');
    const insertReg = db.prepare(`
      INSERT INTO regulators (
        slug, official_name, abbreviation, jurisdiction_id, official_website,
        register_url, responsibilities, financial_products_json, licensing_framework,
        consumer_protection, investor_compensation, enforcement_warnings,
        verification_status, last_verified_at
      ) VALUES (
        @slug, @official_name, @abbreviation, @jurisdiction_id, @official_website,
        @register_url, @responsibilities, @financial_products_json, @licensing_framework,
        @consumer_protection, @investor_compensation, @enforcement_warnings,
        @verification_status, @last_verified_at
      )
    `);

    for (const r of NEW_REGULATORS) {
      if (!selectRegBySlug.get(r.slug)) {
        const jId = jIdByIso2.get(r.jurisdiction_iso2.toUpperCase());
        if (!jId) continue;
        insertReg.run({
          ...r,
          jurisdiction_id: jId,
          financial_products_json: JSON.stringify(r.financial_products),
          last_verified_at: COVERAGE_VERIFICATION_DATE,
        });
      }
    }

    const regIdBySlug = new Map<string, number>();
    for (const row of db.prepare('SELECT id, slug FROM regulators').all() as Array<{ id: number; slug: string }>) {
      regIdBySlug.set(row.slug, row.id);
    }

    // 3. Upgrade target jurisdictions (NG, MX, BR, MY) — NEVER modifies commercial_enabled!
    const updateJurisdiction = db.prepare(`
      UPDATE jurisdictions
      SET research_status = @research_status,
          forex_regulation = @forex_regulation,
          cfd_regulation = @cfd_regulation,
          other_products_regulation = @other_products_regulation,
          local_licensing_requirements = @local_licensing_requirements,
          international_broker_access = @international_broker_access,
          account_opening_restrictions = @account_opening_restrictions,
          leverage_restrictions = @leverage_restrictions,
          consumer_protection = @consumer_protection,
          investor_compensation = @investor_compensation,
          marketing_restrictions = @marketing_restrictions,
          regulatory_warnings = @regulatory_warnings,
          local_payment_considerations = @local_payment_considerations,
          last_verified_at = @last_verified_at,
          updated_at = datetime('now')
      WHERE UPPER(iso2) = UPPER(@iso2)
    `);

    for (const u of JURISDICTION_UPGRADES) {
      updateJurisdiction.run({
        ...u,
        last_verified_at: COVERAGE_VERIFICATION_DATE,
      });
    }

    // Build broker map
    const brokerIdBySlug = new Map<string, number>();
    for (const row of db.prepare('SELECT id, slug FROM brokers').all() as Array<{ id: number; slug: string }>) {
      brokerIdBySlug.set(row.slug, row.id);
    }

    // 4. Insert Stage 2 regulated overseas legal entities & licences (idempotent by slug)
    const selectEntityBySlug = db.prepare('SELECT id FROM legal_entities WHERE slug = ?');
    const insertEntity = db.prepare(`
      INSERT INTO legal_entities (
        slug, broker_id, legal_name, jurisdiction_id, verification_status,
        commercial_enabled, negative_balance_protection, client_fund_segregation,
        compensation_scheme, max_retail_leverage, notes, last_verified_at
      ) VALUES (?, ?, ?, ?, 'verified', 0, ?, ?, ?, ?, ?, ?)
    `);
    const selectLicenceExists = db.prepare(
      'SELECT id FROM regulatory_licences WHERE legal_entity_id = ? AND regulator_id = ? AND licence_number = ?'
    );
    const insertLicence = db.prepare(`
      INSERT INTO regulatory_licences (
        legal_entity_id, regulator_id, licence_number, licence_type,
        permissions_json, status, register_entry_url, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const ent of STAGE2_LEGAL_ENTITIES) {
      const bId = brokerIdBySlug.get(ent.broker_slug);
      const jId = jIdByIso2.get(ent.jurisdiction_iso2.toUpperCase());
      const rId = regIdBySlug.get(ent.regulator_slug);
      if (!bId || !jId || !rId) continue;

      let entityId = (selectEntityBySlug.get(ent.slug) as { id: number } | undefined)?.id;
      if (!entityId) {
        const info = insertEntity.run(
          ent.slug,
          bId,
          ent.legal_name,
          jId,
          ent.negative_balance_protection,
          ent.client_fund_segregation,
          ent.compensation_scheme,
          ent.max_retail_leverage,
          ent.notes,
          COVERAGE_VERIFICATION_DATE
        );
        entityId = Number(info.lastInsertRowid);
      }

      if (!selectLicenceExists.get(entityId, rId, ent.licence_number)) {
        insertLicence.run(
          entityId,
          rId,
          ent.licence_number,
          ent.licence_type,
          JSON.stringify(ent.permissions),
          ent.licence_status,
          ent.register_entry_url,
          COVERAGE_VERIFICATION_DATE
        );
      }
    }

    // Build entity map
    const entityIdBySlug = new Map<string, number>();
    for (const row of db.prepare('SELECT id, slug FROM legal_entities').all() as Array<{ id: number; slug: string }>) {
      entityIdBySlug.set(row.slug, row.id);
    }

    // 5. Insert broker-to-jurisdiction eligibility mappings (NEVER sets commercial_promotion_permitted = 1!)
    // Preserves existing rows unless allowUpdateExisting === true (only used for xp-investimentos BR unverified -> informational_only).
    const insertEligibilityIgnore = db.prepare(`
      INSERT OR IGNORE INTO broker_jurisdiction_eligibility (
        broker_id, legal_entity_id, jurisdiction_id, customer_category,
        eligibility_status, products_available_json, leverage_cap,
        consumer_protection_summary, explanation, commercial_promotion_permitted, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `);

    const updateExistingEligibility = db.prepare(`
      UPDATE broker_jurisdiction_eligibility
      SET legal_entity_id = ?,
          eligibility_status = ?,
          products_available_json = ?,
          leverage_cap = ?,
          consumer_protection_summary = ?,
          explanation = ?,
          last_verified_at = ?
      WHERE broker_id = ? AND jurisdiction_id = ? AND customer_category = ?
    `);

    for (const m of COVERAGE_ELIGIBILITY_MAPPINGS) {
      const bId = brokerIdBySlug.get(m.broker_slug);
      const jId = jIdByIso2.get(m.jurisdiction_iso2.toUpperCase());
      const eId = m.entity_slug ? (entityIdBySlug.get(m.entity_slug) ?? null) : null;
      if (!bId || !jId) continue;

      const verifiedAt = m.eligibility_status === 'unverified' ? null : COVERAGE_VERIFICATION_DATE;
      const productsJson = JSON.stringify(m.products);

      const res = insertEligibilityIgnore.run(
        bId,
        eId,
        jId,
        m.customer_category,
        m.eligibility_status,
        productsJson,
        m.leverage_cap,
        m.consumer_protection_summary,
        m.explanation,
        verifiedAt
      );

      if (res.changes === 0 && m.allowUpdateExisting) {
        updateExistingEligibility.run(
          eId,
          m.eligibility_status,
          productsJson,
          m.leverage_cap,
          m.consumer_protection_summary,
          m.explanation,
          verifiedAt,
          bId,
          jId,
          m.customer_category
        );
      }
    }

    // 6. Insert supporting evidence records (idempotent by source_url + verified_fact; preserves all existing evidence records)
    const selectEvidenceExists = db.prepare(
      'SELECT id FROM evidence_records WHERE source_url = ? AND verified_fact = ? LIMIT 1'
    );
    const insertEvidence = db.prepare(`
      INSERT INTO evidence_records (
        entity_type, broker_id, legal_entity_id, jurisdiction_id,
        source_url, source_organisation, verified_fact, verification_date,
        expiry_date, evidence_status, conflicting_notes, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ymg-coverage-improvement')
    `);

    for (const ev of COVERAGE_EVIDENCE_RECORDS) {
      if (selectEvidenceExists.get(ev.source_url, ev.verified_fact)) continue;
      const bId = ev.broker_slug ? (brokerIdBySlug.get(ev.broker_slug) ?? null) : null;
      const eId = ev.entity_slug ? (entityIdBySlug.get(ev.entity_slug) ?? null) : null;
      const jId = ev.jurisdiction_iso2 ? (jIdByIso2.get(ev.jurisdiction_iso2.toUpperCase()) ?? null) : null;
      insertEvidence.run(
        ev.entity_type,
        bId,
        eId,
        jId,
        ev.source_url,
        ev.source_organisation,
        ev.verified_fact,
        COVERAGE_VERIFICATION_DATE,
        COVERAGE_EXPIRY_DATE,
        ev.evidence_status,
        ev.conflicting_notes ?? ''
      );
    }
  });

  apply();
}
