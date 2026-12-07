import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Scale, SlidersHorizontal } from 'lucide-react';
import { useYmg, usePageMeta } from '../context/YmgContext';
import {
  apiGet,
  asArray,
  formatAdmissionLabel,
  formatEligibilityLabel,
  statusColorClass,
} from '../lib/api';
import { BrokerLogo } from '../components/BrokerLogo';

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

    apiGet<{ brokers?: any[] }>(`/api/public/brokers?${params.toString()}`)
      .then((res) => setBrokers(asArray(res?.brokers)))
      .catch(() => setBrokers([]))
      .finally(() => setLoading(false));
  }, [filterByCountry, selectedCountry, product, platform, admission, includeCandidates, search, sort]);

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-10">
      <div className="pb-8 border-b border-[#E2DED6]">
        <p className="text-xs font-medium text-[#1A4B84] mb-1">Global &amp; Regional Broker Registry</p>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#0F1B2D]">
          Financial Broker Directory
        </h1>
        <p className="text-sm sm:text-base text-[#374151] mt-2 max-w-3xl">
          Every listing distinguishes between Verified Comparison Profiles, Informational Listings, and Research Candidates. Regulatory permissions are mapped to specific legal entities — never generalised across corporate groups.
        </p>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-[#E2DED6] rounded-md p-5 mt-6 space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0F1B2D]">
            <SlidersHorizontal className="w-4 h-4 text-[#1A4B84]" />
            <span>Filter Directory</span>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[#374151] cursor-pointer">
            <input
              type="checkbox"
              checked={filterByCountry}
              onChange={(e) => setFilterByCountry(e.target.checked)}
              className="rounded border-[#D8D3C8]"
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
            className="bg-[#F9F8F6] border border-[#D8D3C8] rounded px-3 py-2 text-xs text-[#0F1B2D]"
          />
          <select
            aria-label="Jurisdiction context"
            value={selectedCountry}
            onChange={(e) => setSelectedCountry(e.target.value)}
            className="bg-[#F9F8F6] border border-[#D8D3C8] rounded px-3 py-2 text-xs text-[#0F1B2D]"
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
            className="bg-[#F9F8F6] border border-[#D8D3C8] rounded px-3 py-2 text-xs text-[#0F1B2D]"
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
            className="bg-[#F9F8F6] border border-[#D8D3C8] rounded px-3 py-2 text-xs text-[#0F1B2D]"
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
            className="bg-[#F9F8F6] border border-[#D8D3C8] rounded px-3 py-2 text-xs text-[#0F1B2D]"
          >
            <option value="relevance">Sort: Relevance &amp; Verification</option>
            <option value="entities">Sort: Most Verified Entities</option>
            <option value="founded">Sort: Longest Track Record</option>
            <option value="min_deposit">Sort: Lowest Minimum Deposit</option>
            <option value="name">Sort: Name (A–Z)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F1EFEA] text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <select
              aria-label="Admission tier"
              value={admission}
              onChange={(e) => setAdmission(e.target.value)}
              className="bg-white border border-[#D8D3C8] rounded px-2.5 py-1 text-xs text-[#0F1B2D]"
            >
              <option value="">All Published Tiers</option>
              <option value="verified_comparison">Verified Comparison Profiles</option>
              <option value="informational_listing">Informational Listings</option>
              <option value="research_candidate">Research Candidates</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-[#5B6472] cursor-pointer">
              <input
                type="checkbox"
                checked={includeCandidates}
                onChange={(e) => setIncludeCandidates(e.target.checked)}
              />
              <span>Include unverified research candidates</span>
            </label>
          </div>
          <p className="font-mono tabular-nums text-[#5B6472]">
            Showing {brokers.length} broker{brokers.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Results List */}
      {loading ? (
        <div className="space-y-4 mt-6">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-36 bg-white border border-[#E2DED6] rounded-md animate-pulse" />
          ))}
        </div>
      ) : brokers.length === 0 ? (
        <div className="mt-6 bg-white border border-[#E2DED6] rounded-md p-10 text-center">
          <p className="font-serif text-xl font-semibold text-[#0F1B2D]">
            No brokers match the selected criteria
          </p>
          <p className="text-sm text-[#5B6472] mt-2">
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
            className="mt-4 px-4 py-2 text-xs font-medium text-white bg-[#0F1B2D] rounded-md"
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
                className="bg-white border border-[#E2DED6] rounded-md p-6 hover:border-[#C5BFB2] transition-colors"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
                  <div className="space-y-3 flex-1">
                    <div className="flex items-center gap-3">
                      <BrokerLogo
                        slug={b.slug}
                        name={b.name}
                        monogram={b.brand_monogram}
                        size="md"
                      />
                      <div>
                        <h2 className="font-serif text-xl font-semibold text-[#0F1B2D]">
                          <Link to={`/brokers/${b.slug}`} className="hover:text-[#1A4B84]">
                            {b.name}
                          </Link>
                        </h2>
                        <p className="text-xs text-[#5B6472]">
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

                    <p className="text-sm text-[#374151] leading-relaxed max-w-3xl">{b.overview}</p>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#F1EFEA] text-xs">
                      <div>
                        <p className="text-[#5B6472]">Status in {selectedCountry}</p>
                        <p className={`font-semibold mt-0.5 ${statusColorClass(ctx?.eligibilityStatus || 'unverified')}`}>
                          {ctx ? formatEligibilityLabel(ctx.eligibilityStatus) : 'Unverified'}
                        </p>
                        <p className="text-[#5B6472] mt-0.5">{ctx?.applicableLegalEntity}</p>
                      </div>
                      <div>
                        <p className="text-[#5B6472]">Verified Regulators ({b.entitiesCount} entities)</p>
                        <p className="font-mono text-[#0F1B2D] mt-0.5">
                          {b.regulators.length > 0 ? b.regulators.join(' · ') : 'Pending verification'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#5B6472]">Platforms &amp; Minimum Deposit</p>
                        <p className="text-[#0F1B2D] mt-0.5">
                          {b.minDeposit !== null ? `${b.minDepositCurrency} ${b.minDeposit}` : 'Not verified'} ·{' '}
                          {b.platforms.length > 0 ? b.platforms.slice(0, 2).join(', ') : 'Not verified'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-3 shrink-0 lg:w-44 lg:border-l lg:border-[#F1EFEA] lg:pl-5">
                    <Link
                      to={`/brokers/${b.slug}`}
                      className="w-full text-center px-4 py-2 text-xs font-semibold text-white bg-[#0F1B2D] hover:bg-[#1A4B84] rounded-md transition-colors whitespace-nowrap"
                    >
                      View Broker Profile
                    </Link>
                    <button
                      type="button"
                      onClick={() => toggleCompareSlug(b.slug)}
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                        inCompare
                          ? 'bg-[#1A4B84]/10 border-[#1A4B84] text-[#1A4B84]'
                          : 'bg-white border-[#D8D3C8] text-[#0F1B2D] hover:border-[#0F1B2D]'
                      }`}
                    >
                      <Scale className="w-3.5 h-3.5" />
                      <span>{inCompare ? 'In Comparison' : 'Compare Broker'}</span>
                    </button>
                    <p className="text-[11px] font-mono text-[#5B6472]">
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
