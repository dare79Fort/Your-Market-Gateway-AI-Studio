import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  PlayCircle,
  ShieldAlert,
} from 'lucide-react';
import { getToolBySlug, type ToolCatalogItem } from '../../../shared/tools/catalog';
import type { GuideWorkedExample, ToolGuideContent } from '../../../shared/tools/guides';

const GUIDE_SECTIONS = [
  { id: 'overview', code: 'A', label: 'Overview' },
  { id: 'when-to-use', code: 'B', label: 'When to Use' },
  { id: 'quick-start', code: 'C', label: 'Quick Start' },
  { id: 'inputs', code: 'D', label: 'Input Fields' },
  { id: 'results', code: 'E', label: 'Results & Charts' },
  { id: 'examples', code: 'F', label: 'Worked Examples' },
  { id: 'mistakes', code: 'G', label: 'Common Mistakes' },
  { id: 'faqs', code: 'H', label: 'FAQs' },
  { id: 'methodology', code: 'I', label: 'Formulas' },
  { id: 'risks', code: 'J', label: 'Limitations' },
] as const;

export function ToolGuideRenderer({
  tool,
  guide,
  variant = 'page',
  onLoadExample,
  idPrefix = 'guide',
}: {
  tool: ToolCatalogItem;
  guide: ToolGuideContent;
  variant?: 'drawer' | 'page';
  /** Called only after explicit user confirmation inside the drawer */
  onLoadExample?: (example: GuideWorkedExample) => void;
  idPrefix?: string;
}) {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [pendingConfirmId, setPendingConfirmId] = useState<string | null>(null);
  const [recentlyLoadedId, setRecentlyLoadedId] = useState<string | null>(null);

  const isDrawer = variant === 'drawer';

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(`${idPrefix}-${sectionId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleConfirmLoad = (example: GuideWorkedExample) => {
    if (!onLoadExample) return;
    onLoadExample(example);
    setPendingConfirmId(null);
    setRecentlyLoadedId(example.id);
  };

  return (
    <div className="space-y-9">
      {/* Compact Metadata & Jump-to-Section Index */}
      <div className="bg-[#F8F7F3] border border-[#E2DDD3] rounded-xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A6577]">
          <span className="font-medium text-[#365B78]">
            {guide.readingTimeMinutes} min read · {guide.audienceLevel} · {guide.workedExamples.length}{' '}
            worked {guide.workedExamples.length === 1 ? 'example' : 'examples'} · {guide.inputs.length}{' '}
            documented input groups
          </span>
          <span className="font-mono text-[11px] text-[#5A6577]">
            Educational Documentation · Non-Advisory
          </span>
        </div>

        <nav aria-label="Guide sections" className="flex flex-wrap gap-1.5 pt-2 border-t border-[#E2DDD3]">
          {GUIDE_SECTIONS.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => scrollToSection(sec.id)}
              className="px-2.5 py-1 text-xs font-medium text-[#334155] bg-white border border-[#E2DDD3] hover:border-[#365B78] hover:text-[#101D30] rounded-md transition-colors cursor-pointer"
            >
              <span className="font-mono text-[10px] text-[#9A5B13] mr-1">{sec.code}.</span>
              {sec.label}
            </button>
          ))}
        </nav>
      </div>

      {/* SECTION A — What This Tool Does */}
      <section id={`${idPrefix}-overview`} className="scroll-mt-24 space-y-3">
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9A5B13]">
          Section A · Overview
        </p>
        <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#101D30]">
          What the {tool.shortTitle} Tool Does
        </h2>
        <div className="space-y-3 text-sm text-[#334155] leading-relaxed max-w-3xl">
          {guide.whatIsThisTool.map((para, idx) => (
            <p key={idx}>{para}</p>
          ))}
        </div>
      </section>

      {/* SECTION B — When Traders Use It */}
      <section
        id={`${idPrefix}-when-to-use`}
        className="scroll-mt-24 pt-6 border-t border-[#EFECE5] space-y-3.5"
      >
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9A5B13]">
          Section B · Practical Scenarios
        </p>
        <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#101D30]">
          When Traders Use This Calculator
        </h2>
        <ul className="space-y-2.5 text-sm text-[#334155] leading-relaxed max-w-3xl">
          {guide.whenToUse.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#365B78] shrink-0 mt-0.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* SECTION C — Step-by-Step Quick Start */}
      <section
        id={`${idPrefix}-quick-start`}
        className="scroll-mt-24 pt-6 border-t border-[#EFECE5] space-y-4"
      >
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9A5B13]">
          Section C · Quick Start Walkthrough
        </p>
        <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#101D30]">
          Step-by-Step Quick Start
        </h2>
        <ol className="space-y-3">
          {guide.quickStartSteps.map((step, idx) => (
            <li
              key={idx}
              className="bg-white border border-[#E2DDD3] rounded-xl p-4 flex items-start gap-3.5"
            >
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-[#101D30] text-[#E5CFA3] font-mono text-xs font-semibold shrink-0 mt-0.5">
                {idx + 1}
              </span>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[#101D30]">{step.stepTitle}</h3>
                <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">
                  {step.instruction}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* SECTION D — Detailed Field-by-Field Input Guide */}
      <section
        id={`${idPrefix}-inputs`}
        className="scroll-mt-24 pt-6 border-t border-[#EFECE5] space-y-4"
      >
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9A5B13]">
          Section D · Field-by-Field Input Reference
        </p>
        <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#101D30]">
          Understanding Every Input, Mode &amp; Option
        </h2>
        <div className="space-y-4">
          {guide.inputs.map((inp, idx) => (
            <div
              key={idx}
              className="bg-white border border-[#E2DDD3] rounded-xl p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-[#EFECE5]">
                <h3 className="font-serif text-base font-semibold text-[#101D30]">{inp.name}</h3>
                <span className="font-mono text-[11px] text-[#5A6577]">
                  {inp.unitsAndConventions}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{inp.meaning}</p>
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
                <div className="bg-[#FCFBF9] border border-[#EFECE5] rounded-lg p-3 space-y-1">
                  <dt className="font-semibold text-[#101D30]">What to Enter</dt>
                  <dd className="text-[#334155] leading-relaxed">{inp.whatToEnter}</dd>
                </div>
                <div className="bg-[#FCFBF9] border border-[#EFECE5] rounded-lg p-3 space-y-1">
                  <dt className="font-semibold text-[#101D30]">Where to Find It</dt>
                  <dd className="text-[#334155] leading-relaxed">{inp.whereToFind}</dd>
                </div>
                <div className="bg-[#FCFBF9] border border-[#EFECE5] rounded-lg p-3 space-y-1">
                  <dt className="font-semibold text-[#101D30]">Impact on Results</dt>
                  <dd className="text-[#334155] leading-relaxed">{inp.impactOnResults}</dd>
                </div>
              </dl>
              {inp.commonMisunderstanding && (
                <p className="text-xs text-[#7C4A10] bg-[#FDF8EE] border border-[#E8D5B5] rounded-lg px-3.5 py-2.5 leading-relaxed">
                  <strong className="text-[#101D30]">Watch out:</strong> {inp.commonMisunderstanding}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* SECTION E — Understanding Results, Charts & Tables */}
      <section
        id={`${idPrefix}-results`}
        className="scroll-mt-24 pt-6 border-t border-[#EFECE5] space-y-4"
      >
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9A5B13]">
          Section E · Outputs &amp; Visualisations
        </p>
        <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#101D30]">
          Understanding Results, Charts &amp; Tables
        </h2>
        <div className={`grid grid-cols-1 ${isDrawer ? '' : 'md:grid-cols-2'} gap-4`}>
          {guide.results.map((res, idx) => (
            <div
              key={idx}
              className="bg-white border border-[#E2DDD3] rounded-xl p-4 sm:p-5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#101D30]">{res.name}</h3>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#365B78]">
                  {res.kind}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{res.explanation}</p>
              <p className="text-xs text-[#5A6577] pt-2 border-t border-[#EFECE5] leading-relaxed">
                <strong className="text-[#101D30]">How to interpret:</strong> {res.interpretation}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* SECTION F — Worked Examples (with Intentional Load Example) */}
      <section
        id={`${idPrefix}-examples`}
        className="scroll-mt-24 pt-6 border-t border-[#EFECE5] space-y-4"
      >
        <div className="space-y-1">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9A5B13]">
            Section F · Independently Verified Worked Examples
          </p>
          <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#101D30]">
            Worked Examples &amp; Interactive Presets
          </h2>
          <p className="text-xs sm:text-sm text-[#5A6577] leading-relaxed">
            Every numerical figure below is verified directly against the calculator’s live mathematical engine. Loading an example always requires explicit confirmation so your existing inputs are never silently overwritten.
          </p>
        </div>

        <div className="space-y-5">
          {guide.workedExamples.map((ex) => {
            const awaitingConfirm = pendingConfirmId === ex.id;
            const loaded = recentlyLoadedId === ex.id;

            return (
              <div
                key={ex.id}
                className="bg-white border border-[#E2DDD3] border-t-2 border-t-[#C4A269] rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-[11px] font-mono text-[#365B78]">
                      {ex.difficulty} Scenario
                    </p>
                    <h3 className="font-serif text-base sm:text-lg font-semibold text-[#101D30]">
                      {ex.title}
                    </h3>
                  </div>

                  {onLoadExample ? (
                    <div className="shrink-0">
                      {!awaitingConfirm ? (
                        <button
                          type="button"
                          onClick={() => setPendingConfirmId(ex.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <PlayCircle className="w-3.5 h-3.5 text-[#E5CFA3]" />
                          <span>{loaded ? 'Load Again' : 'Load Example'}</span>
                        </button>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 bg-[#FDF8EE] border border-[#E8D5B5] rounded-lg px-3 py-2 text-xs">
                          <span className="text-[#7C4A10] font-medium">
                            Replace current inputs?
                          </span>
                          <button
                            type="button"
                            onClick={() => handleConfirmLoad(ex)}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded cursor-pointer"
                          >
                            Confirm &amp; Load
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingConfirmId(null)}
                            className="px-2 py-1 text-xs font-medium text-[#5A6577] hover:text-[#101D30] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <Link
                      to={`/tools/${tool.slug}?example=${encodeURIComponent(ex.id)}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Calculator className="w-3.5 h-3.5 text-[#E5CFA3]" />
                      <span>Open Example in Calculator</span>
                    </Link>
                  )}
                </div>

                <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{ex.scenario}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="bg-[#F8F7F3] border border-[#E2DDD3] rounded-lg p-3.5 space-y-2">
                    <p className="font-semibold text-[#101D30]">Inputs Entered</p>
                    <dl className="space-y-1.5">
                      {ex.inputsSummary.map((row, idx) => (
                        <div key={idx} className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                          <dt className="text-[#5A6577]">{row.label}</dt>
                          <dd className="font-mono font-medium text-[#101D30] sm:text-right">
                            {row.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  <div className="bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg p-3.5 space-y-2">
                    <p className="font-semibold text-[#101D30]">Verified Calculator Outputs</p>
                    <dl className="space-y-1.5">
                      {ex.expectedOutputs.map((row, idx) => (
                        <div key={idx} className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                          <dt className="text-[#5A6577]">{row.label}</dt>
                          <dd className="font-mono font-semibold text-[#101D30] sm:text-right">
                            {row.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </div>

                <p className="text-xs text-[#334155] leading-relaxed pt-1">
                  <strong className="text-[#101D30]">Step-by-step math:</strong> {ex.explanation}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION G — Common Mistakes & Pitfalls */}
      <section
        id={`${idPrefix}-mistakes`}
        className="scroll-mt-24 pt-6 border-t border-[#EFECE5] space-y-4"
      >
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9A5B13]">
          Section G · Common Pitfalls
        </p>
        <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#101D30]">
          Common Mistakes &amp; How to Avoid Them
        </h2>
        <div className="space-y-3">
          {guide.commonMistakes.map((m, idx) => (
            <div
              key={idx}
              className="bg-[#FCFBF9] border border-[#E2DDD3] rounded-xl p-4 space-y-2 text-xs sm:text-sm"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#9A5B13] shrink-0 mt-0.5" />
                <p className="font-semibold text-[#101D30]">{m.mistake}</p>
              </div>
              <p className="text-xs text-[#5A6577] leading-relaxed pl-6.5">
                <strong className="text-[#334155]">Impact:</strong> {m.consequence}
              </p>
              <p className="text-xs text-[#146C43] leading-relaxed pl-6.5">
                <strong>Best practice:</strong> {m.prevention}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* SECTION H — Frequently Asked Questions */}
      <section
        id={`${idPrefix}-faqs`}
        className="scroll-mt-24 pt-6 border-t border-[#EFECE5] space-y-4"
      >
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9A5B13]">
          Section H · Frequently Asked Questions
        </p>
        <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#101D30]">
          Tool-Specific FAQs
        </h2>
        <div className="divide-y divide-[#E2DDD3] border border-[#E2DDD3] rounded-xl bg-white overflow-hidden">
          {guide.faqs.map((faq, idx) => {
            const expanded = openFaqIndex === idx;
            const panelId = `${idPrefix}-faq-panel-${idx}`;
            return (
              <div key={idx}>
                <button
                  type="button"
                  onClick={() => setOpenFaqIndex(expanded ? null : idx)}
                  aria-expanded={expanded}
                  aria-controls={panelId}
                  className="w-full px-4 sm:px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-[#F8F7F3] transition-colors cursor-pointer"
                >
                  <span className="text-sm font-semibold text-[#101D30]">{faq.question}</span>
                  {expanded ? (
                    <ChevronUp className="w-4 h-4 text-[#365B78] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#5A6577] shrink-0" />
                  )}
                </button>
                {expanded && (
                  <div
                    id={panelId}
                    className="px-4 sm:px-5 pb-4 text-xs sm:text-sm text-[#334155] leading-relaxed"
                  >
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION I — Methodology, Formulas & Assumptions */}
      <section
        id={`${idPrefix}-methodology`}
        className="scroll-mt-24 pt-6 border-t border-[#EFECE5] space-y-4"
      >
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9A5B13]">
          Section I · Mathematical Methodology
        </p>
        <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#101D30]">
          Formulas, Conventions &amp; Assumptions
        </h2>
        <p className="text-sm text-[#334155] leading-relaxed max-w-3xl">
          {guide.methodology.overview}
        </p>
        <div className="space-y-3">
          {guide.methodology.formulas.map((f, idx) => (
            <div
              key={idx}
              className="bg-white border border-[#E2DDD3] rounded-xl p-4 space-y-2"
            >
              <p className="text-xs font-semibold text-[#101D30]">{f.label}</p>
              <p className="font-mono text-xs text-[#101D30] bg-[#F8F7F3] border border-[#E2DDD3] rounded-lg px-3.5 py-2.5 overflow-x-auto">
                {f.expression}
              </p>
              <p className="text-xs text-[#5A6577] leading-relaxed">{f.notes}</p>
            </div>
          ))}
        </div>
        <ul className="space-y-1.5 text-xs text-[#5A6577] leading-relaxed list-disc pl-5">
          {guide.methodology.conventionsAndRounding.map((note, idx) => (
            <li key={idx}>{note}</li>
          ))}
        </ul>
      </section>

      {/* SECTION J — Limitations & Risk Reminders */}
      <section
        id={`${idPrefix}-risks`}
        className="scroll-mt-24 pt-6 border-t border-[#EFECE5] space-y-4"
      >
        <div className="bg-[#FDF8EE] border border-[#E8D5B5] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#101D30]">
            <ShieldAlert className="w-4 h-4 text-[#9A5B13]" />
            <span>Section J · Limitations, Execution Caveats &amp; Risk Reminder</span>
          </div>
          <ul className="space-y-2 text-xs text-[#7C4A10] leading-relaxed list-disc pl-5">
            {guide.limitationsAndRisks.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
          <p className="text-[11px] text-[#5A6577] pt-2 border-t border-[#E8D5B5] leading-relaxed">
            Your Market Gateway (Topquest Limited, United Kingdom) publishes independent research and educational calculators only. Nothing in this guide constitutes personalised investment advice, a solicitation, or an endorsement of leveraged trading.
          </p>
        </div>
      </section>

      {/* Related Guides Cross-Links */}
      <section className="pt-6 border-t border-[#EFECE5] space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#365B78]">
          <BookOpen className="w-4 h-4 text-[#C4A269]" />
          <span>Related Toolkit Guides</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {guide.relatedToolSlugs.map((relSlug) => {
            const relTool = getToolBySlug(relSlug);
            if (!relTool) return null;
            return (
              <Link
                key={relSlug}
                to={`/tools/${relSlug}/guide`}
                className="bg-white border border-[#E2DDD3] hover:border-[#365B78] rounded-xl p-3.5 flex flex-col justify-between gap-2 transition-colors group"
              >
                <div>
                  <p className="text-[11px] text-[#5A6577]">{relTool.categoryLabel}</p>
                  <p className="text-xs font-semibold text-[#101D30] group-hover:text-[#365B78] mt-0.5">
                    {relTool.shortTitle} Guide
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#365B78]">
                  <span>Read Guide</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
