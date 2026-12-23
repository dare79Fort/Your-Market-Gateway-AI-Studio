import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ExternalLink, ShieldCheck } from 'lucide-react';
import { apiSend, YMG_IMAGES } from '../lib/api';
import { usePageMeta, useYmg } from '../context/YmgContext';
import { EditorialImage } from '../components/EditorialImage';
import { CORPORATE_INFO } from '../../shared/corporate';
import { GA4_CONFIG } from '../../shared/analytics/config';
import { trackEvent } from '../lib/analytics';
import { openConsentPreferencesModal } from '../lib/consent';

export function AboutPage() {
  usePageMeta(
    'About Your Market Gateway',
    `Independent international financial broker discovery, jurisdiction-aware comparison, and trader education operated by ${CORPORATE_INFO.operatorShortCitation}.`
  );

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pb-12 border-b border-[#E2DDD3] items-end">
        <div className="lg:col-span-7">
          <div className="flex items-center gap-2.5 mb-3">
            <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
            <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#365B78]">
              Institutional Overview
            </p>
          </div>
          <h1 className="font-serif text-4xl sm:text-5xl text-[#101D30] tracking-tight leading-[1.08]">
            About Your Market Gateway
          </h1>
          <p className="mt-4 text-base text-[#334155] leading-relaxed">
            Your Market Gateway (YMG) is an independent global financial markets information, broker comparison, discovery, and trader education platform operated by Topquest Limited, United Kingdom.
          </p>
        </div>
        <div className="lg:col-span-5">
          <EditorialImage
            src={YMG_IMAGES.regulatoryInstitution}
            alt="Classical financial regulatory architecture"
            className="w-full h-52 object-cover rounded-xl border border-[#E2DDD3] shadow-[0_12px_28px_-14px_rgba(16,29,48,0.18)]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 py-12 border-b border-[#E2DDD3]">
        <div className="lg:col-span-7 space-y-5 text-sm text-[#334155] leading-relaxed">
          <h2 className="font-serif text-2xl text-[#101D30]">Why Entity-Level Transparency Matters</h2>
          <p>
            Most mainstream broker comparison websites evaluate brands at a global marketing level—implying that a licence held in London, Sydney, or Singapore automatically protects a customer opening an account from another country. In practice, international broker groups operate multiple distinct legal subsidiaries with materially different capital rules, leverage limits, product prohibitions, and investor compensation schemes.
          </p>
          <p>
            Your Market Gateway structures every broker record from the ground up: Brand → Corporate Group → Legal Entity → Regulatory Authority → Licence & Permissions → Financial Product → Customer Category → Jurisdiction. Where authoritative evidence is unavailable or a legal entity is restricted in a given country, YMG states that limitation plainly rather than guessing.
          </p>
          <h2 className="font-serif text-2xl text-[#101D30] pt-4">What YMG Is — and Is Not</h2>
          <p>
            YMG is an independent information and research publisher. Neither Your Market Gateway nor Topquest Limited is a financial broker, investment manager, financial adviser, custodian, or trading execution venue. We never accept client deposits, execute orders, or provide personalised investment advice.
          </p>
        </div>

        <aside className="lg:col-span-5">
          <div className="ymg-card border-t-2 border-t-[#C4A269] p-6 space-y-4">
            <p className="text-xs font-mono uppercase tracking-wider text-[#365B78]">
              Corporate Operator Details
            </p>
            <dl className="divide-y divide-[#EFECE5] text-sm">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#5A6577] shrink-0">Platform Name</dt>
                <dd className="text-[#101D30] font-medium text-right">{CORPORATE_INFO.platformDisplayName}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#5A6577] shrink-0">Website</dt>
                <dd className="text-[#101D30] font-mono text-xs text-right">
                  <a
                    href={CORPORATE_INFO.websiteUrl}
                    className="text-[#365B78] hover:text-[#101D30] hover:underline"
                  >
                    {CORPORATE_INFO.websiteDomain}
                  </a>
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#5A6577] shrink-0">Legal Operator</dt>
                <dd className="text-[#101D30] font-medium text-right">{CORPORATE_INFO.legalOperator}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#5A6577] shrink-0">Incorporation</dt>
                <dd className="text-[#101D30] text-right">{CORPORATE_INFO.incorporationDisplay}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#5A6577] shrink-0">Company Registration</dt>
                <dd className="text-[#101D30] font-mono text-xs font-semibold text-right">
                  {CORPORATE_INFO.companyRegistrationNumber}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4 items-start">
                <dt className="text-[#5A6577] shrink-0">Correspondence Address</dt>
                <dd className="text-[#101D30] text-xs leading-relaxed text-right">
                  {CORPORATE_INFO.correspondenceAddress.singleLine}
                </dd>
              </div>
            </dl>
            <div className="pt-2 flex flex-col gap-2 text-sm border-t border-[#EFECE5]">
              <a
                href={CORPORATE_INFO.companiesHouseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#365B78] hover:text-[#101D30] font-medium hover:underline inline-flex items-center gap-1.5 transition-colors"
              >
                Verify Official Companies House Record <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <Link to="/legal/corporate" className="text-[#365B78] hover:text-[#101D30] font-medium hover:underline inline-flex items-center gap-1 transition-colors">
                Corporate &amp; Statutory Legal Information <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/methodology" className="text-[#365B78] hover:text-[#101D30] font-medium hover:underline inline-flex items-center gap-1 transition-colors">
                Read Research &amp; Admission Methodology <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/legal/affiliate-disclosure" className="text-[#365B78] hover:text-[#101D30] font-medium hover:underline inline-flex items-center gap-1 transition-colors">
                Commercial &amp; Affiliate Independence Policy <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export function MethodologyPage() {
  usePageMeta(
    'Research Methodology & Admission Policy',
    'How Your Market Gateway verifies regulatory licences, assigns broker admission tiers, maps legal entities to countries, and enforces editorial independence.'
  );

  const tiers = [
    {
      name: 'Research Candidate',
      visibility: 'Internal research queue (excluded from public comparisons)',
      criteria: 'Initial broker discovered during global market research; awaiting primary register verification of legal entities and licence permissions.',
    },
    {
      name: 'Informational Listing',
      visibility: 'Publicly viewable profile with clear scope notice',
      criteria: 'Core corporate identity and primary domestic licence verified, but cross-border comparison fields or multi-jurisdiction mapping remain partial.',
    },
    {
      name: 'Verified Comparison Profile',
      visibility: 'Full side-by-side comparison & guided discovery',
      criteria: 'Exact contracting legal entities, active official register licence numbers, product scope, retail protections, and dated primary evidence verified.',
    },
    {
      name: 'Commercially Eligible',
      visibility: 'Eligible for owner-authorised partner referral links where permitted',
      criteria: 'Meets all Verified Comparison standards and holds an approved commercial partnership agreement subject to applicable jurisdictional restrictions and mandatory risk disclosures.',
    },
  ];

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="pb-10 border-b border-[#E2DDD3] max-w-3xl">
        <div className="flex items-center gap-2.5 mb-3">
          <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
          <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#365B78]">
            Evidence & Editorial Governance
          </p>
        </div>
        <h1 className="font-serif text-4xl sm:text-5xl text-[#101D30] tracking-tight leading-[1.08]">
          Research Methodology & Admission Standards
        </h1>
        <p className="mt-4 text-base text-[#334155] leading-relaxed">
          Every factual claim published on Your Market Gateway must be traceable to primary regulatory registers, official broker legal disclosures, or verified product documentation—with explicit provenance dates and limitations.
        </p>
      </div>

      <section className="py-12 border-b border-[#E2DDD3]">
        <div className="flex items-center gap-2 mb-6">
          <ShieldCheck className="w-5 h-5 text-[#365B78]" />
          <h2 className="font-serif text-2xl text-[#101D30]">Four-Tier Broker Admission Framework</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {tiers.map((t, i) => (
            <div key={t.name} className="ymg-card border-t-2 border-t-[#C4A269]/75 p-6">
              <p className="font-mono text-xs text-[#5A6577]">TIER 0{i + 1}</p>
              <h3 className="mt-1 font-serif text-xl text-[#101D30]">{t.name}</h3>
              <p className="mt-1 text-xs font-mono text-[#365B78]">{t.visibility}</p>
              <p className="mt-3 text-sm text-[#334155] leading-relaxed">{t.criteria}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="py-12 grid grid-cols-1 md:grid-cols-2 gap-10">
        <div>
          <h2 className="font-serif text-2xl text-[#101D30] mb-4">Evidence Hierarchy</h2>
          <ol className="space-y-3 text-sm text-[#334155] list-decimal pl-5 marker:font-mono marker:text-xs marker:text-[#365B78]">
            <li>Official financial regulatory registers (e.g., FCA FS Register, ASIC Professional Registers, MAS Financial Institutions Directory, SEC/FINRA BrokerCheck, NFA BASIC, CySEC, BaFin, FINMA, FSCA, SEBI, JFSA, CMA).</li>
            <li>Statutory investor compensation scheme rules and regulatory intervention notices (leverage caps, retail CFD or crypto derivative restrictions).</li>
            <li>Official broker legal disclosures, client agreements, order execution policies, and fee schedules published on the broker’s verified legal domain.</li>
            <li>Secondary industry sources are used solely for initial discovery and are never treated as authoritative regulatory proof.</li>
          </ol>
        </div>

        <div>
          <h2 className="font-serif text-2xl text-[#101D30] mb-4">Commercial Neutrality & No Fabricated Ratings</h2>
          <p className="text-sm text-[#334155] leading-relaxed mb-4">
            YMG does not invent arbitrary 5-star scores, paid "editor’s choice" badges, or hidden ranking boosts. Comparison results are driven strictly by verified jurisdiction availability, entity regulation, product match, and objective account specifications.
          </p>
          <p className="text-sm text-[#334155] leading-relaxed">
            Commercial affiliate partnerships are strictly separated from editorial research and rankings. Authorised partner referral links are controlled server-side, clearly disclosed alongside mandatory risk warnings, and automatically suppressed in restricted jurisdictions.
          </p>
        </div>
      </section>
    </div>
  );
}

type LegalDocSlug =
  | 'risk-disclosure'
  | 'affiliate-disclosure'
  | 'privacy'
  | 'cookies'
  | 'terms'
  | 'corporate';

interface LegalDocContent {
  eyebrow: string;
  title: string;
  summary: string;
  showStatutoryCorporateCard?: boolean;
  sections: Array<{ heading: string; paragraphs: string[] }>;
}

const LEGAL_DOCS: Record<LegalDocSlug, LegalDocContent> = {
  'risk-disclosure': {
    eyebrow: 'Mandatory Financial Risk Notice',
    title: 'Risk Disclosure & Non-Advice Statement',
    summary:
      'Trading leveraged financial instruments, foreign exchange, CFDs, options, futures, and digital assets carries a high level of risk and may not be suitable for all investors.',
    sections: [
      {
        heading: '1. High Risk of Leveraged Products',
        paragraphs: [
          'Contracts for Difference (CFDs), margined foreign exchange, spread bets, and other leveraged derivatives are complex instruments and carry a high risk of losing money rapidly due to leverage. Across regulated European, UK, and Australian markets, a substantial majority of retail investor accounts lose money when trading CFDs.',
          'Before opening an account with any financial broker, consider whether you understand how the underlying product works and whether you can afford to take the high risk of losing your invested capital.',
        ],
      },
      {
        heading: '2. Information Only — No Financial Advice',
        paragraphs: [
          `${CORPORATE_INFO.platformName} (${CORPORATE_INFO.websiteDomain}), operated by ${CORPORATE_INFO.operatorFullCitation}, publishes independent research, regulatory reference data, comparison matrices, and educational guides for general informational purposes only.`,
          'Nothing on this website constitutes personal investment advice, portfolio management, a financial promotion inviting you to engage in investment activity, or a recommendation to use a specific broker or financial instrument.',
        ],
      },
      {
        heading: '3. Jurisdictional Restrictions & Entity Verification',
        paragraphs: [
          'Financial products that are legally available to retail clients in one country (for example, CFDs or spread betting in the United Kingdom) may be strictly prohibited in another (such as retail OTC CFDs in the United States, or retail crypto-asset CFDs in the United Kingdom).',
          'You are responsible for confirming directly with the broker and the relevant official regulatory register that the exact legal entity onboarding you is authorised to serve residents of your jurisdiction.',
        ],
      },
    ],
  },
  'affiliate-disclosure': {
    eyebrow: 'Commercial Transparency',
    title: 'Affiliate & Commercial Independence Disclosure',
    summary:
      'How Your Market Gateway separates independent broker research from commercial affiliate partnerships.',
    sections: [
      {
        heading: '1. Commercial Partnerships & Compensation',
        paragraphs: [
          `${CORPORATE_INFO.platformName} (${CORPORATE_INFO.websiteDomain}), operated by ${CORPORATE_INFO.operatorShortCitation}, may earn a referral fee or affiliate commission if you choose to visit or open an account with a broker through an enabled partner link on this website. Commercial partnerships do not influence our independent broker research, regulatory verification, or comparison results.`,
        ],
      },
      {
        heading: '2. Strict Editorial Independence',
        paragraphs: [
          'Brokers cannot pay to alter their regulatory status, conceal licensing restrictions, bypass verification requirements, or suppress material risk disclosures. Both non-partner and partner brokers are held to the exact same legal-entity verification standard.',
        ],
      },
      {
        heading: '3. Jurisdiction-Compliant Disclosures & Safeguards',
        paragraphs: [
          'Partner referral links are managed server-side and accompanied by clear affiliate disclosures and financial risk warnings. Where local financial promotion rules restrict or prohibit commercial broker referrals in your selected jurisdiction, commercial partner links are automatically suppressed.',
        ],
      },
      {
        heading: '4. Commercial Enquiries',
        paragraphs: [
          `Commercial and partnership enquiries regarding ${CORPORATE_INFO.platformName} may be submitted via our Contact page or sent in writing to ${CORPORATE_INFO.legalOperator}, ${CORPORATE_INFO.correspondenceAddress.singleLine}.`,
        ],
      },
    ],
  },
  privacy: {
    eyebrow: 'Data Protection Notice',
    title: 'Privacy Policy',
    summary:
      `How ${CORPORATE_INFO.legalOperator} handles personal data submitted via contact enquiries, optional consented website analytics, and privacy-conscious operation.`,
    sections: [
      {
        heading: '1. Data Controller',
        paragraphs: [
          `The data controller for ${CORPORATE_INFO.platformName} (${CORPORATE_INFO.websiteDomain}) is ${CORPORATE_INFO.operatorFullCitation}.`,
          `Written privacy and UK GDPR / Data Protection Act 2018 correspondence may be addressed to our public correspondence address: ${CORPORATE_INFO.legalOperator}, ${CORPORATE_INFO.correspondenceAddress.singleLine} (distinct from our statutory registered office disclosed on the Corporate & Legal Information page), or submitted electronically through our Contact Us page.`,
        ],
      },
      {
        heading: '2. Minimal Data Collection & Contact Enquiries',
        paragraphs: [
          'Browsing public broker comparisons, regulatory profiles, trading calculators, and educational guides does not require creating an account or submitting personal data. Country selection may be adjusted manually by the visitor in-browser without hidden behavioural profiling.',
          'If you submit a message through our Contact page, we store your name, email address, subject, optional country code, and message solely to review and respond to your enquiry. Contact form contents and personal identifiers are never transmitted to Google Analytics.',
        ],
      },
      {
        heading: '3. Optional Website Analytics (Google Analytics 4)',
        paragraphs: [
          `Where you explicitly consent via our Cookie & Analytics Preferences controls, ${CORPORATE_INFO.platformName} loads Google Analytics 4 (Measurement ID ${GA4_CONFIG.measurementId}) on ${CORPORATE_INFO.websiteDomain} to measure aggregate visitor counts, traffic sources, marketing campaign parameters (UTM tags), page engagement, trading calculator usage, and outbound broker referral link clicks.`,
          'Optional analytics remain completely disabled until you grant consent. Advertising personalisation, remarketing, and Google Signals are disabled. We do not send personal information, contact form submissions, calculator financial inputs (such as account balances or trade amounts), or administrative activity to Google Analytics.',
          'You may reject or withdraw analytics consent at any time via Cookie Preferences in the website footer or on this page. Withdrawing consent immediately stops analytics collection and removes accessible Google Analytics cookies.',
        ],
      },
      {
        heading: '4. Infrastructure & Privacy-Conscious Referral Measurement',
        paragraphs: [
          'Cloudflare provides edge network delivery, security protection, and aggregate infrastructure traffic statistics without relying on third-party advertising trackers. When managed commercial referral redirects are used, aggregate outbound click counts are recorded by broker, jurisdiction, and product without storing visitor IP addresses or personal identifiers.',
        ],
      },
    ],
  },
  cookies: {
    eyebrow: 'Browser Storage & Cookies',
    title: 'Cookie Policy',
    summary:
      'How Your Market Gateway separates essential browser storage from optional consented Google Analytics 4 cookies, with zero advertising or remarketing trackers.',
    sections: [
      {
        heading: '1. Strictly Necessary Storage (Always Active)',
        paragraphs: [
          `${CORPORATE_INFO.platformName} (${CORPORATE_INFO.legalOperator}, Company No. ${CORPORATE_INFO.companyRegistrationNumber}) uses essential browser storage solely to keep core public features working: remembering your manual jurisdiction selection (session storage), calculator display preferences, broker comparison list, and your saved cookie consent choice (ymg_cookie_consent_v1).`,
          'Administrative session credentials are held strictly in active browser memory rather than persistent cookies, and private administrative routes are completely excluded from analytics collection.',
        ],
      },
      {
        heading: '2. Optional Analytics Cookies (Google Analytics 4 — Off by Default)',
        paragraphs: [
          `Only after you click "Accept Analytics" or enable Optional Website Analytics in Cookie Preferences will ${CORPORATE_INFO.websiteDomain} load Google Analytics 4 (${GA4_CONFIG.measurementId}) and set first-party analytics cookies (such as _ga and _ga_QRQD3J3HT0) to distinguish aggregate sessions and understand how visitors discover and use our research and calculators.`,
          'No Google Analytics script requests, analytics cookies, or analytics events occur prior to consent. Advertising personalisation, remarketing, cross-site ad profiling, and Google Signals are disabled.',
        ],
      },
      {
        heading: '3. Managing or Withdrawing Consent at Any Time',
        paragraphs: [
          'You can change your mind at any time using the "Manage Cookie & Analytics Preferences" button below or the "Cookie Preferences" link in the website footer. Rejecting or withdrawing consent immediately disables Google Analytics collection in your browser and clears accessible Google Analytics cookies.',
        ],
      },
    ],
  },
  terms: {
    eyebrow: 'Website Terms',
    title: 'Terms of Use',
    summary:
      'Conditions governing access to Your Market Gateway research, comparison tools, and educational content.',
    sections: [
      {
        heading: '1. Operator & Scope',
        paragraphs: [
          `These Terms of Use govern your access to ${CORPORATE_INFO.platformName} (${CORPORATE_INFO.websiteUrl}), operated by ${CORPORATE_INFO.operatorFullCitation}. Written correspondence may be directed to ${CORPORATE_INFO.correspondenceAddress.singleLine}; full statutory disclosures are published on our Corporate & Legal Information page.`,
        ],
      },
      {
        heading: '2. Informational Purpose & No Warranty',
        paragraphs: [
          'While Your Market Gateway maintains an evidence-backed database linked to official regulatory registers, broker fees, margin requirements, platform availability, and regulatory permissions change over time. All information is provided on an "as is" informational basis without warranty of completeness or suitability for any personal financial decision.',
        ],
      },
      {
        heading: '3. External Websites',
        paragraphs: [
          `Links to official regulatory registers and broker websites lead to third-party domains outside the control of ${CORPORATE_INFO.legalOperator}. Always verify domain authenticity before entering credentials or transferring funds.`,
        ],
      },
      {
        heading: '4. Governing Law',
        paragraphs: [
          'These Terms of Use are governed by and construed in accordance with the laws of England and Wales, subject to any mandatory consumer protection provisions applicable in your country of residence.',
        ],
      },
    ],
  },
  corporate: {
    eyebrow: 'Legal & Regulatory Information',
    title: 'Corporate & Legal Information',
    summary:
      'Statutory corporate identification, public correspondence details, and non-regulated publisher notice for Your Market Gateway.',
    showStatutoryCorporateCard: true,
    sections: [
      {
        heading: '1. Operator Identification & Address Distinction',
        paragraphs: [
          `${CORPORATE_INFO.platformDisplayName} (${CORPORATE_INFO.websiteUrl}) is owned and operated by ${CORPORATE_INFO.operatorFullCitation}, incorporated on ${CORPORATE_INFO.incorporatedOn}.`,
          `In accordance with UK company disclosure requirements, the statutory registered office recorded at Companies House (${CORPORATE_INFO.registeredOfficeAddress.singleLine}) is disclosed above solely as the company’s statutory registered office. For general, editorial, privacy, and business postal correspondence, please use our authorised public correspondence address: ${CORPORATE_INFO.correspondenceAddress.singleLine}.`,
        ],
      },
      {
        heading: '2. Non-Regulated Publisher Status',
        paragraphs: [
          `${CORPORATE_INFO.legalOperator} operates ${CORPORATE_INFO.platformName} solely as an independent financial information, research, and education publisher. It is not authorised or regulated to provide investment advice, brokerage execution, asset management, or payment services.`,
        ],
      },
      {
        heading: '3. Intellectual Property & Enquiries',
        paragraphs: [
          `All original research structures, editorial guides, calculator interfaces, and brand assets published on ${CORPORATE_INFO.websiteDomain} are the intellectual property of ${CORPORATE_INFO.legalOperator} unless attributed to official regulatory registers or third-party trademark holders. Electronic enquiries may be submitted via the Contact Us page.`,
        ],
      },
    ],
  },
};

export function LegalDocumentPage({ docType }: { docType: LegalDocSlug }) {
  const doc = LEGAL_DOCS[docType];
  usePageMeta(doc.title, doc.summary);

  return (
    <div className="max-w-[920px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="pb-8 border-b border-[#E2DDD3]">
        <div className="flex items-center gap-2.5 mb-3">
          <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
          <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#365B78]">
            {doc.eyebrow}
          </p>
        </div>
        <h1 className="font-serif text-4xl text-[#101D30] tracking-tight">{doc.title}</h1>
        <p className="mt-3 text-base text-[#334155] leading-relaxed">{doc.summary}</p>
      </div>

      {doc.showStatutoryCorporateCard && (
        <div className="mt-8 ymg-card border-t-2 border-t-[#C4A269] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-mono uppercase tracking-wider text-[#365B78]">
              Statutory &amp; Public Corporate Details
            </p>
            <a
              href={CORPORATE_INFO.companiesHouseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-[#365B78] hover:text-[#101D30] hover:underline inline-flex items-center gap-1"
            >
              Official Companies House Record <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-sm pt-2 border-t border-[#EFECE5]">
            <div>
              <dt className="text-xs font-mono uppercase text-[#5A6577]">Platform Name</dt>
              <dd className="text-[#101D30] font-medium mt-0.5">{CORPORATE_INFO.platformDisplayName}</dd>
            </div>
            <div>
              <dt className="text-xs font-mono uppercase text-[#5A6577]">Website</dt>
              <dd className="text-[#101D30] font-mono text-xs mt-0.5">
                <a href={CORPORATE_INFO.websiteUrl} className="text-[#365B78] hover:underline">
                  {CORPORATE_INFO.websiteUrl}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-mono uppercase text-[#5A6577]">Legal Operator</dt>
              <dd className="text-[#101D30] font-medium mt-0.5">
                {CORPORATE_INFO.legalOperator} ({CORPORATE_INFO.companyType})
              </dd>
            </div>
            <div>
              <dt className="text-xs font-mono uppercase text-[#5A6577]">Company Registration Number</dt>
              <dd className="text-[#101D30] font-mono font-semibold mt-0.5">
                {CORPORATE_INFO.companyRegistrationNumber}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-mono uppercase text-[#5A6577]">Registration Jurisdiction</dt>
              <dd className="text-[#101D30] mt-0.5">{CORPORATE_INFO.incorporationDisplay}</dd>
            </div>
            <div>
              <dt className="text-xs font-mono uppercase text-[#5A6577]">Incorporated</dt>
              <dd className="text-[#101D30] mt-0.5">{CORPORATE_INFO.incorporatedOn}</dd>
            </div>
            <div className="sm:col-span-1 pt-2 border-t border-[#EFECE5]">
              <dt className="text-xs font-mono uppercase text-[#5A6577]">
                Public Correspondence Address
              </dt>
              <dd className="text-[#101D30] text-xs leading-relaxed mt-1">
                {CORPORATE_INFO.correspondenceAddress.lines.map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
              </dd>
            </div>
            <div className="sm:col-span-1 pt-2 border-t border-[#EFECE5]">
              <dt className="text-xs font-mono uppercase text-[#5A6577]">
                Statutory Registered Office (Companies House)
              </dt>
              <dd className="text-[#101D30] text-xs leading-relaxed mt-1">
                {CORPORATE_INFO.registeredOfficeAddress.lines.map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
              </dd>
            </div>
          </dl>
        </div>
      )}

      <div className="mt-8 space-y-8">
        {doc.sections.map((section) => (
          <section key={section.heading} className="space-y-3">
            <h2 className="font-serif text-2xl text-[#101D30]">{section.heading}</h2>
            {section.paragraphs.map((p, idx) => (
              <p key={idx} className="text-sm text-[#334155] leading-relaxed">
                {p}
              </p>
            ))}
          </section>
        ))}
      </div>

      {(docType === 'privacy' || docType === 'cookies') && (
        <div className="mt-8 ymg-card border-t-2 border-t-[#C4A269] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#101D30]">
              Review or Change Your Consent Preferences
            </p>
            <p className="text-xs text-[#475569]">
              Optional Google Analytics 4 collection is off by default and can be enabled, rejected, or withdrawn at any time.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openConsentPreferencesModal()}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Manage Cookie &amp; Analytics Preferences
          </button>
        </div>
      )}

      <div className="mt-12 pt-6 border-t border-[#E2DDD3] flex flex-wrap gap-6 text-xs font-mono text-[#5A6577]">
        <Link to="/legal/risk-disclosure" className="hover:text-[#365B78] transition-colors">Risk Disclosure</Link>
        <Link to="/legal/affiliate-disclosure" className="hover:text-[#365B78] transition-colors">Affiliate Disclosure</Link>
        <Link to="/legal/privacy" className="hover:text-[#365B78] transition-colors">Privacy Policy</Link>
        <Link to="/legal/cookies" className="hover:text-[#365B78] transition-colors">Cookie Policy</Link>
        <Link to="/legal/terms" className="hover:text-[#365B78] transition-colors">Terms of Use</Link>
        <Link to="/legal/corporate" className="hover:text-[#365B78] transition-colors">Legal Information</Link>
      </div>
    </div>
  );
}

export function ContactPage() {
  usePageMeta(
    'Contact Your Market Gateway',
    'Submit factual corrections, regulatory evidence updates, or general enquiries to the Your Market Gateway research team.'
  );

  const { jurisdictions, selectedCountry } = useYmg();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [countryCode, setCountryCode] = useState(selectedCountry);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedId, setSubmittedId] = useState<number | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiSend<{ id: number; status: string }>('/api/public/contact', 'POST', {
        name,
        email,
        subject,
        country_code: countryCode,
        message,
      });
      setSubmittedId(res.id);
      trackEvent('contact_form_success', {
        selected_jurisdiction: countryCode || selectedCountry || 'UNSET',
        page_category: 'contact',
        enquiry_recorded: true,
      });
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err: any) {
      setError(err.message || 'Could not submit your message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1060px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="pb-8 border-b border-[#E2DDD3] max-w-2xl">
        <div className="flex items-center gap-2.5 mb-3">
          <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
          <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#365B78]">
            Research Desk & Corporate Enquiries
          </p>
        </div>
        <h1 className="font-serif text-4xl text-[#101D30] tracking-tight">Contact Us</h1>
        <p className="mt-3 text-base text-[#334155] leading-relaxed">
          Report a regulatory licence change, submit a broker factual correction with supporting official register links, or contact Topquest Limited regarding institutional enquiries.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 py-10">
        <div className="lg:col-span-7">
          {submittedId ? (
            <div className="ymg-card border-[#146C43] p-6 space-y-3">
              <div className="flex items-center gap-2 text-[#146C43]">
                <CheckCircle2 className="w-5 h-5" />
                <h2 className="font-serif text-xl text-[#101D30]">Enquiry Recorded</h2>
              </div>
              <p className="text-sm text-[#334155]">
                Thank you. Your submission has been logged in our editorial inbox (reference{' '}
                <span className="font-mono text-[#101D30]">#{submittedId}</span>). Please note that YMG cannot provide personalised financial advice or mediate disputes between traders and brokers.
              </p>
              <button
                type="button"
                onClick={() => setSubmittedId(null)}
                className="text-sm font-medium text-[#365B78] hover:text-[#101D30] hover:underline cursor-pointer transition-colors"
              >
                Submit another message
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="ymg-card border-t-2 border-t-[#C4A269] p-6 sm:p-8 space-y-5">
              {error && (
                <div className="bg-[#FEF2F2] border border-[#F5C2C7] rounded-lg text-[#B42318] px-4 py-3 text-sm">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="contact-name" className="block text-xs font-mono uppercase text-[#5A6577] mb-1.5">
                    Full Name *
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full border border-[#D8D2C6] bg-[#FCFBF9] rounded-lg px-3 py-2 text-sm text-[#101D30] focus:bg-white focus:outline-none focus:border-[#365B78] transition-colors"
                  />
                </div>
                <div>
                  <label htmlFor="contact-email" className="block text-xs font-mono uppercase text-[#5A6577] mb-1.5">
                    Email Address *
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full border border-[#D8D2C6] bg-[#FCFBF9] rounded-lg px-3 py-2 text-sm text-[#101D30] focus:bg-white focus:outline-none focus:border-[#365B78] transition-colors"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="contact-subject" className="block text-xs font-mono uppercase text-[#5A6577] mb-1.5">
                    Subject *
                  </label>
                  <input
                    id="contact-subject"
                    type="text"
                    required
                    minLength={3}
                    placeholder="e.g. Regulatory register correction"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full border border-[#D8D2C6] bg-[#FCFBF9] rounded-lg px-3 py-2 text-sm text-[#101D30] focus:bg-white focus:outline-none focus:border-[#365B78] transition-colors"
                  />
                </div>
                <div>
                  <label htmlFor="contact-country" className="block text-xs font-mono uppercase text-[#5A6577] mb-1.5">
                    Relevant Jurisdiction
                  </label>
                  <select
                    id="contact-country"
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="w-full border border-[#D8D2C6] bg-[#FCFBF9] rounded-lg px-3 py-2 text-sm text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
                  >
                    <option value="">General / International</option>
                    {jurisdictions.map((j) => (
                      <option key={j.iso2} value={j.iso2}>
                        {j.name} ({j.iso2})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-xs font-mono uppercase text-[#5A6577] mb-1.5">
                  Message (include official register URLs for factual updates) *
                </label>
                <textarea
                  id="contact-message"
                  required
                  minLength={10}
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full border border-[#D8D2C6] bg-[#FCFBF9] rounded-lg px-3 py-2 text-sm text-[#101D30] focus:bg-white focus:outline-none focus:border-[#365B78] transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="bg-[#101D30] text-white px-6 py-2.5 text-sm font-medium hover:bg-[#365B78] rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Submit Enquiry'}
              </button>
            </form>
          )}
        </div>

        <aside className="lg:col-span-5 space-y-6">
          <div className="ymg-card border-t-2 border-t-[#C4A269] p-6 space-y-4">
            <p className="text-xs font-mono uppercase tracking-wider text-[#365B78]">
              Corporate Correspondence
            </p>
            <dl className="divide-y divide-[#EFECE5] text-sm">
              <div className="py-2 flex justify-between gap-4">
                <dt className="text-[#5A6577] shrink-0">Legal Operator</dt>
                <dd className="text-[#101D30] font-medium text-right">{CORPORATE_INFO.legalOperator}</dd>
              </div>
              <div className="py-2 flex justify-between gap-4">
                <dt className="text-[#5A6577] shrink-0">Company Registration</dt>
                <dd className="text-[#101D30] font-mono text-xs font-semibold text-right">
                  {CORPORATE_INFO.companyRegistrationNumber} ({CORPORATE_INFO.registrationJurisdiction})
                </dd>
              </div>
              <div className="py-2.5">
                <dt className="text-[#5A6577] mb-1">Correspondence Address</dt>
                <dd className="text-[#101D30] text-xs leading-relaxed">
                  {CORPORATE_INFO.correspondenceAddress.lines.map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
                </dd>
              </div>
            </dl>
            <div className="pt-2 border-t border-[#EFECE5] flex flex-col gap-1.5 text-xs">
              <a
                href={CORPORATE_INFO.companiesHouseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#365B78] hover:text-[#101D30] font-medium hover:underline inline-flex items-center gap-1"
              >
                Official Companies House Record <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <Link to="/legal/corporate" className="text-[#5A6577] hover:text-[#101D30] hover:underline">
                View statutory registered office &amp; legal disclosures
              </Link>
            </div>
          </div>

          <div className="border-t-2 border-[#C4A269] pt-5">
            <p className="text-xs font-mono uppercase tracking-wider text-[#365B78] mb-2">
              Important Notice
            </p>
            <p className="text-sm text-[#334155] leading-relaxed">
              {CORPORATE_INFO.platformName} is an independent research publisher operated by {CORPORATE_INFO.operatorShortCitation}. We do not hold client funds, cannot access broker trading accounts, and cannot resolve withdrawal or account disputes on behalf of customers.
            </p>
            <p className="mt-3 text-sm text-[#334155] leading-relaxed">
              If you have a dispute with a regulated broker, contact the broker’s formal complaints department first, followed by the relevant financial ombudsman or regulatory authority listed in our{' '}
              <Link to="/regulators" className="text-[#365B78] hover:text-[#101D30] underline transition-colors">
                Regulatory Authorities Directory
              </Link>
              .
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
