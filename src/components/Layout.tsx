import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Search, Menu, X, Scale, Globe, AlertTriangle, RotateCcw } from 'lucide-react';
import { useYmg } from '../context/YmgContext';
import { apiGet, asArray } from '../lib/api';
import { BrokerLogo } from './BrokerLogo';
import { YmgLogo, YmgLogoMark } from './YmgLogo';
import { TOOL_CATALOG, getToolBySlug } from '../../shared/tools/catalog';
import { searchToolGuides } from '../../shared/tools/guides';
import { CORPORATE_INFO } from '../../shared/corporate';
import { openConsentPreferencesModal } from '../lib/consent';
import { resolveJurisdictionNavigationTarget } from '../lib/jurisdictionNavigation';

interface SearchResults {
  query: string;
  brokers: { slug: string; name: string; brand_monogram?: string; headquarters: string; admission_status: string }[];
  legalEntities: { legal_name: string; broker_slug: string; broker_name: string; licence_number: string; regulator: string }[];
  jurisdictions: { slug: string; name: string; iso2: string; flag_emoji: string }[];
  regulators: { slug: string; official_name: string; abbreviation: string; jurisdiction_name: string }[];
  products: { slug: string; name: string; category: string }[];
  articles: { slug: string; title: string; category: string }[];
  glossary: { slug: string; term: string }[];
}

