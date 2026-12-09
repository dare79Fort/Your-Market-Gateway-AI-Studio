import type { ToolSlug } from '../catalog.ts';

export interface GuideQuickStartStep {
  stepTitle: string;
  instruction: string;
}

export interface GuideInputDoc {
  name: string;
  meaning: string;
  whatToEnter: string;
  whereToFind: string;
  impactOnResults: string;
  unitsAndConventions: string;
  commonMisunderstanding?: string;
}

export interface GuideResultDoc {
  name: string;
  kind: 'Metric Card' | 'Chart' | 'Table' | 'Notice';
  explanation: string;
  interpretation: string;
}

export interface GuideWorkedExample {
  id: string;
  title: string;
  difficulty: 'Standard' | 'Advanced';
  scenario: string;
  inputsSummary: Array<{ label: string; value: string }>;
  expectedOutputs: Array<{ label: string; value: string }>;
  explanation: string;
  /** Structured state payload used both for intentional Load Example and automated math verification */
  presetPayload: Record<string, unknown>;
}

export interface GuideCommonMistake {
  mistake: string;
  consequence: string;
  prevention: string;
}

export interface GuideFaqItem {
  question: string;
  answer: string;
}

export interface GuideFormulaItem {
  label: string;
  expression: string;
  notes: string;
}

export interface ToolGuideContent {
  slug: ToolSlug;
  seoTitle: string;
  seoDescription: string;
  readingTimeMinutes: number;
  audienceLevel: 'Beginner to Intermediate' | 'All Levels' | 'Intermediate to Advanced';
  keywords: string[];
  relatedToolSlugs: ToolSlug[];
  /** Section A — What This Tool Does */
  whatIsThisTool: string[];
  /** Section B — When Traders Use It */
  whenToUse: string[];
  /** Section C — Step-by-Step Quick Start */
  quickStartSteps: GuideQuickStartStep[];
  /** Section D — Detailed Field-by-Field Input Guide */
  inputs: GuideInputDoc[];
  /** Section E — Understanding Results, Charts, and Tables */
  results: GuideResultDoc[];
  /** Section F — Worked Examples */
  workedExamples: GuideWorkedExample[];
  /** Section G — Common Mistakes & Pitfalls */
  commonMistakes: GuideCommonMistake[];
  /** Section H — Frequently Asked Questions */
  faqs: GuideFaqItem[];
  /** Section I — Methodology, Formulas & Assumptions */
  methodology: {
    overview: string;
    formulas: GuideFormulaItem[];
    conventionsAndRounding: string[];
  };
  /** Section J — Limitations & Risk Reminders */
  limitationsAndRisks: string[];
}

export interface LearningPathway {
  id: string;
  title: string;
  audience: string;
  summary: string;
  steps: Array<{
    toolSlug: ToolSlug;
    focus: string;
  }>;
}
