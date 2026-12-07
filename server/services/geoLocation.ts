import crypto from 'node:crypto';
import type { Request } from 'express';
import type Database from 'better-sqlite3';

export type GeoDetectionSource =
  | 'edge_header'
  | 'ip_geolocation'
  | 'timezone'
  | 'locale'
  | 'default';

export type GeoMatchType = 'exact' | 'regional' | 'default';

export interface DetectedJurisdictionResult {
  iso2: string;
  detectedCountry: string | null;
  matchType: GeoMatchType;
  source: GeoDetectionSource;
  jurisdiction: {
    id: number;
    slug: string;
    name: string;
    iso2: string;
    flag_emoji: string;
  } | null;
}

const IGNORED_COUNTRY_CODES = new Set(['ZZ', 'XX', 'T1', 'A1', 'A2', 'O1']);

// Maps countries without a dedicated YMG jurisdiction profile to their closest regulatory/regional peer
export const REGIONAL_FALLBACK_MAP: Record<string, string> = {
  // UK Crown Dependencies -> United Kingdom
  JE: 'GB',
  GG: 'GB',
  IM: 'GB',

  // DACH -> Germany (BaFin / EU MiFID II)
  AT: 'DE',
  LI: 'DE',

  // EU / EEA Member States -> Cyprus (CySEC / EU MiFID II passporting hub)
  BE: 'CY',
  HR: 'CY',
  CZ: 'CY',
  DK: 'CY',
  FI: 'CY',
  FR: 'CY',
  GR: 'CY',
  HU: 'CY',
  IS: 'CY',
  IT: 'CY',
  LV: 'CY',
  LT: 'CY',
  LU: 'CY',
  NL: 'CY',
  NO: 'CY',
  PT: 'CY',
  RO: 'CY',
  SK: 'CY',
  SI: 'CY',
  ES: 'CY',
  SE: 'CY',
  AD: 'CY',
  MC: 'CY',
  SM: 'CY',

  // Other Europe
  UA: 'PL',
  MD: 'BG',
  RS: 'BG',
  BA: 'BG',
  ME: 'BG',
  MK: 'BG',
  AL: 'BG',
  TR: 'CY',
  GE: 'CY',
  AM: 'CY',
  AZ: 'AE',

  // Middle East & North Africa -> UAE
  SA: 'AE',
  QA: 'AE',
  BH: 'AE',
  OM: 'AE',
  EG: 'AE',
  IQ: 'JO',
  PS: 'JO',
  YE: 'AE',
  MA: 'AE',
  TN: 'AE',
  DZ: 'AE',
  IL: 'CY',

  // Sub-Saharan Africa
  GH: 'NG',
  SN: 'NG',
  CI: 'NG',
  CM: 'NG',
  BJ: 'NG',
  TG: 'NG',
  SL: 'NG',
  LR: 'NG',
  GM: 'NG',
  UG: 'KE',
  TZ: 'KE',
  RW: 'KE',
  ET: 'KE',
  BI: 'KE',
  BW: 'ZA',
  NA: 'ZA',
  ZW: 'ZA',
  ZM: 'ZA',
  MZ: 'ZA',
  LS: 'ZA',
  SZ: 'ZA',
  MW: 'ZA',
  AO: 'ZA',
  MG: 'MU',
  RE: 'MU',

  // Asia-Pacific
  HK: 'SG',
  TW: 'SG',
  KR: 'SG',
  ID: 'SG',
  PH: 'SG',
  TH: 'SG',
  VN: 'SG',
  BN: 'MY',
  KH: 'SG',
  LA: 'SG',
  MM: 'SG',
  CN: 'SG',
  MO: 'SG',
  PK: 'IN',
  BD: 'IN',
  LK: 'IN',
  NP: 'IN',
  MV: 'IN',
  FJ: 'AU',
  PG: 'AU',
  WS: 'NZ',
  TO: 'NZ',
  SB: 'AU',
  NC: 'AU',

  // South & Central America
  AR: 'BR',
  CL: 'BR',
  CO: 'BR',
  PE: 'BR',
  UY: 'BR',
  PY: 'BR',
  BO: 'BR',
  EC: 'BR',
  VE: 'BR',
  GY: 'BR',
  SR: 'BR',
  CR: 'MX',
  PA: 'MX',
  GT: 'MX',
  HN: 'MX',
  NI: 'MX',
  DO: 'MX',
  PR: 'US',

  // Caribbean
  JM: 'BS',
  TT: 'BS',
  BB: 'BS',
  AG: 'LC',
  GD: 'VC',
  DM: 'LC',
  KN: 'LC',
  BM: 'KY',
  TC: 'KY',
  AI: 'VG',
  AW: 'BS',
  CW: 'BS',
  HT: 'BS',
};

