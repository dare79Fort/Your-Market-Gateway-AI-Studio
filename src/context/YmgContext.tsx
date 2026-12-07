import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiGet } from '../lib/api';
import {
  getBrowserLanguage,
  getBrowserTimezone,
  getInitialBrowserJurisdictionHint,
} from '../lib/geoHint';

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
    setSelectedCountryState(normalized);
  }, []);

  useEffect(() => {
    apiGet<{ jurisdictions: JurisdictionSummary[] }>('/api/public/jurisdictions')
      .then((res) => setJurisdictions(res.jurisdictions))
      .catch(() => {});
  }, []);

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
        if (res.iso2 && /^[A-Z]{2}$/.test(res.iso2)) {
          setSelectedCountryState(res.iso2);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const selectedJurisdictionObj =
    jurisdictions.find((j) => j.iso2 === selectedCountry) || null;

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
        jurisdictions,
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

export function usePageMeta(title: string, description: string) {
  useEffect(() => {
    document.title = `${title} — Your Market Gateway`;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', description);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', `${title} — Your Market Gateway`);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', description);
  }, [title, description]);
}
