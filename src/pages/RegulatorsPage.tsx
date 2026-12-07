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
    <div className="max-w-[1280px] mx-auto px-6 py-10 space-y-8">
      <div className="pb-6 border-b border-[#E2DED6]">
        <p className="text-xs font-medium text-[#1A4B84] mb-1">Financial Regulatory Intelligence</p>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#0F1B2D]">
          Global Financial Regulatory Authorities
        </h1>
        <p className="text-sm sm:text-base text-[#374151] mt-2 max-w-3xl">
          Regulatory frameworks differ substantially in capital requirements, leverage caps, client-money segregation audits, and insolvency compensation funds. We provide factual regulatory documentation without assigning unsupported quality scores.
        </p>
      </div>

      <div className="bg-white border border-[#E2DED6] rounded-md p-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search FCA, ASIC, MAS, CFTC, FSCA, CMA..."
          className="bg-[#F9F8F6] border border-[#D8D3C8] rounded px-3 py-2 text-xs text-[#0F1B2D] w-full sm:w-72"
        />
        <select
          aria-label="Filter regulators by continent"
          value={continent}
          onChange={(e) => setContinent(e.target.value)}
          className="bg-[#F9F8F6] border border-[#D8D3C8] rounded px-3 py-2 text-xs text-[#0F1B2D]"
        >
          <option value="">All Continents</option>
          {['Europe', 'Asia', 'North America', 'Oceania', 'Middle East', 'Africa', 'South America', 'Caribbean'].map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <span className="ml-auto text-xs font-mono tabular-nums text-[#5B6472]">
          {regulators.length} authorities
        </span>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-44 bg-white border border-[#E2DED6] rounded-md animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {regulators.map((r) => (
            <article key={r.slug} className="bg-white border border-[#E2DED6] rounded-md p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <p className="text-xs text-[#5B6472]">
                  <span>{r.flag_emoji} {r.jurisdiction_name}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{r.continent}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">{r.entity_count} indexed entit{r.entity_count === 1 ? 'y' : 'ies'}</span>
                </p>
                <h2 className="font-serif text-xl font-semibold text-[#0F1B2D]">
                  <Link to={`/regulators/${r.slug}`} className="hover:text-[#1A4B84]">
                    {r.abbreviation} — {r.official_name}
                  </Link>
                </h2>
                <p className="text-xs text-[#374151] leading-relaxed">{r.responsibilities}</p>
                <p className="text-xs text-[#5B6472] pt-1">
                  <strong className="text-[#0F1B2D]">Compensation: </strong>
                  {r.investor_compensation}
                </p>
              </div>
              <div className="pt-3 border-t border-[#F1EFEA] flex items-center justify-between text-xs">
                <Link to={`/regulators/${r.slug}`} className="font-semibold text-[#1A4B84] hover:underline">
                  View Supervised Entities →
                </Link>
                {r.register_url && (
                  <a href={r.register_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#5B6472] hover:text-[#0F1B2D]">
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
    return <div className="max-w-[1280px] mx-auto px-6 py-12"><div className="h-64 bg-white border border-[#E2DED6] rounded-md animate-pulse" /></div>;
  }
  if (!data?.regulator) {
    return (
      <div className="max-w-[1280px] mx-auto px-6 py-16 text-center">
        <h1 className="font-serif text-3xl font-semibold text-[#0F1B2D]">Regulatory Authority Not Found</h1>
        <Link to="/regulators" className="inline-block mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#0F1B2D] rounded-md">
          All Regulators
        </Link>
      </div>
    );
  }

  const { regulator: r, entities } = data;

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-10 space-y-10">
      <nav aria-label="Breadcrumb" className="text-xs text-[#5B6472] flex items-center gap-2">
        <Link to="/" className="hover:text-[#0F1B2D]">Home</Link>
        <span>/</span>
        <Link to="/regulators" className="hover:text-[#0F1B2D]">Regulators</Link>
        <span>/</span>
        <span className="text-[#0F1B2D] font-medium">{r.abbreviation}</span>
      </nav>

      <header className="bg-white border border-[#E2DED6] rounded-md p-6 sm:p-8 space-y-4">
        <p className="text-xs text-[#5B6472]">
          <Link to={`/countries/${r.jurisdiction_slug}`} className="text-[#1A4B84] hover:underline font-medium">
            {r.flag_emoji} {r.jurisdiction_name}
          </Link>
          <span aria-hidden="true"> · </span>
          <span>Last verified: <span className="font-mono">{r.last_verified_at}</span></span>
        </p>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#0F1B2D]">
          {r.abbreviation} — {r.official_name}
        </h1>
        <p className="text-sm sm:text-base text-[#374151] leading-relaxed max-w-4xl">{r.responsibilities}</p>
        <div className="flex flex-wrap gap-4 pt-2 text-xs font-semibold">
          {r.official_website && (
            <a href={r.official_website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F1B2D] text-white rounded-md">
              <span>Official Website</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {r.register_url && (
            <a href={r.register_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-[#D8D3C8] text-[#0F1B2D] rounded-md">
              <span>Verify Licences on Public Register</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E2DED6] rounded-md p-6 space-y-2">
          <h2 className="font-serif text-lg font-semibold text-[#0F1B2D]">Licensing Framework</h2>
          <p className="text-xs sm:text-sm text-[#374151] leading-relaxed">{r.licensing_framework}</p>
        </div>
        <div className="bg-white border border-[#E2DED6] rounded-md p-6 space-y-2">
          <h2 className="font-serif text-lg font-semibold text-[#0F1B2D]">Consumer Protection Arrangements</h2>
          <p className="text-xs sm:text-sm text-[#374151] leading-relaxed">{r.consumer_protection}</p>
        </div>
        <div className="bg-white border border-[#E2DED6] rounded-md p-6 space-y-2">
          <h2 className="font-serif text-lg font-semibold text-[#0F1B2D]">Investor Compensation Scheme</h2>
          <p className="text-xs sm:text-sm text-[#374151] leading-relaxed">{r.investor_compensation}</p>
        </div>
        <div className="bg-white border border-[#E2DED6] rounded-md p-6 space-y-2">
          <h2 className="font-serif text-lg font-semibold text-[#0F1B2D]">Enforcement &amp; Warning Notices</h2>
          <p className="text-xs sm:text-sm text-[#374151] leading-relaxed">{r.enforcement_warnings}</p>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-serif text-2xl font-semibold text-[#0F1B2D]">
          Broker Legal Entities Supervised by {r.abbreviation} ({entities.length})
        </h2>
        {entities.length === 0 ? (
          <p className="text-sm text-[#5B6472] bg-white border border-[#E2DED6] rounded-md p-6">
            No published broker legal entities are currently indexed under {r.abbreviation}.
          </p>
        ) : (
          <div className="bg-white border border-[#E2DED6] rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2DED6] bg-[#F9F8F6] text-[#5B6472]">
                  <th className="py-3 px-4 font-semibold">Broker Brand</th>
                  <th className="py-3 px-4 font-semibold">Regulated Legal Entity</th>
                  <th className="py-3 px-4 font-semibold">Licence / Ref Number</th>
                  <th className="py-3 px-4 font-semibold">Licence Status</th>
                  <th className="py-3 px-4 font-semibold">Compensation</th>
                  <th className="py-3 px-4 font-semibold">Max Retail Leverage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EFEA]">
                {entities.map((e: any) => (
                  <tr key={e.id}>
                    <td className="py-3.5 px-4 font-semibold text-[#0F1B2D]">
                      <Link to={`/brokers/${e.broker_slug}`} className="inline-flex items-center gap-2.5 text-[#1A4B84] hover:underline">
                        <BrokerLogo
                          slug={e.broker_slug}
                          name={e.broker_name}
                          monogram={e.brand_monogram}
                          size="xs"
                        />
                        <span>{e.broker_name}</span>
                      </Link>
                    </td>
                    <td className="py-3.5 px-4 text-[#0F1B2D]">{e.legal_name}</td>
                    <td className="py-3.5 px-4 font-mono text-[#0F1B2D]">{e.licence_number}</td>
                    <td className={`py-3.5 px-4 font-semibold capitalize ${statusColorClass(e.licence_status)}`}>
                      {String(e.licence_status).replace('_', ' ')}
                    </td>
                    <td className="py-3.5 px-4 text-[#374151]">{e.compensation_scheme}</td>
                    <td className="py-3.5 px-4 font-mono text-[#0F1B2D]">{e.max_retail_leverage}</td>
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