// Comprehensive IANA timezone -> ISO2 mapping for privacy-friendly fallback
export const TIMEZONE_TO_ISO2: Record<string, string> = {
  // United Kingdom & Crown Dependencies
  'Europe/London': 'GB',
  'Europe/Belfast': 'GB',
  'Europe/Jersey': 'JE',
  'Europe/Guernsey': 'GG',
  'Europe/Isle_of_Man': 'IM',

  // United States
  'America/New_York': 'US',
  'America/Chicago': 'US',
  'America/Denver': 'US',
  'America/Los_Angeles': 'US',
  'America/Phoenix': 'US',
  'America/Anchorage': 'US',
  'America/Detroit': 'US',
  'America/Indiana/Indianapolis': 'US',
  'America/Kentucky/Louisville': 'US',
  'America/Boise': 'US',
  'America/Juneau': 'US',
  'Pacific/Honolulu': 'US',
  'US/Eastern': 'US',
  'US/Central': 'US',
  'US/Mountain': 'US',
  'US/Pacific': 'US',
  'US/Hawaii': 'US',
  'US/Alaska': 'US',

  // Canada
  'America/Toronto': 'CA',
  'America/Vancouver': 'CA',
  'America/Edmonton': 'CA',
  'America/Winnipeg': 'CA',
  'America/Halifax': 'CA',
  'America/St_Johns': 'CA',
  'America/Regina': 'CA',
  'America/Montreal': 'CA',

  // Australia & New Zealand & Vanuatu
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU',
  'Australia/Adelaide': 'AU',
  'Australia/Hobart': 'AU',
  'Australia/Darwin': 'AU',
  'Australia/Canberra': 'AU',
  'Pacific/Auckland': 'NZ',
  'Pacific/Chatham': 'NZ',
  'Pacific/Efate': 'VU',

  // Europe (published + EEA peers)
  'Asia/Nicosia': 'CY',
  'Europe/Nicosia': 'CY',
  'Europe/Berlin': 'DE',
  'Europe/Busingen': 'DE',
  'Europe/Dublin': 'IE',
  'Europe/Zurich': 'CH',
  'Europe/Sofia': 'BG',
  'Europe/Tallinn': 'EE',
  'Europe/Gibraltar': 'GI',
  'Europe/Malta': 'MT',
  'Europe/Warsaw': 'PL',
  'Europe/Paris': 'FR',
  'Europe/Madrid': 'ES',
  'Atlantic/Canary': 'ES',
  'Europe/Rome': 'IT',
  'Europe/Amsterdam': 'NL',
  'Europe/Brussels': 'BE',
  'Europe/Vienna': 'AT',
  'Europe/Lisbon': 'PT',
  'Europe/Stockholm': 'SE',
  'Europe/Oslo': 'NO',
  'Europe/Copenhagen': 'DK',
  'Europe/Helsinki': 'FI',
  'Europe/Athens': 'GR',
  'Europe/Prague': 'CZ',
  'Europe/Budapest': 'HU',
  'Europe/Bucharest': 'RO',
  'Europe/Zagreb': 'HR',
  'Europe/Bratislava': 'SK',
  'Europe/Ljubljana': 'SI',
  'Europe/Riga': 'LV',
  'Europe/Vilnius': 'LT',
  'Europe/Luxembourg': 'LU',
  'Atlantic/Reykjavik': 'IS',
  'Europe/Istanbul': 'TR',
  'Europe/Kyiv': 'UA',
  'Europe/Kiev': 'UA',

  // Africa
  'Africa/Johannesburg': 'ZA',
  'Africa/Lagos': 'NG',
  'Africa/Nairobi': 'KE',
  'Indian/Mauritius': 'MU',
  'Indian/Mahe': 'SC',
  'Indian/Comoro': 'KM',
  'Africa/Accra': 'GH',
  'Africa/Cairo': 'EG',
  'Africa/Casablanca': 'MA',
  'Africa/Kampala': 'UG',
  'Africa/Dar_es_Salaam': 'TZ',
  'Africa/Kigali': 'RW',
  'Africa/Addis_Ababa': 'ET',
  'Africa/Harare': 'ZW',
  'Africa/Gaborone': 'BW',
  'Africa/Windhoek': 'NA',
  'Africa/Lusaka': 'ZM',
  'Africa/Dakar': 'SN',
  'Africa/Abidjan': 'CI',
  'Africa/Douala': 'CM',

  // Middle East
  'Asia/Dubai': 'AE',
  'Asia/Amman': 'JO',
  'Asia/Kuwait': 'KW',
  'Asia/Beirut': 'LB',
  'Asia/Riyadh': 'SA',
  'Asia/Qatar': 'QA',
  'Asia/Bahrain': 'BH',
  'Asia/Muscat': 'OM',
  'Asia/Jerusalem': 'IL',
  'Asia/Baghdad': 'IQ',

  // Asia
  'Asia/Singapore': 'SG',
  'Asia/Tokyo': 'JP',
  'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN',
  'Asia/Kuala_Lumpur': 'MY',
  'Asia/Kuching': 'MY',
  'Asia/Hong_Kong': 'HK',
  'Asia/Seoul': 'KR',
  'Asia/Taipei': 'TW',
  'Asia/Manila': 'PH',
  'Asia/Jakarta': 'ID',
  'Asia/Makassar': 'ID',
  'Asia/Bangkok': 'TH',
  'Asia/Ho_Chi_Minh': 'VN',
  'Asia/Saigon': 'VN',
  'Asia/Karachi': 'PK',
  'Asia/Dhaka': 'BD',
  'Asia/Colombo': 'LK',
  'Asia/Kathmandu': 'NP',
  'Asia/Shanghai': 'CN',

  // Latin America & Caribbean
  'America/Sao_Paulo': 'BR',
  'America/Fortaleza': 'BR',
  'America/Recife': 'BR',
  'America/Manaus': 'BR',
  'America/Mexico_City': 'MX',
  'America/Monterrey': 'MX',
  'America/Cancun': 'MX',
  'America/Tijuana': 'MX',
  'America/Belize': 'BZ',
  'America/El_Salvador': 'SV',
  'America/Nassau': 'BS',
  'America/Cayman': 'KY',
  'America/Tortola': 'VG',
  'America/St_Lucia': 'LC',
  'America/St_Vincent': 'VC',
  'America/Argentina/Buenos_Aires': 'AR',
  'America/Buenos_Aires': 'AR',
  'America/Santiago': 'CL',
  'America/Bogota': 'CO',
  'America/Lima': 'PE',
  'America/Montevideo': 'UY',
  'America/Caracas': 'VE',
  'America/Panama': 'PA',
  'America/Costa_Rica': 'CR',
  'America/Jamaica': 'JM',
  'America/Port_of_Spain': 'TT',
  'America/Barbados': 'BB',
};

