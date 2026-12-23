// Phase 4B.4 — Lightweight, UK/International Privacy & Cookie Consent Store
// Essential preferences are always active; optional analytics (GA4) are strictly OFF by default
// until explicit visitor consent is recorded.

export const CONSENT_STORAGE_KEY = 'ymg_cookie_consent_v1';
export const CONSENT_POLICY_VERSION = 1;

export type ConsentDecision = 'unset' | 'accepted' | 'rejected';

export interface ConsentState {
  version: number;
  essential: true;
  analytics: boolean;
  decision: ConsentDecision;
  updatedAt: string | null;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const DEFAULT_CONSENT_STATE: ConsentState = {
  version: CONSENT_POLICY_VERSION,
  essential: true,
  analytics: false,
  decision: 'unset',
  updatedAt: null,
};

type ConsentListener = (state: ConsentState) => void;
type PreferencesModalListener = (open: boolean) => void;

const consentListeners = new Set<ConsentListener>();
const modalListeners = new Set<PreferencesModalListener>();

let customStorageOverride: StorageLike | null = null;
let cachedState: ConsentState | null = null;

function getStorage(): StorageLike | null {
  if (customStorageOverride) return customStorageOverride;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Restricted storage mode
  }
  return null;
}

export function setConsentStorageForTesting(storage: StorageLike | null): void {
  customStorageOverride = storage;
  cachedState = null;
}

export function parseStoredConsent(raw: string | null): ConsentState {
  if (!raw) return { ...DEFAULT_CONSENT_STATE };
  try {
    const parsed = JSON.parse(raw) as Partial<ConsentState>;
    if (
      parsed &&
      parsed.version === CONSENT_POLICY_VERSION &&
      (parsed.decision === 'accepted' || parsed.decision === 'rejected') &&
      typeof parsed.analytics === 'boolean'
    ) {
      return {
        version: CONSENT_POLICY_VERSION,
        essential: true,
        analytics: parsed.decision === 'accepted' ? parsed.analytics : false,
        decision: parsed.decision,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      };
    }
  } catch {
    // Corrupted preference falls back safely to opt-out default
  }
  return { ...DEFAULT_CONSENT_STATE };
}

export function getConsentState(): ConsentState {
  if (cachedState) return { ...cachedState };
  const storage = getStorage();
  if (!storage) {
    cachedState = { ...DEFAULT_CONSENT_STATE };
    return { ...cachedState };
  }
  try {
    cachedState = parseStoredConsent(storage.getItem(CONSENT_STORAGE_KEY));
  } catch {
    cachedState = { ...DEFAULT_CONSENT_STATE };
  }
  return { ...cachedState };
}

export function hasAnalyticsConsent(): boolean {
  const state = getConsentState();
  return state.decision === 'accepted' && state.analytics === true;
}

function notifyConsentListeners(next: ConsentState): void {
  for (const listener of consentListeners) {
    try {
      listener({ ...next });
    } catch {
      // Never allow listener errors to disrupt consent state updates
    }
  }
}

export function setAnalyticsConsent(granted: boolean): ConsentState {
  const next: ConsentState = {
    version: CONSENT_POLICY_VERSION,
    essential: true,
    analytics: Boolean(granted),
    decision: granted ? 'accepted' : 'rejected',
    updatedAt: new Date().toISOString(),
  };
  cachedState = next;
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Continue with in-memory preference if browser blocks localStorage writes
    }
  }
  notifyConsentListeners(next);
  return { ...next };
}

export function resetConsentForTesting(): void {
  cachedState = { ...DEFAULT_CONSENT_STATE };
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(CONSENT_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  notifyConsentListeners(cachedState);
}

export function subscribeConsent(listener: ConsentListener): () => void {
  consentListeners.add(listener);
  return () => {
    consentListeners.delete(listener);
  };
}

export function openConsentPreferencesModal(): void {
  for (const listener of modalListeners) {
    try {
      listener(true);
    } catch {
      // Ignore
    }
  }
}

export function closeConsentPreferencesModal(): void {
  for (const listener of modalListeners) {
    try {
      listener(false);
    } catch {
      // Ignore
    }
  }
}

export function subscribeConsentPreferencesModal(listener: PreferencesModalListener): () => void {
  modalListeners.add(listener);
  return () => {
    modalListeners.delete(listener);
  };
}
