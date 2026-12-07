import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Scale, ShieldCheck, BookOpen, Globe } from 'lucide-react';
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
      <section className="bg-white border-b border-[#E2DED6]">
        <div className="max-w-[1280px] mx-auto px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
              <div className="space-y-5">
                <p className="text-xs font-medium tracking-wider uppercase text-[#1A4B84]">
                  Independent Global Broker Intelligence · Topquest Limited, UK
                </p>
                <h1 className="font-serif text-4xl sm:text-5xl font-semibold tracking-tight text-[#0F1B2D] leading-[1.12]">
                  Discover and compare financial brokers by verified legal entity and jurisdiction.
                </h1>
                <p className="text-base sm:text-lg text-[#374151] leading-relaxed max-w-2xl">
                  A global broker brand often operates multiple subsidiaries with very different licences, leverage rules, and investor protections. Your Market Gateway maps each broker to its verified legal entity, public regulatory register, and applicable consumer safeguards.
                </p>
              </div>

              {/* Jurisdiction + Product Discovery Launcher */}
              <form
                onSubmit={handleDiscoverySubmit}
                className="bg-[#F9F8F6] border border-[#E2DED6] rounded-md p-5 space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="hero-country" className="block text-xs font-semibold text-[#0F1B2D] mb-1.5">
                      Country or Jurisdiction of Residence
                    </label>
                    <select
                      id="hero-country"
                      value={selectedCountry}
                      onChange={(e) => setSelectedCountry(e.target.value)}
                      className="w-full bg-white border border-[#D8D3C8] rounded px-3 py-2.5 text-sm text-[#0F1B2D] focus:border-[#1A4B84]"
                    >
                      {jurisdictions.map((j) => (
                        <option key={j.iso2} value={j.iso2}>
                          {j.flag_emoji} {j.name} ({j.iso2})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="hero-product" className="block text-xs font-semibold text-[#0F1B2D] mb-1.5">
                      Financial Product of Interest
                    </label>
                    <select
                      id="hero-product"
                      value={heroProduct}
                      onChange={(e) => setHeroProduct(e.target.value)}
                      className="w-full bg-white border border-[#D8D3C8] rounded px-3 py-2.5 text-sm text-[#0F1B2D] focus:border-[#1A4B84]"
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
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F1B2D] hover:bg-[#1A4B84] rounded-md transition-colors whitespace-nowrap"
                  >
                    <span>Explore Eligible Brokers</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-4 text-xs text-[#5B6472]">
                    <Link to="/compare" className="hover:text-[#0F1B2D] underline underline-offset-4">
                      Open Side-by-Side Comparison
                    </Link>
                    <span aria-hidden="true">·</span>
                    <Link to="/methodology" className="hover:text-[#0F1B2D] underline underline-offset-4">
                      Our Research Policy
                    </Link>
                  </div>
                </div>
              </form>
            </div>

            <div className="lg:col-span-5">
              <EditorialImage
                src={YMG_IMAGES.heroArchitecture}
                alt="International financial centre skyline representing cross-border market infrastructure"
                className="h-72 lg:h-full rounded-md border border-[#E2DED6]"
              />
            </div>
          </div>

          {/* Full-width 4-Column Live Database Coverage Strip */}
          <div className="mt-10 pt-8 border-t border-[#E2DED6] grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#0F1B2D] tabular-nums">
                {stats ? stats.jurisdictionsTotal : '—'}
              </p>
              <p className="text-xs text-[#5B6472] mt-1">
                Jurisdictions across {stats ? stats.continentsCovered : '—'} continents
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#0F1B2D] tabular-nums">
                {stats ? stats.legalEntitiesVerified : '—'}
              </p>
              <p className="text-xs text-[#5B6472] mt-1">
                Verified broker legal entities ({stats ? stats.brokersPublished : '—'} brands)
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#0F1B2D] tabular-nums">
                {stats ? stats.regulatorsTotal : '—'}
              </p>
              <p className="text-xs text-[#5B6472] mt-1">
                Financial regulatory authorities indexed
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#0F1B2D] tabular-nums">
                {stats ? stats.evidenceRecordsVerified : '—'}
              </p>
              <p className="text-xs text-[#5B6472] mt-1">
                Primary evidence records linked to registers
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Jurisdiction-Specific Broker Snapshot */}
      <section className="max-w-[1280px] mx-auto px-6 py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E2DED6]">
          <div>
            <p className="text-xs font-medium text-[#1A4B84] mb-1">
              Jurisdiction-Aware Registry · {selectedJurisdictionObj?.flag_emoji} {selectedJurisdictionObj?.name || selectedCountry}
            </p>
            <h2 className="font-serif text-3xl font-semibold text-[#0F1B2D]">
              Brokers mapped for {selectedJurisdictionObj?.name || selectedCountry}
            </h2>
          </div>
          <div className="flex items-center gap-4 text-sm">
            {selectedJurisdictionObj && (
              <Link
                to={`/countries/${selectedJurisdictionObj.slug}`}
                className="text-[#1A4B84] hover:text-[#0F1B2D] font-medium whitespace-nowrap"
              >
                Read {selectedJurisdictionObj.name} regulatory guide →
              </Link>
            )}
            <Link to="/brokers" className="text-[#5B6472] hover:text-[#0F1B2D] whitespace-nowrap">
              Full directory
            </Link>
          </div>
        </div>

        {loadingBrokers ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-8">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-44 bg-white border border-[#E2DED6] rounded-md animate-pulse" />
            ))}
          </div>
        ) : localBrokers.length === 0 ? (
          <div className="mt-8 bg-white border border-[#E2DED6] rounded-md p-8">
            <p className="font-serif text-lg font-semibold text-[#0F1B2D] mb-2">
              No verified local broker profiles currently mapped for {selectedJurisdictionObj?.name || selectedCountry}
            </p>
            <p className="text-sm text-[#374151] max-w-2xl mb-4">
              Your Market Gateway does not invent local availability or copy offshore claims into researched-only jurisdictions. Review the local regulatory brief or inspect our global directory to verify international entities directly.
            </p>
            <div className="flex flex-wrap gap-4 text-sm">
              {selectedJurisdictionObj && (
                <Link
                  to={`/countries/${selectedJurisdictionObj.slug}`}
                  className="px-4 py-2 bg-[#0F1B2D] text-white rounded-md font-medium"
                >
                  View {selectedJurisdictionObj.name} Regulatory Overview
                </Link>
              )}
              <Link
                to="/brokers"
                className="px-4 py-2 bg-white border border-[#D8D3C8] text-[#0F1B2D] rounded-md font-medium"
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
                  className="bg-white border border-[#E2DED6] rounded-md p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <BrokerLogo
                          slug={broker.slug}
                          name={broker.name}
                          monogram={broker.brand_monogram}
                          size="md"
                        />
                        <div>
                          <h3 className="font-serif text-xl font-semibold text-[#0F1B2D]">
                            <Link to={`/brokers/${broker.slug}`} className="hover:text-[#1A4B84]">
                              {broker.name}
                            </Link>
                          </h3>
                          <p className="text-xs text-[#5B6472]">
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

                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 pt-3 border-t border-[#F1EFEA] text-xs">
                      <div>
                        <dt className="text-[#5B6472]">Applicable Legal Entity</dt>
                        <dd className="font-medium text-[#0F1B2D] mt-0.5">{ctx?.applicableLegalEntity || 'See profile'}</dd>
                      </div>
                      <div>
                        <dt className="text-[#5B6472]">Regulator &amp; Licence</dt>
                        <dd className="font-mono text-[#0F1B2D] mt-0.5">
                          {ctx?.regulator || 'N/A'} · {ctx?.licenceNumber || 'Not verified'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5B6472]">Retail Leverage Cap</dt>
                        <dd className="font-mono tabular-nums text-[#0F1B2D] mt-0.5">{ctx?.leverageCap || 'Not verified'}</dd>
                      </div>
                      <div>
                        <dt className="text-[#5B6472]">Minimum Deposit / EUR/USD</dt>
                        <dd className="font-mono tabular-nums text-[#0F1B2D] mt-0.5">
                          {broker.minDeposit !== null ? `${broker.minDepositCurrency} ${broker.minDeposit}` : 'Not verified'} · {broker.typicalSpreadEurUsd}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#F1EFEA]">
                    <div className="flex items-center gap-4 text-xs font-medium">
                      <Link to={`/brokers/${broker.slug}`} className="text-[#1A4B84] hover:text-[#0F1B2D]">
                        View Broker Profile
                      </Link>
                      <button
                        type="button"
                        onClick={() => toggleCompareSlug(broker.slug)}
                        className="inline-flex items-center gap-1.5 text-[#374151] hover:text-[#0F1B2D]"
                      >
                        <Scale className="w-3.5 h-3.5" />
                        <span>{inCompare ? 'Remove from Compare' : 'Compare Broker'}</span>
                      </button>
                    </div>
                    <span className="text-[11px] font-mono text-[#5B6472]">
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
      <section className="bg-white border-y border-[#E2DED6] py-16">
        <div className="max-w-[1280px] mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5">
              <EditorialImage
                src={YMG_IMAGES.regulatoryInstitution}
                alt="Financial regulatory institution architectural facade"
                className="h-80 rounded-md border border-[#E2DED6]"
                caption="Primary register verification precedes comparison admission."
              />
            </div>
            <div className="lg:col-span-7 space-y-6">
              <div>
                <p className="text-xs font-medium text-[#1A4B84] mb-1">Evidence-Backed Entity Architecture</p>
                <h2 className="font-serif text-3xl font-semibold text-[#0F1B2D]">
                  Why we separate brand names from legal entities
                </h2>
              </div>
              <p className="text-sm sm:text-base text-[#374151] leading-relaxed">
                Most comparison sites list a single set of global badges on every broker page. In reality, regulatory licences, client-money segregation, negative balance protection, and compensation schemes like FSCS, SIPC, CIPF, or ICF never transfer across sister companies.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-2">
                <div className="space-y-2 border-t border-[#E2DED6] pt-4">
                  <ShieldCheck className="w-5 h-5 text-[#1A4B84]" strokeWidth={1.75} />
                  <h3 className="font-serif text-base font-semibold text-[#0F1B2D]">01. Entity Mapping</h3>
                  <p className="text-xs text-[#5B6472] leading-relaxed">
                    Every licence number is attached to its exact corporate subsidiary and public regulator register.
                  </p>
                </div>
                <div className="space-y-2 border-t border-[#E2DED6] pt-4">
                  <Globe className="w-5 h-5 text-[#1A4B84]" strokeWidth={1.75} />
                  <h3 className="font-serif text-base font-semibold text-[#0F1B2D]">02. Jurisdiction Rules</h3>
                  <p className="text-xs text-[#5B6472] leading-relaxed">
                    Restricted products (such as US retail CFDs or UK retail crypto CFDs) are explicitly isolated.
                  </p>
                </div>
                <div className="space-y-2 border-t border-[#E2DED6] pt-4">
                  <BookOpen className="w-5 h-5 text-[#1A4B84]" strokeWidth={1.75} />
                  <h3 className="font-serif text-base font-semibold text-[#0F1B2D]">03. Zero Fabrication</h3>
                  <p className="text-xs text-[#5B6472] leading-relaxed">
                    Unverified optional fields are displayed transparently as “Not verified” rather than estimated.
                  </p>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap gap-5 text-sm font-medium">
                <Link to="/regulators" className="text-[#1A4B84] hover:text-[#0F1B2D]">
                  Explore Global Regulators →
                </Link>
                <Link to="/products" className="text-[#1A4B84] hover:text-[#0F1B2D]">
                  Understand Financial Products →
                </Link>
                <Link to="/trader-protection" className="text-[#1A4B84] hover:text-[#0F1B2D]">
                  Trader Protection Centre →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Trader Education & Protection Highlights */}
      <section className="max-w-[1280px] mx-auto px-6 py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E2DED6]">
          <div>
            <p className="text-xs font-medium text-[#1A4B84] mb-1">Independent Research &amp; Consumer Awareness</p>
            <h2 className="font-serif text-3xl font-semibold text-[#0F1B2D]">
              Education &amp; Trader Protection Centre
            </h2>
          </div>
          <Link to="/education" className="text-sm font-medium text-[#1A4B84] hover:text-[#0F1B2D]">
            View all guides &amp; glossary →
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-8 items-stretch">
          <div className="lg:col-span-5">
            <EditorialImage
              src={YMG_IMAGES.educationDesk}
              alt="Financial researcher reference ledger and study workspace"
              className="h-64 lg:h-full rounded-md border border-[#E2DED6]"
            />
          </div>
          <div className="lg:col-span-7 divide-y divide-[#E2DED6] bg-white border border-[#E2DED6] rounded-md px-6">
            {articles.map((art) => (
              <article key={art.slug} className="py-5 first:pt-6 last:pb-6">
                <p className="text-xs text-[#5B6472] mb-1.5">
                  <span className="font-medium text-[#1A4B84]">{art.category}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="tabular-nums">{art.reading_time_minutes} min read</span>
                </p>
                <h3 className="font-serif text-xl font-semibold text-[#0F1B2D] mb-2">
                  <Link to={`/education/${art.slug}`} className="hover:text-[#1A4B84]">
                    {art.title}
                  </Link>
                </h3>
                <p className="text-sm text-[#374151] leading-relaxed">{art.summary}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
