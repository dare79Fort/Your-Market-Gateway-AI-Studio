import type { ToolSlug } from '../catalog.ts';
import type { ToolGuideContent } from './types.ts';
import { COMPOUNDING_GUIDE, POSITION_SIZE_GUIDE, PROFIT_LOSS_GUIDE } from './riskGuides.ts';
import { MARGIN_LEVERAGE_GUIDE, PIP_VALUE_GUIDE, SWAP_FINANCING_GUIDE } from './costGuides.ts';
import {
  CURRENCY_CONVERTER_GUIDE,
  LEARNING_PATHWAYS,
  MARKET_SESSIONS_GUIDE,
  PIVOT_FIBONACCI_GUIDE,
} from './marketGuides.ts';

export * from './types.ts';
export { LEARNING_PATHWAYS };

export const TOOL_GUIDES_BY_SLUG: Record<ToolSlug, ToolGuideContent> = {
  'position-size': POSITION_SIZE_GUIDE,
  'pip-value': PIP_VALUE_GUIDE,
  'margin-leverage': MARGIN_LEVERAGE_GUIDE,
  'profit-loss': PROFIT_LOSS_GUIDE,
  'swap-financing': SWAP_FINANCING_GUIDE,
  compounding: COMPOUNDING_GUIDE,
  'pivot-fibonacci': PIVOT_FIBONACCI_GUIDE,
  'market-sessions': MARKET_SESSIONS_GUIDE,
  'currency-converter': CURRENCY_CONVERTER_GUIDE,
};

export const TOOL_GUIDE_LIST: ToolGuideContent[] = [
  POSITION_SIZE_GUIDE,
  PIP_VALUE_GUIDE,
  MARGIN_LEVERAGE_GUIDE,
  PROFIT_LOSS_GUIDE,
  SWAP_FINANCING_GUIDE,
  COMPOUNDING_GUIDE,
  PIVOT_FIBONACCI_GUIDE,
  MARKET_SESSIONS_GUIDE,
  CURRENCY_CONVERTER_GUIDE,
];

export function getToolGuideBySlug(slug: string): ToolGuideContent | undefined {
  return (TOOL_GUIDES_BY_SLUG as Record<string, ToolGuideContent | undefined>)[slug];
}

export function searchToolGuides(query: string): ToolGuideContent[] {
  const q = query.trim().toLowerCase();
  if (!q) return TOOL_GUIDE_LIST;
  const terms = q.split(/\s+/).filter(Boolean);
  return TOOL_GUIDE_LIST.filter((guide) => {
    const haystack = [
      guide.slug,
      guide.seoTitle,
      guide.seoDescription,
      ...guide.keywords,
      ...guide.whatIsThisTool,
      ...guide.whenToUse,
      ...guide.inputs.map((i) => `${i.name} ${i.meaning}`),
      ...guide.results.map((r) => `${r.name} ${r.explanation}`),
      ...guide.workedExamples.map((ex) => `${ex.title} ${ex.scenario}`),
      ...guide.faqs.map((f) => `${f.question} ${f.answer}`),
    ]
      .join(' ')
      .toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });
}
