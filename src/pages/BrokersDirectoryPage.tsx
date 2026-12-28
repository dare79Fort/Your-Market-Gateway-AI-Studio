import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Scale, SlidersHorizontal } from 'lucide-react';
import { useYmg, usePageMeta } from '../context/YmgContext';
import {
  apiGet,
  asArray,
  isAbortError,
  formatAdmissionLabel,
  formatEligibilityLabel,
  statusColorClass,
} from '../lib/api';
import { BrokerLogo } from '../components/BrokerLogo';
import { trackEvent } from '../lib/analytics';

export function BrokersDirectoryPage() {
  usePageMeta(
    'Global Financial Broker Directory',
    'Filter and explore global and regional financial brokers by jurisdiction, regulatory authority, financial product, trading platform, and admission verification status.'
  );

  const { jurisdictions, selectedCountry, setSelectedCountry, compareSlugs, toggleCompareSlug } = useYmg();
  const [filterByCountry, setFilterByCountry] = useState(false);
  const [product, setProduct] = useState('');
  const [platform, setPlatform] = useState('');
  const [admission, setAdmission] = useState('');
  const [includeCandidates, setIncludeCandidates] = useState(false);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('relevance');
  const [brokers, setBrokers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const hasInteractedRef = useRef(false);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (filterByCountry && selectedCountry) {
      params.set('country', selectedCountry);
      params.set('onlyVerifiedForCountry', 'true');
    } else if (selectedCountry) {
      params.set('country', selectedCountry);
      params.set('onlyVerifiedForCountry', 'false');
    }
    if (product) params.set('product', product);
    if (platform) params.set('platform', platform);
    if (admission) params.set('admission', admission);
    if (includeCandidates) params.set('includeCandidates', 'true');
    if (search.trim()) params.set('q', search.trim());
    params.set('sort', sort);

    let active = true;
    const controller = new AbortController();
    let trackTimer: number | null = null;

    apiGet<{ brokers?: any[] }>(`/api/public/brokers?${params.toString()}`, null, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!active) return;
        const list = asArray(res?.brokers);
        setBrokers(list);
        if (product || platform || admission || search.trim().length >= 2 || filterByCountry) {
          hasInteractedRef.current = true;
          trackTimer = window.setTimeout(() => {
            if (!active) return;
            trackEvent(
              'broker_search',
              {
                search_surface: 'broker_directory',
                selected_jurisdiction: selectedCountry || 'UNSET',
                product_filter: product || 'all',
                platform_filter: platform || 'all',
                admission_filter: admission || 'all',
                has_text_query: search.trim().length >= 2,
                results_count: list.length,
              },
              { dedupWindowMs: 2500 }
            );
          }, 700);
        }
      })
      .catch((err) => {
        if (active && !isAbortError(err)) setBrokers([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
      if (trackTimer !== null) window.clearTimeout(trackTimer);
    };
  }, [filterByCountry, selectedCountry, product, platform, admission, includeCandidates, search, sort]);

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-12">
      <div className="pb-8 border-b border-[#E2DDD3]">
        <div className="flex items-center gap-2.5 mb-1.5">
          <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
          <p className="text-xs font-semibold text-[#365B78]">Global &amp; Regional Broker Registry</p>
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#101D30]">
          Financial Broker Directory
        </h1>
        <p className="text-sm sm:text-base text-[#334155] mt-2.5 max-w-3xl leading-relaxed">
          Every listing distinguishes between Verified Comparison Profiles, Informational Listings, and Research Candidates. Regulatory permissions are mapped to specific legal entities — never generalised across corporate groups.
        </p>
      </div>

      {/* Filter Bar */}
      <div className="ymg-card border-t-2 border-t-[#C4A269] p-5 mt-7 space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#101D30]">
            <SlidersHorizontal className="w-4 h-4 text-[#365B78]" />
            <span>Filter Directory</span>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
            <input
              type="checkbox"
              checked={filterByCountry}
              onChange={(e) => setFilterByCountry(e.target.checked)}
              className="rounded border-[#D8D2C6] accent-[#365B78]"
            />
            <span>Only show brokers mapped for {selectedCountry}</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by broker name or city..."
            className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-xs text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
          />
          <select
            aria-label="Jurisdiction context"
            value={selectedCountry}
            onChange={(e) => setSelectedCountry(e.target.value)}
            className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-xs text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
          >
            {jurisdictions.map((j) => (
              <option key={j.iso2} value={j.iso2}>
                Context: {j.flag_emoji} {j.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Financial Product"
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-xs text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
          >
            <option value="">All Financial Products</option>
            <option value="forex">Forex</option>
            <option value="cfds">CFDs</option>
            <option value="equities">Equities (Cash Shares)</option>
            <option value="etfs">ETFs</option>
            <option value="indices">Indices</option>
            <option value="commodities">Commodities</option>
            <option value="futures-options">Futures &amp; Options</option>
            <option value="bonds">Bonds</option>
          </select>
          <select
            aria-label="Trading Platform"
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-xs text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
          >
            <option value="">All Platforms</option>
            <option value="metatrader 4">MetaTrader 4 (MT4)</option>
            <option value="metatrader 5">MetaTrader 5 (MT5)</option>
            <option value="ctrader">cTrader</option>
            <option value="tradingview">TradingView</option>
            <option value="proprietary">Proprietary Web/Mobile</option>
            <option value="trader workstation">Trader Workstation (TWS)</option>
          </select>
          <select
            aria-label="Sort brokers"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-xs text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
          >
            <option value="relevance">Sort: Relevance &amp; Verification</option>
            <option value="entities">Sort: Most Verified Entities</option>
            <option value="founded">Sort: Longest Track Record</option>
            <option value="min_deposit">Sort: Lowest Minimum Deposit</option>
            <option value="name">Sort: Name (A–Z)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#EFECE5] text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <select
              aria-label="Admission tier"
              value={admission}
              onChange={(e) => setAdmission(e.target.value)}
              className="bg-white border border-[#D8D2C6] rounded-lg px-2.5 py-1.5 text-xs text-[#101D30] focus:border-[#365B78]"
            >
              <option value="">All Published Tiers</option>
              <option value="verified_comparison">Verified Comparison Profiles</option>
              <option value="informational_listing">Informational Listings</option>
              <option value="research_candidate">Research Candidates</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-[#5A6577] cursor-pointer">
              <input
                type="checkbox"
                checked={includeCandidates}
                onChange={(e) => setIncludeCandidates(e.target.checked)}
                className="accent-[#365B78]"
              />
              <span>Include unverified research candidates</span>
            </label>
          </div>
          <p className="font-mono tabular-nums text-[#5A6577]">
            Showing {brokers.length} broker{brokers.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Results List */}
      {loading ? (
        <div className="space-y-4 mt-6">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-36 bg-white border border-[#E2DDD3] rounded-xl animate-pulse" />
          ))}
        </div>
      ) : brokers.length === 0 ? (
        <div className="mt-6 ymg-card p-10 text-center">
          <p className="font-serif text-xl font-semibold text-[#101D30]">
            No brokers match the selected criteria
          </p>
          <p className="text-sm text-[#5A6577] mt-2">
            Try unchecking the strict jurisdiction filter or clearing product/platform constraints to explore our wider international database.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilterByCountry(false);
              setProduct('');
              setPlatform('');
              setAdmission('');
              setSearch('');
            }}
            className="mt-4 px-4.5 py-2 text-xs font-medium text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-4 mt-6">
          {brokers.map((b) => {
            const ctx = b.jurisdictionContext;
            const inCompare = compareSlugs.includes(b.slug);
            return (
              <article
                key={b.slug}
                className="ymg-card ymg-card-interactive p-6"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
                  <div className="space-y-3 flex-1">
                    <div className="flex items-center gap-3.5">
                      <BrokerLogo
                        slug={b.slug}
                        name={b.name}
                        monogram={b.brand_monogram}
                        size="md"
                      />
                      <div>
                        <h2 className="font-serif text-xl font-semibold text-[#101D30]">
                          <Link to={`/brokers/${b.slug}`} className="hover:text-[#365B78] transition-colors">
                            {b.name}
                          </Link>
                        </h2>
                        <p className="text-xs text-[#5A6577] mt-0.5">
                          <span className={`font-semibold ${statusColorClass(b.admission_status)}`}>
                            {formatAdmissionLabel(b.admission_status)}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>{b.headquarters}</span>
                          <span aria-hidden="true"> · </span>
                          <span>Est. {b.founded_year || 'N/A'}</span>
                          {b.public_listing && b.public_listing !== 'Privately held' && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono">{b.public_listing}</span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <p className="text-sm text-[#334155] leading-relaxed max-w-3xl">{b.overview}</p>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3.5 border-t border-[#EFECE5] text-xs">
                      <div>
                        <p className="text-[#5A6577]">Status in {selectedCountry}</p>
                        <p className={`font-semibold mt-0.5 ${statusColorClass(ctx?.eligibilityStatus || 'unverified')}`}>
                          {ctx ? formatEligibilityLabel(ctx.eligibilityStatus) : 'Unverified'}
                        </p>
                        <p className="text-[#5A6577] mt-0.5">{ctx?.applicableLegalEntity}</p>
                        {ctx?.eligibilityStatus === 'verified_available' && (
                          <p className={`text-[11px] mt-0.5 font-medium ${ctx.isLocallyRegulated ? 'text-[#146C43]' : 'text-[#365B78]'}`}>
                            {ctx.isLocallyRegulated
                              ? `Locally regulated (${ctx.regulator})`
                              : `Cross-border overseas entity (${ctx.entityHomeCountry || ctx.regulator})`}
                          </p>
                        )}
                      </div>
                      <div>
                        <p className="text-[#5A6577]">Verified Regulators ({b.entitiesCount} entities)</p>
                        <p className="font-mono text-[#101D30] mt-0.5">
                          {b.regulators.length > 0 ? b.regulators.join(' · ') : 'Pending verification'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#5A6577]">Platforms &amp; Minimum Deposit</p>
                        <p className="text-[#101D30] mt-0.5">
                          {b.minDeposit !== null ? `${b.minDepositCurrency} ${b.minDeposit}` : 'Not verified'} ·{' '}
                          {b.platforms.length > 0 ? b.platforms.slice(0, 2).join(', ') : 'Not verified'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-3 shrink-0 lg:w-44 lg:border-l lg:border-[#EFECE5] lg:pl-5">
                    <Link
                      to={`/brokers/${b.slug}`}
                      className="w-full text-center px-4 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors whitespace-nowrap"
                    >
                      View Broker Profile
                    </Link>
                    <button
                      type="button"
                      onClick={() => toggleCompareSlug(b.slug)}
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                        inCompare
                          ? 'bg-[#365B78]/10 border-[#365B78] text-[#365B78]'
                          : 'bg-white border-[#D8D2C6] text-[#101D30] hover:border-[#C4A269]'
                      }`}
                    >
                      <Scale className="w-3.5 h-3.5 text-[#C4A269]" />
                      <span>{inCompare ? 'In Comparison' : 'Compare Broker'}</span>
                    </button>
                    <p className="text-[11px] font-mono text-[#5A6577]">
                      Verified: {b.verification_date || 'Pending'}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
