import { BASELINE_USD_RATES, SUPPORTED_CURRENCIES } from '../../shared/tools/instruments.ts';

export type FxRateStatus = 'published_recent' | 'cached' | 'stale' | 'offline_fallback';
export type FxRateSource = 'open_er_api' | 'ecb_frankfurter' | 'reference_fallback';

export interface FxRatesResponse {
  base: string;
  rates: Record<string, number>;
  availableCurrencies: string[];
  unavailableCurrencies: string[];
  source: FxRateSource;
  sourceLabel: string;
  rateStatus: FxRateStatus;
  isLive: boolean;
  isIllustrativeFallback: boolean;
  isStale: boolean;
  effectiveDate: string;
  /** Backwards-compatible alias for effectiveDate */
  asOfDate: string;
  retrievedAt: string;
  /** Backwards-compatible alias for retrievedAt */
  fetchedAt: string;
  cacheAgeSeconds: number;
  disclaimer: string;
}

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes fresh window
const STALE_THRESHOLD_MS = 6 * 60 * 60 * 1000; // 6 hours considered stale
const FETCH_TIMEOUT_MS = 3500;
const ALL_SUPPORTED_CODES = SUPPORTED_CURRENCIES.map((c) => c.code);
const SUPPORTED_SET = new Set<string>(ALL_SUPPORTED_CODES);

interface CachedSnapshot {
  rates: Record<string, number>;
  source: FxRateSource;
  effectiveDate: string;
  retrievedAtMs: number;
}

let cachedUsdSnapshot: CachedSnapshot | null = null;

function rebasePublishedRates(
  usdRates: Record<string, number>,
  baseCode: string
): {
  base: string;
  rates: Record<string, number>;
  availableCurrencies: string[];
  unavailableCurrencies: string[];
} {
  const effectiveBase = SUPPORTED_SET.has(baseCode) && usdRates[baseCode] ? baseCode : 'USD';
  const basePerUsd = usdRates[effectiveBase] || 1;
  const out: Record<string, number> = {};
  const available: string[] = [];
  const unavailable: string[] = [];

  for (const code of ALL_SUPPORTED_CODES) {
    const ratePerUsd = usdRates[code];
    if (typeof ratePerUsd === 'number' && Number.isFinite(ratePerUsd) && ratePerUsd > 0 && basePerUsd > 0) {
      out[code] = Number((ratePerUsd / basePerUsd).toFixed(6));
      available.push(code);
    } else {
      unavailable.push(code);
    }
  }
  out[effectiveBase] = 1;
  return { base: effectiveBase, rates: out, availableCurrencies: available, unavailableCurrencies: unavailable };
}

