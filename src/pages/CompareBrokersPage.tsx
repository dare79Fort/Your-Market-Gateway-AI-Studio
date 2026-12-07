import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  X,
  ChevronDown,
  ChevronRight,
  Check,
  Minus,
  AlertTriangle,
  ExternalLink,
  ChevronsDownUp,
  ChevronsUpDown,
} from 'lucide-react';
import { useYmg, usePageMeta } from '../context/YmgContext';
import { apiGet, asArray, formatEligibilityLabel, statusColorClass } from '../lib/api';
import { BrokerLogo } from '../components/BrokerLogo';

type CellKind = 'text' | 'mono' | 'boolean' | 'status' | 'list';

interface CompareRowDef {
  label: string;
  helper?: string;
  getValue: (b: any) => string;
  kind?: CellKind;
}

interface CompareSectionDef {
  id: string;
  index: string;
  title: string;
  rows: CompareRowDef[];
}

const COMPARE_SECTIONS: CompareSectionDef[] = [
  {
    id: 'regulation',
    index: '01',
    title: 'Regulation, Legal Entity & Consumer Protection',
    rows: [
      {
        label: 'Jurisdiction Availability',
        getValue: (b) => formatEligibilityLabel(b.entityContext.eligibilityStatus),
        kind: 'status',
      },
      {
        label: 'Applicable Legal Entity',
        getValue: (b) => b.entityContext.legalName,
      },
      {
        label: 'Regulatory Authority',
        getValue: (b) => b.entityContext.regulator,
      },
      {
        label: 'Licence / Reference Number',
        getValue: (b) => b.entityContext.licenceNumber,
        kind: 'mono',
      },
      {
        label: 'Investor Compensation Scheme',
        getValue: (b) => b.entityContext.compensationScheme,
      },
      {
        label: 'Negative Balance Protection',
        getValue: (b) => b.entityContext.negativeBalanceProtection,
        kind: 'boolean',
      },
      {
        label: 'Client Fund Segregation',
        getValue: (b) => b.entityContext.clientFundSegregation,
        kind: 'boolean',
      },
      {
        label: 'Retail Leverage Cap',
        getValue: (b) => b.entityContext.leverageCap,
        kind: 'mono',
      },
    ],
  },
  {
    id: 'products',
    index: '02',
    title: 'Financial Products & Platforms',
    rows: [
      {
        label: 'Verified Products in Jurisdiction',
        getValue: (b) =>
          b.entityContext.productsAvailable.length > 0
            ? b.entityContext.productsAvailable.join(', ')
            : 'None verified for selected country',
        kind: 'list',
      },
      {
        label: 'Trading Platforms',
        getValue: (b) =>
          b.trading.platforms.length > 0 ? b.trading.platforms.join(', ') : 'Not verified',
        kind: 'list',
      },
      {
        label: 'Automated / API Trading',
        getValue: (b) => b.trading.automatedTrading,
        kind: 'boolean',
      },
      {
        label: 'Copy Trading',
        getValue: (b) => b.trading.copyTrading,
        kind: 'boolean',
      },
    ],
  },
  {
    id: 'costs',
    index: '03',
    title: 'Accounts, Spreads & Trading Costs',
    rows: [
      {
        label: 'Account Types',
        getValue: (b) => b.trading.accountTypes,
        kind: 'list',
      },
      {
        label: 'Minimum Deposit',
        getValue: (b) => b.trading.minDeposit,
        kind: 'mono',
      },
      {
        label: 'Typical EUR/USD Spread',
        getValue: (b) => b.trading.typicalSpreadEurUsd,
        kind: 'mono',
      },
      {
        label: 'Commission Structure',
        getValue: (b) => b.trading.commissionStructure,
      },
      {
        label: 'Other Fees & Inactivity',
        getValue: (b) => b.trading.otherFees,
      },
      {
        label: 'Base Account Currencies',
        getValue: (b) => b.trading.baseCurrencies,
        kind: 'mono',
      },
      {
        label: 'Islamic (Swap-Free) Account',
        getValue: (b) => b.trading.islamicAccount,
        kind: 'boolean',
      },
      {
        label: 'Demo Account',
        getValue: (b) => b.trading.demoAccount,
        kind: 'boolean',
      },
    ],
  },
  {
    id: 'funding',
    index: '04',
    title: 'Funding, Customer Support & Education',
    rows: [
      {
        label: 'Deposit Methods',
        getValue: (b) => b.fundingAndSupport.depositMethods,
        kind: 'list',
      },
      {
        label: 'Withdrawal Methods',
        getValue: (b) => b.fundingAndSupport.withdrawalMethods,
        kind: 'list',
      },
      {
        label: 'Deposit / Withdrawal Fees',
        getValue: (b) => `${b.fundingAndSupport.fundingFees} / ${b.fundingAndSupport.withdrawalFees}`,
      },
      {
        label: 'Support Channels',
        getValue: (b) => b.fundingAndSupport.supportChannels,
        kind: 'list',
      },
      {
        label: 'Supported Languages',
        getValue: (b) => b.fundingAndSupport.supportedLanguages,
        kind: 'list',
      },
      {
        label: 'Educational Resources',
        getValue: (b) => b.fundingAndSupport.educationSummary,
      },
      {
        label: 'Research Tools',
        getValue: (b) => b.fundingAndSupport.researchToolsSummary,
      },
    ],
  },
];

