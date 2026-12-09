import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  Clock,
  Compass,
  Coins,
  Layers,
  Percent,
  Scale,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { TOOL_CATALOG, TOOL_CATEGORIES, type ToolCategory } from '../../../shared/tools/catalog';
import { JURISDICTION_LEVERAGE_CAPS } from '../../../shared/tools/instruments';
import { usePageMeta, useYmg } from '../../context/YmgContext';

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

export function ToolsHubPage() {
  usePageMeta(
    "Trader's Toolkit — Independent Trading Calculators",
    'Free, independent position sizing, pip value, margin & leverage, profit/loss, swap financing, compounding, pivot/Fibonacci, global sessions, and 25-currency FX conversion tools.'
  );

  const [activeCategory, setActiveCategory] = useState<'all' | ToolCategory>('all');
  const { selectedCountry, selectedJurisdictionObj } = useYmg();
  const jurisdictionProfile = JURISDICTION_LEVERAGE_CAPS[selectedCountry] || null;

  const filteredTools =
    activeCategory === 'all'
      ? TOOL_CATALOG
      : TOOL_CATALOG.filter((t) => t.category === activeCategory);

  return (
    <div>
      {/* Editorial Header */}
      <section className="ymg-hero-surface border-b border-[#E2DDD3]">
        <div className="max-w-[1280px] mx-auto px-6 py-14 lg:py-18">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-end">
            <div className="lg:col-span-8 space-y-4">
              <div className="flex items-center gap-3">
                <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#365B78]">
                  YMG Trader&apos;s Toolkit · Quantitative Risk &amp; Planning Suite
                </p>
              </div>
              <h1 className="font-serif text-4xl sm:text-[2.75rem] font-semibold text-[#101D30] leading-[1.12] [text-wrap:balance]">
                Independent trading calculators built for disciplined risk planning.
              </h1>
              <p className="text-base text-[#334155] leading-relaxed max-w-2xl">
                Calculate position sizes, pip values, margin buffers, overnight financing, compounding schedules, drawdown recovery, technical levels, global trading sessions, and currency conversion costs across 25 global currencies with transparent formulas and regulatory leverage context.
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-3">
                <Link
                  to="/tools/guides"
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#101D30] bg-white border border-[#C4A269] hover:bg-[#101D30] hover:text-white rounded-lg shadow-2xs transition-colors"
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#C4A269]" />
                  <span>Traders&apos; Toolkit Help Centre &amp; How-To Guides</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-4">
              <div className="bg-white border border-[#E2DDD3] border-t-2 border-t-[#C4A269] rounded-xl p-5 shadow-[0_8px_24px_-14px_rgba(16,29,48,0.12)] space-y-2.5">
                <p className="text-xs font-semibold text-[#365B78]">
                  Active Jurisdiction Context
                </p>
                <p className="font-serif text-lg font-semibold text-[#101D30]">
                  {selectedJurisdictionObj
                    ? `${selectedJurisdictionObj.flag_emoji} ${selectedJurisdictionObj.name} (${selectedJurisdictionObj.iso2})`
                    : selectedCountry}
                </p>
                <p className="text-xs text-[#5A6577] leading-relaxed">
                  {jurisdictionProfile
                    ? `${jurisdictionProfile.regulatorLabel} retail cap reference: up to 1:${jurisdictionProfile.majorFxMax} on major FX.`
                    : 'Calculators reflect your selected jurisdiction context without requiring sign-in.'}
                </p>
                <div className="pt-1 flex items-center gap-4 text-xs font-medium">
                  <Link
                    to="/tools/position-size"
                    className="text-[#365B78] hover:text-[#101D30] underline decoration-[#C4A269] underline-offset-4"
                  >
                    Open Position Sizing →
                  </Link>
                  <Link
                    to="/tools/guides"
                    className="text-[#5A6577] hover:text-[#101D30]"
                  >
                    Browse All Guides
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Category Filter Bar */}
          <div className="mt-10 pt-6 border-t border-[#E2DDD3] flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EFECE5] border border-[#E2DDD3] rounded-lg">
              {TOOL_CATEGORIES.map((cat) => {
                const active = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
            <p className="text-xs text-[#5A6577]">
              9 deterministic calculators · 9 full How-To guides · 25 global currencies · Zero sign-in
            </p>
          </div>
        </div>
      </section>

      {/* Tool Directory Grid */}
      <section className="max-w-[1280px] mx-auto px-6 py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredTools.map((tool, index) => {
            const Icon = TOOL_ICONS[tool.slug] || Calculator;
            return (
              <article
                key={tool.slug}
                className="ymg-card ymg-card-interactive border-t-2 border-t-[#C4A269]/75 p-6 flex flex-col justify-between gap-5 group"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#5A6577]">
                      {String(index + 1).padStart(2, '0')} · {tool.categoryLabel}
                    </span>
                    <Icon className="w-4.5 h-4.5 text-[#365B78] group-hover:text-[#101D30] transition-colors" />
                  </div>
                  <h2 className="font-serif text-xl font-semibold text-[#101D30] group-hover:text-[#365B78] transition-colors">
                    <Link to={`/tools/${tool.slug}`} className="hover:underline decoration-[#C4A269] underline-offset-4">
                      {tool.title}
                    </Link>
                  </h2>
                  <p className="text-sm text-[#334155] leading-relaxed">{tool.summary}</p>
                </div>

                <div className="pt-4 border-t border-[#EFECE5] flex items-center justify-between gap-3 text-xs font-semibold">
                  <Link
                    to={`/tools/${tool.slug}`}
                    className="inline-flex items-center gap-1.5 text-[#101D30] hover:text-[#365B78] transition-colors"
                  >
                    <span>Open Calculator</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                  <Link
                    to={`/tools/${tool.slug}/guide`}
                    className="inline-flex items-center gap-1 text-[#365B78] hover:text-[#101D30] transition-colors"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[#C4A269]" />
                    <span>Read Guide</span>
                  </Link>
                </div>
              </article>
            );
          })}
        </div>

        {/* Cross-Linking to Broker Research & Education */}
        <div className="mt-16 bg-white border border-[#E2DDD3] rounded-xl p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-2.5">
            <p className="text-xs font-semibold text-[#365B78]">
              From Risk Planning to Verified Counterparty Selection
            </p>
            <h2 className="font-serif text-2xl font-semibold text-[#101D30]">
              Compare verified broker spreads, leverage caps, and investor protection
            </h2>
            <p className="text-sm text-[#334155] leading-relaxed">
              Disciplined position sizing is only part of trader protection. Verify the contracting legal entity, regulatory licence, client-fund segregation rules, and compensation scheme of any broker before funding an account.
            </p>
          </div>
          <div className="lg:col-span-4 flex flex-wrap lg:justify-end gap-3">
            <Link
              to="/compare"
              className="px-4.5 py-2.5 text-sm font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors whitespace-nowrap"
            >
              Compare Brokers
            </Link>
            <Link
              to="/find-a-broker"
              className="px-4.5 py-2.5 text-sm font-semibold text-[#101D30] bg-white border border-[#D8D2C6] hover:border-[#365B78] rounded-lg transition-colors whitespace-nowrap"
            >
              Find Eligible Brokers
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
