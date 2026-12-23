import React, { useEffect, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calculator,
  ChevronRight,
  Compass,
  ShieldCheck,
} from 'lucide-react';
import { TOOL_CATALOG, getToolBySlug } from '../../../shared/tools/catalog';
import { getToolGuideBySlug } from '../../../shared/tools/guides';
import { usePageMeta } from '../../context/YmgContext';
import { useStructuredData } from '../../components/tools/JsonLd';
import { ToolGuideRenderer } from '../../components/tools/ToolGuideRenderer';
import { trackEvent } from '../../lib/analytics';

export function ToolGuidePage() {
  const { toolSlug } = useParams();
  const tool = toolSlug ? getToolBySlug(toolSlug) : undefined;
  const guide = tool ? getToolGuideBySlug(tool.slug) : undefined;

  usePageMeta(
    guide ? guide.seoTitle : "Guide Not Found — Traders' Toolkit Help Centre",
    guide
      ? guide.seoDescription
      : "Explore step-by-step documentation, worked examples, and methodology for every calculator in the Your Market Gateway Traders' Toolkit."
  );

  useEffect(() => {
    if (!tool || !guide) return;
    trackEvent('calculator_guide_view', {
      calculator_slug: tool.slug,
      calculator_category: tool.category,
      guide_surface: 'dedicated_guide_page',
    });
  }, [tool?.slug]);

  const structuredData = useMemo(() => {
    if (!tool || !guide) return null;
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://yourmarketgateway.com';
    const guideUrl = `${origin}/tools/${tool.slug}/guide`;
    const calcUrl = `${origin}/tools/${tool.slug}`;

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
            { '@type': 'ListItem', position: 4, name: `${tool.shortTitle} Guide`, item: guideUrl },
          ],
        },
        {
          '@type': 'HowTo',
          name: `How to Use the ${tool.title}`,
          description: guide.seoDescription,
          totalTime: `PT${guide.readingTimeMinutes}M`,
          url: guideUrl,
          tool: [
            {
              '@type': 'HowToTool',
              name: `YMG ${tool.title}`,
              url: calcUrl,
            },
          ],
          step: guide.quickStartSteps.map((s, idx) => ({
            '@type': 'HowToStep',
            position: idx + 1,
            name: s.stepTitle,
            text: s.instruction,
            url: `${guideUrl}#page-guide-quick-start`,
          })),
        },
        {
          '@type': 'FAQPage',
          mainEntity: guide.faqs.map((faq) => ({
            '@type': 'Question',
            name: faq.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: faq.answer,
            },
          })),
        },
      ],
    };
  }, [tool, guide]);

  useStructuredData('tool-guide', structuredData);

  if (!tool || !guide) {
    return (
      <div className="max-w-[720px] mx-auto px-6 py-20 text-center space-y-4">
        <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#5A6577]">
          Traders&apos; Toolkit Help Centre
        </p>
        <h1 className="font-serif text-3xl font-semibold text-[#101D30]">
          Calculator guide not found
        </h1>
        <p className="text-sm text-[#4A5568]">
          The requested documentation page does not match one of our nine published trading calculators.
        </p>
        <div className="pt-4 flex flex-wrap justify-center gap-3">
          <Link
            to="/tools/guides"
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors"
          >
            Browse All 9 Guides
          </Link>
          <Link
            to="/tools"
            className="px-5 py-2.5 text-sm font-semibold text-[#101D30] bg-white border border-[#D8D2C6] hover:border-[#365B78] rounded-lg transition-colors"
          >
            Open Trader&apos;s Toolkit
          </Link>
        </div>
      </div>
    );
  }

  const currentIdx = TOOL_CATALOG.findIndex((t) => t.slug === tool.slug);
  const prevTool = currentIdx > 0 ? TOOL_CATALOG[currentIdx - 1] : null;
  const nextTool = currentIdx < TOOL_CATALOG.length - 1 ? TOOL_CATALOG[currentIdx + 1] : null;

  return (
    <div className="pb-16">
      {/* Editorial Guide Header */}
      <section className="ymg-hero-surface border-b border-[#E2DDD3]">
        <div className="max-w-[1280px] mx-auto px-6 py-10 lg:py-12">
          {/* Breadcrumbs */}
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-1.5 text-xs text-[#5A6577] mb-5"
          >
            <Link to="/" className="hover:text-[#101D30] transition-colors">
              Home
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8]" />
            <Link to="/tools" className="hover:text-[#101D30] transition-colors">
              Trader&apos;s Toolkit
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8]" />
            <Link to="/tools/guides" className="hover:text-[#101D30] transition-colors">
              Help Centre &amp; Guides
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8]" />
            <span className="font-medium text-[#101D30]">{tool.shortTitle} Guide</span>
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-8 space-y-3.5">
              <div className="flex items-center gap-3">
                <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#365B78]">
                  Comprehensive User Guide · {tool.categoryLabel}
                </p>
              </div>
              <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#101D30] leading-[1.15] [text-wrap:balance]">
                How to Use the {tool.title}
              </h1>
              <p className="text-sm sm:text-base text-[#334155] leading-relaxed max-w-3xl">
                {guide.seoDescription}
              </p>
            </div>

            <div className="lg:col-span-4 flex flex-wrap lg:flex-col lg:items-end gap-2.5">
              <Link
                to={`/tools/${tool.slug}`}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg shadow-xs transition-colors whitespace-nowrap"
              >
                <Calculator className="w-4 h-4 text-[#E5CFA3]" />
                <span>Open Live Calculator</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/tools/guides"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#101D30] bg-white border border-[#D8D2C6] hover:border-[#365B78] rounded-lg transition-colors whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#365B78]" />
                <span>All 9 Toolkit Guides</span>
              </Link>
            </div>
          </div>

          {/* Horizontal Switcher Across All 9 Guides */}
          <div className="mt-8 pt-4 border-t border-[#E2DDD3] flex items-center gap-1.5 overflow-x-auto pb-1">
            {TOOL_CATALOG.map((item) => {
              const active = item.slug === tool.slug;
              return (
                <Link
                  key={item.slug}
                  to={`/tools/${item.slug}/guide`}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#101D30] text-white'
                      : 'text-[#334155] hover:bg-white hover:text-[#101D30] border border-transparent hover:border-[#D8D2C6]'
                  }`}
                >
                  {item.shortTitle}
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Crawlable Guide Body (Sections A-J) */}
      <article className="max-w-[1040px] mx-auto px-6 pt-10">
        <ToolGuideRenderer tool={tool} guide={guide} variant="page" idPrefix="page-guide" />

        {/* Return to Calculator & Broker Research Cross-Links */}
        <section className="mt-12 bg-[#101D30] text-white rounded-xl p-6 sm:p-8 border-t-2 border-t-[#C4A269] grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-8 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#E5CFA3]">
              Put This Guide Into Practice
            </p>
            <h2 className="font-serif text-2xl font-semibold text-white">
              Ready to run your own numbers in the {tool.shortTitle} tool?
            </h2>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              Every worked example above can also be opened directly in the interactive calculator with a confirmation step before replacing your inputs.
            </p>
          </div>
          <div className="md:col-span-4 flex flex-wrap md:justify-end gap-2.5">
            <Link
              to={`/tools/${tool.slug}`}
              className="inline-flex items-center gap-2 px-4.5 py-2.5 text-sm font-semibold text-[#101D30] bg-[#E5CFA3] hover:bg-white rounded-lg transition-colors whitespace-nowrap"
            >
              <Calculator className="w-4 h-4" />
              <span>Open Calculator</span>
            </Link>
            <Link
              to="/compare"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white border border-white/25 hover:border-[#E5CFA3] rounded-lg transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 text-[#E5CFA3]" />
              <span>Compare Brokers</span>
            </Link>
          </div>
        </section>

        {/* Previous / Next Guide Navigation */}
        <nav
          aria-label="Adjacent tool guides"
          className="mt-8 pt-6 border-t border-[#E2DDD3] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4"
        >
          {prevTool ? (
            <Link
              to={`/tools/${prevTool.slug}/guide`}
              className="flex items-center gap-3 px-4 py-3 bg-white border border-[#E2DDD3] hover:border-[#365B78] rounded-xl transition-colors"
            >
              <ArrowLeft className="w-4 h-4 text-[#365B78] shrink-0" />
              <div>
                <p className="text-[11px] font-medium text-[#5A6577]">Previous Guide</p>
                <p className="text-sm font-semibold text-[#101D30]">{prevTool.title}</p>
              </div>
            </Link>
          ) : (
            <Link
              to="/tools/guides"
              className="flex items-center gap-3 px-4 py-3 bg-white border border-[#E2DDD3] hover:border-[#365B78] rounded-xl transition-colors"
            >
              <Compass className="w-4 h-4 text-[#365B78] shrink-0" />
              <div>
                <p className="text-[11px] font-medium text-[#5A6577]">Back to Directory</p>
                <p className="text-sm font-semibold text-[#101D30]">Traders&apos; Toolkit Help Centre</p>
              </div>
            </Link>
          )}

          {nextTool ? (
            <Link
              to={`/tools/${nextTool.slug}/guide`}
              className="flex items-center justify-end gap-3 px-4 py-3 bg-white border border-[#E2DDD3] hover:border-[#365B78] rounded-xl transition-colors text-right"
            >
              <div>
                <p className="text-[11px] font-medium text-[#5A6577]">Next Guide</p>
                <p className="text-sm font-semibold text-[#101D30]">{nextTool.title}</p>
              </div>
              <ArrowRight className="w-4 h-4 text-[#365B78] shrink-0" />
            </Link>
          ) : (
            <Link
              to="/tools/guides"
              className="flex items-center justify-end gap-3 px-4 py-3 bg-white border border-[#E2DDD3] hover:border-[#365B78] rounded-xl transition-colors text-right"
            >
              <div>
                <p className="text-[11px] font-medium text-[#5A6577]">All Documentation</p>
                <p className="text-sm font-semibold text-[#101D30]">Traders&apos; Toolkit Help Centre</p>
              </div>
              <ArrowRight className="w-4 h-4 text-[#365B78] shrink-0" />
            </Link>
          )}
        </nav>
      </article>
    </div>
  );
}
