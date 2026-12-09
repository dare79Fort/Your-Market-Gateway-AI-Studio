import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Scale, ShieldCheck, BookOpen, Globe, Calculator, Coins, Clock } from 'lucide-react';
import { useYmg, usePageMeta } from '../context/YmgContext';
import { apiGet, asArray, YMG_IMAGES, formatAdmissionLabel, formatEligibilityLabel, statusColorClass } from '../lib/api';
import { EditorialImage } from '../components/EditorialImage';
import { BrokerLogo } from '../components/BrokerLogo';

interface Stats {
  jurisdictionsTotal: number;
  jurisdictionsVerifiedComparison: number;
  continentsCovered: number;
  regulatorsTotal: number;
  brokersPublished: number;
  brokersVerifiedComparison: number;
  brokersInformational: number;
  legalEntitiesVerified: number;
  activeLicences: number;
  evidenceRecordsVerified: number;
  productsTotal: number;
  articlesPublished: number;
}

export function HomePage() {
  usePageMeta(
    'Global Financial Broker Discovery & Regulatory Research',
    'Independently research and compare financial brokers by jurisdiction, verified legal entity, regulatory licence, and investor protection.'
  );

  const navigate = useNavigate();
  const { jurisdictions, selectedCountry, setSelectedCountry, selectedJurisdictionObj, compareSlugs, toggleCompareSlug } = useYmg();
  const [stats, setStats] = useState<Stats | null>(null);
  const [localBrokers, setLocalBrokers] = useState<any[]>([]);
  const [articles, setArticles] = useState<any[]>([]);
  const [heroProduct, setHeroProduct] = useState('forex');
  const [loadingBrokers, setLoadingBrokers] = useState(true);

  useEffect(() => {
    apiGet<Stats>('/api/public/stats')
      .then((res) => {
        if (typeof res?.brokersPublished === 'number') setStats(res);
      })
      .catch(() => {});
    apiGet<{ articles?: any[] }>('/api/public/education')
      .then((res) => setArticles(asArray(res?.articles).slice(0, 3)))
      .catch(() => setArticles([]));
  }, []);

  useEffect(() => {
    setLoadingBrokers(true);
    apiGet<{ brokers?: any[] }>(
      `/api/public/brokers?country=${encodeURIComponent(selectedCountry)}&onlyVerifiedForCountry=true`
    )
      .then((res) => setLocalBrokers(asArray(res?.brokers).slice(0, 4)))
      .catch(() => setLocalBrokers([]))
      .finally(() => setLoadingBrokers(false));
  }, [selectedCountry]);

  const handleDiscoverySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/find-a-broker?country=${encodeURIComponent(selectedCountry)}&product=${encodeURIComponent(heroProduct)}`);
  };

  return (
    <div>
      {/* 2-Column Balanced Institutional Hero */}
      <section className="ymg-hero-surface border-b border-[#E2DDD3]">
        <div className="max-w-[1280px] mx-auto px-6 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
              <div className="space-y-5">
                <div className="flex items-center gap-3">
                  <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
                  <p className="text-xs font-semibold tracking-wider uppercase text-[#365B78]">
                    Independent Global Broker Intelligence · Topquest Limited, UK
                  </p>
                </div>
                <h1 className="font-serif text-4xl sm:text-[2.85rem] lg:text-[3.1rem] font-semibold tracking-tight text-[#101D30] leading-[1.1] [text-wrap:balance]">
                  Discover and compare financial brokers by verified legal entity and jurisdiction.
                </h1>
                <p className="text-base sm:text-lg text-[#334155] leading-relaxed max-w-2xl">
                  A global broker brand often operates multiple subsidiaries with very different licences, leverage rules, and investor protections. Your Market Gateway maps each broker to its verified legal entity, public regulatory register, and applicable consumer safeguards.
                </p>
              </div>

              {/* Jurisdiction + Product Discovery Launcher */}
              <form
                onSubmit={handleDiscoverySubmit}
                className="bg-white border border-[#DDD7CB] border-t-2 border-t-[#C4A269] rounded-xl p-6 shadow-[0_12px_32px_-16px_rgba(16,29,48,0.14)] space-y-5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="hero-country" className="block text-xs font-semibold text-[#101D30] mb-1.5">
                      Country or Jurisdiction of Residence
                    </label>
                    <select
                      id="hero-country"
                      value={selectedCountry}
                      onChange={(e) => setSelectedCountry(e.target.value)}
                      className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3.5 py-2.5 text-sm text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
                    >
                      {jurisdictions.map((j) => (
                        <option key={j.iso2} value={j.iso2}>
                          {j.flag_emoji} {j.name} ({j.iso2})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="hero-product" className="block text-xs font-semibold text-[#101D30] mb-1.5">
                      Financial Product of Interest
                    </label>
                    <select
                      id="hero-product"
                      value={heroProduct}
                      onChange={(e) => setHeroProduct(e.target.value)}
                      className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3.5 py-2.5 text-sm text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
                    >
                      <option value="forex">Forex (Spot &amp; Margin FX)</option>
                      <option value="cfds">Contracts for Difference (CFDs)</option>
                      <option value="equities">Equities (Cash Shares)</option>
                      <option value="etfs">Exchange-Traded Funds (ETFs)</option>
                      <option value="indices">Stock Market Indices</option>
                      <option value="commodities">Commodities</option>
                      <option value="futures-options">Futures &amp; Options</option>
                      <option value="bonds">Government &amp; Corporate Bonds</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-5.5 py-2.5 text-sm font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg shadow-xs transition-colors duration-200 whitespace-nowrap cursor-pointer"
                  >
                    <span>Explore Eligible Brokers</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-4 text-xs text-[#5A6577]">
                    <Link to="/compare" className="hover:text-[#101D30] underline decoration-[#C4A269] underline-offset-4 transition-colors">
                      Open Side-by-Side Comparison
                    </Link>
                    <span aria-hidden="true">·</span>
                    <Link to="/methodology" className="hover:text-[#101D30] underline decoration-[#C4A269] underline-offset-4 transition-colors">
                      Our Research Policy
                    </Link>
                  </div>
                </div>
              </form>
            </div>

            <div className="lg:col-span-5">
              <div className="h-72 lg:h-full rounded-xl overflow-hidden bg-[#101D30] border border-[#101D30]/20 ring-1 ring-[#C4A269]/25 shadow-[0_22px_48px_-18px_rgba(16,29,48,0.34)]">
                <EditorialImage
                  src={YMG_IMAGES.heroGlobe}
                  alt="Illuminated global financial intelligence globe with international connectivity arcs representing cross-border broker regulation"
                  className="h-72 lg:h-full"
                  priority
                />
              </div>
            </div>
          </div>

          {/* Full-width 4-Column Live Database Coverage Strip */}
          <div className="mt-12 pt-8 border-t border-[#E2DDD3] grid grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white/90 border border-[#E2DDD3] border-t-2 border-t-[#C4A269]/75 rounded-xl px-5 py-4 shadow-[0_1px_2px_rgba(16,29,48,0.03)]">
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#101D30] tabular-nums">
                {stats ? stats.jurisdictionsTotal : '—'}
              </p>
              <p className="text-xs text-[#5A6577] mt-1.5 leading-snug">
                Jurisdictions across {stats ? stats.continentsCovered : '—'} continents
              </p>
            </div>
            <div className="bg-white/90 border border-[#E2DDD3] border-t-2 border-t-[#C4A269]/75 rounded-xl px-5 py-4 shadow-[0_1px_2px_rgba(16,29,48,0.03)]">
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#101D30] tabular-nums">
                {stats ? stats.legalEntitiesVerified : '—'}
              </p>
              <p className="text-xs text-[#5A6577] mt-1.5 leading-snug">
                Verified broker legal entities ({stats ? stats.brokersPublished : '—'} brands)
              </p>
            </div>
            <div className="bg-white/90 border border-[#E2DDD3] border-t-2 border-t-[#C4A269]/75 rounded-xl px-5 py-4 shadow-[0_1px_2px_rgba(16,29,48,0.03)]">
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#101D30] tabular-nums">
                {stats ? stats.regulatorsTotal : '—'}
              </p>
              <p className="text-xs text-[#5A6577] mt-1.5 leading-snug">
                Financial regulatory authorities indexed
              </p>
            </div>
            <div className="bg-white/90 border border-[#E2DDD3] border-t-2 border-t-[#C4A269]/75 rounded-xl px-5 py-4 shadow-[0_1px_2px_rgba(16,29,48,0.03)]">
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#101D30] tabular-nums">
                {stats ? stats.evidenceRecordsVerified : '—'}
              </p>
              <p className="text-xs text-[#5A6577] mt-1.5 leading-snug">
                Primary evidence records linked to registers
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Jurisdiction-Specific Broker Snapshot */}
      <section className="max-w-[1280px] mx-auto px-6 py-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E2DDD3]">
          <div>
            <div className="flex items-center gap-2.5 mb-1.5">
              <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
              <p className="text-xs font-semibold text-[#365B78]">
                Jurisdiction-Aware Registry · {selectedJurisdictionObj?.flag_emoji} {selectedJurisdictionObj?.name || selectedCountry}
              </p>
            </div>
            <h2 className="font-serif text-3xl font-semibold text-[#101D30]">
              Brokers mapped for {selectedJurisdictionObj?.name || selectedCountry}
            </h2>
          </div>
          <div className="flex items-center gap-5 text-sm">
            {selectedJurisdictionObj && (
              <Link
                to={`/countries/${selectedJurisdictionObj.slug}`}
                className="text-[#365B78] hover:text-[#101D30] font-medium whitespace-nowrap transition-colors"
              >
                Read {selectedJurisdictionObj.name} regulatory guide →
              </Link>
            )}
            <Link to="/brokers" className="text-[#5A6577] hover:text-[#101D30] whitespace-nowrap transition-colors">
              Full directory
            </Link>
          </div>
        </div>

        {loadingBrokers ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-8">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-44 bg-white border border-[#E2DDD3] rounded-xl animate-pulse" />
            ))}
          </div>
        ) : localBrokers.length === 0 ? (
          <div className="mt-8 ymg-card p-8">
            <p className="font-serif text-lg font-semibold text-[#101D30] mb-2">
              No verified local broker profiles currently mapped for {selectedJurisdictionObj?.name || selectedCountry}
            </p>
            <p className="text-sm text-[#334155] max-w-2xl mb-5 leading-relaxed">
              Your Market Gateway does not invent local availability or copy offshore claims into researched-only jurisdictions. Review the local regulatory brief or inspect our global directory to verify international entities directly.
            </p>
            <div className="flex flex-wrap gap-4 text-sm">
              {selectedJurisdictionObj && (
                <Link
                  to={`/countries/${selectedJurisdictionObj.slug}`}
                  className="px-4.5 py-2.5 bg-[#101D30] hover:bg-[#365B78] text-white rounded-lg font-medium transition-colors"
                >
                  View {selectedJurisdictionObj.name} Regulatory Overview
                </Link>
              )}
              <Link
                to="/brokers"
                className="px-4.5 py-2.5 bg-white border border-[#D8D2C6] hover:border-[#365B78] text-[#101D30] rounded-lg font-medium transition-colors"
              >
                Browse Global Broker Directory
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-8">
            {localBrokers.map((broker) => {
              const ctx = broker.jurisdictionContext;
              const inCompare = compareSlugs.includes(broker.slug);
              return (
                <article
                  key={broker.slug}
                  className="ymg-card ymg-card-interactive p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3.5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3.5">
                        <BrokerLogo
                          slug={broker.slug}
                          name={broker.name}
                          monogram={broker.brand_monogram}
                          size="md"
                        />
                        <div>
                          <h3 className="font-serif text-xl font-semibold text-[#101D30]">
                            <Link to={`/brokers/${broker.slug}`} className="hover:text-[#365B78] transition-colors">
                              {broker.name}
                            </Link>
                          </h3>
                          <p className="text-xs text-[#5A6577] mt-0.5">
                            <span className={`font-medium ${statusColorClass(ctx?.eligibilityStatus || broker.admission_status)}`}>
                              {ctx ? formatEligibilityLabel(ctx.eligibilityStatus) : formatAdmissionLabel(broker.admission_status)}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>Est. {broker.founded_year || 'N/A'}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{broker.headquarters}</span>
                          </p>
                        </div>
                      </div>
                    </div>

                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 pt-3.5 border-t border-[#EFECE5] text-xs">
                      <div>
                        <dt className="text-[#5A6577]">Applicable Legal Entity</dt>
                        <dd className="font-medium text-[#101D30] mt-0.5">{ctx?.applicableLegalEntity || 'See profile'}</dd>
                      </div>
                      <div>
                        <dt className="text-[#5A6577]">Regulator &amp; Licence</dt>
                        <dd className="font-mono text-[#101D30] mt-0.5">
                          {ctx?.regulator || 'N/A'} · {ctx?.licenceNumber || 'Not verified'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5A6577]">Retail Leverage Cap</dt>
                        <dd className="font-mono tabular-nums text-[#101D30] mt-0.5">{ctx?.leverageCap || 'Not verified'}</dd>
                      </div>
                      <div>
                        <dt className="text-[#5A6577]">Minimum Deposit / EUR/USD</dt>
                        <dd className="font-mono tabular-nums text-[#101D30] mt-0.5">
                          {broker.minDeposit !== null ? `${broker.minDepositCurrency} ${broker.minDeposit}` : 'Not verified'} · {broker.typicalSpreadEurUsd}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#EFECE5]">
                    <div className="flex items-center gap-4 text-xs font-medium">
                      <Link to={`/brokers/${broker.slug}`} className="text-[#365B78] hover:text-[#101D30] transition-colors">
                        View Broker Profile
                      </Link>
                      <button
                        type="button"
                        onClick={() => toggleCompareSlug(broker.slug)}
                        className="inline-flex items-center gap-1.5 text-[#334155] hover:text-[#101D30] transition-colors cursor-pointer"
                      >
                        <Scale className="w-3.5 h-3.5 text-[#C4A269]" />
                        <span>{inCompare ? 'Remove from Compare' : 'Compare Broker'}</span>
                      </button>
                    </div>
                    <span className="text-[11px] font-mono text-[#5A6577]">
                      Verified {broker.verification_date || 'Pending'}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: How YMG Works — Institutional Architecture */}
      <section className="bg-white border-y border-[#E2DDD3] py-20">
        <div className="max-w-[1280px] mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5">
              <EditorialImage
                src={YMG_IMAGES.regulatoryInstitution}
                alt="Financial regulatory institution architectural facade"
                className="h-80 rounded-xl border border-[#E2DDD3] shadow-[0_14px_34px_-16px_rgba(16,29,48,0.2)]"
                caption="Primary register verification precedes comparison admission."
              />
            </div>
            <div className="lg:col-span-7 space-y-6">
              <div>
                <div className="flex items-center gap-2.5 mb-1.5">
                  <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
                  <p className="text-xs font-semibold text-[#365B78]">Evidence-Backed Entity Architecture</p>
                </div>
                <h2 className="font-serif text-3xl font-semibold text-[#101D30]">
                  Why we separate brand names from legal entities
                </h2>
              </div>
              <p className="text-sm sm:text-base text-[#334155] leading-relaxed">
                Most comparison sites list a single set of global badges on every broker page. In reality, regulatory licences, client-money segregation, negative balance protection, and compensation schemes like FSCS, SIPC, CIPF, or ICF never transfer across sister companies.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-2">
                <div className="space-y-2 border-t-2 border-t-[#C4A269]/70 pt-4">
                  <ShieldCheck className="w-5 h-5 text-[#365B78]" strokeWidth={1.75} />
                  <h3 className="font-serif text-base font-semibold text-[#101D30]">01. Entity Mapping</h3>
                  <p className="text-xs text-[#5A6577] leading-relaxed">
                    Every licence number is attached to its exact corporate subsidiary and public regulator register.
                  </p>
                </div>
                <div className="space-y-2 border-t-2 border-t-[#C4A269]/70 pt-4">
                  <Globe className="w-5 h-5 text-[#365B78]" strokeWidth={1.75} />
                  <h3 className="font-serif text-base font-semibold text-[#101D30]">02. Jurisdiction Rules</h3>
                  <p className="text-xs text-[#5A6577] leading-relaxed">
                    Restricted products (such as US retail CFDs or UK retail crypto CFDs) are explicitly isolated.
                  </p>
                </div>
                <div className="space-y-2 border-t-2 border-t-[#C4A269]/70 pt-4">
                  <BookOpen className="w-5 h-5 text-[#365B78]" strokeWidth={1.75} />
                  <h3 className="font-serif text-base font-semibold text-[#101D30]">03. Zero Fabrication</h3>
                  <p className="text-xs text-[#5A6577] leading-relaxed">
                    Unverified optional fields are displayed transparently as “Not verified” rather than estimated.
                  </p>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap gap-6 text-sm font-medium">
                <Link to="/regulators" className="text-[#365B78] hover:text-[#101D30] transition-colors">
                  Explore Global Regulators →
                </Link>
                <Link to="/products" className="text-[#365B78] hover:text-[#101D30] transition-colors">
                  Understand Financial Products →
                </Link>
                <Link to="/trader-protection" className="text-[#365B78] hover:text-[#101D30] transition-colors">
                  Trader Protection Centre →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3B: YMG Trader's Toolkit Showcase */}
      <section className="max-w-[1280px] mx-auto px-6 pt-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E2DDD3]">
          <div>
            <div className="flex items-center gap-2.5 mb-1.5">
              <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
              <p className="text-xs font-semibold text-[#365B78]">Quantitative Risk &amp; Planning Suite</p>
            </div>
            <h2 className="font-serif text-3xl font-semibold text-[#101D30]">
              YMG Trader&apos;s Toolkit
            </h2>
          </div>
          <Link to="/tools" className="text-sm font-medium text-[#365B78] hover:text-[#101D30] transition-colors whitespace-nowrap">
            Explore all 9 calculators →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mt-8">
          <Link
            to="/tools/position-size"
            className="ymg-card ymg-card-interactive border-t-2 border-t-[#C4A269]/80 p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2.5">
              <Calculator className="w-4.5 h-4.5 text-[#365B78]" />
              <h3 className="font-serif text-lg font-semibold text-[#101D30]">Position Size &amp; Risk</h3>
              <p className="text-xs text-[#334155] leading-relaxed">
                Calculate standard, mini, and micro lot sizes from account equity, risk %, and stop-loss distance.
              </p>
            </div>
            <span className="text-xs font-semibold text-[#365B78]">Open calculator →</span>
          </Link>

          <Link
            to="/tools/margin-leverage"
            className="ymg-card ymg-card-interactive border-t-2 border-t-[#C4A269]/80 p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2.5">
              <ShieldCheck className="w-4.5 h-4.5 text-[#365B78]" />
              <h3 className="font-serif text-lg font-semibold text-[#101D30]">Margin &amp; Leverage</h3>
              <p className="text-xs text-[#334155] leading-relaxed">
                Model initial margin, free margin, and stop-out pip buffers against your jurisdiction&apos;s retail caps.
              </p>
            </div>
            <span className="text-xs font-semibold text-[#365B78]">Open calculator →</span>
          </Link>

          <Link
            to="/tools/pip-value"
            className="ymg-card ymg-card-interactive border-t-2 border-t-[#C4A269]/80 p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2.5">
              <Coins className="w-4.5 h-4.5 text-[#365B78]" />
              <h3 className="font-serif text-lg font-semibold text-[#101D30]">Pip Value &amp; Spread Cost</h3>
              <p className="text-xs text-[#334155] leading-relaxed">
                Verify exact pip values across FX, gold, and indices plus round-trip spread and commission breakeven.
              </p>
            </div>
            <span className="text-xs font-semibold text-[#365B78]">Open calculator →</span>
          </Link>

          <Link
            to="/tools/market-sessions"
            className="ymg-card ymg-card-interactive border-t-2 border-t-[#C4A269]/80 p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2.5">
              <Clock className="w-4.5 h-4.5 text-[#365B78]" />
              <h3 className="font-serif text-lg font-semibold text-[#101D30]">Global Market Sessions</h3>
              <p className="text-xs text-[#334155] leading-relaxed">
                Track live Sydney, Tokyo, London, and New York liquidity sessions and peak overlap windows.
              </p>
            </div>
            <span className="text-xs font-semibold text-[#365B78]">View live hours →</span>
          </Link>
        </div>
      </section>

      {/* Section 4: Trader Education & Protection Highlights */}
      <section className="max-w-[1280px] mx-auto px-6 py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E2DDD3]">
          <div>
            <div className="flex items-center gap-2.5 mb-1.5">
              <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
              <p className="text-xs font-semibold text-[#365B78]">Independent Research &amp; Consumer Awareness</p>
            </div>
            <h2 className="font-serif text-3xl font-semibold text-[#101D30]">
              Education &amp; Trader Protection Centre
            </h2>
          </div>
          <Link to="/education" className="text-sm font-medium text-[#365B78] hover:text-[#101D30] transition-colors">
            View all guides &amp; glossary →
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-8 items-stretch">
          <div className="lg:col-span-5">
            <EditorialImage
              src={YMG_IMAGES.educationDesk}
              alt="Financial researcher reference ledger and study workspace"
              className="h-64 lg:h-full rounded-xl border border-[#E2DDD3] shadow-[0_14px_34px_-16px_rgba(16,29,48,0.18)]"
            />
          </div>
          <div className="lg:col-span-7 divide-y divide-[#EFECE5] ymg-card px-7">
            {articles.map((art) => (
              <article key={art.slug} className="py-5.5 first:pt-6 last:pb-6">
                <p className="text-xs text-[#5A6577] mb-1.5">
                  <span className="font-semibold text-[#365B78]">{art.category}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="tabular-nums">{art.reading_time_minutes} min read</span>
                </p>
                <h3 className="font-serif text-xl font-semibold text-[#101D30] mb-2">
                  <Link to={`/education/${art.slug}`} className="hover:text-[#365B78] transition-colors">
                    {art.title}
                  </Link>
                </h3>
                <p className="text-sm text-[#334155] leading-relaxed">{art.summary}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