interface CachedGeoEntry {
  iso2: string | null;
  expiresAt: number;
}

// Privacy-preserving ephemeral in-memory cache keyed by SHA-256 hash of IP (never stores raw IP)
const IP_CACHE_MAX = 500;
const IP_CACHE_TTL_MS = 15 * 60 * 1000;
const ipGeoCache = new Map<string, CachedGeoEntry>();

function normalizeIso2(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || IGNORED_COUNTRY_CODES.has(code)) {
    return null;
  }
  return code;
}

export function extractCountryFromHeaders(headers: Request['headers']): string | null {
  const candidateHeaderNames = [
    'x-appengine-country',
    'cf-ipcountry',
    'x-vercel-ip-country',
    'cloudfront-viewer-country',
    'fastly-client-country',
    'x-client-country',
    'x-geo-country',
    'x-country-code',
  ];

  for (const name of candidateHeaderNames) {
    const raw = headers[name];
    const val = Array.isArray(raw) ? raw[0] : raw;
    const code = normalizeIso2(val);
    if (code) return code;
  }
  return null;
}

function stripIpv6MappedPrefix(ip: string): string {
  const trimmed = ip.trim().replace(/^\[|\]$/g, '');
  if (trimmed.toLowerCase().startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  return trimmed;
}

function isValidIpSyntax(ip: string): boolean {
  // Strict IPv4
  if (/^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(ip)) {
    return true;
  }
  // Strict IPv6 (basic hex + colon check)
  if (/^[0-9a-fA-F:]{2,45}$/.test(ip) && ip.includes(':')) {
    return true;
  }
  return false;
}

export function isPrivateOrLoopbackIp(ip: string): boolean {
  const clean = stripIpv6MappedPrefix(ip).toLowerCase();
  if (!clean) return true;
  if (clean === '::1' || clean === '::' || clean === 'localhost') return true;
  if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80:')) return true;

  const parts = clean.split('.');
  if (parts.length === 4 && parts.every((p) => /^\d+$/.test(p))) {
    const [a, b] = parts.map(Number);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  }
  return false;
}

export function extractPublicClientIp(req: Request): string | null {
  const candidates: string[] = [];
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string') {
    candidates.push(...xff.split(',').map((s) => s.trim()));
  } else if (Array.isArray(xff)) {
    for (const entry of xff) {
      candidates.push(...entry.split(',').map((s) => s.trim()));
    }
  }

  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string') candidates.push(realIp.trim());

  if (req.socket?.remoteAddress) {
    candidates.push(req.socket.remoteAddress);
  }

  for (const raw of candidates) {
    const cleaned = stripIpv6MappedPrefix(raw);
    if (isValidIpSyntax(cleaned) && !isPrivateOrLoopbackIp(cleaned)) {
      return cleaned;
    }
  }
  return null;
}

