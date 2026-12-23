import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, PlayCircle, X } from 'lucide-react';
import { getToolBySlug } from '../../../shared/tools/catalog';
import { getToolGuideBySlug, type GuideWorkedExample } from '../../../shared/tools/guides';
import { ToolkitShell } from '../../components/tools/ToolkitShell';
import { usePageMeta, useYmg } from '../../context/YmgContext';
import { trackEvent } from '../../lib/analytics';

export interface AppliedToolExample {
  id: string;
  nonce: number;
  payload: Record<string, unknown>;
}

const PositionSizeTool = lazy(() =>
  import('./PositionSizeTool').then((m) => ({ default: m.PositionSizeTool }))
);
const PipValueTool = lazy(() =>
  import('./PipValueTool').then((m) => ({ default: m.PipValueTool }))
);
const MarginLeverageTool = lazy(() =>
  import('./MarginLeverageTool').then((m) => ({ default: m.MarginLeverageTool }))
);
const ProfitLossTool = lazy(() =>
  import('./ProfitLossTool').then((m) => ({ default: m.ProfitLossTool }))
);
const SwapFinancingTool = lazy(() =>
  import('./SwapFinancingTool').then((m) => ({ default: m.SwapFinancingTool }))
);
const CompoundingTool = lazy(() =>
  import('./CompoundingTool').then((m) => ({ default: m.CompoundingTool }))
);
const PivotFibonacciTool = lazy(() =>
  import('./PivotFibonacciTool').then((m) => ({ default: m.PivotFibonacciTool }))
);
const MarketSessionsTool = lazy(() =>
  import('./MarketSessionsTool').then((m) => ({ default: m.MarketSessionsTool }))
);
const CurrencyConverterTool = lazy(() =>
  import('./CurrencyConverterTool').then((m) => ({ default: m.CurrencyConverterTool }))
);

function ToolChunkFallback() {
  return (
    <div className="ymg-card p-10 text-center text-xs text-[#5A6577]">
      <span className="inline-block w-4 h-4 mr-2 align-middle rounded-full border-2 border-[#C4A269] border-t-transparent animate-spin" />
      Loading calculator…
    </div>
  );
}

