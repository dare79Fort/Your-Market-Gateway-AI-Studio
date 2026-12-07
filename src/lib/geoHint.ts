// Lightweight synchronous browser hint used strictly as an initial render default
// before /api/public/detect-jurisdiction resolves from the server's edge/IP geolocation.

const TZ_TO_JURISDICTION: Record<string, string> = {
  'Europe/London': 'GB',
  'Europe/Belfast': 'GB',
  'Europe/Jersey': 'GB',
  'Europe/Guernsey': 'GB',
  'Europe/Isle_of_Man': 'GB',
  'America/New_York': 'US',
  'America/Chicago': 'US',
  'America/Denver': 'US',
  'America/Los_Angeles': 'US',
  'America/Phoenix': 'US',
  'America/Anchorage': 'US',
  'America/Detroit': 'US',
  'Pacific/Honolulu': 'US',
  'America/Toronto': 'CA',
  'America/Vancouver': 'CA',
  'America/Edmonton': 'CA',
  'America/Winnipeg': 'CA',
  'America/Halifax': 'CA',
  'America/Montreal': 'CA',
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU',
  'Australia/Adelaide': 'AU',
  'Australia/Hobart': 'AU',
  'Australia/Darwin': 'AU',
  'Pacific/Auckland': 'NZ',
  'Pacific/Efate': 'VU',
  'Asia/Nicosia': 'CY',
  'Europe/Nicosia': 'CY',
  'Europe/Berlin': 'DE',
  'Europe/Vienna': 'DE',
  'Europe/Dublin': 'IE',
  'Europe/Zurich': 'CH',
  'Europe/Sofia': 'BG',
  'Europe/Tallinn': 'EE',
  'Europe/Gibraltar': 'GI',
  'Europe/Malta': 'MT',
  'Europe/Warsaw': 'PL',
  'Europe/Paris': 'CY',
  'Europe/Madrid': 'CY',
  'Europe/Rome': 'CY',
  'Europe/Amsterdam': 'CY',
  'Europe/Brussels': 'CY',
  'Europe/Lisbon': 'CY',
  'Europe/Stockholm': 'CY',
  'Europe/Oslo': 'CY',
  'Europe/Athens': 'CY',
  'Africa/Johannesburg': 'ZA',
  'Africa/Lagos': 'NG',
  'Africa/Accra': 'NG',
  'Africa/Nairobi': 'KE',
  'Indian/Mauritius': 'MU',
  'Indian/Mahe': 'SC',
  'Indian/Comoro': 'KM',
  'Asia/Dubai': 'AE',
  'Asia/Riyadh': 'AE',
  'Asia/Qatar': 'AE',
  'Asia/Amman': 'JO',
  'Asia/Kuwait': 'KW',
  'Asia/Beirut': 'LB',
  'Asia/Singapore': 'SG',
  'Asia/Hong_Kong': 'SG',
  'Asia/Tokyo': 'JP',
  'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN',
  'Asia/Kuala_Lumpur': 'MY',
  'America/Sao_Paulo': 'BR',
  'America/Mexico_City': 'MX',
  'America/Belize': 'BZ',
  'America/El_Salvador': 'SV',
  'America/Nassau': 'BS',
  'America/Cayman': 'KY',
  'America/Tortola': 'VG',
  'America/St_Lucia': 'LC',
  'America/St_Vincent': 'VC',
};

const SUPPORTED_ISO2 = new Set([
  'GB', 'US', 'AU', 'CY', 'ZA', 'DE', 'IE', 'CH', 'BG', 'EE', 'GI', 'MT', 'PL',
  'CA', 'NZ', 'VU', 'NG', 'KE', 'MU', 'SC', 'KM', 'AE', 'JO', 'KW', 'LB',
  'SG', 'JP', 'IN', 'MY', 'BR', 'MX', 'BZ', 'SV', 'BS', 'KY', 'VG', 'LC', 'VC',
]);

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
}

export function getBrowserLanguage(): string {
  try {
    if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
      return navigator.languages.slice(0, 3).join(',');
    }
    return navigator.language || '';
  } catch {
    return '';
  }
}

export function getInitialBrowserJurisdictionHint(): string {
  const tz = getBrowserTimezone();
  if (tz && TZ_TO_JURISDICTION[tz]) {
    return TZ_TO_JURISDICTION[tz];
  }

  const lang = getBrowserLanguage();
  if (lang) {
    for (const part of lang.split(',')) {
      const subtags = part.trim().split(/[-_]/);
      for (let i = 1; i < subtags.length; i++) {
        const candidate = subtags[i].toUpperCase();
        if (SUPPORTED_ISO2.has(candidate)) {
          return candidate;
        }
      }
    }
  }

  return 'GB';
}
