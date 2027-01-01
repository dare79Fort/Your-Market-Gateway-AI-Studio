// The public topic taxonomy is also the CMS taxonomy. Legacy records remain
// intact; known historic labels are grouped at read time without a migration.
export const EDUCATION_CATEGORIES = [
  'Regulation & Safety',
  'Product Mechanics',
  'Risk Management',
  'Trading Costs',
  'Platform Literacy',
  'Trader Protection',
] as const;

export type EducationCategory = typeof EDUCATION_CATEGORIES[number];

const legacyAliases: Record<EducationCategory, readonly string[]> = {
  'Regulation & Safety': ['Regulatory Awareness'],
  'Product Mechanics': ['CFD Education', 'Forex Education'],
  'Risk Management': [],
  'Trading Costs': [],
  'Platform Literacy': [],
  'Trader Protection': ['Consumer Protection', 'Scam Prevention'],
};

const categoryEntries = EDUCATION_CATEGORIES.flatMap(category =>
  [category, ...legacyAliases[category]].map(label => [label.toLowerCase(), category] as const)
);

/** Unrecognised legacy data is never arbitrarily assigned to another topic. */
export function normalizeEducationCategory(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return categoryEntries.find(([label]) => label === value.trim().toLowerCase())?.[1] ?? value;
}

export function educationCategoryLabel(value: string): string {
  return normalizeEducationCategory(value) as string;
}

/** SQLite/D1-compatible expression derived ONLY from the static taxonomy.
 * User-supplied filter values must still be bound as query parameters. */
const sqlLiteral = (value: string) => "'" + value.replace(/'/g, "''") + "'";
export const EDUCATION_CATEGORY_SQL = '(CASE LOWER(TRIM(category)) ' +
  categoryEntries.map(([label, category]) => `WHEN ${sqlLiteral(label)} THEN ${sqlLiteral(category)}`).join(' ') +
  ' ELSE category END)';
