import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BookOpen, HelpCircle, Scale, ShieldAlert } from 'lucide-react';
import { TOOL_CATALOG, type ToolCatalogItem } from '../../../shared/tools/catalog';
import { getToolGuideBySlug, type GuideWorkedExample } from '../../../shared/tools/guides';
import { JURISDICTION_LEVERAGE_CAPS } from '../../../shared/tools/instruments';
import { useYmg } from '../../context/YmgContext';
import { ToolGuideDrawer } from './ToolGuideDrawer';
import { trackEvent } from '../../lib/analytics';

export function ToolkitShell({
  tool,
  children,
  methodologyExtra,
  onLoadExample,
}: {
  tool: ToolCatalogItem;
  children: React.ReactNode;
  methodologyExtra?: React.ReactNode;
  onLoadExample?: (example: GuideWorkedExample) => void;
}) {
  const { selectedCountry, selectedJurisdictionObj } = useYmg();
  const [guideOpen, setGuideOpen] = useState(false);
  const guide = getToolGuideBySlug(tool.slug);
  const jurisdictionProfile = JURISDICTION_LEVERAGE_CAPS[selectedCountry] || null;
  const jurisdictionLabel = selectedJurisdictionObj
    ? `${selectedJurisdictionObj.flag_emoji} ${selectedJurisdictionObj.name} (${selectedJurisdictionObj.iso2})`
    : selectedCountry;

  return (
    <div>
      {/* Institutional Header Band */}
      <section className="ymg-hero-surface border-b border-[#E2DDD3]">
        <div className="max-w-[1280px] mx-auto px-6 py-10">
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-2 text-xs text-[#5A6577] mb-4"
          >
            <Link to="/" className="hover:text-[#101D30] transition-colors">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <Link to="/tools" className="hover:text-[#101D30] transition-colors">
              Trader&apos;s Toolkit
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[#101D30] font-medium">{tool.shortTitle}</span>
          </nav>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-3xl space-y-3">
              <div className="flex items-center gap-3">
                <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#365B78]">
                  YMG Trader&apos;s Toolkit · {tool.categoryLabel}
                </p>
              </div>
              <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#101D30] leading-tight">
                {tool.title}
              </h1>
              <p className="text-sm sm:text-base text-[#334155] leading-relaxed">{tool.summary}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {guide && (
                <button
                  type="button"
                  onClick={() => {
                    setGuideOpen(true);
                    trackEvent('calculator_guide_view', {
                      calculator_slug: tool.slug,
                      calculator_category: tool.category,
                      guide_surface: 'in_tool_drawer',
                    });
                  }}
                  aria-haspopup="dialog"
                  aria-expanded={guideOpen}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#101D30] bg-[#FDF8EE] border border-[#C4A269] hover:bg-[#101D30] hover:text-white hover:border-[#101D30] rounded-lg transition-colors whitespace-nowrap cursor-pointer shadow-2xs"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-[#9A5B13]" />
                  <span>How to Use This Tool</span>
                </button>
              )}
              <Link
                to="/tools/guides"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#365B78] bg-white border border-[#D8D2C6] hover:border-[#365B78] hover:text-[#101D30] rounded-lg transition-colors whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Help Centre</span>
              </Link>
              <Link
                to="/tools"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#101D30] bg-white border border-[#D8D2C6] hover:border-[#365B78] rounded-lg transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>All 9 Tools</span>
              </Link>
              <Link
                to="/compare"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors whitespace-nowrap"
              >
                <Scale className="w-3.5 h-3.5 text-[#E5CFA3]" />
                <span>Compare Brokers</span>
              </Link>
            </div>
          </div>

          {/* Horizontal Quick Tool Switcher */}
          <div className="mt-7 pt-5 border-t border-[#E2DDD3] flex items-center gap-1.5 overflow-x-auto pb-1">
            {TOOL_CATALOG.map((item) => {
              const active = item.slug === tool.slug;
              return (
                <Link
                  key={item.slug}
                  to={`/tools/${item.slug}`}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#101D30] text-white'
                      : 'bg-white/80 text-[#334155] border border-[#E2DDD3] hover:border-[#C4A269] hover:text-[#101D30]'
                  }`}
                >
                  {item.shortTitle}
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Calculator Workbench */}
      <section className="max-w-[1280px] mx-auto px-6 py-10 space-y-10">
        {children}

        {/* Formula, Regulatory Context & Institutional Non-Advice Disclaimer */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4 border-t border-[#E2DDD3]">
          <div className="lg:col-span-7 ymg-card p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#365B78]">
                <BookOpen className="w-4 h-4 text-[#C4A269]" />
                <span>Transparent Calculation Methodology</span>
              </div>
              {guide && (
                <Link
                  to={`/tools/${tool.slug}/guide`}
                  className="text-xs font-semibold text-[#365B78] hover:text-[#101D30] underline decoration-[#C4A269] underline-offset-4"
                >
                  Read Complete How-To Guide ({guide.readingTimeMinutes} min) →
                </Link>
              )}
            </div>
            <p className="font-mono text-xs text-[#101D30] bg-[#F8F7F3] border border-[#E2DDD3] rounded-lg p-3.5 leading-relaxed">
              {tool.formulaNote}
            </p>
            {methodologyExtra}
            <p className="text-xs text-[#5A6577] leading-relaxed">
              All calculations run deterministically in your browser with zero account sign-in required. Actual broker contract sizes, tick increments, margin tiers, and financing rates depend on your specific contracting legal entity.
            </p>
          </div>

          <div className="lg:col-span-5 ymg-card p-6 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#101D30]">
              <ShieldAlert className="w-4 h-4 text-[#9A5B13]" />
              <span>Jurisdiction Context &amp; Risk Notice</span>
            </div>
            <p className="text-xs text-[#334155] leading-relaxed">
              <strong className="text-[#101D30]">Active jurisdiction:</strong> {jurisdictionLabel}.{' '}
              {jurisdictionProfile
                ? jurisdictionProfile.notes
                : 'Regulatory leverage caps, negative balance protection, and compensation schemes vary strictly by the broker legal entity licensed in your country of residence.'}
            </p>
            <p className="text-xs text-[#5A6577] leading-relaxed">
              This calculator is strictly an educational and mathematical planning tool. Your Market Gateway (Topquest Limited, UK) does not provide financial advice, trade recommendations, or brokerage execution.
            </p>
            <div className="pt-1 flex flex-wrap gap-4 text-xs font-medium">
              {selectedJurisdictionObj && (
                <Link
                  to={`/countries/${selectedJurisdictionObj.slug}`}
                  className="text-[#365B78] hover:text-[#101D30] underline decoration-[#C4A269] underline-offset-4"
                >
                  {selectedJurisdictionObj.name} Regulatory Guide →
                </Link>
              )}
              <Link
                to="/trader-protection"
                className="text-[#365B78] hover:text-[#101D30] underline decoration-[#C4A269] underline-offset-4"
              >
                Trader Protection Centre →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {guide && (
        <ToolGuideDrawer
          open={guideOpen}
          onClose={() => setGuideOpen(false)}
          tool={tool}
          guide={guide}
          onLoadExample={onLoadExample}
        />
      )}
    </div>
  );
}
