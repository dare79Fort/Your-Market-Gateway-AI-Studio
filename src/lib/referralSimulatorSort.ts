import type { SimulationResult } from '../../shared/commercial/referralSimulator';
import type { SimulationRow } from './referralSimulatorBatch';

export type SimulationSortKey = 'country' | 'cta' | 'redirect' | 'permission' | 'details';
export type SimulationSort = { key: SimulationSortKey; direction: 'ascending' | 'descending' };

export const simulationStatusLabel = (value: string) => value.replaceAll('_', ' ');
export const simulationCtaLabel = (cta: SimulationResult['cta']) =>
  cta === 'partner' ? 'Visit Broker (Partner Link)' :
  cta === 'legacy_official_website' ? 'Visit Official Website (legacy link)' : 'Official Website (Informational)';

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const compareText = (...pairs: [string, string][]) => {
  for (const [a, b] of pairs) {
    const result = collator.compare(a, b);
    if (result) return result;
  }
  return 0;
};

const compareCountry = (a: SimulationRow, b: SimulationRow) => compareText(
  [a.result?.requestedCountry.name ?? a.input.requestedCountry, b.result?.requestedCountry.name ?? b.input.requestedCountry],
  [a.input.requestedCountry, b.input.requestedCountry],
  [a.input.visitorCountry, b.input.visitorCountry],
);

/** Most actionable first: failed tests, discrepancies, decision reasons, then other results. */
const detailPriority = (row: SimulationRow) => !row.result ? 0
  : row.result.discrepancy ? 1
  : row.result.reasons.length ? 2 : 3;

/** Presentation-only: never mutate the batch, re-evaluate, or conflate failed tests with blocked decisions. */
export function sortSimulationRows(rows: readonly SimulationRow[], sort: SimulationSort): SimulationRow[] {
  const direction = sort.direction === 'ascending' ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (sort.key === 'country') return direction * compareCountry(a, b);
    if (sort.key === 'details') return direction * (detailPriority(a) - detailPriority(b)) || compareCountry(a, b);
    // Unavailable results stay last in decision-status sorts in both directions.
    if (!a.result || !b.result) return Number(!a.result) - Number(!b.result) || compareCountry(a, b);
    let result = 0;
    switch (sort.key) {
      case 'cta':
        result = compareText([simulationCtaLabel(a.result.cta), simulationCtaLabel(b.result.cta)]);
        break;
      case 'redirect':
        result = compareText([simulationStatusLabel(a.result.redirect), simulationStatusLabel(b.result.redirect)]);
        break;
      case 'permission': {
        const aa = a.result.eligibility, bb = b.result.eligibility;
        result = compareText(
          [simulationStatusLabel(aa.requested.clientStatus), simulationStatusLabel(bb.requested.clientStatus)],
          [simulationStatusLabel(aa.requested.affiliatePromotionStatus), simulationStatusLabel(bb.requested.affiliatePromotionStatus)],
          [simulationStatusLabel(aa.visitor.clientStatus), simulationStatusLabel(bb.visitor.clientStatus)],
          [simulationStatusLabel(aa.visitor.affiliatePromotionStatus), simulationStatusLabel(bb.visitor.affiliatePromotionStatus)],
        );
        break;
      }
    }
    return direction * result || compareCountry(a, b);
  });
}