export function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { jurisdictions, apiUnavailable, retryDataLoad, selectedCountry, setSelectedCountry, compareSlugs } = useYmg();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  const isAdminRoute = location.pathname.startsWith('/admin');

  useEffect(() => {
    setMobileMenuOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      apiGet<Partial<SearchResults>>(`/api/public/search?q=${encodeURIComponent(searchQuery.trim())}`)
        .then((res) =>
          setSearchResults({
            query: res?.query || searchQuery.trim(),
            brokers: asArray(res?.brokers),
            legalEntities: asArray(res?.legalEntities),
            jurisdictions: asArray(res?.jurisdictions),
            regulators: asArray(res?.regulators),
            products: asArray(res?.products),
            articles: asArray(res?.articles),
            glossary: asArray(res?.glossary),
          })
        )
        .catch(() => setSearchResults(null));
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  if (isAdminRoute) {
    return <div className="min-h-screen bg-[#F8F7F3] text-[#101D30]">{children}</div>;
  }

  const navLinks = [
    { to: '/brokers', label: 'Brokers' },
    { to: '/compare', label: 'Compare' },
    { to: '/countries', label: 'Jurisdictions' },
    { to: '/regulators', label: 'Regulators' },
    { to: '/tools', label: 'Toolkit' },
    { to: '/education', label: 'Education' },
  ];

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const matchingTools =
    normalizedSearch.length >= 2
      ? TOOL_CATALOG.filter(
          (t) =>
            t.title.toLowerCase().includes(normalizedSearch) ||
            t.shortTitle.toLowerCase().includes(normalizedSearch) ||
            t.summary.toLowerCase().includes(normalizedSearch) ||
            t.keywords.some((k) => k.includes(normalizedSearch))
        ).slice(0, 5)
      : [];

  const matchingGuides =
    normalizedSearch.length >= 2 ? searchToolGuides(normalizedSearch).slice(0, 4) : [];

  const hasResults =
    matchingTools.length > 0 ||
    matchingGuides.length > 0 ||
    (searchResults &&
      (searchResults.brokers.length > 0 ||
        searchResults.legalEntities.length > 0 ||
        searchResults.jurisdictions.length > 0 ||
        searchResults.regulators.length > 0 ||
        searchResults.products.length > 0 ||
        searchResults.articles.length > 0 ||
        searchResults.glossary.length > 0));

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F7F3] text-[#101D30]">
      {/* Strictly 3-Zone Top Bar Contract */}
      <header className="bg-white/95 backdrop-blur-sm border-t-2 border-t-[#C4A269] border-b border-[#E2DDD3] shadow-[0_1px_2px_rgba(16,29,48,0.03)]">
        <div className="max-w-[1280px] mx-auto px-6 h-[72px] flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand lockup */}
          <Link
            to="/"
            aria-label="Your Market Gateway Home"
            className="inline-flex items-center whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
          >
            <YmgLogo size="md" showWordmark />
          </Link>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-6 lg:gap-7 text-sm font-medium text-[#334155]"
          >
            {navLinks.map((item) => {
              const active = location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                    active
                      ? 'text-[#101D30] font-semibold border-[#C4A269]'
                      : 'border-transparent hover:text-[#101D30] hover:border-[#C4A269]/45'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action (plus mobile menu button on small screens) */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/find-a-broker"
              className="hidden sm:inline-flex items-center justify-center px-4.5 py-2.5 text-sm font-medium text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg shadow-xs transition-colors duration-200 whitespace-nowrap shrink-0"
            >
              Find a Broker
            </Link>
            <button
              type="button"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 text-[#101D30] border border-[#E2DDD3] rounded-lg hover:bg-[#F8F7F3] transition-colors"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#E2DDD3] bg-white px-6 py-4 space-y-2 shadow-md">
            {navLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="block py-2.5 text-base font-medium text-[#101D30] border-b border-[#EFECE5] hover:text-[#365B78] transition-colors"
              >
                {item.label}
              </Link>
            ))}
            <div className="pt-3 flex flex-col gap-2">
              <Link
                to="/find-a-broker"
                className="inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors"
              >
                Find a Broker
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* Operational Utility Bar: Country Selector, Global Search & Comparison Tray */}
      <div className="bg-[#EFECE5]/65 border-b border-[#E2DDD3]">
        <div className="max-w-[1280px] mx-auto px-6 py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs text-[#334155]">
          <div className="flex items-center gap-3 flex-wrap">
            <label htmlFor="global-country-select" className="inline-flex items-center gap-1.5 font-medium text-[#101D30]">
              <Globe className="w-3.5 h-3.5 text-[#365B78]" />
              <span>Your jurisdiction:</span>
            </label>
            <select
              id="global-country-select"
              value={selectedCountry}
              onChange={(e) => {
                const nextIso2 = e.target.value;
                setSelectedCountry(nextIso2);
                const targetRoute = resolveJurisdictionNavigationTarget(
                  location.pathname,
                  nextIso2,
                  jurisdictions
                );
                if (targetRoute) {
                  navigate(targetRoute);
                }
              }}
              className="bg-white border border-[#D8D2C6] rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#101D30] focus:border-[#365B78] shadow-2xs transition-colors"
            >
              {jurisdictions.map((j) => (
                <option key={j.iso2} value={j.iso2}>
                  {j.flag_emoji} {j.name} ({j.iso2})
                </option>
              ))}
            </select>
            <span className="hidden lg:inline text-[#5A6577]">
              Informational research only · Not investment advice
            </span>
          </div>

          <div className="flex items-center gap-4 flex-1 sm:flex-initial justify-end">
            <div ref={searchRef} className="relative w-full sm:w-64 md:w-80">
              <Search className="w-3.5 h-3.5 text-[#5A6577] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search brokers, legal entities, licences, countries, regulators, or glossary"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search brokers, FRN/AFSL, countries..."
                className="w-full bg-white border border-[#D8D2C6] rounded-lg pl-8.5 pr-3 py-1.5 text-xs text-[#101D30] placeholder:text-[#757E8B] focus:border-[#365B78] shadow-2xs transition-colors"
              />
              {searchOpen && searchQuery.trim().length >= 2 && (
                <div className="absolute right-0 mt-2 w-full sm:w-[420px] bg-white border border-[#D8D2C6] rounded-xl shadow-[0_14px_34px_-10px_rgba(16,29,48,0.18)] z-50 max-h-[420px] overflow-y-auto p-3.5 text-left">
                  {!hasResults ? (
                    <p className="text-xs text-[#5A6577] py-4 text-center">
                      No verified records found for “{searchQuery}”.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {matchingTools.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5A6577] mb-1">Trader&apos;s Toolkit</p>
                          {matchingTools.map((t) => (
                            <button
                              key={t.slug}
                              type="button"
                              onClick={() => navigate(`/tools/${t.slug}`)}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-[#F8F7F3] rounded-lg flex items-center justify-between gap-2 text-xs transition-colors"
                            >
                              <span className="font-medium text-[#101D30]">{t.title}</span>
                              <span className="text-[#365B78] shrink-0">{t.categoryLabel}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {matchingGuides.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5A6577] mb-1">Toolkit How-To Guides</p>
                          {matchingGuides.map((g) => {
                            const t = getToolBySlug(g.slug);
                            if (!t) return null;
                            return (
                              <button
                                key={`guide-${g.slug}`}
                                type="button"
                                onClick={() => navigate(`/tools/${g.slug}/guide`)}
                                className="w-full text-left px-2.5 py-1.5 hover:bg-[#F8F7F3] rounded-lg flex items-center justify-between gap-2 text-xs transition-colors"
                              >
                                <span className="font-medium text-[#101D30]">{t.shortTitle} Guide</span>
                                <span className="text-[#5A6577] shrink-0">How-To · {g.readingTimeMinutes} min</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {searchResults && searchResults.brokers.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5A6577] mb-1">Brokers</p>
                          {searchResults.brokers.map((b) => (
                            <button
                              key={b.slug}
                              type="button"
                              onClick={() => navigate(`/brokers/${b.slug}`)}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-[#F8F7F3] rounded-lg flex items-center justify-between text-xs transition-colors"
                            >
                              <span className="inline-flex items-center gap-2 font-medium text-[#101D30]">
                                <BrokerLogo
                                  slug={b.slug}
                                  name={b.name}
                                  monogram={b.brand_monogram}
                                  size="xs"
                                />
                                <span>{b.name}</span>
                              </span>
                              <span className="text-[#5A6577]">{b.headquarters}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults && searchResults.legalEntities.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5A6577] mb-1">Legal Entities & Licences</p>
                          {searchResults.legalEntities.map((le, idx) => (
                            <button
                              key={`${le.broker_slug}-${idx}`}
                              type="button"
                              onClick={() => navigate(`/brokers/${le.broker_slug}`)}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-[#F8F7F3] rounded-lg flex items-center justify-between gap-2 text-xs transition-colors"
                            >
                              <span className="font-medium text-[#101D30] truncate">{le.legal_name}</span>
                              <span className="font-mono text-[11px] text-[#365B78] shrink-0">
                                {le.regulator} {le.licence_number}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults && searchResults.jurisdictions.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5A6577] mb-1">Jurisdictions</p>
                          {searchResults.jurisdictions.map((j) => (
                            <button
                              key={j.slug}
                              type="button"
                              onClick={() => navigate(`/countries/${j.slug}`)}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-[#F8F7F3] rounded-lg text-xs font-medium text-[#101D30] transition-colors"
                            >
                              {j.flag_emoji} {j.name} ({j.iso2})
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults && searchResults.regulators.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5A6577] mb-1">Regulatory Authorities</p>
                          {searchResults.regulators.map((r) => (
                            <button
                              key={r.slug}
                              type="button"
                              onClick={() => navigate(`/regulators/${r.slug}`)}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-[#F8F7F3] rounded-lg flex items-center justify-between text-xs transition-colors"
                            >
                              <span className="font-medium text-[#101D30]">{r.abbreviation} — {r.official_name}</span>
                              <span className="text-[#5A6577]">{r.jurisdiction_name}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults && searchResults.articles.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5A6577] mb-1">Education & Protection</p>
                          {searchResults.articles.map((a) => (
                            <button
                              key={a.slug}
                              type="button"
                              onClick={() => navigate(`/education/${a.slug}`)}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-[#F8F7F3] rounded-lg text-xs font-medium text-[#101D30] transition-colors"
                            >
                              {a.title}
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults && searchResults.glossary.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5A6577] mb-1">Glossary</p>
                          {searchResults.glossary.map((g) => (
                            <button
                              key={g.slug}
                              type="button"
                              onClick={() => navigate(`/glossary?term=${g.slug}`)}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-[#F8F7F3] rounded-lg text-xs font-medium text-[#101D30] transition-colors"
                            >
                              {g.term}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <Link
              to="/compare"
              className="inline-flex items-center gap-1.5 font-semibold text-[#365B78] hover:text-[#101D30] whitespace-nowrap shrink-0 transition-colors"
            >
              <Scale className="w-3.5 h-3.5 text-[#C4A269]" />
              <span className="tabular-nums">Compare ({compareSlugs.length})</span>
            </Link>
          </div>
        </div>
      </div>

      {apiUnavailable && (
        <div className="bg-[#FDF8EE] border-b border-[#E8D5B5]">
          <div className="max-w-[1280px] mx-auto px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#7C4A10]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#9A5B13]" />
              <span>
                The broker research data service is temporarily unavailable. You can continue reading static guidance or retry loading live data.
              </span>
            </div>
            <button
              type="button"
              onClick={retryDataLoad}
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-[#D8C39E] rounded-lg font-medium text-[#101D30] hover:bg-[#F8F7F3] cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Institutional Risk Warning & Structured Footer */}
      <footer className="bg-[#101D30] text-[#D8DEE9] mt-20 border-t-2 border-t-[#C4A269]/80">
        <div className="border-b border-white/10">
          <div className="max-w-[1280px] mx-auto px-6 py-7 text-xs leading-relaxed text-[#CBD5E1]">
            <p className="font-semibold text-[#E5CFA3] tracking-wide mb-1.5">Important Risk & Independence Notice</p>
            <p>
              {CORPORATE_INFO.platformName} ({CORPORATE_INFO.websiteDomain}), operated by {CORPORATE_INFO.operatorShortCitation}, is an independent financial markets information, broker research, comparison, and trader education platform. We are not a financial broker, investment manager, financial adviser, or trading execution venue. Trading leveraged products such as foreign exchange (forex) and Contracts for Difference (CFDs) involves a high risk of rapid capital loss and may not be suitable for all investors. Regulatory protections, leverage ceilings, product availability, and compensation schemes depend strictly on the specific broker legal entity and your jurisdiction of residence.
            </p>
          </div>
        </div>

        <div className="max-w-[1280px] mx-auto px-6 py-14 grid grid-cols-2 md:grid-cols-4 gap-8 text-sm">
          <div>
            <p className="font-serif text-base font-semibold text-white mb-3.5">Discovery & Markets</p>
            <ul className="space-y-2.5 text-[#CBD5E1]">
              <li><Link to="/find-a-broker" className="hover:text-white transition-colors">Find a Broker</Link></li>
              <li><Link to="/brokers" className="hover:text-white transition-colors">Broker Directory</Link></li>
              <li><Link to="/compare" className="hover:text-white transition-colors">Compare Brokers</Link></li>
              <li><Link to="/countries" className="hover:text-white transition-colors">Countries & Jurisdictions</Link></li>
              <li><Link to="/regulators" className="hover:text-white transition-colors">Regulatory Authorities</Link></li>
              <li><Link to="/products" className="hover:text-white transition-colors">Financial Products</Link></li>
              <li><Link to="/platforms" className="hover:text-white transition-colors">Trading Platforms</Link></li>
            </ul>
          </div>

          <div>
            <p className="font-serif text-base font-semibold text-white mb-3.5">Education &amp; Toolkit</p>
            <ul className="space-y-2.5 text-[#CBD5E1]">
              <li><Link to="/tools" className="hover:text-white transition-colors">Trader&apos;s Toolkit (9 Calculators)</Link></li>
              <li><Link to="/tools/guides" className="hover:text-white transition-colors">Toolkit Help Centre &amp; Guides</Link></li>
              <li><Link to="/education" className="hover:text-white transition-colors">Education Centre</Link></li>
              <li><Link to="/trader-protection" className="hover:text-white transition-colors">Trader Protection Centre</Link></li>
              <li><Link to="/glossary" className="hover:text-white transition-colors">Financial Glossary</Link></li>
              <li><Link to="/faq" className="hover:text-white transition-colors">Frequently Asked Questions</Link></li>
            </ul>
          </div>

          <div>
            <p className="font-serif text-base font-semibold text-white mb-3.5">Standards & Trust</p>
            <ul className="space-y-2.5 text-[#CBD5E1]">
              <li><Link to="/about" className="hover:text-white transition-colors">About Your Market Gateway</Link></li>
              <li><Link to="/methodology" className="hover:text-white transition-colors">Comparison & Research Methodology</Link></li>
              <li><Link to="/legal/affiliate-disclosure" className="hover:text-white transition-colors">Affiliate Disclosure</Link></li>
              <li><Link to="/legal/risk-disclosure" className="hover:text-white transition-colors">Financial Risk Disclosure</Link></li>
              <li><Link to="/contact" className="hover:text-white transition-colors">Contact Us</Link></li>
            </ul>
          </div>

          <div>
            <p className="font-serif text-base font-semibold text-white mb-3.5">Governance & Legal</p>
            <ul className="space-y-2.5 text-[#CBD5E1]">
              <li><Link to="/legal/privacy" className="hover:text-white transition-colors">Privacy Policy</Link></li>
              <li><Link to="/legal/cookies" className="hover:text-white transition-colors">Cookie Policy</Link></li>
              <li><Link to="/legal/terms" className="hover:text-white transition-colors">Terms of Use</Link></li>
              <li><Link to="/legal/corporate" className="hover:text-white transition-colors">Corporate Legal Information</Link></li>
              <li>
                <button
                  type="button"
                  onClick={() => openConsentPreferencesModal()}
                  className="hover:text-white transition-colors text-left cursor-pointer"
                >
                  Cookie Preferences
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-white/10 bg-[#0C1726]">
          <div className="max-w-[1280px] mx-auto px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#94A3B8]">
            <div className="flex items-center gap-3">
              <YmgLogoMark size="sm" variant="dark" />
              <p>
                © {new Date().getFullYear()} {CORPORATE_INFO.legalOperator} (Company No. {CORPORATE_INFO.companyRegistrationNumber}, {CORPORATE_INFO.registrationJurisdiction}). Operating {CORPORATE_INFO.platformName} ({CORPORATE_INFO.websiteDomain}).
              </p>
            </div>
            <p>Commercial partnerships do not influence our independent broker research or comparisons.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
