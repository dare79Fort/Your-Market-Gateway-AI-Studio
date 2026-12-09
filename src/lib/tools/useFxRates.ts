import { useCallback, useEffect, useState } from 'react';
import { BASELINE_USD_RATES, SUPPORTED_CURRENCIES } from '../../../shared/tools/instruments';
import { apiGet } from '../api';

export type ClientFxRateStatus = 'published_recent' | 'cached' | 'stale' | 'offline_fallback';

export interface ClientFxRatesState {
  usdRates: Record<string, number>;
  availableCurrencies: string[];
  unavailableCurrencies: string[];
  sourceLabel: string;
  rateStatus: ClientFxRateStatus;
  isLive: boolean;
  isIllustrativeFallback: boolean;
  isStale: boolean;
  effectiveDate: string;
  asOfDate: string;
  retrievedAt: string;
  cacheAgeSeconds: number;
  loading: boolean;
  refresh: () => void;
}

interface FxApiPayload {
  base?: string;
  rates?: Record<string, number>;
  availableCurrencies?: string[];
  unavailableCurrencies?: string[];
  sourceLabel?: string;
  rateStatus?: ClientFxRateStatus;
  isLive?: boolean;
  isIllustrativeFallback?: boolean;
  isStale?: boolean;
  effectiveDate?: string;
  asOfDate?: string;
  retrievedAt?: string;
  cacheAgeSeconds?: number;
}

const ALL_CODES = SUPPORTED_CURRENCIES.map((c) => c.code);

export function useFxRates(): ClientFxRatesState {
  const [usdRates, setUsdRates] = useState<Record<string, number>>(() => ({ ...BASELINE_USD_RATES }));
  const [availableCurrencies, setAvailableCurrencies] = useState<string[]>(ALL_CODES);
  const [unavailableCurrencies, setUnavailableCurrencies] = useState<string[]>([]);
  const [sourceLabel, setSourceLabel] = useState<string>('Illustrative Offline Fallback Rates');
  const [rateStatus, setRateStatus] = useState<ClientFxRateStatus>('offline_fallback');
  const [isLive, setIsLive] = useState<boolean>(false);
  const [isIllustrativeFallback, setIsIllustrativeFallback] = useState<boolean>(true);
  const [isStale, setIsStale] = useState<boolean>(false);
  const [effectiveDate, setEffectiveDate] = useState<string>('Illustrative Baseline');
  const [retrievedAt, setRetrievedAt] = useState<string>(() => new Date().toISOString());
  const [cacheAgeSeconds, setCacheAgeSeconds] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [refreshCount, setRefreshCount] = useState<number>(0);

  const refresh = useCallback(() => {
    setRefreshCount((c) => c + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = refreshCount > 0 ? '?base=USD&refresh=1' : '?base=USD';
    apiGet<FxApiPayload>(`/api/public/tools/fx-rates${qs}`)
      .then((res) => {
        if (cancelled) return;
        if (res?.rates && typeof res.rates === 'object' && Object.keys(res.rates).length > 0) {
          // Preserve ONLY the rates genuinely returned by the server (never silently fabricate unavailable currencies)
          setUsdRates({ ...res.rates, USD: 1 });
          setAvailableCurrencies(
            Array.isArray(res.availableCurrencies) ? res.availableCurrencies : Object.keys(res.rates)
          );
          setUnavailableCurrencies(
            Array.isArray(res.unavailableCurrencies) ? res.unavailableCurrencies : []
          );
          setSourceLabel(res.sourceLabel || 'Published Daily Reference Rates');
          setRateStatus(res.rateStatus || (res.isLive ? 'published_recent' : 'offline_fallback'));
          setIsLive(Boolean(res.isLive));
          setIsIllustrativeFallback(Boolean(res.isIllustrativeFallback));
          setIsStale(Boolean(res.isStale));
          setEffectiveDate(res.effectiveDate || res.asOfDate || 'Reference');
          if (res.retrievedAt) setRetrievedAt(res.retrievedAt);
          if (typeof res.cacheAgeSeconds === 'number') setCacheAgeSeconds(res.cacheAgeSeconds);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setUsdRates({ ...BASELINE_USD_RATES });
        setAvailableCurrencies(ALL_CODES);
        setUnavailableCurrencies([]);
        setSourceLabel('Illustrative Offline Fallback Rates (Feed Unavailable)');
        setRateStatus('offline_fallback');
        setIsLive(false);
        setIsIllustrativeFallback(true);
        setIsStale(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [refreshCount]);

  return {
    usdRates,
    availableCurrencies,
    unavailableCurrencies,
    sourceLabel,
    rateStatus,
    isLive,
    isIllustrativeFallback,
    isStale,
    effectiveDate,
    asOfDate: effectiveDate,
    retrievedAt,
    cacheAgeSeconds,
    loading,
    refresh,
  };
}