export async function lookupCountryByIp(ip: string): Promise<string | null> {
  if (!isValidIpSyntax(ip) || isPrivateOrLoopbackIp(ip)) return null;

  const cacheKey = crypto.createHash('sha256').update(ip).digest('hex');
  const now = Date.now();
  const cached = ipGeoCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.iso2;
  }

  let detected: string | null = null;
  try {
    const resp = await fetch(`https://api.country.is/${encodeURIComponent(ip)}`, {
      signal: AbortSignal.timeout(2000),
      headers: { Accept: 'application/json' },
    });
    if (resp.ok) {
      const data = (await resp.json()) as { country?: string };
      detected = normalizeIso2(data?.country);
    }
  } catch {
    // Fallback provider if primary is unreachable
    try {
      const resp2 = await fetch(
        `https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country_code`,
        {
          signal: AbortSignal.timeout(2000),
          headers: { Accept: 'application/json' },
        }
      );
      if (resp2.ok) {
        const data2 = (await resp2.json()) as { success?: boolean; country_code?: string };
        if (data2?.success) {
          detected = normalizeIso2(data2.country_code);
        }
      }
    } catch {
      detected = null;
    }
  }

  if (ipGeoCache.size >= IP_CACHE_MAX) {
    const oldestKey = ipGeoCache.keys().next().value;
    if (oldestKey) ipGeoCache.delete(oldestKey);
  }
  ipGeoCache.set(cacheKey, { iso2: detected, expiresAt: now + IP_CACHE_TTL_MS });
  return detected;
}

