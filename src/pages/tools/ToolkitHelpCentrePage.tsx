import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  ChevronRight,
  Clock,
  Coins,
  Compass,
  Layers,
  Percent,
  Scale,
  Search,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  TOOL_CATALOG,
  TOOL_CATEGORIES,
  getToolBySlug,
  type ToolCategory,
} from '../../../shared/tools/catalog';
import {
  LEARNING_PATHWAYS,
  TOOL_GUIDES_BY_SLUG,
  searchToolGuides,
} from '../../../shared/tools/guides';
import { usePageMeta } from '../../context/YmgContext';
import { useStructuredData } from '../../components/tools/JsonLd';

const TOOL_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  'position-size': Calculator,
  'pip-value': Coins,
  'margin-leverage': ShieldCheck,
  'profit-loss': Scale,
  'swap-financing': Percent,
  compounding: TrendingUp,
  'pivot-fibonacci': Layers,
  'market-sessions': Clock,
  'currency-converter': Compass,
};

export function ToolkitHelpCentrePage() {
  usePageMeta(
    "Traders' Toolkit Help Centre — Complete How-To Guides",
    'Step-by-step documentation, field-by-field explanations, worked numerical examples, formulas, and risk guidance for all nine Your Market Gateway trading calculators.'
  );

  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | ToolCategory>('all');

  const structuredData = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://yourmarketgateway.com';
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: "Trader's Toolkit", item: `${origin}/tools` },
            {
              '@type': 'ListItem',
              position: 3,
              name: 'Help Centre & Guides',
              item: `${origin}/tools/guides`,
            },
          ],
        },
        {
          '@type': 'CollectionPage',
          name: "Your Market Gateway Traders' Toolkit Help Centre",
          description:
            'Comprehensive educational user guides, worked examples, and mathematical methodology for all nine independent YMG trading calculators.',
          url: `${origin}/tools/guides`,
          hasPart: TOOL_CATALOG.map((tool) => ({
            '@type': 'HowTo',
            name: `How to Use the ${tool.title}`,
            url: `${origin}/tools/${tool.slug}/guide`,
          })),
        },
      ],
    };
  }, []);

  useStructuredData('toolkit-help-centre', structuredData);

  const matchingGuides = useMemo(() => {
    const searched = searchToolGuides(query);
    if (activeCategory === 'all') return searched;
    return searched.filter((guide) => {
      const tool = getToolBySlug(guide.slug);
      return tool?.category === activeCategory;
    });
  }, [query, activeCategory]);

  const totalWorkedExamples = useMemo(
    () =>
      TOOL_CATALOG.reduce(
        (sum, t) => sum + (TOOL_GUIDES_BY_SLUG[t.slug]?.workedExamples.length || 0),
        0
      ),
    []
  );

  const totalFaqs = useMemo(
    () =>
      TOOL_CATALOG.reduce((sum, t) => sum + (TOOL_GUIDES_BY_SLUG[t.slug]?.faqs.length || 0), 0),
    []
  );

  return (
    <div className="pb-16">
      {/* Editorial Hero */}
      <section className="ymg-hero-surface border-b border-[#E2DDD3]">
        <div className="max-w-[1280px] mx-auto px-6 py-12 lg:py-16">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs text-[#5A6577] mb-5"
          >
            <Link to="/" className="hover:text-[#101D30] transition-colors">
              Home
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8]" />
            <Link to="/tools" className="hover:text-[#101D30] transition-colors">
              Trader&apos;s Toolkit
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8]" />
            <span className="font-medium text-[#101D30]">Help Centre &amp; Guides</span>
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-end">
            <div className="lg:col-span-8 space-y-4">
              <div className="flex items-center gap-3">
                <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#365B78]">
                  Traders&apos; Toolkit Help Centre · Educational Documentation
                </p>
              </div>
              <h1 className="font-serif text-4xl sm:text-[2.75rem] font-semibold text-[#101D30] leading-[1.12] [text-wrap:balance]">
                Clear, step-by-step guides for every YMG trading calculator.
              </h1>
              <p className="text-base text-[#334155] leading-relaxed max-w-2xl">
                Learn what every input controls, how charts and stress-test tables are constructed, and how to interpret worked numerical examples across all nine calculators — with transparent formulas and zero marketing spin.
              </p>
            </div>

            <div className="lg:col-span-4">
              <div className="bg-white border border-[#E2DDD3] border-t-2 border-t-[#C4A269] rounded-xl p-5 shadow-[0_8px_24px_-14px_rgba(16,29,48,0.12)] space-y-3">
                <p className="text-xs font-semibold text-[#365B78]">Documentation Coverage</p>
                <div className="grid grid-cols-3 gap-3 text-center pt-1">
                  <div>
                    <p className="font-mono text-2xl font-semibold text-[#101D30] tabular-nums">9</p>
                    <p className="text-[11px] text-[#5A6577]">Full Guides</p>
                  </div>
                  <div>
                    <p className="font-mono text-2xl font-semibold text-[#101D30] tabular-nums">
                      {totalWorkedExamples}
                    </p>
                    <p className="text-[11px] text-[#5A6577]">Worked Examples</p>
                  </div>
                  <div>
                    <p className="font-mono text-2xl font-semibold text-[#101D30] tabular-nums">
                      {totalFaqs}
                    </p>
                    <p className="text-[11px] text-[#5A6577]">FAQs Answered</p>
                  </div>
                </div>
                <p className="text-xs text-[#5A6577] pt-2 border-t border-[#EFECE5] leading-relaxed">
                  Every guide is also accessible directly inside its calculator via the{' '}
                  <strong className="text-[#101D30]">How to Use This Tool</strong> button without losing your inputs.
                </p>
              </div>
            </div>
          </div>

          {/* Search & Category Filter Controls */}
          <div className="mt-9 pt-6 border-t border-[#E2DDD3] flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-xl">
              <Search className="w-4 h-4 text-[#5A6577] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search calculator guides by topic, input field, formula, or FAQ"
                placeholder="Search guides (e.g. triple-swap, drawdown, round-trip, DeMark, margin call, IST)..."
                className="w-full bg-white border border-[#D8D2C6] rounded-lg pl-10 pr-9 py-2.5 text-sm text-[#101D30] placeholder:text-[#757E8B] focus:border-[#365B78] shadow-2xs transition-colors"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5A6577] hover:text-[#101D30] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EFECE5] border border-[#E2DDD3] rounded-lg self-start lg:self-auto">
              {TOOL_CATEGORIES.map((cat) => {
                const active = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#101D30] text-white shadow-2xs'
                        : 'text-[#334155] hover:text-[#101D30] hover:bg-white/70'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Guides Directory Grid */}
      <section className="max-w-[1280px] mx-auto px-6 pt-12">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-6">
          <h2 className="font-serif text-2xl font-semibold text-[#101D30]">
            All Calculator User Guides
          </h2>
          <p className="text-xs text-[#5A6577] tabular-nums">
            Showing {matchingGuides.length} of {TOOL_CATALOG.length} documented calculators
            {query.trim() ? ` matching “${query.trim()}”` : ''}
          </p>
        </div>

        {matchingGuides.length === 0 ? (
          <div className="bg-white border border-[#E2DDD3] rounded-xl p-10 text-center space-y-3">
            <p className="font-serif text-xl font-semibold text-[#101D30]">
              No guides matched “{query}”
            </p>
            <p className="text-sm text-[#5A6577] max-w-md mx-auto">
              Try searching for a core concept such as stop loss, pip value, margin call, triple-swap, compounding, Fibonacci, daylight saving, or FX markup.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setActiveCategory('all');
              }}
              className="mt-2 px-4 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors cursor-pointer"
            >
              Reset Search &amp; Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {matchingGuides.map((guide) => {
              const tool = getToolBySlug(guide.slug);
              if (!tool) return null;
              const Icon = TOOL_ICONS[tool.slug] || Calculator;
              const idx = TOOL_CATALOG.findIndex((t) => t.slug === tool.slug);
              return (
                <article
                  key={tool.slug}
                  className="ymg-card border-t-2 border-t-[#C4A269]/80 p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#5A6577]">
                        {String(idx + 1).padStart(2, '0')} · {tool.categoryLabel}
                      </span>
                      <Icon className="w-4.5 h-4.5 text-[#365B78]" />
                    </div>

                    <h3 className="font-serif text-xl font-semibold text-[#101D30] leading-snug">
                      <Link
                        to={`/tools/${tool.slug}/guide`}
                        className="hover:text-[#365B78] transition-colors"
                      >
                        {tool.title} Guide
                      </Link>
                    </h3>

                    <p className="text-xs font-medium text-[#365B78]">
                      {guide.readingTimeMinutes} min read · {guide.audienceLevel} ·{' '}
                      {guide.workedExamples.length} worked{' '}
                      {guide.workedExamples.length === 1 ? 'example' : 'examples'}
                    </p>

                    <p className="text-sm text-[#334155] leading-relaxed">
                      {guide.seoDescription}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-[#EFECE5] flex items-center justify-between gap-3 text-xs font-semibold">
                    <Link
                      to={`/tools/${tool.slug}/guide`}
                      className="inline-flex items-center gap-1.5 text-[#101D30] hover:text-[#365B78] transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-[#C4A269]" />
                      <span>Read Full Guide</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    <Link
                      to={`/tools/${tool.slug}`}
                      className="text-[#365B78] hover:text-[#101D30] underline decoration-[#C4A269] underline-offset-4 transition-colors"
                    >
                      Open Calculator
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Structured Learning Pathways */}
      <section className="max-w-[1280px] mx-auto px-6 pt-16">
        <div className="space-y-2 mb-8">
          <div className="flex items-center gap-3">
            <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#365B78]">
              Structured Learning Pathways
            </p>
          </div>
          <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#101D30]">
            Recommended reading sequences by trading workflow
          </h2>
          <p className="text-sm text-[#334155] max-w-2xl">
            Trading calculations connect together: position size depends on pip value and margin buffers, while net expectancy depends on spread, commission, overnight swaps, and account conversion fees.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {LEARNING_PATHWAYS.map((pathway, pIdx) => (
            <div
              key={pathway.id}
              className="bg-white border border-[#E2DDD3] rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-3">
                <p className="text-xs font-semibold text-[#365B78]">
                  Pathway 0{pIdx + 1} · {pathway.audience}
                </p>
                <h3 className="font-serif text-xl font-semibold text-[#101D30]">
                  {pathway.title}
                </h3>
                <p className="text-sm text-[#334155] leading-relaxed">{pathway.summary}</p>
              </div>

              <ol className="space-y-3 pt-4 border-t border-[#EFECE5]">
                {pathway.steps.map((step, sIdx) => {
                  const stepTool = getToolBySlug(step.toolSlug);
                  if (!stepTool) return null;
                  return (
                    <li key={step.toolSlug} className="flex items-start gap-3">
                      <span className="font-mono text-xs font-semibold text-[#365B78] w-5 shrink-0 pt-0.5 tabular-nums">
                        {sIdx + 1}.
                      </span>
                      <div className="min-w-0">
                        <Link
                          to={`/tools/${stepTool.slug}/guide`}
                          className="text-sm font-semibold text-[#101D30] hover:text-[#365B78] transition-colors"
                        >
                          {stepTool.shortTitle} Guide →
                        </Link>
                        <p className="text-xs text-[#5A6577] leading-relaxed mt-0.5">
                          {step.focus}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </div>
      </section>

      {/* Platform Cross-Links */}
      <section className="max-w-[1280px] mx-auto px-6 pt-14">
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-7 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-2">
            <p className="text-xs font-semibold text-[#365B78]">
              Connect Calculations With Regulatory Due Diligence
            </p>
            <h2 className="font-serif text-2xl font-semibold text-[#101D30]">
              Verify your broker&apos;s licence, leverage rules, and client-fund protection
            </h2>
            <p className="text-sm text-[#334155] leading-relaxed">
              Calculators help quantify risk before entry, but counterparty safety depends on the regulated legal entity holding your account. Explore our independent research across 95 published brokers and 38 jurisdictions.
            </p>
          </div>
          <div className="lg:col-span-5 flex flex-wrap lg:justify-end gap-2.5">
            <Link
              to="/compare"
              className="px-4 py-2.5 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors whitespace-nowrap"
            >
              Compare Brokers
            </Link>
            <Link
              to="/countries"
              className="px-4 py-2.5 text-xs font-semibold text-[#101D30] bg-[#F8F7F3] border border-[#D8D2C6] hover:border-[#365B78] rounded-lg transition-colors whitespace-nowrap"
            >
              Jurisdiction Guides
            </Link>
            <Link
              to="/trader-protection"
              className="px-4 py-2.5 text-xs font-semibold text-[#101D30] bg-[#F8F7F3] border border-[#D8D2C6] hover:border-[#365B78] rounded-lg transition-colors whitespace-nowrap"
            >
              Trader Protection
            </Link>
            <Link
              to="/glossary"
              className="px-4 py-2.5 text-xs font-semibold text-[#101D30] bg-[#F8F7F3] border border-[#D8D2C6] hover:border-[#365B78] rounded-lg transition-colors whitespace-nowrap"
            >
              Financial Glossary
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
