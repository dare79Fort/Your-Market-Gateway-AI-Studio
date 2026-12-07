import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ExternalLink, Scale, ShieldCheck, AlertTriangle, FileText } from 'lucide-react';
import { useYmg, usePageMeta } from '../context/YmgContext';
import {
  apiGet,
  asArray,
  formatAdmissionLabel,
  formatEligibilityLabel,
  statusColorClass,
} from '../lib/api';
import { BrokerLogo } from '../components/BrokerLogo';

export function BrokerProfilePage() {
  const { slug } = useParams<{ slug: string }>();
  const { selectedCountry, compareSlugs, toggleCompareSlug } = useYmg();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setError('');
    apiGet<any>(`/api/public/brokers/${encodeURIComponent(slug)}?country=${encodeURIComponent(selectedCountry)}`)
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [slug, selectedCountry]);

  usePageMeta(
    data?.broker ? `${data.broker.name} Broker Profile & Legal Entities` : 'Broker Profile',
    data?.broker?.overview || 'Verified broker legal entities, regulatory licences, trading accounts, and primary evidence.'
  );

  if (loading) {
    return (
      <div className="max-w-[1280px] mx-auto px-6 py-12">
        <div className="h-64 bg-white border border-[#E2DED6] rounded-md animate-pulse" />
      </div>
    );
  }

  if (error || !data?.broker) {
    return (
      <div className="max-w-[1280px] mx-auto px-6 py-16 text-center">
        <h1 className="font-serif text-3xl font-semibold text-[#0F1B2D]">Broker Profile Not Found</h1>
        <p className="text-sm text-[#5B6472] mt-2">{error || 'This broker profile is unavailable.'}</p>
        <Link to="/brokers" className="inline-block mt-6 px-4 py-2 text-xs font-semibold text-white bg-[#0F1B2D] rounded-md">
          Return to Broker Directory
        </Link>
      </div>
    );
  }

  const broker = data.broker;
  const entities = asArray<any>(data.entities);
  const eligibility = asArray<any>(data.eligibility);
  const accounts = asArray<any>(data.accounts);
  const evidence = asArray<any>(data.evidence);
  const referral = data.referral || null;
  const activeCountryEligibility = eligibility.find((e: any) => e.iso2 === selectedCountry) || null;
  const inCompare = compareSlugs.includes(broker.slug);

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-10 space-y-10">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs text-[#5B6472] flex items-center gap-2">
        <Link to="/" className="hover:text-[#0F1B2D]">Home</Link>
        <span>/</span>
        <Link to="/brokers" className="hover:text-[#0F1B2D]">Brokers</Link>
        <span>/</span>
        <span className="text-[#0F1B2D] font-medium">{broker.name}</span>
      </nav>

      {/* Profile Header */}
      <header className="bg-white border border-[#E2DED6] rounded-md p-6 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="flex items-start gap-4">
            <BrokerLogo
              slug={broker.slug}
              name={broker.name}
              monogram={broker.brand_monogram}
              size="lg"
            />
            <div className="space-y-1.5">
              <p className="text-xs text-[#5B6472]">
                <span className={`font-semibold ${statusColorClass(broker.admission_status)}`}>
                  {formatAdmissionLabel(broker.admission_status)}
                </span>
                <span aria-hidden="true"> · </span>
                <span>Corporate Group: {broker.corporate_group_name || 'Independent'}</span>
                {broker.public_listing && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono">{broker.public_listing}</span>
                  </>
                )}
              </p>
              <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#0F1B2D]">
                {broker.name}
              </h1>
              <p className="text-xs text-[#5B6472]">
                Founded {broker.founded_year || 'Not verified'} · Headquarters: {broker.headquarters || 'Not verified'} · Last verified:{' '}
                <span className="font-mono">{broker.verification_date || 'Pending'}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => toggleCompareSlug(broker.slug)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md border whitespace-nowrap ${
                inCompare
                  ? 'bg-[#1A4B84]/10 border-[#1A4B84] text-[#1A4B84]'
                  : 'bg-white border-[#D8D3C8] text-[#0F1B2D]'
              }`}
            >
              <Scale className="w-4 h-4" />
              <span>{inCompare ? 'Selected for Comparison' : 'Compare Broker'}</span>
            </button>
            {referral?.commercialEligible && referral.referralCode ? (
              <a
                href={`/api/referrals/go/${encodeURIComponent(referral.referralCode)}`}
                rel="noopener noreferrer sponsored"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#1A4B84] hover:bg-[#133966] rounded-md whitespace-nowrap"
              >
                <span>Visit Broker (Partner Link)</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ) : (
              <a
                href={broker.official_website}
                target="_blank"
                rel={/[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(broker.official_website || '') ? 'noopener noreferrer sponsored' : 'noopener noreferrer nofollow'}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F1B2D] hover:bg-[#1A4B84] rounded-md whitespace-nowrap"
              >
                <span>
                  {/[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(broker.official_website || '')
                    ? 'Visit Official Website'
                    : 'Official Website (Informational)'}
                </span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>

        <p className="text-sm sm:text-base text-[#374151] leading-relaxed max-w-4xl">
          {broker.overview}
        </p>

        {/* Commercial Disclosure ONLY if server-verified active referral exists */}
        {referral?.commercialEligible && (
          <div className="bg-[#F9F8F6] border border-[#D8D3C8] rounded p-4 text-xs text-[#374151] space-y-1">
            <p className="font-semibold text-[#0F1B2D]">Partner Referral Disclosure &amp; Risk Warning</p>
            <p>{referral.disclosure}</p>
            <p className="text-[#B42318]">{referral.riskWarning}</p>
          </div>
        )}

        {/* Active Jurisdiction Status Banner */}
        <div className="bg-[#F9F8F6] border border-[#E2DED6] rounded-md p-5">
          <p className="text-xs font-semibold text-[#0F1B2D] mb-2">
            Applicable Status for Your Selected Jurisdiction ({selectedCountry})
          </p>
          {activeCountryEligibility ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
              <div>
                <p className="text-[#5B6472]">Eligibility Status</p>
                <p className={`font-semibold mt-0.5 ${statusColorClass(activeCountryEligibility.eligibility_status)}`}>
                  {formatEligibilityLabel(activeCountryEligibility.eligibility_status)}
                </p>
              </div>
              <div>
                <p className="text-[#5B6472]">Applicable Legal Entity</p>
                <p className="font-medium text-[#0F1B2D] mt-0.5">{activeCountryEligibility.legal_name || 'Not established'}</p>
              </div>
              <div>
                <p className="text-[#5B6472]">Regulator &amp; Licence</p>
                <p className="font-mono text-[#0F1B2D] mt-0.5">
                  {activeCountryEligibility.regulator_abbr || 'N/A'} · {activeCountryEligibility.licence_number || 'Not verified'}
                </p>
              </div>
              <div>
                <p className="text-[#5B6472]">Retail Leverage Cap</p>
                <p className="font-mono text-[#0F1B2D] mt-0.5">{activeCountryEligibility.leverage_cap}</p>
              </div>
              <div className="md:col-span-4 pt-2 border-t border-[#E2DED6] text-[#374151]">
                <span className="font-semibold text-[#0F1B2D]">Consumer protection summary: </span>
                {activeCountryEligibility.consumer_protection_summary}
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#9A5B13]">
              No verified legal entity is currently mapped for {broker.name} in {selectedCountry}. Do not assume protections from other jurisdictions apply if you reside in {selectedCountry}.
            </p>
          )}
        </div>
      </header>

      {/* Legal Entities & Regulatory Licences Table */}
      <section className="space-y-4">
        <div>
          <p className="text-xs font-medium text-[#1A4B84]">Legal Entity Architecture</p>
          <h2 className="font-serif text-2xl font-semibold text-[#0F1B2D]">
            Regulated Legal Entities &amp; Licences ({entities.length})
          </h2>
          <p className="text-xs text-[#5B6472] mt-1">
            Each legal entity is distinct. Compensation funds, negative balance protection, and product permissions apply strictly to the entity holding your account.
          </p>
        </div>

        <div className="bg-white border border-[#E2DED6] rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E2DED6] bg-[#F9F8F6] text-[#5B6472]">
                <th className="py-3 px-4 font-semibold">Legal Entity</th>
                <th className="py-3 px-4 font-semibold">Jurisdiction</th>
                <th className="py-3 px-4 font-semibold">Regulator &amp; Licence</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Compensation Scheme</th>
                <th className="py-3 px-4 font-semibold">Negative Balance</th>
                <th className="py-3 px-4 font-semibold">Max Retail Leverage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1EFEA]">
              {entities.map((e: any) => (
                <tr key={e.id} className={e.iso2 === selectedCountry ? 'bg-[#1A4B84]/[0.04]' : ''}>
                  <td className="py-3.5 px-4">
                    <p className="font-semibold text-[#0F1B2D]">{e.legal_name}</p>
                    {e.notes && <p className="text-[11px] text-[#5B6472] mt-0.5 max-w-xs">{e.notes}</p>}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <Link to={`/countries/${e.jurisdiction_slug}`} className="hover:text-[#1A4B84]">
                      {e.flag_emoji} {e.jurisdiction_name}
                    </Link>
                  </td>
                  <td className="py-3.5 px-4">
                    <Link to={`/regulators/${e.regulator_slug}`} className="font-semibold text-[#1A4B84] hover:underline">
                      {e.regulator_abbr}
                    </Link>
                    <p className="font-mono text-[#0F1B2D]">{e.licence_number}</p>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span className={`font-semibold capitalize ${statusColorClass(e.licence_status)}`}>
                      {String(e.licence_status || 'unverified').replace('_', ' ')}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-[#374151] max-w-[200px]">{e.compensation_scheme}</td>
                  <td className="py-3.5 px-4 text-[#374151]">{e.negative_balance_protection}</td>
                  <td className="py-3.5 px-4 font-mono text-[#0F1B2D]">{e.max_retail_leverage}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Trading Accounts, Costs, Funding & Support */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <section className="lg:col-span-7 bg-white border border-[#E2DED6] rounded-md p-6 space-y-5">
          <h2 className="font-serif text-2xl font-semibold text-[#0F1B2D]">Trading Accounts &amp; Conditions</h2>
          {accounts.length === 0 ? (
            <p className="text-sm text-[#5B6472]">
              Detailed account-level fee schedules have not yet been verified for this broker profile.
            </p>
          ) : (
            accounts.map((acc: any) => (
              <div key={acc.id} className="space-y-4 border-t border-[#F1EFEA] pt-4 first:border-t-0 first:pt-0">
                <div>
                  <h3 className="font-serif text-lg font-semibold text-[#0F1B2D]">{acc.account_name}</h3>
                  <p className="text-xs text-[#5B6472]">{acc.account_type}</p>
                </div>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <dt className="text-[#5B6472]">Minimum Deposit</dt>
                    <dd className="font-mono text-[#0F1B2D] mt-0.5">
                      {acc.min_deposit_amount !== null ? `${acc.min_deposit_currency} ${acc.min_deposit_amount}` : 'Not verified'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6472]">Typical EUR/USD Spread</dt>
                    <dd className="font-mono text-[#0F1B2D] mt-0.5">{acc.typical_spread_eurusd}</dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6472]">Commission Structure</dt>
                    <dd className="text-[#0F1B2D] mt-0.5">{acc.commission_structure}</dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6472]">Other Fees / Inactivity</dt>
                    <dd className="text-[#0F1B2D] mt-0.5">{acc.other_fees}</dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6472]">Supported Platforms</dt>
                    <dd className="text-[#0F1B2D] mt-0.5">{acc.platforms.join(', ') || 'Not verified'}</dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6472]">Account Base Currencies</dt>
                    <dd className="font-mono text-[#0F1B2D] mt-0.5">{acc.base_currencies.join(', ') || 'Not verified'}</dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6472]">Margin Call / Stop-Out</dt>
                    <dd className="font-mono text-[#0F1B2D] mt-0.5">{acc.margin_call_level} / {acc.stop_out_level}</dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6472]">Islamic / Demo / Automated</dt>
                    <dd className="text-[#0F1B2D] mt-0.5">
                      {broker.islamic_account_available} · {broker.demo_account_available} · {broker.automated_trading_available}
                    </dd>
                  </div>
                </dl>
              </div>
            ))
          )}
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E2DED6] rounded-md p-6 space-y-5">
          <h2 className="font-serif text-2xl font-semibold text-[#0F1B2D]">Funding, Support &amp; Research</h2>
          <dl className="space-y-3 text-xs">
            <div className="pb-3 border-b border-[#F1EFEA]">
              <dt className="text-[#5B6472]">Deposit Methods</dt>
              <dd className="text-[#0F1B2D] mt-0.5">{broker.deposit_methods.join(', ') || 'Not verified'}</dd>
            </div>
            <div className="pb-3 border-b border-[#F1EFEA]">
              <dt className="text-[#5B6472]">Withdrawal Methods</dt>
              <dd className="text-[#0F1B2D] mt-0.5">{broker.withdrawal_methods.join(', ') || 'Not verified'}</dd>
            </div>
            <div className="pb-3 border-b border-[#F1EFEA]">
              <dt className="text-[#5B6472]">Funding &amp; Withdrawal Fees</dt>
              <dd className="text-[#0F1B2D] mt-0.5">
                Deposits: {broker.funding_fees || 'Not verified'} · Withdrawals: {broker.withdrawal_fees || 'Not verified'}
              </dd>
            </div>
            <div className="pb-3 border-b border-[#F1EFEA]">
              <dt className="text-[#5B6472]">Customer Support &amp; Languages</dt>
              <dd className="text-[#0F1B2D] mt-0.5">
                {broker.support_channels.join(', ') || 'Not verified'} ({broker.supported_languages.join(', ') || 'Not verified'})
              </dd>
            </div>
            <div className="pb-3 border-b border-[#F1EFEA]">
              <dt className="text-[#5B6472]">Educational Resources</dt>
              <dd className="text-[#374151] mt-0.5 leading-relaxed">{broker.education_summary || 'Not verified'}</dd>
            </div>
            <div>
              <dt className="text-[#5B6472]">Research Tools</dt>
              <dd className="text-[#374151] mt-0.5 leading-relaxed">{broker.research_tools_summary || 'Not verified'}</dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Editorial Assessment, Material Risks & Information Limitations */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white border border-[#E2DED6] rounded-md p-6 space-y-3">
          <h3 className="font-serif text-lg font-semibold text-[#146C43] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" />
            <span>Verified Advantages</span>
          </h3>
          <ul className="space-y-2 text-xs text-[#374151] list-disc pl-4 leading-relaxed">
            {broker.pros.map((item: string, i: number) => <li key={i}>{item}</li>)}
          </ul>
        </div>
        <div className="bg-white border border-[#E2DED6] rounded-md p-6 space-y-3">
          <h3 className="font-serif text-lg font-semibold text-[#9A5B13]">Documented Disadvantages</h3>
          <ul className="space-y-2 text-xs text-[#374151] list-disc pl-4 leading-relaxed">
            {broker.cons.map((item: string, i: number) => <li key={i}>{item}</li>)}
          </ul>
        </div>
        <div className="bg-white border border-[#E2DED6] rounded-md p-6 space-y-3">
          <h3 className="font-serif text-lg font-semibold text-[#B42318] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            <span>Material Risks &amp; Limitations</span>
          </h3>
          <ul className="space-y-2 text-xs text-[#374151] list-disc pl-4 leading-relaxed">
            {broker.material_risks.map((item: string, i: number) => <li key={i}>{item}</li>)}
          </ul>
          {broker.info_limitations && (
            <p className="text-xs text-[#5B6472] pt-2 border-t border-[#F1EFEA]">
              <strong className="text-[#0F1B2D]">Information limitations:</strong> {broker.info_limitations}
            </p>
          )}
        </div>
      </section>

      {/* Primary Evidence & Provenance Records */}
      <section className="bg-white border border-[#E2DED6] rounded-md p-6 space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h2 className="font-serif text-2xl font-semibold text-[#0F1B2D] flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#1A4B84]" />
            <span>Supporting Evidence &amp; Verification Provenance</span>
          </h2>
          <span className="text-xs font-mono text-[#5B6472]">{evidence.length} evidence record(s)</span>
        </div>
        <div className="divide-y divide-[#F1EFEA]">
          {evidence.map((ev: any) => (
            <div key={ev.id} className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
              <div className="space-y-1">
                <p className="font-semibold text-[#0F1B2D]">
                  {ev.source_organisation}
                  <span className="font-normal text-[#5B6472]"> · </span>
                  <span className={statusColorClass(ev.evidence_status)}>{ev.evidence_status}</span>
                </p>
                <p className="text-[#374151]">{ev.verified_fact}</p>
              </div>
              <div className="text-right shrink-0 space-y-1">
                <a
                  href={ev.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#1A4B84] hover:underline font-medium"
                >
                  <span>Verify Source</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <p className="font-mono text-[11px] text-[#5B6472]">Verified {ev.verification_date}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