export function ToolDetailPage() {
  const { toolSlug } = useParams<{ toolSlug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { selectedCountry } = useYmg();
  const tool = toolSlug ? getToolBySlug(toolSlug) : undefined;
  const guide = tool ? getToolGuideBySlug(tool.slug) : undefined;

  const [appliedExample, setAppliedExample] = useState<AppliedToolExample | null>(null);
  const [loadedBannerTitle, setLoadedBannerTitle] = useState<string | null>(null);
  const interactionTimerRef = useRef<number | null>(null);
  const calculatorUsedTrackedRef = useRef<string | null>(null);

  const queryExampleId = searchParams.get('example');
  const pendingQueryExample: GuideWorkedExample | null =
    queryExampleId && guide
      ? guide.workedExamples.find((ex) => ex.id === queryExampleId) || null
      : null;

  // Reset applied/loaded example banners when switching between tools
  useEffect(() => {
    setAppliedExample(null);
    setLoadedBannerTitle(null);
    calculatorUsedTrackedRef.current = null;
    if (interactionTimerRef.current !== null) {
      window.clearTimeout(interactionTimerRef.current);
      interactionTimerRef.current = null;
    }
  }, [toolSlug]);

  useEffect(() => {
    if (!tool) return;
    trackEvent('calculator_view', {
      calculator_slug: tool.slug,
      calculator_category: tool.category,
      selected_jurisdiction: selectedCountry || 'UNSET',
    });
  }, [tool?.slug]);

  useEffect(() => {
    return () => {
      if (interactionTimerRef.current !== null) {
        window.clearTimeout(interactionTimerRef.current);
      }
    };
  }, []);

  usePageMeta(
    tool ? `${tool.title} — Trader's Toolkit` : "Tool Not Found — Trader's Toolkit",
    tool
      ? tool.summary
      : 'Explore the Your Market Gateway Trader’s Toolkit for independent trading calculators.'
  );

  const handleCalculatorWorkbenchChange = () => {
    if (!tool) return;
    if (calculatorUsedTrackedRef.current === tool.slug) return;
    if (interactionTimerRef.current !== null) {
      window.clearTimeout(interactionTimerRef.current);
    }
    // Debounce to avoid tracking every keystroke; NEVER reads or transmits any numeric input values
    interactionTimerRef.current = window.setTimeout(() => {
      if (calculatorUsedTrackedRef.current === tool.slug) return;
      calculatorUsedTrackedRef.current = tool.slug;
      trackEvent('calculator_used', {
        calculator_slug: tool.slug,
        calculator_category: tool.category,
        selected_jurisdiction: selectedCountry || 'UNSET',
        interaction_type: 'input_calculation',
      });
    }, 1200);
  };

  const handleApplyExample = (example: GuideWorkedExample) => {
    setAppliedExample((prev) => ({
      id: example.id,
      nonce: (prev?.nonce ?? 0) + 1,
      payload: example.presetPayload,
    }));
    setLoadedBannerTitle(example.title);
    if (tool) {
      calculatorUsedTrackedRef.current = tool.slug;
      trackEvent('calculator_used', {
        calculator_slug: tool.slug,
        calculator_category: tool.category,
        selected_jurisdiction: selectedCountry || 'UNSET',
        interaction_type: 'worked_example',
      });
    }
    if (searchParams.has('example')) {
      const next = new URLSearchParams(searchParams);
      next.delete('example');
      setSearchParams(next, { replace: true });
    }
  };

  const handleDismissQueryExample = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('example');
    setSearchParams(next, { replace: true });
  };

  if (!tool) {
    return (
      <div className="max-w-[720px] mx-auto px-6 py-20 text-center space-y-4">
        <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#5A6577]">
          Trader&apos;s Toolkit
        </p>
        <h1 className="font-serif text-3xl font-semibold text-[#101D30]">
          Calculator Not Found
        </h1>
        <p className="text-sm text-[#334155]">
          The requested trading tool slug does not exist. Select one of our 9 independent calculators from the Trader&apos;s Toolkit directory.
        </p>
        <div className="pt-3">
          <Link
            to="/tools"
            className="inline-flex items-center px-5 py-2.5 text-sm font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors"
          >
            Return to Trader&apos;s Toolkit
          </Link>
        </div>
      </div>
    );
  }

  const renderCalculator = () => {
    switch (tool.slug) {
      case 'position-size':
        return <PositionSizeTool appliedExample={appliedExample} />;
      case 'pip-value':
        return <PipValueTool appliedExample={appliedExample} />;
      case 'margin-leverage':
        return <MarginLeverageTool appliedExample={appliedExample} />;
      case 'profit-loss':
        return <ProfitLossTool appliedExample={appliedExample} />;
      case 'swap-financing':
        return <SwapFinancingTool appliedExample={appliedExample} />;
      case 'compounding':
        return <CompoundingTool appliedExample={appliedExample} />;
      case 'pivot-fibonacci':
        return <PivotFibonacciTool appliedExample={appliedExample} />;
      case 'market-sessions':
        return <MarketSessionsTool appliedExample={appliedExample} />;
      case 'currency-converter':
        return <CurrencyConverterTool appliedExample={appliedExample} />;
      default:
        return <PositionSizeTool appliedExample={appliedExample} />;
    }
  };

  return (
    <ToolkitShell tool={tool} onLoadExample={handleApplyExample}>
      {pendingQueryExample && (
        <div
          role="region"
          aria-label="Confirm loading worked example"
          className="bg-[#FDF8EE] border border-[#C4A269] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-start gap-2.5">
            <PlayCircle className="w-4 h-4 text-[#9A5B13] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-[#101D30]">
                Ready to load worked example: {pendingQueryExample.title}
              </p>
              <p className="text-[#5A6577]">
                Your current calculator inputs have not been changed. Click Apply Example to populate this scenario.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleApplyExample(pendingQueryExample)}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors cursor-pointer"
            >
              Apply Example
            </button>
            <button
              type="button"
              onClick={handleDismissQueryExample}
              className="px-3 py-1.5 text-xs font-medium text-[#5A6577] hover:text-[#101D30] cursor-pointer"
            >
              Keep Current Inputs
            </button>
          </div>
        </div>
      )}

      {loadedBannerTitle && !pendingQueryExample && (
        <div className="bg-[#ECFDF3] border border-[#ABEFC6] rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#146C43]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              <strong>Worked example loaded:</strong> {loadedBannerTitle}. You can edit any field freely or click Reset at any time.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setLoadedBannerTitle(null)}
            aria-label="Dismiss loaded example notice"
            className="text-[#146C43] hover:text-[#101D30] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div onChange={handleCalculatorWorkbenchChange}>
        <Suspense fallback={<ToolChunkFallback />}>{renderCalculator()}</Suspense>
      </div>
    </ToolkitShell>
  );
}
