import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ExternalLink, Scale } from 'lucide-react';
import { useYmg, usePageMeta } from '../context/YmgContext';
import {
  apiGet,
  asArray,
  isAbortError,
  YMG_IMAGES,
  formatJurisdictionStatus,
  formatEligibilityLabel,
  statusColorClass,
} from '../lib/api';
import { EditorialImage } from '../components/EditorialImage';
import { BrokerLogo } from '../components/BrokerLogo';

export function JurisdictionsIndexPage() {
  usePageMeta(
    'Global Countries & Financial Jurisdictions',
    'Explore forex, CFD, and securities regulation, leverage limits, investor compensation schemes, and verified broker availability across global jurisdictions.'
  );

  const [jurisdictions, setJurisdictions] = useState<any[]>([]);
  const [continent, setContinent] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (continent) params.set('continent', continent);
    if (status) params.set('status', status);
    if (search.trim()) params.set('q', search.trim());
    setLoading(true);
    apiGet<{ jurisdictions?: any[] }>(`/api/public/jurisdictions?${params.toString()}`, null, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!cancelled) setJurisdictions(asArray(res?.jurisdictions));
      })
      .catch((err) => {
        if (!cancelled && !isAbortError(err)) setJurisdictions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [continent, status, search]);

  const continents = ['Europe', 'Asia', 'North America', 'Oceania', 'Middle East', 'Africa', 'South America', 'Central America', 'Caribbean'];

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-12 space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center pb-8 border-b border-[#E2DDD3]">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center gap-2.5">
            <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
            <p className="text-xs font-semibold text-[#365B78]">Global Regulatory Coverage</p>
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#101D30]">
            Countries &amp; Financial Jurisdictions
          </h1>
          <p className="text-sm sm:text-base text-[#334155] leading-relaxed">
            Financial supervision, retail leverage ceilings, product bans, and statutory compensation funds vary dramatically across borders. We distinguish between verified comparison markets, researched-only jurisdictions, and restricted markets.
          </p>
        </div>
        <div className="lg:col-span-5">
          <EditorialImage
            src={YMG_IMAGES.globalMarkets}
            alt="International financial research library representing global jurisdiction coverage"
            className="h-48 rounded-xl border border-[#E2DDD3] shadow-[0_12px_28px_-14px_rgba(16,29,48,0.18)]"
          />
        </div>
      </div>

      {/* Filters */}
      <div className="ymg-card border-t-2 border-t-[#C4A269] p-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search country or ISO code..."
          className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-xs text-[#101D30] w-full sm:w-64 focus:bg-white focus:border-[#365B78] transition-colors"
        />
        <select
          aria-label="Filter by continent"
          value={continent}
          onChange={(e) => setContinent(e.target.value)}
          className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-xs text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
        >
          <option value="">All Continents &amp; Regions</option>
          {continents.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Filter by research status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-xs text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
        >
          <option value="">All Research States</option>
          <option value="verified_comparison">Verified Comparison Coverage</option>
          <option value="verified_brokers">Verified Broker Availability</option>
          <option value="verified_info">Verified Regulatory Info</option>
          <option value="restricted">Restricted / Special Rules</option>
          <option value="research_only">Research Only</option>
        </select>
        <span className="ml-auto text-xs font-mono tabular-nums text-[#5A6577]">
          {jurisdictions.length} jurisdictions
        </span>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-44 bg-white border border-[#E2DDD3] rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {jurisdictions.map((j) => (
            <article key={j.slug} className="ymg-card ymg-card-interactive p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <p className="text-xs text-[#5A6577]">
                  <span>{j.continent}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono">{j.iso2} / {j.local_currency}</span>
                </p>
                <h2 className="font-serif text-xl font-semibold text-[#101D30]">
                  <Link to={`/countries/${j.slug}`} className="hover:text-[#365B78] transition-colors">
                    {j.flag_emoji} {j.name}
                  </Link>
                </h2>
                <p className={`text-xs font-semibold ${statusColorClass(j.research_status)}`}>
                  {formatJurisdictionStatus(j.research_status)}
                </p>
                <p className="text-xs text-[#334155] line-clamp-3 leading-relaxed">
                  {j.forex_regulation}
                </p>
              </div>
              <div className="pt-3 border-t border-[#EFECE5] flex items-center justify-between text-xs">
                <span className="font-mono tabular-nums text-[#5A6577]">
                  {j.verified_broker_count} verified broker{j.verified_broker_count === 1 ? '' : 's'} · {j.regulator_count} regulator{j.regulator_count === 1 ? '' : 's'}
                </span>
                <Link to={`/countries/${j.slug}`} className="text-[#365B78] hover:text-[#101D30] font-medium hover:underline transition-colors">
                  Open Guide →
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function JurisdictionDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { jurisdictions, setSelectedCountry, compareSlugs, toggleCompareSlug } = useYmg();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const matchedSummary = slug
    ? jurisdictions.find(
        (item) =>
          item.slug === slug || item.iso2.toUpperCase() === slug.trim().toUpperCase()
      ) || null
    : null;

  useEffect(() => {
    if (!slug) {
      setData(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    setData(null);

    apiGet<any>(`/api/public/jurisdictions/${encodeURIComponent(slug)}`, null, {
      signal: controller.signal,
    })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        if (res?.jurisdiction?.iso2) setSelectedCountry(res.jurisdiction.iso2);
      })
      .catch((err) => {
        if (cancelled || isAbortError(err)) return;
        setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [slug, setSelectedCountry]);

  const activeJurisdictionName = data?.jurisdiction?.name || matchedSummary?.name || null;

  usePageMeta(
    activeJurisdictionName ? `${activeJurisdictionName} Financial Regulation & Broker Guide` : 'Jurisdiction Guide',
    data?.jurisdiction?.forex_regulation || 'Country-specific financial regulatory overview, leverage limits, compensation schemes, and verified brokers.'
  );

  if (loading) {
    return <div className="max-w-[1280px] mx-auto px-6 py-12"><div className="h-64 bg-white border border-[#E2DDD3] rounded-xl animate-pulse" /></div>;
  }

  if (!data?.jurisdiction) {
    return (
      <div className="max-w-[1280px] mx-auto px-6 py-16 text-center">
        <h1 className="font-serif text-3xl font-semibold text-[#101D30]">Jurisdiction Not Found</h1>
        <Link to="/countries" className="inline-block mt-4 px-4.5 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors">
          All Countries &amp; Jurisdictions
        </Link>
      </div>
    );
  }

  const { jurisdiction: j, regulators, brokers, evidence, faqs } = data;
  const localVerifiedBrokers = brokers.filter(
    (b: any) => b.isLocallyRegulated && b.eligibility_status === 'verified_available'
  );
  const crossBorderVerifiedBrokers = brokers.filter(
    (b: any) => !b.isLocallyRegulated && b.eligibility_status === 'verified_available'
  );
  const informationalOrRestrictedBrokers = brokers.filter(
    (b: any) => b.eligibility_status !== 'verified_available'
  );

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-12 space-y-10">
      <nav aria-label="Breadcrumb" className="text-xs text-[#5A6577] flex items-center gap-2">
        <Link to="/" className="hover:text-[#101D30] transition-colors">Home</Link>
        <span>/</span>
        <Link to="/countries" className="hover:text-[#101D30] transition-colors">Jurisdictions</Link>
        <span>/</span>
        <span className="text-[#101D30] font-medium">{j.name}</span>
      </nav>

      <header className="ymg-card border-t-2 border-t-[#C4A269] p-6 sm:p-8 space-y-4">
        <p className="text-xs text-[#5A6577]">
          <span className={`font-semibold ${statusColorClass(j.research_status)}`}>
            {formatJurisdictionStatus(j.research_status)}
          </span>
          <span aria-hidden="true"> · </span>
          <span>{j.continent} ({j.region})</span>
          <span aria-hidden="true"> · </span>
          <span className="font-mono">{j.iso2} / {j.iso3} · Currency: {j.local_currency}</span>
        </p>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#101D30]">
          {j.flag_emoji} Financial Trading &amp; Broker Regulation in {j.name}
        </h1>
        <p className="text-xs text-[#5A6577]">
          Official Name: {j.official_name} · Languages: {j.official_languages.join(', ')} · Last verified: <span className="font-mono">{j.last_verified_at || 'Pending'}</span>
        </p>
        {j.regulatory_warnings && (
          <div className="bg-[#F8F7F3] border border-[#E2DDD3] rounded-lg p-4 text-xs text-[#334155]">
            <strong className="text-[#101D30]">Regulatory consumer reminder: </strong>
            {j.regulatory_warnings}
          </div>
        )}
      </header>

      {/* Regulatory & Consumer Protection Matrix */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {[
          { title: 'Forex Regulatory Environment', body: j.forex_regulation },
          { title: 'CFD & Derivatives Regulation', body: j.cfd_regulation },
          { title: 'Leverage Restrictions', body: j.leverage_restrictions },
          { title: 'Investor Compensation Arrangements', body: j.investor_compensation },
          { title: 'Consumer Protection Safeguards', body: j.consumer_protection },
          { title: 'Local Licensing & International Access', body: `${j.local_licensing_requirements} ${j.international_broker_access}` },
          { title: 'Financial Marketing Restrictions', body: j.marketing_restrictions },
          { title: 'Account Opening & Local Payment Rails', body: `${j.account_opening_restrictions} Payment rails: ${j.local_payment_considerations}` },
        ].map((item) => (
          <div key={item.title} className="ymg-card p-6 space-y-2">
            <h2 className="font-serif text-lg font-semibold text-[#101D30]">{item.title}</h2>
            <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{item.body || 'Not verified'}</p>
          </div>
        ))}
      </section>

      {/* Regulatory Authorities */}
      <section className="space-y-4">
        <h2 className="font-serif text-2xl font-semibold text-[#101D30]">
          Relevant Regulatory Authorities ({regulators.length})
        </h2>
        {regulators.length === 0 ? (
          <p className="text-sm text-[#5A6577] ymg-card p-5">
            Dedicated domestic retail FX/CFD regulatory authority records are still under research for {j.name}.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {regulators.map((r: any) => (
              <div key={r.slug} className="ymg-card ymg-card-interactive p-5 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-lg font-semibold text-[#101D30]">
                      <Link to={`/regulators/${r.slug}`} className="hover:text-[#365B78] transition-colors">
                        {r.abbreviation} — {r.official_name}
                      </Link>
                    </h3>
                    <p className="text-xs text-[#5A6577]">{r.licensing_framework}</p>
                  </div>
                </div>
                <p className="text-xs text-[#334155] leading-relaxed">{r.responsibilities}</p>
                <div className="flex items-center gap-4 pt-2 text-xs font-medium">
                  <Link to={`/regulators/${r.slug}`} className="text-[#365B78] hover:text-[#101D30] hover:underline transition-colors">
                    Regulator Profile
                  </Link>
                  {r.register_url && (
                    <a href={r.register_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#334155] hover:text-[#101D30] transition-colors">
                      <span>Official Public Register</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Locally Regulated vs Cross-Border Brokers */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#101D30]">
              Brokers Mapped for {j.name} ({brokers.length})
            </h2>
            <p className="text-xs text-[#5A6577] mt-1">
              Clearly distinguishes locally domiciled regulated entities from cross-border or restricted listings.
            </p>
          </div>
          {brokers.length >= 2 && (
            <Link to="/compare" className="text-xs font-semibold text-[#365B78] hover:text-[#101D30] hover:underline transition-colors">
              Compare these brokers side by side →
            </Link>
          )}
        </div>

        {brokers.length === 0 ? (
          <div className="ymg-card p-6 text-sm text-[#334155]">
            Your Market Gateway has not yet verified broker availability in {j.name}. We do not generate artificial “best broker” rankings for jurisdictions lacking primary entity evidence.
          </div>
        ) : (
          <div className="space-y-8">
            {localVerifiedBrokers.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#146C43]">
                  Locally Regulated Legal Entities in {j.name} ({localVerifiedBrokers.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {localVerifiedBrokers.map((b: any) => (
                    <BrokerJurisdictionCard
                      key={`${b.broker_slug}-${b.legal_entity_id}`}
                      b={b}
                      inCompare={compareSlugs.includes(b.broker_slug)}
                      onToggleCompare={() => toggleCompareSlug(b.broker_slug)}
                    />
                  ))}
                </div>
              </div>
            )}

            {crossBorderVerifiedBrokers.length > 0 && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#365B78]">
                    International Brokers Accepting {j.name} Residents via Overseas Regulated Entities ({crossBorderVerifiedBrokers.length})
                  </h3>
                  <p className="text-xs text-[#5A6577]">
                    These brokers accept residents of {j.name} cross-border through an overseas regulated legal entity rather than a domestic {j.name} licence. Regulatory protections and leverage rules are governed strictly by the contracting overseas regulator shown below.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {crossBorderVerifiedBrokers.map((b: any) => (
                    <BrokerJurisdictionCard
                      key={`${b.broker_slug}-${b.legal_entity_id}`}
                      b={b}
                      inCompare={compareSlugs.includes(b.broker_slug)}
                      onToggleCompare={() => toggleCompareSlug(b.broker_slug)}
                    />
                  ))}
                </div>
              </div>
            )}

            {informationalOrRestrictedBrokers.length > 0 && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9A5B13]">
                    Informational, Regulatory Notice or Restricted Entities ({informationalOrRestrictedBrokers.length})
                  </h3>
                  <p className="text-xs text-[#5A6577]">
                    Includes domestic non-CFD listings, firms with public regulatory notices/stop orders, deferred verifications, or brokers confirmed as unavailable to {j.name} residents.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {informationalOrRestrictedBrokers.map((b: any) => (
                    <BrokerJurisdictionCard
                      key={`${b.broker_slug}-${b.legal_entity_id}`}
                      b={b}
                      inCompare={compareSlugs.includes(b.broker_slug)}
                      onToggleCompare={() => toggleCompareSlug(b.broker_slug)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Evidence & FAQs */}
      {evidence.length > 0 && (
        <section className="ymg-card p-6 space-y-3">
          <h2 className="font-serif text-xl font-semibold text-[#101D30]">Jurisdiction Research Evidence</h2>
          <div className="divide-y divide-[#EFECE5] text-xs">
            {evidence.map((ev: any) => (
              <div key={ev.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#101D30]">{ev.source_organisation}</p>
                  <p className="text-[#334155]">{ev.verified_fact}</p>
                </div>
                <a href={ev.source_url} target="_blank" rel="noopener noreferrer" className="text-[#365B78] hover:text-[#101D30] hover:underline shrink-0 transition-colors">
                  Source ({ev.verification_date})
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      {faqs.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-serif text-2xl font-semibold text-[#101D30]">Frequently Asked Questions</h2>
          <div className="divide-y divide-[#EFECE5] ymg-card px-6">
            {faqs.map((f: any) => (
              <div key={f.id} className="py-4">
                <h3 className="font-serif text-base font-semibold text-[#101D30]">{f.question}</h3>
                <p className="text-xs sm:text-sm text-[#334155] mt-1.5 leading-relaxed">{f.answer}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function BrokerJurisdictionCard({
  b,
  inCompare,
  onToggleCompare,
}: {
  b: any;
  inCompare: boolean;
  onToggleCompare: () => void;
}) {
  return (
    <article className="ymg-card ymg-card-interactive p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <BrokerLogo
            slug={b.broker_slug}
            name={b.broker_name}
            monogram={b.brand_monogram}
            size="sm"
          />
          <div>
            <h4 className="font-serif text-lg font-semibold text-[#101D30]">
              <Link to={`/brokers/${b.broker_slug}`} className="hover:text-[#365B78] transition-colors">
                {b.broker_name}
              </Link>
            </h4>
            <p className="text-xs text-[#5A6577]">
              <span className={`font-semibold ${statusColorClass(b.eligibility_status)}`}>
                {formatEligibilityLabel(b.eligibility_status)}
              </span>
              <span aria-hidden="true"> · </span>
              <span>{b.legal_name}</span>
              {b.eligibility_status === 'verified_available' && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className={b.isLocallyRegulated ? 'text-[#146C43] font-medium' : 'text-[#365B78] font-medium'}>
                    {b.isLocallyRegulated
                      ? 'Locally regulated'
                      : `Overseas regulated (${b.entity_home_country_name || b.regulator_abbr})`}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>
        <span className="font-mono text-xs text-[#101D30] shrink-0">
          {b.regulator_abbr} {b.licence_number}
        </span>
      </div>
      <p className="text-xs text-[#334155] leading-relaxed">{b.consumer_protection_summary}</p>
      <div className="flex items-center justify-between pt-2.5 border-t border-[#EFECE5] text-xs">
        <span className="font-mono text-[#5A6577]">Cap: {b.leverage_cap}</span>
        <div className="flex items-center gap-3">
          <button type="button" onClick={onToggleCompare} className="inline-flex items-center gap-1 text-[#334155] hover:text-[#101D30] cursor-pointer transition-colors">
            <Scale className="w-3.5 h-3.5 text-[#C4A269]" />
            <span>{inCompare ? 'In Compare' : 'Compare'}</span>
          </button>
          <Link to={`/brokers/${b.broker_slug}`} className="font-semibold text-[#365B78] hover:text-[#101D30] hover:underline transition-colors">
            Profile →
          </Link>
        </div>
      </div>
    </article>
  );
}
