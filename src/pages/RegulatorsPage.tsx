import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { usePageMeta } from '../context/YmgContext';
import { apiGet, asArray, statusColorClass } from '../lib/api';
import { BrokerLogo } from '../components/BrokerLogo';

export function RegulatorsIndexPage() {
  usePageMeta(
    'Global Financial Regulatory Authorities',
    'Explore official financial regulators worldwide, public licence registers, investor compensation schemes, and supervised broker legal entities.'
  );

  const [regulators, setRegulators] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [continent, setContinent] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('q', search.trim());
    if (continent) params.set('continent', continent);
    setLoading(true);
    apiGet<{ regulators?: any[] }>(`/api/public/regulators?${params.toString()}`)
      .then((res) => setRegulators(asArray(res?.regulators)))
      .catch(() => setRegulators([]))
      .finally(() => setLoading(false));
  }, [search, continent]);

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-12 space-y-8">
      <div className="pb-6 border-b border-[#E2DDD3]">
        <div className="flex items-center gap-2.5 mb-1.5">
          <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
          <p className="text-xs font-semibold text-[#365B78]">Financial Regulatory Intelligence</p>
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#101D30]">
          Global Financial Regulatory Authorities
        </h1>
        <p className="text-sm sm:text-base text-[#334155] mt-2.5 max-w-3xl leading-relaxed">
          Regulatory frameworks differ substantially in capital requirements, leverage caps, client-money segregation audits, and insolvency compensation funds. We provide factual regulatory documentation without assigning unsupported quality scores.
        </p>
      </div>

      <div className="ymg-card border-t-2 border-t-[#C4A269] p-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search FCA, ASIC, MAS, CFTC, FSCA, CMA..."
          className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-xs text-[#101D30] w-full sm:w-72 focus:bg-white focus:border-[#365B78] transition-colors"
        />
        <select
          aria-label="Filter regulators by continent"
          value={continent}
          onChange={(e) => setContinent(e.target.value)}
          className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3 py-2 text-xs text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
        >
          <option value="">All Continents</option>
          {['Europe', 'Asia', 'North America', 'Oceania', 'Middle East', 'Africa', 'South America', 'Caribbean'].map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <span className="ml-auto text-xs font-mono tabular-nums text-[#5A6577]">
          {regulators.length} authorities
        </span>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-44 bg-white border border-[#E2DDD3] rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {regulators.map((r) => (
            <article key={r.slug} className="ymg-card ymg-card-interactive p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <p className="text-xs text-[#5A6577]">
                  <span>{r.flag_emoji} {r.jurisdiction_name}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{r.continent}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">{r.entity_count} indexed entit{r.entity_count === 1 ? 'y' : 'ies'}</span>
                </p>
                <h2 className="font-serif text-xl font-semibold text-[#101D30]">
                  <Link to={`/regulators/${r.slug}`} className="hover:text-[#365B78] transition-colors">
                    {r.abbreviation} — {r.official_name}
                  </Link>
                </h2>
                <p className="text-xs text-[#334155] leading-relaxed">{r.responsibilities}</p>
                <p className="text-xs text-[#5A6577] pt-1">
                  <strong className="text-[#101D30]">Compensation: </strong>
                  {r.investor_compensation}
                </p>
              </div>
              <div className="pt-3 border-t border-[#EFECE5] flex items-center justify-between text-xs">
                <Link to={`/regulators/${r.slug}`} className="font-semibold text-[#365B78] hover:text-[#101D30] hover:underline transition-colors">
                  View Supervised Entities →
                </Link>
                {r.register_url && (
                  <a href={r.register_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#5A6577] hover:text-[#101D30] transition-colors">
                    <span>Public Register</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function RegulatorDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    apiGet<any>(`/api/public/regulators/${encodeURIComponent(slug)}`)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [slug]);

  usePageMeta(
    data?.regulator ? `${data.regulator.abbreviation} (${data.regulator.official_name})` : 'Regulatory Authority',
    data?.regulator?.responsibilities || 'Financial regulator responsibilities, licensing framework, and regulated broker entities.'
  );

  if (loading) {
    return <div className="max-w-[1280px] mx-auto px-6 py-12"><div className="h-64 bg-white border border-[#E2DDD3] rounded-xl animate-pulse" /></div>;
  }
  if (!data?.regulator) {
    return (
      <div className="max-w-[1280px] mx-auto px-6 py-16 text-center">
        <h1 className="font-serif text-3xl font-semibold text-[#101D30]">Regulatory Authority Not Found</h1>
        <Link to="/regulators" className="inline-block mt-4 px-4.5 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors">
          All Regulators
        </Link>
      </div>
    );
  }

  const { regulator: r, entities } = data;

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-12 space-y-10">
      <nav aria-label="Breadcrumb" className="text-xs text-[#5A6577] flex items-center gap-2">
        <Link to="/" className="hover:text-[#101D30] transition-colors">Home</Link>
        <span>/</span>
        <Link to="/regulators" className="hover:text-[#101D30] transition-colors">Regulators</Link>
        <span>/</span>
        <span className="text-[#101D30] font-medium">{r.abbreviation}</span>
      </nav>

      <header className="ymg-card border-t-2 border-t-[#C4A269] p-6 sm:p-8 space-y-4">
        <p className="text-xs text-[#5A6577]">
          <Link to={`/countries/${r.jurisdiction_slug}`} className="text-[#365B78] hover:underline font-medium">
            {r.flag_emoji} {r.jurisdiction_name}
          </Link>
          <span aria-hidden="true"> · </span>
          <span>Last verified: <span className="font-mono">{r.last_verified_at}</span></span>
        </p>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#101D30]">
          {r.abbreviation} — {r.official_name}
        </h1>
        <p className="text-sm sm:text-base text-[#334155] leading-relaxed max-w-4xl">{r.responsibilities}</p>
        <div className="flex flex-wrap gap-4 pt-2 text-xs font-semibold">
          {r.official_website && (
            <a href={r.official_website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#101D30] hover:bg-[#365B78] text-white rounded-lg transition-colors">
              <span>Official Website</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {r.register_url && (
            <a href={r.register_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white border border-[#D8D2C6] hover:border-[#C4A269] text-[#101D30] rounded-lg transition-colors">
              <span>Verify Licences on Public Register</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="ymg-card p-6 space-y-2">
          <h2 className="font-serif text-lg font-semibold text-[#101D30]">Licensing Framework</h2>
          <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{r.licensing_framework}</p>
        </div>
        <div className="ymg-card p-6 space-y-2">
          <h2 className="font-serif text-lg font-semibold text-[#101D30]">Consumer Protection Arrangements</h2>
          <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{r.consumer_protection}</p>
        </div>
        <div className="ymg-card p-6 space-y-2">
          <h2 className="font-serif text-lg font-semibold text-[#101D30]">Investor Compensation Scheme</h2>
          <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{r.investor_compensation}</p>
        </div>
        <div className="ymg-card p-6 space-y-2">
          <h2 className="font-serif text-lg font-semibold text-[#101D30]">Enforcement &amp; Warning Notices</h2>
          <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{r.enforcement_warnings}</p>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-serif text-2xl font-semibold text-[#101D30]">
          Broker Legal Entities Supervised by {r.abbreviation} ({entities.length})
        </h2>
        {entities.length === 0 ? (
          <p className="text-sm text-[#5A6577] ymg-card p-6">
            No published broker legal entities are currently indexed under {r.abbreviation}.
          </p>
        ) : (
          <div className="ymg-card overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2DDD3] bg-[#F8F7F3] text-[#5A6577]">
                  <th className="py-3.5 px-4 font-semibold">Broker Brand</th>
                  <th className="py-3.5 px-4 font-semibold">Regulated Legal Entity</th>
                  <th className="py-3.5 px-4 font-semibold">Licence / Ref Number</th>
                  <th className="py-3.5 px-4 font-semibold">Licence Status</th>
                  <th className="py-3.5 px-4 font-semibold">Compensation</th>
                  <th className="py-3.5 px-4 font-semibold">Max Retail Leverage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5]">
                {entities.map((e: any) => (
                  <tr key={e.id} className="hover:bg-[#FCFBF9] transition-colors">
                    <td className="py-3.5 px-4 font-semibold text-[#101D30]">
                      <Link to={`/brokers/${e.broker_slug}`} className="inline-flex items-center gap-2.5 text-[#365B78] hover:text-[#101D30] hover:underline transition-colors">
                        <BrokerLogo
                          slug={e.broker_slug}
                          name={e.broker_name}
                          monogram={e.brand_monogram}
                          size="xs"
                        />
                        <span>{e.broker_name}</span>
                      </Link>
                    </td>
                    <td className="py-3.5 px-4 text-[#101D30]">{e.legal_name}</td>
                    <td className="py-3.5 px-4 font-mono text-[#101D30]">{e.licence_number}</td>
                    <td className={`py-3.5 px-4 font-semibold capitalize ${statusColorClass(e.licence_status)}`}>
                      {String(e.licence_status).replace('_', ' ')}
                    </td>
                    <td className="py-3.5 px-4 text-[#334155]">{e.compensation_scheme}</td>
                    <td className="py-3.5 px-4 font-mono text-[#101D30]">{e.max_retail_leverage}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
