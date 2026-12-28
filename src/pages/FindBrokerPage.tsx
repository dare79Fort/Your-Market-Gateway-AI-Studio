import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Scale, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { useYmg, usePageMeta } from '../context/YmgContext';
import { apiGet, asArray, isAbortError, formatEligibilityLabel, statusColorClass } from '../lib/api';
import { BrokerLogo } from '../components/BrokerLogo';
import { trackEvent } from '../lib/analytics';

export function FindBrokerPage() {
  usePageMeta(
    'Find a Broker — Jurisdiction-Aware Discovery Engine',
    'Identify regulated financial brokers relevant to your country of residence, financial products, trading platforms, and account preferences.'
  );

  const [searchParams, setSearchParams] = useSearchParams();
  const { jurisdictions, selectedCountry, setSelectedCountry, compareSlugs, toggleCompareSlug } = useYmg();

  const initialUrlCountryRef = useRef<string>(
    (() => {
      const raw = searchParams.get('country')?.trim().toUpperCase() || '';
      return /^[A-Z]{2}$/.test(raw) ? raw : '';
    })()
  );
  const didSyncInitialUrlCountryRef = useRef(false);
  const prevSelectedCountryRef = useRef(selectedCountry);

  const [country, setCountry] = useState(
    () => initialUrlCountryRef.current || selectedCountry || 'GB'
  );
  const [product, setProduct] = useState(searchParams.get('product') || 'forex');
  const [experience, setExperience] = useState('intermediate');
  const [platform, setPlatform] = useState('');
  const [currency, setCurrency] = useState('');
  const [islamic, setIslamic] = useState(false);
  const [demo, setDemo] = useState(false);
  const [automated, setAutomated] = useState(false);

  const [results, setResults] = useState<any[]>([]);
  const [jurisdictionInfo, setJurisdictionInfo] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (didSyncInitialUrlCountryRef.current) return;
    didSyncInitialUrlCountryRef.current = true;
    const initialUrlCountry = initialUrlCountryRef.current;
    if (initialUrlCountry && initialUrlCountry !== selectedCountry) {
      setSelectedCountry(initialUrlCountry);
    }
  }, [selectedCountry, setSelectedCountry]);

  useEffect(() => {
    if (prevSelectedCountryRef.current === selectedCountry) return;
    prevSelectedCountryRef.current = selectedCountry;
    if (selectedCountry && selectedCountry !== country) {
      setCountry(selectedCountry);
    }
  }, [selectedCountry, country]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    const params = new URLSearchParams();
    params.set('country', country);
    if (product) params.set('product', product);
    if (platform) params.set('platform', platform);
    if (currency) params.set('currency', currency);
    if (islamic) params.set('islamic', 'true');
    if (demo) params.set('demo', 'true');
    if (automated) params.set('automated', 'true');
    params.set('onlyVerifiedForCountry', 'true');

    setSearchParams(
      { country, ...(product ? { product } : {}) },
      { replace: true }
    );

    setLoading(true);
    apiGet<{ brokers?: any[]; selectedJurisdiction?: any }>(
      `/api/public/brokers?${params.toString()}`,
      null,
      { signal: controller.signal }
    )
      .then((res) => {
        if (cancelled) return;
        const list = asArray(res?.brokers);
        setResults(list);
        setJurisdictionInfo(res?.selectedJurisdiction || null);
        trackEvent(
          'broker_search',
          {
            search_surface: 'find_a_broker',
            selected_jurisdiction: country || 'UNSET',
            product_filter: product || 'all',
            platform_filter: platform || 'all',
            has_text_query: false,
            results_count: list.length,
          },
          { dedupWindowMs: 2500 }
        );
      })
      .catch((err) => {
        if (cancelled || isAbortError(err)) return;
        setResults([]);
        setJurisdictionInfo(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [country, product, platform, currency, islamic, demo, automated, setSearchParams]);

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-12">
      <div className="pb-8 border-b border-[#E2DDD3]">
        <div className="flex items-center gap-2.5 mb-1.5">
          <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
          <p className="text-xs font-semibold text-[#365B78]">Guided Informational Discovery</p>
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#101D30]">
          Find a Broker by Jurisdiction &amp; Product
        </h1>
        <p className="text-sm sm:text-base text-[#334155] mt-2.5 max-w-3xl leading-relaxed">
          Specify your country of residence and market preferences to view brokers with verified legal entities and product permissions. Discovery results are purely factual and informational — never personalised investment advice.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-8 items-start">
        {/* Preferences Panel */}
        <aside className="lg:col-span-4 ymg-card border-t-2 border-t-[#C4A269] p-6 space-y-5">
          <h2 className="font-serif text-lg font-semibold text-[#101D30]">Your Circumstances</h2>

          <div>
            <label htmlFor="disc-country" className="block text-xs font-semibold text-[#101D30] mb-1.5">
              1. Country of Residence (Manual Override)
            </label>
            <select
              id="disc-country"
              value={country}
              onChange={(e) => {
                setCountry(e.target.value);
                setSelectedCountry(e.target.value);
              }}
              className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-sm text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
            >
              {jurisdictions.map((j) => (
                <option key={j.iso2} value={j.iso2}>
                  {j.flag_emoji} {j.name} ({j.iso2})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="disc-product" className="block text-xs font-semibold text-[#101D30] mb-1.5">
              2. Financial Product of Interest
            </label>
            <select
              id="disc-product"
              value={product}
              onChange={(e) => setProduct(e.target.value)}
              className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-sm text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
            >
              <option value="">Any Verified Product</option>
              <option value="forex">Forex (Spot &amp; Margin FX)</option>
              <option value="cfds">Contracts for Difference (CFDs)</option>
              <option value="equities">Equities (Cash Shares)</option>
              <option value="etfs">ETFs</option>
              <option value="indices">Stock Market Indices</option>
              <option value="commodities">Commodities</option>
              <option value="precious-metals">Precious Metals</option>
              <option value="bonds">Bonds</option>
              <option value="futures-options">Futures &amp; Options</option>
              <option value="crypto-derivatives">Crypto Derivatives (Where Permitted)</option>
            </select>
          </div>

          <div>
            <label htmlFor="disc-experience" className="block text-xs font-semibold text-[#101D30] mb-1.5">
              3. Trading Experience Context
            </label>
            <select
              id="disc-experience"
              value={experience}
              onChange={(e) => setExperience(e.target.value)}
              className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-sm text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
            >
              <option value="beginner">New / Learning Markets (prioritise demo &amp; education)</option>
              <option value="intermediate">Active Retail Trader</option>
              <option value="advanced">Experienced / Multi-Asset &amp; API</option>
            </select>
          </div>

          <div>
            <label htmlFor="disc-platform" className="block text-xs font-semibold text-[#101D30] mb-1.5">
              4. Preferred Trading Platform
            </label>
            <select
              id="disc-platform"
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
              className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-sm text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
            >
              <option value="">No Preference</option>
              <option value="metatrader 4">MetaTrader 4 (MT4)</option>
              <option value="metatrader 5">MetaTrader 5 (MT5)</option>
              <option value="ctrader">cTrader</option>
              <option value="tradingview">TradingView</option>
              <option value="proprietary">Proprietary Web / Mobile</option>
              <option value="trader workstation">Trader Workstation (TWS)</option>
            </select>
          </div>

          <div>
            <label htmlFor="disc-currency" className="block text-xs font-semibold text-[#101D30] mb-1.5">
              5. Account Base Currency
            </label>
            <select
              id="disc-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-sm text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
            >
              <option value="">Any Supported Currency</option>
              <option value="GBP">GBP — British Pound</option>
              <option value="USD">USD — US Dollar</option>
              <option value="EUR">EUR — Euro</option>
              <option value="AUD">AUD — Australian Dollar</option>
              <option value="SGD">SGD — Singapore Dollar</option>
              <option value="CHF">CHF — Swiss Franc</option>
              <option value="CAD">CAD — Canadian Dollar</option>
              <option value="JPY">JPY — Japanese Yen</option>
              <option value="ZAR">ZAR — South African Rand</option>
              <option value="KES">KES — Kenyan Shilling</option>
              <option value="INR">INR — Indian Rupee</option>
            </select>
          </div>

          <fieldset className="space-y-2.5 pt-3 border-t border-[#EFECE5]">
            <legend className="text-xs font-semibold text-[#101D30] mb-1">6. Account Features</legend>
            <label className="flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
              <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} className="accent-[#365B78]" />
              <span>Demo / Paper Trading Account</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
              <input type="checkbox" checked={islamic} onChange={(e) => setIslamic(e.target.checked)} className="accent-[#365B78]" />
              <span>Islamic (Swap-Free) Account Option</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
              <input type="checkbox" checked={automated} onChange={(e) => setAutomated(e.target.checked)} className="accent-[#365B78]" />
              <span>Automated / API Trading Support</span>
            </label>
          </fieldset>
        </aside>

        {/* Results Pane */}
        <div className="lg:col-span-8 space-y-5">
          {/* Jurisdiction & Product Regulatory Notice */}
          {jurisdictionInfo && (
            <div className="ymg-card p-5 text-xs text-[#334155] space-y-2">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <p className="font-semibold text-sm text-[#101D30]">
                  {jurisdictionInfo.flag_emoji} {jurisdictionInfo.name} Regulatory Context
                </p>
                <Link
                  to={`/countries/${jurisdictionInfo.slug}`}
                  className="text-[#365B78] hover:text-[#101D30] font-medium hover:underline transition-colors"
                >
                  Full {jurisdictionInfo.name} Guide →
                </Link>
              </div>
              <p className="leading-relaxed">{jurisdictionInfo.cfd_regulation}</p>
              {country === 'US' && product === 'cfds' && (
                <p className="flex items-start gap-2 text-[#B42318] font-medium pt-1">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Over-the-counter CFDs are prohibited for US retail investors. Select Forex, Equities, or Futures &amp; Options to view US-regulated firms.</span>
                </p>
              )}
              {country === 'GB' && product === 'crypto-derivatives' && (
                <p className="flex items-start gap-2 text-[#B42318] font-medium pt-1">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>The UK FCA permanently prohibits the sale of crypto-asset derivatives (including crypto CFDs) to UK retail consumers.</span>
                </p>
              )}
              {experience === 'beginner' && (
                <p className="flex items-start gap-2 text-[#365B78] pt-1">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>New to financial markets? Consider testing demo accounts and reading our <Link to="/education/why-your-brokers-legal-entity-matters" className="underline">Legal Entity &amp; Risk Guide</Link> before funding any brokerage account.</span>
                </p>
              )}
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-40 bg-white border border-[#E2DDD3] rounded-xl animate-pulse" />
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="ymg-card p-8 space-y-3">
              <h3 className="font-serif text-xl font-semibold text-[#101D30]">
                No verified brokers match this exact jurisdiction and product combination
              </h3>
              <p className="text-sm text-[#334155] leading-relaxed">
                This may be because the selected financial product is restricted in {jurisdictionInfo?.name || country}, because your selected jurisdiction is currently in research-only status, or because no verified entity matches every platform/currency constraint.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPlatform('');
                    setCurrency('');
                    setIslamic(false);
                    setDemo(false);
                    setAutomated(false);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors cursor-pointer"
                >
                  Clear Feature Filters
                </button>
                <Link
                  to="/brokers"
                  className="px-4 py-2 text-xs font-medium border border-[#D8D2C6] hover:border-[#365B78] text-[#101D30] rounded-lg transition-colors"
                >
                  Browse Full Global Directory
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-[#5A6577] font-mono tabular-nums">
                {results.length} informational match{results.length === 1 ? '' : 'es'} for {jurisdictionInfo?.name || country}
              </p>
              {results.map((b) => {
                const ctx = b.jurisdictionContext;
                const inCompare = compareSlugs.includes(b.slug);
                return (
                  <article
                    key={b.slug}
                    className="ymg-card ymg-card-interactive p-6 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="flex items-center gap-3.5">
                        <BrokerLogo
                          slug={b.slug}
                          name={b.name}
                          monogram={b.brand_monogram}
                          size="md"
                        />
                        <div>
                          <h3 className="font-serif text-xl font-semibold text-[#101D30]">
                            <Link to={`/brokers/${b.slug}`} className="hover:text-[#365B78] transition-colors">
                              {b.name}
                            </Link>
                          </h3>
                          <p className="text-xs text-[#5A6577] mt-0.5">
                            <span className={`font-semibold ${statusColorClass(ctx?.eligibilityStatus || 'unverified')}`}>
                              {formatEligibilityLabel(ctx?.eligibilityStatus || 'unverified')}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>{ctx?.applicableLegalEntity}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono">{ctx?.regulator} {ctx?.licenceNumber}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleCompareSlug(b.slug)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
                            inCompare
                              ? 'bg-[#365B78]/10 border-[#365B78] text-[#365B78]'
                              : 'border-[#D8D2C6] text-[#101D30] hover:border-[#C4A269]'
                          }`}
                        >
                          <Scale className="w-3.5 h-3.5 text-[#C4A269]" />
                          <span>{inCompare ? 'Selected' : 'Compare'}</span>
                        </button>
                        <Link
                          to={`/brokers/${b.slug}`}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg whitespace-nowrap transition-colors"
                        >
                          View Profile
                        </Link>
                      </div>
                    </div>

                    {/* Transparent "Why this broker appears" explanation */}
                    <div className="bg-[#F8F7F3] border border-[#E7E2D8] rounded-lg p-3.5 text-xs space-y-1.5">
                      <p className="font-semibold text-[#101D30]">Why this broker appears in your results:</p>
                      <p className="text-[#334155]">{ctx?.explanation}</p>
                      {b.matchReasons?.length > 0 && (
                        <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[#146C43]">
                          {b.matchReasons.map((r: string, i: number) => (
                            <li key={i} className="inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>{r}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs pt-2.5 border-t border-[#EFECE5]">
                      <div>
                        <dt className="text-[#5A6577]">Leverage Cap ({country})</dt>
                        <dd className="font-mono text-[#101D30] mt-0.5">{ctx?.leverageCap || 'Not verified'}</dd>
                      </div>
                      <div>
                        <dt className="text-[#5A6577]">Min. Deposit</dt>
                        <dd className="font-mono tabular-nums text-[#101D30] mt-0.5">
                          {b.minDeposit !== null ? `${b.minDepositCurrency} ${b.minDeposit}` : 'Not verified'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5A6577]">Typical EUR/USD</dt>
                        <dd className="font-mono text-[#101D30] mt-0.5">{b.typicalSpreadEurUsd}</dd>
                      </div>
                      <div>
                        <dt className="text-[#5A6577]">Demo / Islamic</dt>
                        <dd className="text-[#101D30] mt-0.5">
                          {b.demo_account_available} / {b.islamic_account_available}
                        </dd>
                      </div>
                    </dl>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
