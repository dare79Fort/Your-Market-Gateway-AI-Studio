import type { YmgAsyncDb } from './db.ts';
import { REGIONAL_FALLBACK_MAP, TIMEZONE_TO_ISO2 } from '../shared/geoMaps.ts';

const IGNORED_COUNTRY_CODES = new Set(['ZZ', 'XX', 'T1', 'A1', 'A2', 'O1']);

function normalizeIso2(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || IGNORED_COUNTRY_CODES.has(code)) {
    return null;
  }
  return code;
}

function extractCountryFromTimezone(tz: string | null): string | null {
  if (!tz) return null;
  const clean = tz.trim();
  if (!clean || clean.length > 80 || !/^[A-Za-z0-9_/+.-]+$/.test(clean)) return null;
  return normalizeIso2(TIMEZONE_TO_ISO2[clean]);
}

function extractCountryFromLanguage(langHeader: string | null): string | null {
  if (!langHeader) return null;
  for (const part of langHeader.split(',')) {
    const tag = part.split(';')[0]?.trim();
    if (!tag) continue;
    const subtags = tag.split(/[-_]/);
    for (let i = 1; i < subtags.length; i++) {
      const candidate = normalizeIso2(subtags[i]);
      if (candidate) return candidate;
    }
  }
  return null;
}

export function extractWorkerEdgeCountry(request: Request): string | null {
  const cfCountry = normalizeIso2(
    (request as Request & { cf?: { country?: string } }).cf?.country
  );
  return (
    cfCountry ||
    normalizeIso2(request.headers.get('cf-ipcountry')) ||
    normalizeIso2(request.headers.get('x-appengine-country')) ||
    normalizeIso2(request.headers.get('x-vercel-ip-country')) ||
    normalizeIso2(request.headers.get('cloudfront-viewer-country')) ||
    normalizeIso2(request.headers.get('fastly-client-country')) ||
    normalizeIso2(request.headers.get('x-client-country')) ||
    normalizeIso2(request.headers.get('x-geo-country')) ||
    normalizeIso2(request.headers.get('x-country-code'))
  );
}

export async function detectWorkerVisitorJurisdiction(db: YmgAsyncDb, request: Request) {
  const url = new URL(request.url);
  const headerCountry = extractWorkerEdgeCountry(request);

  let detectedIso2: string | null = null;
  let source: 'edge_header' | 'timezone' | 'locale' | 'default' = 'default';

  if (headerCountry) {
    detectedIso2 = headerCountry;
    source = 'edge_header';
  } else {
    const tzIso2 = extractCountryFromTimezone(url.searchParams.get('tz'));
    if (tzIso2) {
      detectedIso2 = tzIso2;
      source = 'timezone';
    } else {
      const langIso2 =
        extractCountryFromLanguage(url.searchParams.get('lang')) ||
        extractCountryFromLanguage(request.headers.get('accept-language'));
      if (langIso2) {
        detectedIso2 = langIso2;
        source = 'locale';
      }
    }
  }

  const findPublished = (iso2: string) =>
    db.get<{ id: number; slug: string; name: string; iso2: string; flag_emoji: string }>(
      "SELECT id, slug, name, iso2, flag_emoji FROM jurisdictions WHERE UPPER(iso2) = UPPER(?) AND publication_status = 'published'",
      iso2
    );

  if (detectedIso2) {
    const exact = await findPublished(detectedIso2);
    if (exact) {
      return {
        iso2: exact.iso2,
        detectedCountry: detectedIso2,
        matchType: 'exact' as const,
        source,
        jurisdiction: exact,
      };
    }
    const regionalIso2 = REGIONAL_FALLBACK_MAP[detectedIso2];
    if (regionalIso2) {
      const regional = await findPublished(regionalIso2);
      if (regional) {
        return {
          iso2: regional.iso2,
          detectedCountry: detectedIso2,
          matchType: 'regional' as const,
          source,
          jurisdiction: regional,
        };
      }
    }
  }

  const fallback = (await findPublished('GB')) || null;
  return {
    iso2: fallback?.iso2 || 'GB',
    detectedCountry: detectedIso2,
    matchType: 'default' as const,
    source: detectedIso2 ? source : 'default',
    jurisdiction: fallback,
  };
}
