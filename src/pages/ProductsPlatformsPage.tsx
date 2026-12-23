import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { usePageMeta } from '../context/YmgContext';
import { apiGet, asArray } from '../lib/api';
import { BrokerLogo } from '../components/BrokerLogo';
import { trackEvent } from '../lib/analytics';

export function ProductsIndexPage() {
  usePageMeta(
    'Financial Products & Market Instruments',
    'Structured guides explaining forex, CFDs, cash equities, ETFs, indices, commodities, bonds, futures, options, and ownership vs derivative risk.'
  );

  const [products, setProducts] = useState<any[]>([]);
  const [filterType, setFilterType] = useState<'all' | 'cash' | 'derivative'>('all');

  useEffect(() => {
    apiGet<{ products?: any[] }>('/api/public/products')
      .then((res) => setProducts(asArray(res?.products)))
      .catch(() => setProducts([]));
  }, []);

  const filtered = products.filter((p) => {
    if (filterType === 'cash') return p.is_derivative === 0;
    if (filterType === 'derivative') return p.is_derivative === 1;
    return true;
  });

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-12 space-y-8">
      <div className="pb-6 border-b border-[#E2DDD3] space-y-3">
        <div className="flex items-center gap-2.5">
          <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
          <p className="text-xs font-semibold text-[#365B78]">Financial Product Architecture</p>
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#101D30]">
          Financial Products &amp; Asset Classes
        </h1>
        <p className="text-sm sm:text-base text-[#334155] max-w-3xl leading-relaxed">
          Permission to offer one financial instrument never authorises another. Understand the structural difference between direct ownership of underlying securities and leveraged derivative contracts before choosing a broker.
        </p>

        <div className="flex items-center gap-1 p-1 bg-[#EFECE5] border border-[#DDD7CB] rounded-lg w-fit">
          {[
            { id: 'all', label: 'All Products' },
            { id: 'derivative', label: 'Derivatives (Forex, CFDs, Futures)' },
            { id: 'cash', label: 'Cash Ownership (Equities, ETFs, Bonds)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterType(tab.id as any)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                filterType === tab.id ? 'bg-white text-[#101D30] shadow-xs' : 'text-[#5A6577] hover:text-[#101D30]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {filtered.map((p) => (
          <article key={p.slug} className="ymg-card ymg-card-interactive p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <p className="text-xs text-[#5A6577]">
                <span className="font-semibold text-[#365B78]">{p.category}</span>
                <span aria-hidden="true"> · </span>
                <span className={p.is_derivative ? 'text-[#9A5B13] font-medium' : 'text-[#146C43] font-medium'}>
                  {p.is_derivative ? 'Derivative Exposure' : 'Direct / Custodial Underlying Ownership'}
                </span>
              </p>
              <h2 className="font-serif text-xl font-semibold text-[#101D30]">
                <Link to={`/products/${p.slug}`} className="hover:text-[#365B78] transition-colors">
                  {p.name}
                </Link>
              </h2>
              <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{p.description}</p>
              <p className="text-xs text-[#5A6577] leading-relaxed">
                <strong className="text-[#101D30]">Ownership distinction: </strong>
                {p.ownership_distinction}
              </p>
            </div>
            <div className="pt-3 border-t border-[#EFECE5] flex items-center justify-between text-xs font-medium">
              <Link to={`/products/${p.slug}`} className="text-[#365B78] hover:text-[#101D30] hover:underline transition-colors">
                Product Risks &amp; Broker Availability →
              </Link>
              <Link to={`/find-a-broker?product=${p.slug}`} className="text-[#5A6577] hover:text-[#101D30] transition-colors">
                Find Brokers
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    apiGet<any>(`/api/public/products/${encodeURIComponent(slug)}`)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [slug]);

  usePageMeta(
    data?.product ? data.product.name : 'Financial Product',
    data?.product?.description || 'Product mechanics, risks, regulatory rules, and broker availability.'
  );

  if (loading) return <div className="max-w-[1280px] mx-auto px-6 py-12"><div className="h-64 bg-white border border-[#E2DDD3] rounded-xl animate-pulse" /></div>;
  if (!data?.product) return <div className="max-w-[1280px] mx-auto px-6 py-16 text-center"><h1 className="font-serif text-2xl text-[#101D30]">Product Not Found</h1></div>;

  const { product: p, availability } = data;

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-12 space-y-10">
      <nav aria-label="Breadcrumb" className="text-xs text-[#5A6577] flex items-center gap-2">
        <Link to="/" className="hover:text-[#101D30] transition-colors">Home</Link>
        <span>/</span>
        <Link to="/products" className="hover:text-[#101D30] transition-colors">Financial Products</Link>
        <span>/</span>
        <span className="text-[#101D30] font-medium">{p.name}</span>
      </nav>

      <header className="ymg-card border-t-2 border-t-[#C4A269] p-6 sm:p-8 space-y-3">
        <p className="text-xs font-semibold text-[#365B78]">
          {p.category} · {p.is_derivative ? 'Derivative Instrument' : 'Underlying Asset Ownership'}
        </p>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#101D30]">{p.name}</h1>
        <p className="text-sm sm:text-base text-[#334155] leading-relaxed max-w-4xl">{p.description}</p>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="ymg-card p-6 space-y-2">
          <h2 className="font-serif text-lg font-semibold text-[#101D30]">Ownership vs Derivative Distinction</h2>
          <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{p.ownership_distinction}</p>
        </div>
        <div className="ymg-card p-6 space-y-2">
          <h2 className="font-serif text-lg font-semibold text-[#101D30]">How the Product Works</h2>
          <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{p.how_it_works}</p>
        </div>
        <div className="ymg-card p-6 space-y-2">
          <h2 className="font-serif text-lg font-semibold text-[#B42318]">Principal Risks</h2>
          <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{p.principal_risks}</p>
        </div>
        <div className="ymg-card p-6 space-y-2">
          <h2 className="font-serif text-lg font-semibold text-[#101D30]">Regulatory Considerations &amp; Restrictions</h2>
          <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">
            {p.regulatory_considerations} {p.customer_restrictions}
          </p>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-serif text-2xl font-semibold text-[#101D30]">
          Verified Entity-Level Availability ({availability.length})
        </h2>
        <div className="ymg-card overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E2DDD3] bg-[#F8F7F3] text-[#5A6577]">
                <th className="py-3.5 px-4 font-semibold">Broker</th>
                <th className="py-3.5 px-4 font-semibold">Verified Legal Entity</th>
                <th className="py-3.5 px-4 font-semibold">Jurisdiction</th>
                <th className="py-3.5 px-4 font-semibold">Leverage Cap</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5]">
              {availability.map((row: any, i: number) => (
                <tr key={i} className="hover:bg-[#FCFBF9] transition-colors">
                  <td className="py-3.5 px-4 font-semibold">
                    <Link to={`/brokers/${row.slug}`} className="inline-flex items-center gap-2.5 text-[#365B78] hover:text-[#101D30] hover:underline transition-colors">
                      <BrokerLogo
                        slug={row.slug}
                        name={row.name}
                        monogram={row.brand_monogram}
                        size="xs"
                      />
                      <span>{row.name}</span>
                    </Link>
                  </td>
                  <td className="py-3.5 px-4 text-[#101D30]">{row.legal_name}</td>
                  <td className="py-3.5 px-4">{row.flag_emoji} {row.jurisdiction_name}</td>
                  <td className="py-3.5 px-4 font-mono text-[#101D30]">{row.leverage_cap}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export function PlatformsPage() {
  usePageMeta(
    'Trading Platforms Compared',
    'Compare MetaTrader 4, MetaTrader 5, cTrader, TradingView, Trader Workstation (TWS), and proprietary broker trading platforms.'
  );

  const [platforms, setPlatforms] = useState<any[]>([]);

  useEffect(() => {
    apiGet<{ platforms?: any[] }>('/api/public/platforms')
      .then((res) => {
        const list = asArray(res?.platforms);
        setPlatforms(list);
        if (list.length > 0) {
          trackEvent('platform_view', {
            platform_slug: 'all_platforms',
            platform_name: 'Trading Platforms Directory',
            platform_type: 'directory',
            interaction_type: 'directory_view',
          });
        }
      })
      .catch(() => setPlatforms([]));
  }, []);

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-12 space-y-8">
      <div className="pb-6 border-b border-[#E2DDD3]">
        <div className="flex items-center gap-2.5 mb-1.5">
          <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
          <p className="text-xs font-semibold text-[#365B78]">Execution Software Overview</p>
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#101D30]">Trading Platforms</h1>
        <p className="text-sm sm:text-base text-[#334155] mt-2.5 max-w-3xl leading-relaxed">
          Understand the differences between third-party trading terminals (MT4, MT5, cTrader, TradingView) and broker-engineered proprietary platforms.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {platforms.map((pl) => (
          <article key={pl.slug} className="ymg-card ymg-card-interactive p-6 space-y-3">
            <p className="text-xs text-[#5A6577]">
              <span className="font-semibold text-[#365B78]">{pl.vendor}</span>
              <span aria-hidden="true"> · </span>
              <span className="capitalize">{pl.platform_type.replace('_', ' ')}</span>
            </p>
            <h2 className="font-serif text-xl font-semibold text-[#101D30]">{pl.name}</h2>
            <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{pl.description}</p>
            <dl className="grid grid-cols-2 gap-3 pt-3 border-t border-[#EFECE5] text-xs">
              <div>
                <dt className="text-[#5A6577]">Supported Devices</dt>
                <dd className="text-[#101D30] mt-0.5">{pl.supported_os.join(', ')}</dd>
              </div>
              <div>
                <dt className="text-[#5A6577]">Automated Trading</dt>
                <dd className="text-[#101D30] mt-0.5">{pl.automated_trading ? 'Supported' : 'Manual / Limited'}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[#5A6577]">Charting &amp; Tools</dt>
                <dd className="text-[#334155] mt-0.5">{pl.charting_tools}</dd>
              </div>
            </dl>
            <div className="pt-2">
              <Link
                to={`/brokers`}
                onClick={() =>
                  trackEvent('platform_view', {
                    platform_slug: pl.slug,
                    platform_name: pl.name,
                    platform_type: pl.platform_type || 'unknown',
                    interaction_type: 'explore_platform_brokers',
                  })
                }
                className="text-xs font-semibold text-[#365B78] hover:text-[#101D30] hover:underline transition-colors"
              >
                Filter brokers supporting this platform →
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
