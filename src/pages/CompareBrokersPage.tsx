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
import { apiGet, asArray, isAbortError, formatEligibilityLabel, statusColorClass } from '../lib/api';
import { BrokerLogo } from '../components/BrokerLogo';
import { trackEvent } from '../lib/analytics';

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
    return <span className="font-mono tabular-nums font-medium text-[#101D30] break-words">{value}</span>;
  }

  if (kind === 'list') {
    const parts = value
      .split(/,\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 1) {
      return (
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-[#101D30] leading-relaxed">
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

  return <span className="text-[#101D30] leading-relaxed break-words">{value}</span>;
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
    let cancelled = false;
    const controller = new AbortController();
    apiGet<{ brokers?: any[] }>('/api/public/brokers', null, { signal: controller.signal })
      .then((res) => {
        if (!cancelled) {
          setAllBrokers(asArray<any>(res?.brokers).map((b) => ({ slug: b.slug, name: b.name })));
        }
      })
      .catch((err) => {
        if (!cancelled && !isAbortError(err)) setAllBrokers([]);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (compareSlugs.length === 0) {
      setComparison({ brokers: [], jurisdiction: null });
      setLoading(false);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    apiGet<any>(
      `/api/public/compare?brokers=${encodeURIComponent(compareSlugs.join(','))}&country=${encodeURIComponent(selectedCountry)}`,
      null,
      { signal: controller.signal }
    )
      .then((res) => {
        if (cancelled) return;
        const list = asArray(res?.brokers);
        setComparison({
          ...(res || {}),
          brokers: list,
          jurisdiction: res?.jurisdiction || null,
        });
        if (list.length > 0) {
          trackEvent(
            'broker_comparison',
            {
              broker_slugs: compareSlugs.slice(0, 4).join(','),
              broker_count: list.length,
              selected_jurisdiction: selectedCountry || 'UNSET',
              comparison_action: 'view_comparison',
              differences_only: onlyDifferences,
            },
            { dedupWindowMs: 2500 }
          );
        }
      })
      .catch((err) => {
        if (!cancelled && !isAbortError(err)) {
          setComparison({ brokers: [], jurisdiction: null });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [compareSlugs, selectedCountry]);

  const handleAddBroker = () => {
    if (!addSlug || compareSlugs.includes(addSlug) || compareSlugs.length >= 4) return;
    const nextSlugs = [...compareSlugs, addSlug];
    setCompareSlugs(nextSlugs);
    setAddSlug('');
    trackEvent('broker_comparison', {
      broker_slugs: nextSlugs.join(','),
      broker_count: nextSlugs.length,
      selected_jurisdiction: selectedCountry || 'UNSET',
      comparison_action: 'add_broker',
      differences_only: onlyDifferences,
    });
  };

  const handleRemoveBroker = (slug: string) => {
    setCompareSlugs((prev) => prev.filter((s) => s !== slug));
  };

  const handleReplaceBroker = (oldSlug: string, newSlug: string) => {
    if (!newSlug || compareSlugs.includes(newSlug)) return;
    const nextSlugs = compareSlugs.map((s) => (s === oldSlug ? newSlug : s));
    setCompareSlugs(nextSlugs);
    trackEvent('broker_comparison', {
      broker_slugs: nextSlugs.join(','),
      broker_count: nextSlugs.length,
      selected_jurisdiction: selectedCountry || 'UNSET',
      comparison_action: 'replace_broker',
      differences_only: onlyDifferences,
    });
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
    <div className="max-w-[1280px] mx-auto px-6 py-12 space-y-6">
      {/* Editorial Header */}
      <div className="pb-6 border-b border-[#E2DDD3]">
        <div className="flex items-center gap-2.5 mb-1.5">
          <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
          <p className="text-xs font-semibold text-[#365B78]">Entity-Accurate Comparison Matrix</p>
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#101D30] text-balance">
          Compare Financial Brokers Side by Side
        </h1>
        <p className="text-sm sm:text-base text-[#334155] mt-2.5 max-w-3xl leading-relaxed">
          Every row dynamically resolves each broker’s applicable legal entity, regulatory permissions, leverage cap, and investor compensation scheme for your chosen country of residence. Unverified optional fields are labelled honestly rather than estimated.
        </p>
      </div>

      {/* Unified Controls & Section Filter Toolbar */}
      <div className="ymg-card border-t-2 border-t-[#C4A269] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <label htmlFor="cmp-country" className="text-xs font-semibold text-[#101D30] whitespace-nowrap">
                Jurisdiction
              </label>
              <select
                id="cmp-country"
                value={selectedCountry}
                onChange={(e) => setSelectedCountry(e.target.value)}
                className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-xs font-medium text-[#101D30] focus:bg-white focus:border-[#365B78] focus:outline-none"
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
              className="inline-flex items-center p-1 bg-[#EFECE5] border border-[#DDD7CB] rounded-lg"
            >
              <button
                type="button"
                onClick={() => setOnlyDifferences(false)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  !onlyDifferences
                    ? 'bg-white text-[#101D30] shadow-2xs'
                    : 'text-[#5A6577] hover:text-[#101D30]'
                }`}
              >
                All Rows
              </button>
              <button
                type="button"
                onClick={() => setOnlyDifferences(true)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  onlyDifferences
                    ? 'bg-white text-[#101D30] shadow-2xs'
                    : 'text-[#5A6577] hover:text-[#101D30]'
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
              className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-xs text-[#101D30] disabled:opacity-50 focus:bg-white focus:border-[#365B78] focus:outline-none"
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
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Broker</span>
            </button>
          </div>
        </div>

        {/* Section Filter Bar + Expand/Collapse Control */}
        <div className="pt-3 border-t border-[#EFECE5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Comparison categories">
            <button
              type="button"
              role="tab"
              aria-selected={activeSectionFilter === 'all'}
              onClick={() => setActiveSectionFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeSectionFilter === 'all'
                  ? 'bg-[#101D30] text-white'
                  : 'bg-[#F8F7F3] text-[#475569] border border-[#DDD7CB] hover:text-[#101D30] hover:border-[#C4A269]'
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
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  activeSectionFilter === sec.id
                    ? 'bg-[#101D30] text-white'
                    : 'bg-[#F8F7F3] text-[#475569] border border-[#DDD7CB] hover:text-[#101D30] hover:border-[#C4A269]'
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
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#365B78] hover:text-[#101D30] whitespace-nowrap cursor-pointer"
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
        <div className="bg-white border border-[#D8D2C6] rounded-xl overflow-hidden">
          <div className="h-36 bg-[#F8F7F3] border-b border-[#D8D2C6] animate-pulse" />
          <div className="divide-y divide-[#E2DDD3]">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-12 bg-white odd:bg-[#F8F7F3]/70 animate-pulse" />
            ))}
          </div>
        </div>
      ) : comparedBrokers.length === 0 ? (
        <div className="ymg-card p-10 text-center space-y-3">
          <h2 className="font-serif text-xl font-semibold text-[#101D30]">No brokers selected for comparison</h2>
          <p className="text-sm text-[#5A6577]">Select up to 4 brokers above or browse the directory to add profiles.</p>
          <button
            type="button"
            onClick={() => setCompareSlugs(['ig', 'interactive-brokers', 'pepperstone'])}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors cursor-pointer"
          >
            Load Sample Comparison (IG, Interactive Brokers, Pepperstone)
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Structured Bordered Comparison Matrix */}
          <div className="hidden lg:block bg-white border border-[#D4CEC2] rounded-xl shadow-[0_2px_8px_rgba(16,29,48,0.05)]">
            <table className="w-full text-left border-separate border-spacing-0 table-fixed">
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="sticky top-0 z-20 w-60 p-5 align-top bg-[#F4F1EA] border-r border-b-2 border-[#D4CEC2] rounded-tl-xl shadow-[0_2px_4px_-2px_rgba(16,29,48,0.1)]"
                  >
                    <p className="text-sm font-semibold text-[#101D30]">
                      Comparing {comparedBrokers.length} Broker{comparedBrokers.length === 1 ? '' : 's'}
                    </p>
                    <p className="text-xs text-[#475569] mt-1.5 leading-relaxed">
                      Jurisdiction: <span className="font-medium text-[#101D30]">{comparison?.jurisdiction?.flag_emoji} {comparison?.jurisdiction?.name || selectedCountry}</span>
                    </p>
                    <p className="text-[11px] text-[#5A6577] mt-1">
                      Client category: Retail
                    </p>
                    {onlyDifferences && (
                      <p className="text-[11px] font-medium text-[#365B78] mt-3 pt-2.5 border-t border-[#D4CEC2]">
                        Showing differing attributes only
                      </p>
                    )}
                  </th>
                  {comparedBrokers.map((b, colIdx) => (
                    <th
                      key={b.slug}
                      scope="col"
                      className={`sticky top-0 z-20 p-5 align-top bg-white border-r border-b-2 border-[#D4CEC2] last:border-r-0 shadow-[0_2px_4px_-2px_rgba(16,29,48,0.1)] ${
                        colIdx === comparedBrokers.length - 1 ? 'rounded-tr-xl' : ''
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
                              className="font-serif text-lg font-semibold text-[#101D30] hover:text-[#365B78] block truncate transition-colors"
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
                          className="p-1.5 rounded-lg text-[#5A6577] hover:text-[#B42318] hover:bg-[#FEF2F2] transition-colors shrink-0 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <p className="text-[11px] text-[#5A6577] mb-3 truncate">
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
                          className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-2.5 py-1.5 text-xs text-[#334155] focus:bg-white focus:border-[#365B78] focus:outline-none"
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
                          className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors whitespace-nowrap"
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
                    <tr className="bg-[#101D30] text-white">
                      <td colSpan={comparedBrokers.length + 1} className="p-0 border-b border-[#1E2E45]">
                        <button
                          type="button"
                          onClick={() => toggleSection(section.id)}
                          className="w-full flex items-center justify-between px-5 py-3 text-left hover:bg-[#182B44] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5 text-xs font-semibold tracking-wide">
                            <span className="font-mono text-[#E5CFA3]">{section.index}.</span>
                            <span>{section.title}</span>
                          </span>
                          <span className="flex items-center gap-3 text-[11px] text-[#CBD5E1] font-mono tabular-nums">
                            <span>
                              {visibleRows.length} {visibleRows.length === 1 ? 'metric' : 'metrics'}
                            </span>
                            {isOpen ? (
                              <ChevronDown className="w-4 h-4 text-[#E5CFA3]" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-[#E5CFA3]" />
                            )}
                          </span>
                        </button>
                      </td>
                    </tr>

                    {isOpen && visibleRows.length === 0 ? (
                      <tr className="bg-[#F8F7F3]">
                        <td
                          colSpan={comparedBrokers.length + 1}
                          className={`px-5 py-4 text-xs text-[#5A6577] italic text-center ${
                            isLastSection ? '' : 'border-b border-[#D4CEC2]'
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
                        const bottomBorder = isLastRow && isLastSection ? '' : 'border-b border-[#E2DDD3]';

                        return (
                          <tr
                            key={row.label}
                            className={`transition-colors duration-150 ${
                              onlyDifferences && differs
                                ? 'bg-[#365B78]/[0.06] hover:bg-[#365B78]/[0.11]'
                                : isEven
                                  ? 'bg-[#F8F7F3] hover:bg-[#F1EEE7]'
                                  : 'bg-white hover:bg-[#F5F2EC]'
                            }`}
                          >
                            <th
                              scope="row"
                              className={`px-5 py-3.5 text-xs font-semibold text-[#101D30] align-top border-r border-[#D4CEC2] ${bottomBorder} ${
                                isEven ? 'bg-[#F2EFE8]' : 'bg-[#FAF9F5]'
                              } ${isLastRow && isLastSection ? 'rounded-bl-xl' : ''}`}
                            >
                              <div className="leading-snug break-words">{row.label}</div>
                              {differs && comparedBrokers.length > 1 && (
                                <div className="text-[11px] font-normal text-[#365B78] mt-0.5">
                                  Differs across brokers
                                </div>
                              )}
                            </th>
                            {comparedBrokers.map((b, idx) => (
                              <td
                                key={b.slug}
                                className={`px-5 py-3.5 text-xs align-top border-r border-[#E2DDD3] last:border-r-0 ${bottomBorder} break-words overflow-hidden ${
                                  isLastRow && isLastSection && idx === comparedBrokers.length - 1
                                    ? 'rounded-br-xl'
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
                className="bg-white border border-[#D4CEC2] rounded-xl overflow-hidden shadow-xs"
              >
                <div className="flex items-start justify-between gap-3 p-4 bg-[#F8F7F3] border-b border-[#D4CEC2]">
                  <div className="flex items-center gap-3 min-w-0">
                    <BrokerLogo
                      slug={b.slug}
                      name={b.name}
                      monogram={b.brand_monogram}
                      size="md"
                    />
                    <div className="min-w-0">
                      <h2 className="font-serif text-xl font-semibold text-[#101D30] truncate">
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
                    className="p-2 text-[#5A6577] hover:text-[#B42318]"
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
                    <div key={sec.id} className="border-b border-[#D4CEC2] last:border-b-0">
                      <h3 className="px-4 py-2.5 text-xs font-semibold text-white bg-[#101D30] flex items-center gap-2">
                        <span className="font-mono text-[#E5CFA3]">{sec.index}.</span>
                        <span>{sec.title}</span>
                      </h3>
                      <dl className="divide-y divide-[#E2DDD3] text-xs">
                        {visibleRows.map((r, idx) => (
                          <div
                            key={r.label}
                            className={`px-4 py-3 ${idx % 2 === 1 ? 'bg-[#F8F7F3]' : 'bg-white'}`}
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

                <div className="p-4 bg-[#F8F7F3] border-t border-[#D4CEC2]">
                  <Link
                    to={`/brokers/${b.slug}`}
                    className="inline-flex items-center justify-center gap-1.5 w-full px-4 py-2.5 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors"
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
