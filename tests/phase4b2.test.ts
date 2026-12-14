import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CORPORATE_INFO } from '../shared/corporate.ts';
import { DEFAULT_AFFILIATE_DISCLOSURE as EXPRESS_DISCLOSURE } from '../server/services/commercialEngine.ts';
import { DEFAULT_AFFILIATE_DISCLOSURE as WORKER_DISCLOSURE } from '../worker/commercialEngine.ts';
import { buildApplicationPackage } from '../shared/partnerships/engine.ts';

test('4B2-1. Central CORPORATE_INFO accurately separates public correspondence address from statutory registered office', () => {
  assert.equal(CORPORATE_INFO.platformName, 'Your Market Gateway');
  assert.equal(CORPORATE_INFO.websiteUrl, 'https://yourmarketgateway.com');
  assert.equal(CORPORATE_INFO.legalOperator, 'Topquest Limited');
  assert.equal(CORPORATE_INFO.companyRegistrationNumber, '08989806');
  assert.equal(CORPORATE_INFO.registrationJurisdiction, 'England and Wales');
  assert.equal(
    CORPORATE_INFO.companiesHouseUrl,
    'https://find-and-update.company-information.service.gov.uk/company/08989806'
  );
  assert.equal(
    CORPORATE_INFO.correspondenceAddress.singleLine,
    'Unit 176995, PO Box 7169, Poole, BH15 9EL, United Kingdom'
  );
  assert.equal(
    CORPORATE_INFO.registeredOfficeAddress.singleLine,
    '7 Garrick Drive, London, SE28 0EG, United Kingdom'
  );
  assert.notEqual(
    CORPORATE_INFO.correspondenceAddress.singleLine,
    CORPORATE_INFO.registeredOfficeAddress.singleLine,
    'Public correspondence PO Box must remain distinct from statutory registered office'
  );
});

test('4B2-2. index.html preserves impact-site-verification and contains valid Organization JSON-LD', () => {
  const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.ok(
    html.includes("<meta name='impact-site-verification' value='af666a5d-1975-4023-adc6-7798d0d761ee'>"),
    'impact.com verification meta tag must remain intact'
  );

  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ldMatch, 'JSON-LD script block must exist in index.html');
  const jsonLd = JSON.parse(ldMatch[1]);
  assert.equal(jsonLd['@type'], 'WebSite');
  assert.equal(jsonLd.url, 'https://yourmarketgateway.com');
  assert.equal(jsonLd.publisher['@type'], 'Organization');
  assert.equal(jsonLd.publisher.name, 'Topquest Limited');
  assert.equal(jsonLd.publisher.identifier.value, '08989806');
  assert.ok(
    jsonLd.publisher.sameAs.includes(
      'https://find-and-update.company-information.service.gov.uk/company/08989806'
    )
  );
  assert.equal(jsonLd.publisher.address.streetAddress, 'Unit 176995, PO Box 7169');
  assert.equal(jsonLd.publisher.address.addressLocality, 'Poole');
  assert.equal(jsonLd.publisher.address.postalCode, 'BH15 9EL');
  assert.equal(jsonLd.publisher.address.addressCountry, 'GB');
});

test('4B2-3. Zero obsolete pre-launch corporate placeholders remain and affiliate disclosures maintain Express/Worker parity', () => {
  const corporateTrustSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/CorporateTrustPages.tsx'),
    'utf8'
  );
  const layoutSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/Layout.tsx'),
    'utf8'
  );

  for (const obsolete of [
    'Intended Domain',
    'Pending verified entry prior to public launch',
    'Pre-Launch Legal Draft Notice',
    'must be inserted prior to public launch',
    'intentionally left as pending verification fields',
  ]) {
    assert.ok(!corporateTrustSrc.includes(obsolete), `CorporateTrustPages.tsx must not contain "${obsolete}"`);
    assert.ok(!layoutSrc.includes(obsolete), `Layout.tsx must not contain "${obsolete}"`);
  }

  assert.equal(EXPRESS_DISCLOSURE, WORKER_DISCLOSURE);
  assert.ok(EXPRESS_DISCLOSURE.includes('Topquest Limited'));
  assert.ok(EXPRESS_DISCLOSURE.includes('08989806'));
});