function isUnverifiedText(val: string): boolean {
  const lower = val.toLowerCase();
  return (
    lower.includes('not verified') ||
    lower.includes('no verified') ||
    lower.includes('none verified') ||
    lower === 'unverified' ||
    lower === 'n/a'
  );
}

function FormattedCellValue({
  value,
  kind = 'text',
  statusKey,
}: {
  value: string;
  kind?: CellKind;
  statusKey?: string;
}) {
  if (isUnverifiedText(value)) {
    return <span className="text-[#64748B] italic">{value}</span>;
  }

  if (kind === 'status') {
    const isVerified = statusKey === 'verified_available';
    const isRestricted = statusKey === 'restricted' || statusKey === 'prohibited';
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-semibold ${statusColorClass(statusKey || '')}`}
      >
        {isVerified ? (
          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        ) : isRestricted ? (
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        ) : null}
        <span>{value}</span>
      </span>
    );
  }

  if (kind === 'boolean') {
    const trimmed = value.trim();
    const isYes = /^yes\b/i.test(trimmed);
    const isNo = /^no\b/i.test(trimmed);
    if (isYes || isNo) {
      const rest = trimmed.replace(/^(yes|no)\b\s*/i, '').replace(/^\((.+)\)$/, '$1').trim();
      return (
        <div className="flex items-start gap-2">
          {isYes ? (
            <Check className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <Minus className="w-4 h-4 text-[#B42318] shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <div className="leading-relaxed">
            <span className={`font-semibold ${isYes ? 'text-[#14532D]' : 'text-[#991B1B]'}`}>
              {isYes ? 'Yes' : 'No'}
            </span>
            {rest && <span className="text-[#475569]"> — {rest}</span>}
          </div>
        </div>
      );
    }
  }

  if (kind === 'mono') {
    return <span className="font-mono tabular-nums font-medium text-[#0F1B2D] break-words">{value}</span>;
  }

  if (kind === 'list') {
    const parts = value
      .split(/,\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 1) {
      return (
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-[#0F1B2D] leading-relaxed">
          {parts.map((part, idx) => (
            <span key={`${part}-${idx}`} className="inline-flex items-baseline gap-1.5 max-w-full break-words">
              {idx > 0 && (
                <span className="text-[#94A3B8] select-none shrink-0" aria-hidden="true">
                  ·
                </span>
              )}
              <span className="break-words">{part}</span>
            </span>
          ))}
        </div>
      );
    }
  }

  return <span className="text-[#0F1B2D] leading-relaxed break-words">{value}</span>;
}

export function CompareBrokersPage() {
  usePageMeta(
    'Compare Financial Brokers Side by Side',
    'Jurisdiction-aware side-by-side broker comparison of verified legal entities, regulatory licences, compensation schemes, fees, platforms, and trading conditions.'
  );

  const { jurisdictions, selectedCountry, setSelectedCountry, compareSlugs, setCompareSlugs } = useYmg();
  const [allBrokers, setAllBrokers] = useState<{ slug: string; name: string }[]>([]);
  const [comparison, setComparison] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [activeSectionFilter, setActiveSectionFilter] = useState<string>('all');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    regulation: true,
    products: true,
    costs: true,
    funding: true,
  });
  const [addSlug, setAddSlug] = useState('');

  useEffect(() => {
    apiGet<{ brokers?: any[] }>('/api/public/brokers')
      .then((res) => setAllBrokers(asArray<any>(res?.brokers).map((b) => ({ slug: b.slug, name: b.name }))))
      .catch(() => setAllBrokers([]));
  }, []);

  useEffect(() => {
    if (compareSlugs.length === 0) {
      setComparison({ brokers: [], jurisdiction: null });
      setLoading(false);
      return;
    }
    setLoading(true);
    apiGet<any>(
      `/api/public/compare?brokers=${encodeURIComponent(compareSlugs.join(','))}&country=${encodeURIComponent(selectedCountry)}`
    )
      .then((res) =>
        setComparison({
          ...(res || {}),
          brokers: asArray(res?.brokers),
          jurisdiction: res?.jurisdiction || null,
        })
      )
      .catch(() => setComparison({ brokers: [], jurisdiction: null }))
      .finally(() => setLoading(false));
  }, [compareSlugs, selectedCountry]);

  const handleAddBroker = () => {
    if (!addSlug || compareSlugs.includes(addSlug) || compareSlugs.length >= 4) return;
    setCompareSlugs((prev) => [...prev, addSlug]);
    setAddSlug('');
  };

  const handleRemoveBroker = (slug: string) => {
    setCompareSlugs((prev) => prev.filter((s) => s !== slug));
  };

  const handleReplaceBroker = (oldSlug: string, newSlug: string) => {
    if (!newSlug || compareSlugs.includes(newSlug)) return;
    setCompareSlugs((prev) => prev.map((s) => (s === oldSlug ? newSlug : s)));
  };

  const toggleSection = (id: string) => {
    setExpandedSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const allExpanded = COMPARE_SECTIONS.every((s) => expandedSections[s.id]);
  const toggleAllSections = () => {
    const next = !allExpanded;
    setExpandedSections({
      regulation: next,
      products: next,
      costs: next,
      funding: next,
    });
  };

  const comparedBrokers: any[] = comparison?.brokers || [];
  const availableToAdd = allBrokers.filter((b) => !compareSlugs.includes(b.slug));
  const filteredSections =
    activeSectionFilter === 'all'
      ? COMPARE_SECTIONS
      : COMPARE_SECTIONS.filter((s) => s.id === activeSectionFilter);

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-10 space-y-6">
      {/* Editorial Header */}
      <div className="pb-6 border-b border-[#D6DCE5]">
        <p className="text-xs font-medium text-[#1A4B84] mb-1">Entity-Accurate Comparison Matrix</p>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#0F1B2D] text-balance">
          Compare Financial Brokers Side by Side
        </h1>
        <p className="text-sm sm:text-base text-[#374151] mt-2 max-w-3xl leading-relaxed">
          Every row dynamically resolves each broker’s applicable legal entity, regulatory permissions, leverage cap, and investor compensation scheme for your chosen country of residence. Unverified optional fields are labelled honestly rather than estimated.
        </p>
      </div>

      {/* Unified Controls & Section Filter Toolbar */}
      <div className="bg-white border border-[#CBD2DC] rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <label htmlFor="cmp-country" className="text-xs font-semibold text-[#0F1B2D] whitespace-nowrap">
                Jurisdiction
              </label>
              <select
                id="cmp-country"
                value={selectedCountry}
                onChange={(e) => setSelectedCountry(e.target.value)}
                className="bg-[#F8FAFC] border border-[#CBD2DC] rounded-md px-3 py-2 text-xs font-medium text-[#0F1B2D] focus:border-[#1A4B84] focus:outline-none"
              >
                {jurisdictions.map((j) => (
                  <option key={j.iso2} value={j.iso2}>
                    {j.flag_emoji} {j.name} ({j.iso2})
                  </option>
                ))}
              </select>
            </div>

            {/* Segmented View Toggle: All Rows vs Differences Only */}
            <div
              role="group"
              aria-label="Row comparison mode"
              className="inline-flex items-center p-1 bg-[#F1F5F9] border border-[#CBD2DC] rounded-md"
            >
              <button
                type="button"
                onClick={() => setOnlyDifferences(false)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  !onlyDifferences
                    ? 'bg-white text-[#0F1B2D] shadow-2xs'
                    : 'text-[#475569] hover:text-[#0F1B2D]'
                }`}
              >
                All Rows
              </button>
              <button
                type="button"
                onClick={() => setOnlyDifferences(true)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  onlyDifferences
                    ? 'bg-white text-[#0F1B2D] shadow-2xs'
                    : 'text-[#475569] hover:text-[#0F1B2D]'
                }`}
              >
                Differences Only
              </button>
            </div>
          </div>

          {/* Add Broker Selector */}
          <div className="flex items-center gap-2">
            <select
              aria-label="Select broker to add to comparison"
              value={addSlug}
              onChange={(e) => setAddSlug(e.target.value)}
              disabled={compareSlugs.length >= 4}
              className="bg-[#F8FAFC] border border-[#CBD2DC] rounded-md px-3 py-2 text-xs text-[#0F1B2D] disabled:opacity-50 focus:border-[#1A4B84] focus:outline-none"
            >
              <option value="">
                {compareSlugs.length >= 4 ? 'Maximum 4 brokers selected' : 'Add broker to compare...'}
              </option>
              {availableToAdd.map((b) => (
                <option key={b.slug} value={b.slug}>
                  {b.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddBroker}
              disabled={!addSlug || compareSlugs.length >= 4}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F1B2D] hover:bg-[#1A4B84] rounded-md transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Broker</span>
            </button>
          </div>
        </div>

        {/* Section Filter Bar + Expand/Collapse Control */}
        <div className="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Comparison categories">
            <button
              type="button"
              role="tab"
              aria-selected={activeSectionFilter === 'all'}
              onClick={() => setActiveSectionFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeSectionFilter === 'all'
                  ? 'bg-[#0F1B2D] text-white'
                  : 'bg-[#F8FAFC] text-[#475569] border border-[#CBD2DC] hover:text-[#0F1B2D] hover:bg-[#F1F5F9]'
              }`}
            >
              All Categories
            </button>
            {COMPARE_SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                role="tab"
                aria-selected={activeSectionFilter === sec.id}
                onClick={() => {
                  setActiveSectionFilter(sec.id);
                  setExpandedSections((prev) => ({ ...prev, [sec.id]: true }));
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeSectionFilter === sec.id
                    ? 'bg-[#0F1B2D] text-white'
                    : 'bg-[#F8FAFC] text-[#475569] border border-[#CBD2DC] hover:text-[#0F1B2D] hover:bg-[#F1F5F9]'
                }`}
              >
                {sec.index}. {sec.title.split(',')[0]}
              </button>
            ))}
          </div>

          {activeSectionFilter === 'all' && (
            <button
              type="button"
              onClick={toggleAllSections}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1A4B84] hover:text-[#0F1B2D] whitespace-nowrap"
            >
              {allExpanded ? (
                <>
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                  <span>Collapse all</span>
                </>
              ) : (
                <>
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                  <span>Expand all</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-[#CBD2DC] rounded-lg overflow-hidden">
          <div className="h-36 bg-[#F8FAFC] border-b border-[#CBD2DC] animate-pulse" />
          <div className="divide-y divide-[#D6DCE5]">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-12 bg-white odd:bg-[#F8FAFC]/60 animate-pulse" />
            ))}
          </div>
        </div>
      ) : comparedBrokers.length === 0 ? (
        <div className="bg-white border border-[#CBD2DC] rounded-lg p-10 text-center space-y-3">
          <h2 className="font-serif text-xl font-semibold text-[#0F1B2D]">No brokers selected for comparison</h2>
          <p className="text-sm text-[#475569]">Select up to 4 brokers above or browse the directory to add profiles.</p>
          <button
            type="button"
            onClick={() => setCompareSlugs(['ig', 'interactive-brokers', 'pepperstone'])}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0F1B2D] hover:bg-[#1A4B84] rounded-md transition-colors"
          >
            Load Sample Comparison (IG, Interactive Brokers, Pepperstone)
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Structured Bordered Comparison Matrix */}
          <div className="hidden lg:block bg-white border border-[#CBD2DC] rounded-lg shadow-xs">
            <table className="w-full text-left border-separate border-spacing-0 table-fixed">
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="sticky top-0 z-20 w-60 p-5 align-top bg-[#F1F5F9] border-r border-b-2 border-[#CBD2DC] rounded-tl-lg shadow-[0_2px_4px_-2px_rgba(15,27,45,0.1)]"
                  >
                    <p className="text-sm font-semibold text-[#0F1B2D]">
                      Comparing {comparedBrokers.length} Broker{comparedBrokers.length === 1 ? '' : 's'}
                    </p>
                    <p className="text-xs text-[#475569] mt-1.5 leading-relaxed">
                      Jurisdiction: <span className="font-medium text-[#0F1B2D]">{comparison?.jurisdiction?.flag_emoji} {comparison?.jurisdiction?.name || selectedCountry}</span>
                    </p>
                    <p className="text-[11px] text-[#64748B] mt-1">
                      Client category: Retail
                    </p>
                    {onlyDifferences && (
                      <p className="text-[11px] font-medium text-[#1A4B84] mt-3 pt-2.5 border-t border-[#CBD2DC]">
                        Showing differing attributes only
                      </p>
                    )}
                  </th>
                  {comparedBrokers.map((b, colIdx) => (
                    <th
                      key={b.slug}
                      scope="col"
                      className={`sticky top-0 z-20 p-5 align-top bg-white border-r border-b-2 border-[#CBD2DC] last:border-r-0 shadow-[0_2px_4px_-2px_rgba(15,27,45,0.1)] ${
                        colIdx === comparedBrokers.length - 1 ? 'rounded-tr-lg' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <BrokerLogo
                            slug={b.slug}
                            name={b.name}
                            monogram={b.brand_monogram}
                            size="md"
                          />
                          <div className="min-w-0">
                            <Link
                              to={`/brokers/${b.slug}`}
                              className="font-serif text-lg font-semibold text-[#0F1B2D] hover:text-[#1A4B84] block truncate"
                            >
                              {b.name}
                            </Link>
                            <p
                              className={`text-[11px] font-semibold mt-0.5 ${statusColorClass(
                                b.entityContext.eligibilityStatus
                              )}`}
                            >
                              {formatEligibilityLabel(b.entityContext.eligibilityStatus)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${b.name} from comparison`}
                          onClick={() => handleRemoveBroker(b.slug)}
                          className="p-1.5 rounded text-[#64748B] hover:text-[#B42318] hover:bg-[#FEF2F2] transition-colors shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <p className="text-[11px] text-[#64748B] mb-3 truncate">
                        {b.entityContext.regulator}
                        {b.entityContext.licenceNumber && !isUnverifiedText(b.entityContext.licenceNumber) && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono text-[#334155]">{b.entityContext.licenceNumber}</span>
                          </>
                        )}
                      </p>

                      <div className="space-y-2">
                        <select
                          aria-label={`Replace ${b.name}`}
                          value={b.slug}
                          onChange={(e) => handleReplaceBroker(b.slug, e.target.value)}
                          className="w-full bg-[#F8FAFC] border border-[#CBD2DC] rounded-md px-2.5 py-1.5 text-xs text-[#334155] focus:border-[#1A4B84] focus:outline-none"
                        >
                          <option value={b.slug}>Switch broker...</option>
                          {availableToAdd.map((opt) => (
                            <option key={opt.slug} value={opt.slug}>
                              Switch to {opt.name}
                            </option>
                          ))}
                        </select>
                        <Link
                          to={`/brokers/${b.slug}`}
                          className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-semibold text-white bg-[#0F1B2D] hover:bg-[#1A4B84] rounded-md transition-colors whitespace-nowrap"
                        >
                          <span>Full Profile</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>

              {filteredSections.map((section, sectionIdx) => {
                const isOpen = expandedSections[section.id];
                const isLastSection = sectionIdx === filteredSections.length - 1;
                const visibleRows = section.rows.filter((row) => {
                  if (!onlyDifferences || comparedBrokers.length < 2) return true;
                  const vals = comparedBrokers.map((b) => row.getValue(b));
                  return new Set(vals).size > 1;
                });

                return (
                  <tbody key={section.id}>
                    {/* High-Contrast Section Chapter Bar */}
                    <tr className="bg-[#0F1B2D] text-white">
                      <td colSpan={comparedBrokers.length + 1} className="p-0 border-b border-[#1E293B]">
                        <button
                          type="button"
                          onClick={() => toggleSection(section.id)}
                          className="w-full flex items-center justify-between px-5 py-3 text-left hover:bg-[#162740] transition-colors"
                        >
                          <span className="flex items-center gap-2.5 text-xs font-semibold tracking-wide">
                            <span className="font-mono text-[#93C5FD]">{section.index}.</span>
                            <span>{section.title}</span>
                          </span>
                          <span className="flex items-center gap-3 text-[11px] text-[#CBD5E1] font-mono tabular-nums">
                            <span>
                              {visibleRows.length} {visibleRows.length === 1 ? 'metric' : 'metrics'}
                            </span>
                            {isOpen ? (
                              <ChevronDown className="w-4 h-4 text-white" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-white" />
                            )}
                          </span>
                        </button>
                      </td>
                    </tr>

                    {isOpen && visibleRows.length === 0 ? (
                      <tr className="bg-[#F8FAFC]">
                        <td
                          colSpan={comparedBrokers.length + 1}
                          className={`px-5 py-4 text-xs text-[#64748B] italic text-center ${
                            isLastSection ? '' : 'border-b border-[#CBD2DC]'
                          }`}
                        >
                          All compared brokers match identically across every metric in this category.
                        </td>
                      </tr>
                    ) : (
                      isOpen &&
                      visibleRows.map((row, rowIdx) => {
                        const vals = comparedBrokers.map((b) => row.getValue(b));
                        const differs = comparedBrokers.length > 1 && new Set(vals).size > 1;
                        const isEven = rowIdx % 2 === 1;
                        const isLastRow = rowIdx === visibleRows.length - 1;
                        const bottomBorder = isLastRow && isLastSection ? '' : 'border-b border-[#D6DCE5]';

                        return (
                          <tr
                            key={row.label}
                            className={`transition-colors duration-150 ${
                              onlyDifferences && differs
                                ? 'bg-[#F0F7FF]/70 hover:bg-[#E0F0FF]/70'
                                : isEven
                                  ? 'bg-[#F8FAFC] hover:bg-[#EEF4FB]'
                                  : 'bg-white hover:bg-[#EEF4FB]'
                            }`}
                          >
                            <th
                              scope="row"
                              className={`px-5 py-3.5 text-xs font-semibold text-[#1E293B] align-top border-r border-[#CBD2DC] ${bottomBorder} ${
                                isEven ? 'bg-[#F1F5F9]' : 'bg-[#F8FAFC]'
                              } ${isLastRow && isLastSection ? 'rounded-bl-lg' : ''}`}
                            >
                              <div className="leading-snug break-words">{row.label}</div>
                              {differs && comparedBrokers.length > 1 && (
                                <div className="text-[11px] font-normal text-[#1A4B84] mt-0.5">
                                  Differs across brokers
                                </div>
                              )}
                            </th>
                            {comparedBrokers.map((b, idx) => (
                              <td
                                key={b.slug}
                                className={`px-5 py-3.5 text-xs align-top border-r border-[#D6DCE5] last:border-r-0 ${bottomBorder} break-words overflow-hidden ${
                                  isLastRow && isLastSection && idx === comparedBrokers.length - 1
                                    ? 'rounded-br-lg'
                                    : ''
                                }`}
                              >
                                <FormattedCellValue
                                  value={vals[idx]}
                                  kind={row.kind}
                                  statusKey={
                                    row.kind === 'status' ? b.entityContext.eligibilityStatus : undefined
                                  }
                                />
                              </td>
                            ))}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                );
              })}
            </table>
          </div>

          {/* Mobile-Friendly Structured Comparison Cards */}
          <div className="lg:hidden space-y-6">
            {comparedBrokers.map((b) => (
              <article
                key={b.slug}
                className="bg-white border border-[#CBD2DC] rounded-lg overflow-hidden shadow-xs"
              >
                <div className="flex items-start justify-between gap-3 p-4 bg-[#F8FAFC] border-b border-[#CBD2DC]">
                  <div className="flex items-center gap-3 min-w-0">
                    <BrokerLogo
                      slug={b.slug}
                      name={b.name}
                      monogram={b.brand_monogram}
                      size="md"
                    />
                    <div className="min-w-0">
                      <h2 className="font-serif text-xl font-semibold text-[#0F1B2D] truncate">
                        {b.name}
                      </h2>
                      <p
                        className={`text-xs font-semibold ${statusColorClass(
                          b.entityContext.eligibilityStatus
                        )}`}
                      >
                        {formatEligibilityLabel(b.entityContext.eligibilityStatus)} · {selectedCountry}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveBroker(b.slug)}
                    className="p-2 text-[#64748B] hover:text-[#B42318]"
                    aria-label={`Remove ${b.name}`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {filteredSections.map((sec) => {
                  const visibleRows = sec.rows.filter((row) => {
                    if (!onlyDifferences || comparedBrokers.length < 2) return true;
                    const vals = comparedBrokers.map((br) => row.getValue(br));
                    return new Set(vals).size > 1;
                  });
                  if (visibleRows.length === 0) return null;
                  return (
                    <div key={sec.id} className="border-b border-[#CBD2DC] last:border-b-0">
                      <h3 className="px-4 py-2.5 text-xs font-semibold text-white bg-[#0F1B2D] flex items-center gap-2">
                        <span className="font-mono text-[#93C5FD]">{sec.index}.</span>
                        <span>{sec.title}</span>
                      </h3>
                      <dl className="divide-y divide-[#D6DCE5] text-xs">
                        {visibleRows.map((r, idx) => (
                          <div
                            key={r.label}
                            className={`px-4 py-3 ${idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}`}
                          >
                            <dt className="font-semibold text-[#475569] mb-1">{r.label}</dt>
                            <dd>
                              <FormattedCellValue
                                value={r.getValue(b)}
                                kind={r.kind}
                                statusKey={
                                  r.kind === 'status' ? b.entityContext.eligibilityStatus : undefined
                                }
                              />
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  );
                })}

                <div className="p-4 bg-[#F8FAFC] border-t border-[#CBD2DC]">
                  <Link
                    to={`/brokers/${b.slug}`}
                    className="inline-flex items-center justify-center gap-1.5 w-full px-4 py-2.5 text-xs font-semibold text-white bg-[#0F1B2D] hover:bg-[#1A4B84] rounded-md transition-colors"
                  >
                    <span>View Full Broker Profile</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
