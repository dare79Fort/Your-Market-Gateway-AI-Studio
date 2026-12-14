/**
 * Single centralised source of truth for Your Market Gateway / Topquest Limited
 * public corporate identification and address details.
 *
 * Verified against UK Companies House:
 * https://find-and-update.company-information.service.gov.uk/company/08989806
 *
 * Strict address separation:
 * - correspondenceAddress: Owner-authorised public postal correspondence address.
 *   Never describe this PO Box address as the statutory registered office.
 * - registeredOfficeAddress: Official statutory registered office recorded on
 *   UK Companies House, disclosed where legally required (e.g. Corporate & Legal
 *   Information page under the Companies (Trading Disclosures) Regulations 2008).
 */

export const CORPORATE_INFO = {
  platformName: 'Your Market Gateway',
  platformShortName: 'YMG',
  platformDisplayName: 'Your Market Gateway (YMG)',
  websiteDomain: 'yourmarketgateway.com',
  websiteUrl: 'https://yourmarketgateway.com',
  legalOperator: 'Topquest Limited',
  companyType: 'Private limited company',
  companyRegistrationNumber: '08989806',
  incorporatedOn: '10 April 2014',
  registrationJurisdiction: 'England and Wales',
  incorporationDisplay: 'United Kingdom (England and Wales)',
  country: 'United Kingdom',
  countryIso2: 'GB',
  companiesHouseUrl:
    'https://find-and-update.company-information.service.gov.uk/company/08989806',
  correspondenceAddress: {
    lines: ['Unit 176995', 'PO Box 7169', 'Poole', 'BH15 9EL', 'United Kingdom'] as const,
    streetAddress: 'Unit 176995, PO Box 7169',
    locality: 'Poole',
    postalCode: 'BH15 9EL',
    country: 'United Kingdom',
    countryIso2: 'GB',
    singleLine: 'Unit 176995, PO Box 7169, Poole, BH15 9EL, United Kingdom',
  },
  registeredOfficeAddress: {
    lines: ['7 Garrick Drive', 'London', 'SE28 0EG', 'United Kingdom'] as const,
    streetAddress: '7 Garrick Drive',
    locality: 'London',
    postalCode: 'SE28 0EG',
    country: 'United Kingdom',
    countryIso2: 'GB',
    singleLine: '7 Garrick Drive, London, SE28 0EG, United Kingdom',
  },
  operatorShortCitation: 'Topquest Limited (Company No. 08989806, England and Wales)',
  operatorFullCitation:
    'Topquest Limited, a private limited company registered in England and Wales (Company No. 08989806)',
} as const;