async function fetchOpenErApi(now: number): Promise<CachedSnapshot | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      result?: string;
      time_last_update_unix?: number;
      rates?: Record<string, number>;
    };
    if (data?.result !== 'success' || !data.rates || typeof data.rates !== 'object') return null;

    const extracted: Record<string, number> = { USD: 1 };
    for (const code of ALL_SUPPORTED_CODES) {
      const val = data.rates[code];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        extracted[code] = val;
      }
    }
    if (Object.keys(extracted).length < 5) return null;

    const effDate =
      typeof data.time_last_update_unix === 'number' && data.time_last_update_unix > 0
        ? new Date(data.time_last_update_unix * 1000).toISOString().slice(0, 10)
        : new Date(now).toISOString().slice(0, 10);

    return {
      rates: extracted,
      source: 'open_er_api',
      effectiveDate: effDate,
      retrievedAtMs: now,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFrankfurterEcb(now: number): Promise<CachedSnapshot | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch('https://api.frankfurter.app/latest?from=USD', {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      date?: string;
      rates?: Record<string, number>;
    };
    if (!data?.rates || typeof data.rates !== 'object') return null;

    // Strictly retain ONLY currencies genuinely published by ECB — never fabricate unsupported currencies
    const extracted: Record<string, number> = { USD: 1 };
    for (const code of ALL_SUPPORTED_CODES) {
      const val = data.rates[code];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        extracted[code] = val;
      }
    }
    if (Object.keys(extracted).length < 5) return null;

    return {
      rates: extracted,
      source: 'ecb_frankfurter',
      effectiveDate: typeof data.date === 'string' ? data.date : new Date(now).toISOString().slice(0, 10),
      retrievedAtMs: now,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getReferenceFxRates(
  requestedBase = 'USD',
  options?: { disableNetwork?: boolean; forceRefresh?: boolean }
): Promise<FxRatesResponse> {
  const desiredBase = SUPPORTED_SET.has(requestedBase.toUpperCase())
    ? requestedBase.toUpperCase()
    : 'USD';

  const now = Date.now();
  const hasCache = cachedUsdSnapshot !== null;
  const cacheAgeMs = hasCache ? Math.max(0, now - cachedUsdSnapshot!.retrievedAtMs) : Infinity;
  const isCacheFresh = hasCache && cacheAgeMs < CACHE_TTL_MS && !options?.forceRefresh;

  let servedFromFreshFetch = false;

  if (!isCacheFresh && !options?.disableNetwork && process.env.YMG_TOOLS_OFFLINE !== '1') {
    const fetched = (await fetchOpenErApi(now)) || (await fetchFrankfurterEcb(now));
    if (fetched) {
      cachedUsdSnapshot = fetched;
      servedFromFreshFetch = true;
    }
  }

  if (cachedUsdSnapshot) {
    const ageMs = Math.max(0, now - cachedUsdSnapshot.retrievedAtMs);
    const isStale = ageMs >= STALE_THRESHOLD_MS;
    const rateStatus: FxRateStatus = servedFromFreshFetch
      ? 'published_recent'
      : isStale
        ? 'stale'
        : 'cached';

    const rebased = rebasePublishedRates(cachedUsdSnapshot.rates, desiredBase);
    const sourceLabel =
      cachedUsdSnapshot.source === 'open_er_api'
        ? 'ExchangeRate-API Open Access Daily Reference Rates (Global Multi-Currency)'
        : 'European Central Bank (ECB) Daily Reference Rates via Frankfurter';

    return {
      base: rebased.base,
      rates: rebased.rates,
      availableCurrencies: rebased.availableCurrencies,
      unavailableCurrencies: rebased.unavailableCurrencies,
      source: cachedUsdSnapshot.source,
      sourceLabel,
      rateStatus,
      isLive: true,
      isIllustrativeFallback: false,
      isStale,
      effectiveDate: cachedUsdSnapshot.effectiveDate,
      asOfDate: cachedUsdSnapshot.effectiveDate,
      retrievedAt: new Date(cachedUsdSnapshot.retrievedAtMs).toISOString(),
      fetchedAt: new Date(cachedUsdSnapshot.retrievedAtMs).toISOString(),
      cacheAgeSeconds: Math.round(ageMs / 1000),
      disclaimer:
        'Published daily reference exchange rates for educational calculation only — not real-time executable broker quotes. Live spreads, swaps, and conversion charges vary by broker entity.',
    };
  }

  // Offline / unreachable fallback — explicitly flagged as illustrative, never presented as live
  const rebased = rebasePublishedRates(BASELINE_USD_RATES, desiredBase);
  const today = new Date(now).toISOString().slice(0, 10);
  return {
    base: rebased.base,
    rates: rebased.rates,
    availableCurrencies: rebased.availableCurrencies,
    unavailableCurrencies: rebased.unavailableCurrencies,
    source: 'reference_fallback',
    sourceLabel: 'Illustrative Offline Fallback Rates (Live Reference Feed Unavailable)',
    rateStatus: 'offline_fallback',
    isLive: false,
    isIllustrativeFallback: true,
    isStale: true,
    effectiveDate: 'Illustrative Baseline',
    asOfDate: today,
    retrievedAt: new Date(now).toISOString(),
    fetchedAt: new Date(now).toISOString(),
    cacheAgeSeconds: 0,
    disclaimer:
      'Published reference FX feeds are currently unavailable. Values shown use illustrative offline fallback figures only — enter your own exchange rate for accuracy.',
  };
}

export function resetFxRatesCacheForTests(): void {
  cachedUsdSnapshot = null;
}
