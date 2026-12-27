import { canonicalUrl } from '../../shared/seo/urls';
import { useLocation } from 'react-router-dom';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiGet } from '../lib/api';
import {
  getBrowserLanguage,
  getBrowserTimezone,
  getInitialBrowserJurisdictionHint,
} from '../lib/geoHint';
import { trackEvent } from '../lib/analytics';

export interface JurisdictionSummary {
  id: number;
  slug: string;
  name: string;
  iso2: string;
  flag_emoji: string;
  continent: string;
  local_currency: string;
  research_status: string;
  verified_broker_count: number;
}

export interface AdminUserSession {
  id: number | null;
  email: string;
  displayName: string;
  role: 'super_admin' | 'researcher' | 'editor' | 'compliance' | 'commercial';
}

interface YmgContextValue {
  jurisdictions: JurisdictionSummary[];
  jurisdictionsLoading: boolean;
  apiUnavailable: boolean;
  apiError: string | null;
  retryDataLoad: () => void;
  selectedCountry: string;
  setSelectedCountry: (iso2: string) => void;
  selectedJurisdictionObj: JurisdictionSummary | null;
  compareSlugs: string[];
  toggleCompareSlug: (slug: string) => void;
  setCompareSlugs: React.Dispatch<React.SetStateAction<string[]>>;
  clearCompare: () => void;
  adminToken: string | null;
  adminUser: AdminUserSession | null;
  setAdminSession: (token: string | null, user: AdminUserSession | null) => void;
}

const MANUAL_JURISDICTION_KEY = 'ymg_manual_jurisdiction';

function getStoredManualJurisdiction(): string | null {
  try {
    const stored = sessionStorage.getItem(MANUAL_JURISDICTION_KEY);
    return stored && /^[A-Z]{2}$/.test(stored) ? stored : null;
  } catch {
    return null;
  }
}

const YmgContext = createContext<YmgContextValue | null>(null);

export function YmgProvider({ children }: { children: React.ReactNode }) {
  const [jurisdictions, setJurisdictions] = useState<JurisdictionSummary[]>([]);
  const [jurisdictionsLoading, setJurisdictionsLoading] = useState<boolean>(true);
  const [apiUnavailable, setApiUnavailable] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  const storedManual = getStoredManualJurisdiction();
  const manualOverrideRef = useRef<boolean>(Boolean(storedManual));
  const [selectedCountry, setSelectedCountryState] = useState<string>(
    () => storedManual || getInitialBrowserJurisdictionHint()
  );
  const [compareSlugs, setCompareSlugs] = useState<string[]>(['ig', 'interactive-brokers', 'pepperstone']);
  // Strictly held in React memory (never persisted in localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUserSession | null>(null);

  const setSelectedCountry = useCallback((iso2: string) => {
    const normalized = iso2.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(normalized)) return;
    manualOverrideRef.current = true;
    try {
      sessionStorage.setItem(MANUAL_JURISDICTION_KEY, normalized);
    } catch {
      // Ignore storage errors in restricted browsing modes
    }
    setSelectedCountryState((previous) => {
      if (previous !== normalized) {
        trackEvent('jurisdiction_selected', {
          selected_jurisdiction: normalized,
          previous_jurisdiction: previous || 'UNSET',
          selection_source: 'manual_selector',
        });
      }
      return normalized;
    });
  }, []);

  const retryDataLoad = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setJurisdictionsLoading(true);
    apiGet<{ jurisdictions?: JurisdictionSummary[] }>('/api/public/jurisdictions')
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.jurisdictions) ? res.jurisdictions : null;
        if (!list) {
          setJurisdictions([]);
          setApiUnavailable(true);
          setApiError('Unable to load the jurisdictions directory from the data service.');
          return;
        }
        setJurisdictions(list);
        setApiUnavailable(false);
        setApiError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setJurisdictions([]);
        setApiUnavailable(true);
        setApiError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to reach the research database service.'
        );
      })
      .finally(() => {
        if (!cancelled) setJurisdictionsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  useEffect(() => {
    if (manualOverrideRef.current) return;

    let cancelled = false;
    const params = new URLSearchParams();
    const tz = getBrowserTimezone();
    const lang = getBrowserLanguage();
    if (tz) params.set('tz', tz);
    if (lang) params.set('lang', lang);

    const queryString = params.toString();
    apiGet<{ iso2?: string }>(
      `/api/public/detect-jurisdiction${queryString ? `?${queryString}` : ''}`
    )
      .then((res) => {
        if (cancelled || manualOverrideRef.current) return;
        if (res?.iso2 && /^[A-Z]{2}$/.test(res.iso2)) {
          setSelectedCountryState(res.iso2);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  const safeJurisdictions = Array.isArray(jurisdictions) ? jurisdictions : [];
  const selectedJurisdictionObj =
    safeJurisdictions.find((j) => j.iso2 === selectedCountry) || null;

  const toggleCompareSlug = (slug: string) => {
    setCompareSlugs((prev) => {
      if (prev.includes(slug)) {
        return prev.filter((s) => s !== slug);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), slug];
      }
      return [...prev, slug];
    });
  };

  const clearCompare = () => setCompareSlugs([]);

  const setAdminSession = (token: string | null, user: AdminUserSession | null) => {
    setAdminToken(token);
    setAdminUser(user);
  };

  return (
    <YmgContext.Provider
      value={{
        jurisdictions: safeJurisdictions,
        jurisdictionsLoading,
        apiUnavailable,
        apiError,
        retryDataLoad,
        selectedCountry,
        setSelectedCountry,
        selectedJurisdictionObj,
        compareSlugs,
        toggleCompareSlug,
        setCompareSlugs,
        clearCompare,
        adminToken,
        adminUser,
        setAdminSession,
      }}
    >
      {children}
    </YmgContext.Provider>
  );
}

export function useYmg() {
  const ctx = useContext(YmgContext);
  if (!ctx) throw new Error('useYmg must be used inside YmgProvider');
  return ctx;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let tag = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

export function usePageMeta(title: string, description: string) {
  const { pathname } = useLocation();
  useEffect(() => {
    const fullTitle = `${title} — Your Market Gateway`;
    document.title = fullTitle;
    upsertMeta('name', 'description', description);
    upsertMeta('property', 'og:title', fullTitle);
    upsertMeta('property', 'og:description', description);
    upsertMeta('name', 'twitter:title', fullTitle);
    upsertMeta('name', 'twitter:description', description);

    if (typeof window !== 'undefined' && window.location) {
      const canonicalHref = canonicalUrl(pathname);
      upsertMeta('property', 'og:url', canonicalHref);
      let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.appendChild(canonical);
      }
      canonical.href = canonicalHref;
    }
  }, [title, description, pathname]);
}