test('4B2-4. Corporate affiliate application packages surface 08989806 & correspondence defaults without overwriting owner values or mislabelling registered office', () => {
  const baseIntel: any = {
    broker_id: 1,
    has_affiliate_programme: 'confirmed_available',
    programme_name: 'Sample Partner Programme',
    programme_type: 'direct_portal',
    corporate_eligibility_status: 'confirmed_accepted',
    individual_eligibility_status: 'confirmed_accepted',
    uk_corporate_eligibility: 'confirmed_accepted',
    uk_individual_eligibility: 'confirmed_accepted',
    affiliate_registration_url: 'https://partners.example.com/register',
  };

  // (a) Blank corporate profile gets central 08989806 & correspondence defaults, never mislabelled as Registered Office
  const blankCorpProfile: any = {
    id: 1,
    slug: 'topquest-limited-corporate',
    profile_type: 'corporate',
    is_preferred: 1,
    legal_entity_name: 'Topquest Limited',
    company_registration_number: '',
    country_of_incorporation_or_residence: 'United Kingdom',
    registered_address: '',
    correspondence_address: '',
    courier_address: '',
    default_address_type: 'registered',
    authorised_representative: '',
    business_email: '',
    business_phone: '',
    primary_website: 'https://yourmarketgateway.com',
    business_activities: '',
  };

  const pkgBlank = buildApplicationPackage({
    brokerName: 'Example Broker',
    brokerSlug: 'example-broker',
    intel: baseIntel,
    network: null,
    existingRelationships: [],
    profiles: [blankCorpProfile],
    channels: [],
    selectedProfileType: 'corporate',
  });

  const regNoField = pkgBlank.suggestedFormFields.find((f) => f.fieldName === 'company_registration_number');
  assert.equal(regNoField?.suggestedValue, '08989806');
  assert.equal(regNoField?.needsOwnerInput, false);
  assert.equal(
    pkgBlank.savedAddresses.correspondence,
    'Unit 176995, PO Box 7169, Poole, BH15 9EL, United Kingdom'
  );
  assert.equal(pkgBlank.savedAddresses.registered, '');

  const addrField = pkgBlank.suggestedFormFields.find((f) => f.fieldName === 'business_address');
  assert.notEqual(
    addrField?.label,
    'Registered Office Address',
    'Correspondence PO Box fallback must never be labelled as Registered Office Address'
  );

  // (b) Existing owner-entered values are strictly preserved
  const ownerCorpProfile: any = {
    ...blankCorpProfile,
    company_registration_number: 'OWNER-CUSTOM-123',
    registered_address: '7 Garrick Drive, London, SE28 0EG, United Kingdom',
    correspondence_address: 'Owner Custom Correspondence Suite 1',
    courier_address: 'Owner Courier Desk, London',
  };
  const pkgOwner = buildApplicationPackage({
    brokerName: 'Example Broker',
    brokerSlug: 'example-broker',
    intel: baseIntel,
    network: null,
    existingRelationships: [],
    profiles: [ownerCorpProfile],
    channels: [],
    selectedProfileType: 'corporate',
  });
  const ownerRegNo = pkgOwner.suggestedFormFields.find((f) => f.fieldName === 'company_registration_number');
  assert.equal(ownerRegNo?.suggestedValue, 'OWNER-CUSTOM-123');
  assert.equal(pkgOwner.savedAddresses.registered, '7 Garrick Drive, London, SE28 0EG, United Kingdom');
  assert.equal(pkgOwner.savedAddresses.correspondence, 'Owner Custom Correspondence Suite 1');
  assert.equal(pkgOwner.savedAddresses.courier, 'Owner Courier Desk, London');
});