export function extractCountryFromTimezone(tz: string | null | undefined): string | null {
  if (!tz || typeof tz !== 'string') return null;
  const clean = tz.trim();
  if (!clean || clean.length > 80 || !/^[A-Za-z0-9_/+.-]+$/.test(clean)) return null;
  return normalizeIso2(TIMEZONE_TO_ISO2[clean]);
}

export function extractCountryFromLanguage(langHeader: string | null | undefined): string | null {
  if (!langHeader || typeof langHeader !== 'string') return null;
  // Parse tags like "en-AU,en-GB;q=0.9,en;q=0.8" -> extract first valid 2-letter region subtag
  const parts = langHeader.split(',');
  for (const part of parts) {
    const tag = part.split(';')[0]?.trim();
    if (!tag) continue;
    const subtags = tag.split(/[-_]/);
    for (let i = 1; i < subtags.length; i++) {
      const maybeRegion = normalizeIso2(subtags[i]);
      if (maybeRegion) return maybeRegion;
    }
  }
  return null;
}

export function resolveJurisdictionForCountry(
  db: Database.Database,
  detectedIso2: string | null,
  source: GeoDetectionSource
): DetectedJurisdictionResult {
  const findPublished = (iso2: string) =>
    db
      .prepare(
        "SELECT id, slug, name, iso2, flag_emoji FROM jurisdictions WHERE UPPER(iso2) = UPPER(?) AND publication_status = 'published'"
      )
      .get(iso2) as
      | { id: number; slug: string; name: string; iso2: string; flag_emoji: string }
      | undefined;

  if (detectedIso2) {
    const exact = findPublished(detectedIso2);
    if (exact) {
      return {
        iso2: exact.iso2,
        detectedCountry: detectedIso2,
        matchType: 'exact',
        source,
        jurisdiction: exact,
      };
    }

    const mappedIso2 = REGIONAL_FALLBACK_MAP[detectedIso2];
    if (mappedIso2) {
      const regional = findPublished(mappedIso2);
      if (regional) {
        return {
          iso2: regional.iso2,
          detectedCountry: detectedIso2,
          matchType: 'regional',
          source,
          jurisdiction: regional,
        };
      }
    }
  }

  const fallback = findPublished('GB') || null;
  return {
    iso2: fallback?.iso2 || 'GB',
    detectedCountry: detectedIso2,
    matchType: 'default',
    source: detectedIso2 ? source : 'default',
    jurisdiction: fallback,
  };
}

export async function detectVisitorJurisdiction(
  db: Database.Database,
  req: Request
): Promise<DetectedJurisdictionResult> {
  // 1. Edge / CDN / Cloud Load Balancer geolocation headers (instant, zero external latency)
  const headerIso2 = extractCountryFromHeaders(req.headers);
  if (headerIso2) {
    return resolveJurisdictionForCountry(db, headerIso2, 'edge_header');
  }

  // 2. Public client IP geolocation lookup (when behind a proxy forwarding real client IP)
  const clientIp = extractPublicClientIp(req);
  if (clientIp) {
    const ipIso2 = await lookupCountryByIp(clientIp);
    if (ipIso2) {
      return resolveJurisdictionForCountry(db, ipIso2, 'ip_geolocation');
    }
  }

  // 3. Client IANA timezone hint (passed as ?tz=Europe/London)
  const tzParam = typeof req.query.tz === 'string' ? req.query.tz : null;
  const tzIso2 = extractCountryFromTimezone(tzParam);
  if (tzIso2) {
    return resolveJurisdictionForCountry(db, tzIso2, 'timezone');
  }

  // 4. Browser language region subtag (?lang=en-AU or Accept-Language header)
  const langParam = typeof req.query.lang === 'string' ? req.query.lang : null;
  const acceptLang = typeof req.headers['accept-language'] === 'string' ? req.headers['accept-language'] : null;
  const langIso2 = extractCountryFromLanguage(langParam) || extractCountryFromLanguage(acceptLang);
  if (langIso2) {
    return resolveJurisdictionForCountry(db, langIso2, 'locale');
  }

  // 5. Fallback default
  return resolveJurisdictionForCountry(db, null, 'default');
}
