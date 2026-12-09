import { useCallback, useState } from 'react';
import { getCurrencyDefinition, getInstrumentBySymbol } from '../../../shared/tools/instruments';

const PREF_CURRENCY_KEY = 'ymg_toolkit_pref_currency';
const PREF_INSTRUMENT_KEY = 'ymg_toolkit_pref_instrument';

/**
 * Privacy-conscious local preference storage strictly for non-sensitive UI defaults
 * (preferred account currency and trading instrument). Never stores balances, risk sizes,
 * or personal financial parameters, and never transmits anything to external servers.
 */
export function useToolkitCurrencyPref(fallback = 'USD'): [string, (code: string) => void] {
  const [currency, setCurrencyState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(PREF_CURRENCY_KEY);
      if (saved && getCurrencyDefinition(saved)) return saved.toUpperCase();
    } catch {
      // Ignore restricted storage modes
    }
    return fallback;
  });

  const setCurrency = useCallback((code: string) => {
    const upper = code.toUpperCase();
    setCurrencyState(upper);
    try {
      localStorage.setItem(PREF_CURRENCY_KEY, upper);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, []);

  return [currency, setCurrency];
}

export function useToolkitInstrumentPref(fallback = 'EUR/USD'): [string, (symbol: string) => void] {
  const [symbol, setSymbolState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(PREF_INSTRUMENT_KEY);
      if (saved && getInstrumentBySymbol(saved).symbol === saved) return saved;
    } catch {
      // Ignore restricted storage modes
    }
    return fallback;
  });

  const setSymbol = useCallback((next: string) => {
    setSymbolState(next);
    try {
      localStorage.setItem(PREF_INSTRUMENT_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  return [symbol, setSymbol];
}
