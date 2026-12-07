import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Search, Menu, X, Scale, Globe, AlertTriangle, RotateCcw } from 'lucide-react';
import { useYmg } from '../context/YmgContext';
import { apiGet, asArray } from '../lib/api';
import { BrokerLogo } from './BrokerLogo';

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
    return <div className="min-h-screen bg-[#F9F8F6] text-[#0F1B2D]">{children}</div>;
  }

  const navLinks = [
    { to: '/brokers', label: 'Brokers' },
    { to: '/compare', label: 'Compare' },
    { to: '/countries', label: 'Jurisdictions' },
    { to: '/regulators', label: 'Regulators' },
    { to: '/education', label: 'Education' },
  ];

  const hasResults =
    searchResults &&
    (searchResults.brokers.length > 0 ||
      searchResults.legalEntities.length > 0 ||
      searchResults.jurisdictions.length > 0 ||
      searchResults.regulators.length > 0 ||
      searchResults.products.length > 0 ||
      searchResults.articles.length > 0 ||
      searchResults.glossary.length > 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#F9F8F6] text-[#0F1B2D]">
      {/* Strictly 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-[#E2DED6]">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <Link
            to="/"
            className="font-serif text-xl font-semibold tracking-tight text-[#0F1B2D] whitespace-nowrap shrink-0"
          >
            Your Market Gateway
          </Link>

          {/* Zone 2: 5 concise single-line navigation links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#374151]"
          >
            {navLinks.map((item) => {
              const active = location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors border-b ${
                    active
                      ? 'text-[#0F1B2D] border-[#1A4B84]'
                      : 'border-transparent hover:text-[#0F1B2D] hover:border-[#0F1B2D]/30'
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
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-[#0F1B2D] hover:bg-[#1A4B84] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Find a Broker
            </Link>
            <button
              type="button"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 text-[#0F1B2D] border border-[#E2DED6] rounded-md"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#E2DED6] bg-white px-6 py-4 space-y-3">
            {navLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="block py-2 text-base font-medium text-[#0F1B2D] border-b border-[#F1EFEA]"
              >
                {item.label}
              </Link>
            ))}
            <div className="pt-2 flex flex-col gap-2">
              <Link
                to="/find-a-broker"
                className="inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium text-white bg-[#0F1B2D] rounded-md"
              >
                Find a Broker
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* Operational Utility Bar: Country Selector, Global Search & Comparison Tray */}
      <div className="bg-[#F1EFEA]/70 border-b border-[#E2DED6]">
        <div className="max-w-[1280px] mx-auto px-6 py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs text-[#374151]">
          <div className="flex items-center gap-3 flex-wrap">
            <label htmlFor="global-country-select" className="inline-flex items-center gap-1.5 font-medium text-[#0F1B2D]">
              <Globe className="w-3.5 h-3.5 text-[#1A4B84]" />
              <span>Your jurisdiction:</span>
            </label>
            <select
              id="global-country-select"
              value={selectedCountry}
              onChange={(e) => setSelectedCountry(e.target.value)}
              className="bg-white border border-[#D8D3C8] rounded px-2.5 py-1 text-xs font-medium text-[#0F1B2D] focus:border-[#1A4B84]"
            >
              {jurisdictions.map((j) => (
                <option key={j.iso2} value={j.iso2}>
                  {j.flag_emoji} {j.name} ({j.iso2})
                </option>
              ))}
            </select>
            <span className="hidden lg:inline text-[#5B6472]">
              Informational research only · Not investment advice
            </span>
          </div>

          <div className="flex items-center gap-4 flex-1 sm:flex-initial justify-end">
            <div ref={searchRef} className="relative w-full sm:w-64 md:w-80">
              <Search className="w-3.5 h-3.5 text-[#5B6472] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                className="w-full bg-white border border-[#D8D3C8] rounded pl-8 pr-3 py-1 text-xs text-[#0F1B2D] placeholder:text-[#757E8B] focus:border-[#1A4B84]"
              />
              {searchOpen && searchQuery.trim().length >= 2 && (
                <div className="absolute right-0 mt-1.5 w-full sm:w-[420px] bg-white border border-[#D8D3C8] rounded-md shadow-lg z-50 max-h-[420px] overflow-y-auto p-3 text-left">
                  {!hasResults ? (
                    <p className="text-xs text-[#5B6472] py-4 text-center">
                      No verified records found for “{searchQuery}”.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {searchResults.brokers.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5B6472] mb-1">Brokers</p>
                          {searchResults.brokers.map((b) => (
                            <button
                              key={b.slug}
                              type="button"
                              onClick={() => navigate(`/brokers/${b.slug}`)}
                              className="w-full text-left px-2 py-1.5 hover:bg-[#F9F8F6] rounded flex items-center justify-between text-xs"
                            >
                              <span className="inline-flex items-center gap-2 font-medium text-[#0F1B2D]">
                                <BrokerLogo
                                  slug={b.slug}
                                  name={b.name}
                                  monogram={b.brand_monogram}
                                  size="xs"
                                />
                                <span>{b.name}</span>
                              </span>
                              <span className="text-[#5B6472]">{b.headquarters}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults.legalEntities.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5B6472] mb-1">Legal Entities & Licences</p>
                          {searchResults.legalEntities.map((le, idx) => (
                            <button
                              key={`${le.broker_slug}-${idx}`}
                              type="button"
                              onClick={() => navigate(`/brokers/${le.broker_slug}`)}
                              className="w-full text-left px-2 py-1.5 hover:bg-[#F9F8F6] rounded flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="font-medium text-[#0F1B2D] truncate">{le.legal_name}</span>
                              <span className="font-mono text-[11px] text-[#1A4B84] shrink-0">
                                {le.regulator} {le.licence_number}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults.jurisdictions.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5B6472] mb-1">Jurisdictions</p>
                          {searchResults.jurisdictions.map((j) => (
                            <button
                              key={j.slug}
                              type="button"
                              onClick={() => navigate(`/countries/${j.slug}`)}
                              className="w-full text-left px-2 py-1.5 hover:bg-[#F9F8F6] rounded text-xs font-medium text-[#0F1B2D]"
                            >
                              {j.flag_emoji} {j.name} ({j.iso2})
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults.regulators.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5B6472] mb-1">Regulatory Authorities</p>
                          {searchResults.regulators.map((r) => (
                            <button
                              key={r.slug}
                              type="button"
                              onClick={() => navigate(`/regulators/${r.slug}`)}
                              className="w-full text-left px-2 py-1.5 hover:bg-[#F9F8F6] rounded flex items-center justify-between text-xs"
                            >
                              <span className="font-medium text-[#0F1B2D]">{r.abbreviation} — {r.official_name}</span>
                              <span className="text-[#5B6472]">{r.jurisdiction_name}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults.articles.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5B6472] mb-1">Education & Protection</p>
                          {searchResults.articles.map((a) => (
                            <button
                              key={a.slug}
                              type="button"
                              onClick={() => navigate(`/education/${a.slug}`)}
                              className="w-full text-left px-2 py-1.5 hover:bg-[#F9F8F6] rounded text-xs font-medium text-[#0F1B2D]"
                            >
                              {a.title}
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults.glossary.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-[#5B6472] mb-1">Glossary</p>
                          {searchResults.glossary.map((g) => (
                            <button
                              key={g.slug}
                              type="button"
                              onClick={() => navigate(`/glossary?term=${g.slug}`)}
                              className="w-full text-left px-2 py-1.5 hover:bg-[#F9F8F6] rounded text-xs font-medium text-[#0F1B2D]"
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
              className="inline-flex items-center gap-1.5 font-medium text-[#1A4B84] hover:text-[#0F1B2D] whitespace-nowrap shrink-0"
            >
              <Scale className="w-3.5 h-3.5" />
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
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-[#D8C39E] rounded font-medium text-[#0F1B2D] hover:bg-[#F9F8F6] cursor-pointer"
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
      <footer className="bg-[#0F1B2D] text-[#D8DEE9] mt-20">
        <div className="border-b border-white/10">
          <div className="max-w-[1280px] mx-auto px-6 py-6 text-xs leading-relaxed text-[#CBD5E1]">
            <p className="font-semibold text-white mb-1">Important Risk & Independence Notice</p>
            <p>
              Your Market Gateway (yourmarketgateway.com), operated by Topquest Limited (United Kingdom), is an independent financial markets information, broker research, comparison, and trader education platform. We are not a financial broker, investment manager, financial adviser, or trading execution venue. Trading leveraged products such as foreign exchange (forex) and Contracts for Difference (CFDs) involves a high risk of rapid capital loss and may not be suitable for all investors. Regulatory protections, leverage ceilings, product availability, and compensation schemes depend strictly on the specific broker legal entity and your jurisdiction of residence.
            </p>
          </div>
        </div>

        <div className="max-w-[1280px] mx-auto px-6 py-12 grid grid-cols-2 md:grid-cols-4 gap-8 text-sm">
          <div>
            <p className="font-serif text-base font-semibold text-white mb-3">Discovery & Markets</p>
            <ul className="space-y-2 text-[#CBD5E1]">
              <li><Link to="/find-a-broker" className="hover:text-white">Find a Broker</Link></li>
              <li><Link to="/brokers" className="hover:text-white">Broker Directory</Link></li>
              <li><Link to="/compare" className="hover:text-white">Compare Brokers</Link></li>
              <li><Link to="/countries" className="hover:text-white">Countries & Jurisdictions</Link></li>
              <li><Link to="/regulators" className="hover:text-white">Regulatory Authorities</Link></li>
              <li><Link to="/products" className="hover:text-white">Financial Products</Link></li>
              <li><Link to="/platforms" className="hover:text-white">Trading Platforms</Link></li>
            </ul>
          </div>

          <div>
            <p className="font-serif text-base font-semibold text-white mb-3">Education & Protection</p>
            <ul className="space-y-2 text-[#CBD5E1]">
              <li><Link to="/education" className="hover:text-white">Education Centre</Link></li>
              <li><Link to="/trader-protection" className="hover:text-white">Trader Protection Centre</Link></li>
              <li><Link to="/glossary" className="hover:text-white">Financial Glossary</Link></li>
              <li><Link to="/faq" className="hover:text-white">Frequently Asked Questions</Link></li>
            </ul>
          </div>

          <div>
            <p className="font-serif text-base font-semibold text-white mb-3">Standards & Trust</p>
            <ul className="space-y-2 text-[#CBD5E1]">
              <li><Link to="/about" className="hover:text-white">About Your Market Gateway</Link></li>
              <li><Link to="/methodology" className="hover:text-white">Comparison & Research Methodology</Link></li>
              <li><Link to="/legal/affiliate-disclosure" className="hover:text-white">Affiliate Disclosure</Link></li>
              <li><Link to="/legal/risk-disclosure" className="hover:text-white">Financial Risk Disclosure</Link></li>
              <li><Link to="/contact" className="hover:text-white">Contact Us</Link></li>
            </ul>
          </div>

          <div>
            <p className="font-serif text-base font-semibold text-white mb-3">Governance & Legal</p>
            <ul className="space-y-2 text-[#CBD5E1]">
              <li><Link to="/legal/privacy" className="hover:text-white">Privacy Policy</Link></li>
              <li><Link to="/legal/cookies" className="hover:text-white">Cookie Policy</Link></li>
              <li><Link to="/legal/terms" className="hover:text-white">Terms of Use</Link></li>
              <li><Link to="/legal/corporate" className="hover:text-white">Corporate Legal Information</Link></li>
              <li><Link to="/admin" className="hover:text-white text-[#93C5FD]">Administration Console</Link></li>
            </ul>
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="max-w-[1280px] mx-auto px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#94A3B8]">
            <p>© {new Date().getFullYear()} Topquest Limited (United Kingdom). Operating Your Market Gateway (yourmarketgateway.com).</p>
            <p>All commercial referral links disabled by default pending verified compliance approval.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
