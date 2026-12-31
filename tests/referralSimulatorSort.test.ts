import test from 'node:test';
import assert from 'node:assert/strict';
import { sortSimulationRows } from '../src/lib/referralSimulatorSort.ts';
import type { SimulationRow } from '../src/lib/referralSimulatorBatch.ts';
import type { SimulationResult } from '../shared/commercial/referralSimulator.ts';

test('SIM-8: sortable result columns group displayed decisions, preserve error rows and never mutate inputs', () => {
  const makeRow = (iso2: string, name: string, cta: SimulationResult['cta'], redirect: SimulationResult['redirect'],
    clientStatus: string, affiliatePromotionStatus: string, reasons: string[] = [], discrepancy = false): SimulationRow => {
    const country = { id: iso2.charCodeAt(0), iso2, name, research_status: 'published' };
    const eligibility = { clientStatus, affiliatePromotionStatus };
    return {
      input: { brokerId: 1, requestedCountry: iso2, visitorCountry: iso2 },
      result: {
        simulated: true, evaluatedAt: '2026-12-31T00:00:00Z', broker: { id: 1, name: 'Fixture', slug: 'fixture' },
        requestedCountry: country, visitorCountry: country, eligibility: { requested: eligibility, visitor: eligibility },
        cta, redirect, discrepancy, reasons, selectedReferralCode: null, globalCommercialEnabled: true, links: [],
      },
    };
  };
  const original = [
    makeRow('GB', 'United Kingdom', 'informational', 'suppressed', 'restricted', 'restricted', ['Restricted']),
    makeRow('NG', 'Nigeria', 'partner', 'allowed', 'verified_available', 'unknown'),
    makeRow('BS', 'The Bahamas', 'legacy_official_website', 'no_managed_link', 'verified_available', 'permitted', ['No link']),
    { input: { brokerId: 1, requestedCountry: 'ZZ', visitorCountry: 'ZZ' }, error: 'Network failure' },
    makeRow('BR', 'Brazil', 'informational', 'allowed', 'informational_only', 'restricted', ['Discrepancy'], true),
    makeRow('AU', 'Australia', 'partner', 'allowed', 'verified_available', 'unknown'),
  ];
  const before = JSON.stringify(original);
  type Sort = Parameters<typeof sortSimulationRows>[1];
  const codes = (key: Sort['key'], direction: Sort['direction']) =>
    sortSimulationRows(original, { key, direction }).map(row => row.input.requestedCountry);
  assert.deepEqual(codes('country', 'ascending'), ['AU', 'BR', 'NG', 'BS', 'GB', 'ZZ']);
  assert.deepEqual(codes('country', 'descending'), ['ZZ', 'GB', 'BS', 'NG', 'BR', 'AU']);
  assert.deepEqual(codes('redirect', 'ascending'), ['AU', 'BR', 'NG', 'BS', 'GB', 'ZZ']);
  assert.deepEqual(codes('redirect', 'descending'), ['GB', 'BS', 'AU', 'BR', 'NG', 'ZZ']);
  assert.deepEqual(codes('cta', 'ascending'), ['BR', 'GB', 'AU', 'NG', 'BS', 'ZZ']);
  assert.deepEqual(codes('cta', 'descending'), ['BS', 'AU', 'NG', 'BR', 'GB', 'ZZ']);
  assert.deepEqual(codes('permission', 'ascending'), ['BR', 'GB', 'BS', 'AU', 'NG', 'ZZ']);
  assert.deepEqual(codes('permission', 'descending'), ['AU', 'NG', 'BS', 'GB', 'BR', 'ZZ']);
  assert.deepEqual(codes('details', 'ascending'), ['ZZ', 'BR', 'BS', 'GB', 'AU', 'NG']);
  assert.deepEqual(codes('details', 'descending'), ['AU', 'NG', 'BS', 'GB', 'BR', 'ZZ']);
  assert.equal(JSON.stringify(original), before);
});
