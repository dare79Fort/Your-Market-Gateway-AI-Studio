// Phase 4B.4 — Central Privacy-Conscious Google Analytics 4 (GA4) Runtime Service
//
// Core Guarantees:
// 1. Zero requests to googletagmanager.com, zero analytics cookies, and zero events before explicit consent.
// 2. Strictly limited to approved production hostnames (yourmarketgateway.com, www.yourmarketgateway.com).
// 3. Strictly excludes Admin Portal (/admin*) and authenticated admin sessions.
// 4. Advertising personalisation, remarketing, and Google Signals disabled in gtag config.
// 5. Strict event/parameter allowlist & PII scrubbing; never delays or blocks navigation or website UI.

import {
  GA4_CONFIG,
  classifyPublicPageCategory,
  detectAffiliateLinkCategory,
  extractSafeDestinationHost,
  isApprovedProductionHostname,
  isExcludedAnalyticsPath,
  sanitizeAnalyticsPageUrl,
  sanitizeEventParams,
  type YmgAnalyticsEventName,
} from '../../shared/analytics/config.ts';
import { hasAnalyticsConsent } from './consent.ts';

export interface AnalyticsRuntimeEnvironment {
  hostname: string;
  pathname: string;
  search: string;
  origin: string;
  title: string;
  isAdminSession: boolean;
}

export interface AnalyticsTransport {
  loadScript(measurementId: string): boolean;
  unloadAndDisable(measurementId: string, hostname: string): void;
  sendConfig(measurementId: string, config: Record<string, unknown>): void;
  sendEvent(eventName: string, params: Record<string, unknown>): void;
}

export interface AnalyticsEligibilityResult {
  allowed: boolean;
  reason:
    | 'allowed'
    | 'no_consent'
    | 'non_production_host'
    | 'excluded_route'
    | 'admin_session_active';
}

const GA4_SCRIPT_ATTR = 'data-ymg-ga4-script';
const EVENT_DEDUP_WINDOW_MS = 1500;
const PAGEVIEW_DEDUP_WINDOW_MS = 1200;

let activeTransport: AnalyticsTransport | null = null;
let customEnvProvider: (() => AnalyticsRuntimeEnvironment) | null = null;
let scriptLoaded = false;
let scriptFailed = false;
let configSent = false;
let consentDefaultSent = false;
let adminSessionActive = false;
let lastPageViewSignature = '';
let lastPageViewAt = 0;
const recentEventSignatures = new Map<string, number>();

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    google_tag_manager?: Record<string, unknown>;
    [key: string]: unknown;
  }
}

export function setAnalyticsAdminSessionState(isAuthenticatedAdmin: boolean): void {
  adminSessionActive = Boolean(isAuthenticatedAdmin);
  if (adminSessionActive) {
    // Immediately cease GA4 collection if an admin session becomes active in this browser tab
    disableAndCleanupAnalytics();
  }
}

export function getRuntimeEnvironment(): AnalyticsRuntimeEnvironment {
  if (customEnvProvider) return customEnvProvider();
  if (typeof window === 'undefined' || !window.location) {
    return {
      hostname: '',
      pathname: '/',
      search: '',
      origin: '',
      title: '',
      isAdminSession: adminSessionActive,
    };
  }
  return {
    hostname: window.location.hostname || '',
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
    origin: window.location.origin || GA4_CONFIG.websiteUrl,
    title: typeof document !== 'undefined' ? document.title || '' : '',
    isAdminSession: adminSessionActive,
  };
}

export function evaluateAnalyticsEligibility(
  env: Pick<AnalyticsRuntimeEnvironment, 'hostname' | 'pathname' | 'isAdminSession'>,
  consentGranted: boolean
): AnalyticsEligibilityResult {
  if (!consentGranted) {
    return { allowed: false, reason: 'no_consent' };
  }
  if (env.isAdminSession) {
    return { allowed: false, reason: 'admin_session_active' };
  }
  if (isExcludedAnalyticsPath(env.pathname)) {
    return { allowed: false, reason: 'excluded_route' };
  }
  if (!isApprovedProductionHostname(env.hostname)) {
    return { allowed: false, reason: 'non_production_host' };
  }
  return { allowed: true, reason: 'allowed' };
}

export function expireAnalyticsCookies(hostname?: string): void {
  if (typeof document === 'undefined') return;
  try {
    const rawCookies = document.cookie ? document.cookie.split(';') : [];
    const gaCookieNames = new Set<string>([
      '_ga',
      '_gid',
      '_gat',
      `_ga_${GA4_CONFIG.measurementId.replace(/^G-/, '')}`,
    ]);

    for (const entry of rawCookies) {
      const name = entry.split('=')[0]?.trim();
      if (name && (/^_ga(_|$)/i.test(name) || /^_gid$/i.test(name) || /^_gat/i.test(name))) {
        gaCookieNames.add(name);
      }
    }

    const host = (hostname || (typeof window !== 'undefined' ? window.location.hostname : '') || '')
      .trim()
      .toLowerCase();
    const domains = new Set<string>(['']);
    if (host && host !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      domains.add(host);
      domains.add(`.${host}`);
      const parts = host.split('.');
      if (parts.length >= 2) {
        const root = parts.slice(-2).join('.');
        domains.add(root);
        domains.add(`.${root}`);
      }
    }

    const expired = 'Thu, 01 Jan 1970 00:00:00 GMT';
    for (const cookieName of gaCookieNames) {
      for (const domain of domains) {
        const domainAttr = domain ? `; domain=${domain}` : '';
        document.cookie = `${cookieName}=; expires=${expired}; max-age=0; path=/${domainAttr}; SameSite=Lax`;
      }
    }
  } catch {
    // Ignore restricted cookie access environments
  }
}

const GRANTED_PRIVACY_CONSENT = {
  analytics_storage: 'granted',
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
} as const;

const DENIED_PRIVACY_CONSENT = {
  analytics_storage: 'denied',
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
} as const;

export const browserGtagTransport: AnalyticsTransport = {
  loadScript(measurementId: string): boolean {
    if (typeof window === 'undefined' || typeof document === 'undefined') return false;
    try {
      window[`ga-disable-${measurementId}`] = false;
      window.dataLayer = window.dataLayer || [];
      if (typeof window.gtag !== 'function') {
        // CRITICAL: Google's gtag.js runtime strictly checks for native JavaScript
        // `Arguments` objects (`[object Arguments]`) in `window.dataLayer`.
        // Using rest parameters (`...args`) pushes a plain Array, which gtag.js silently ignores.
        window.gtag = function gtag() {
          // eslint-disable-next-line prefer-rest-params
          window.dataLayer?.push(arguments);
        } as (...args: unknown[]) => void;
      }

      const gtmAlreadyLoaded = Boolean(
        window.google_tag_manager &&
          typeof window.google_tag_manager === 'object' &&
          measurementId in window.google_tag_manager
      );
      const existing = document.querySelector(`script[${GA4_SCRIPT_ATTR}="true"]`);

      if (!consentDefaultSent) {
        window.gtag('consent', 'default', { ...GRANTED_PRIVACY_CONSENT });
        // Prevent GA4 Google Tag automatic initial page_view so only YMG's sanitised
        // React Router page_view events are dispatched (avoids duplicate initial page_views).
        window.gtag('set', { send_page_view: false });
        consentDefaultSent = true;
      } else {
        // Re-acceptance after withdrawal in the same browser session must explicitly
        // transition analytics_storage back to 'granted' while keeping all ad_* denied.
        window.gtag('consent', 'update', { ...GRANTED_PRIVACY_CONSENT });
      }

      if (!existing && !gtmAlreadyLoaded) {
        window.gtag('js', new Date());
        const script = document.createElement('script');
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
        script.setAttribute(GA4_SCRIPT_ATTR, 'true');
        script.onerror = () => {
          scriptFailed = true;
        };
        document.head.appendChild(script);
      }

      return true;
    } catch {
      scriptFailed = true;
      return false;
    }
  },

  unloadAndDisable(measurementId: string, hostname: string): void {
    try {
      if (typeof window !== 'undefined') {
        window[`ga-disable-${measurementId}`] = true;
        if (typeof window.gtag === 'function') {
          window.gtag('consent', 'update', { ...DENIED_PRIVACY_CONSENT });
        }
      }
      if (typeof document !== 'undefined') {
        const scripts = document.querySelectorAll(`script[${GA4_SCRIPT_ATTR}="true"]`);
        scripts.forEach((node) => node.parentNode?.removeChild(node));
      }
      expireAnalyticsCookies(hostname);
    } catch {
      // Never throw on cleanup
    }
  },

  sendConfig(measurementId: string, config: Record<string, unknown>): void {
    try {
      if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
        window.gtag('config', measurementId, config);
      }
    } catch {
      // Never interrupt app execution
    }
  },

  sendEvent(eventName: string, params: Record<string, unknown>): void {
    try {
      if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
        window.gtag('event', eventName, {
          ...params,
          send_to: GA4_CONFIG.measurementId,
        });
      }
    } catch {
      // Never interrupt app execution
    }
  },
};

function getTransport(): AnalyticsTransport {
  return activeTransport || browserGtagTransport;
}

export function configureAnalyticsForTesting(options: {
  transport?: AnalyticsTransport | null;
  envProvider?: (() => AnalyticsRuntimeEnvironment) | null;
}): void {
  activeTransport = options.transport ?? null;
  customEnvProvider = options.envProvider ?? null;
  scriptLoaded = false;
  scriptFailed = false;
  configSent = false;
  consentDefaultSent = false;
  adminSessionActive = false;
  lastPageViewSignature = '';
  lastPageViewAt = 0;
  recentEventSignatures.clear();
}

export function getAnalyticsRuntimeStatus(): {
  measurementId: string;
  streamId: string;
  hostname: string;
  pathname: string;
  consentGranted: boolean;
  eligibility: AnalyticsEligibilityResult;
  scriptLoaded: boolean;
  scriptFailed: boolean;
} {
  const env = getRuntimeEnvironment();
  const consentGranted = hasAnalyticsConsent();
  return {
    measurementId: GA4_CONFIG.measurementId,
    streamId: GA4_CONFIG.streamId,
    hostname: env.hostname,
    pathname: env.pathname,
    consentGranted,
    eligibility: evaluateAnalyticsEligibility(env, consentGranted),
    scriptLoaded,
    scriptFailed,
  };
}

function ensureGa4Initialized(): boolean {
  const env = getRuntimeEnvironment();
  const eligibility = evaluateAnalyticsEligibility(env, hasAnalyticsConsent());
  if (!eligibility.allowed) return false;
  if (scriptFailed) return false;

  const transport = getTransport();
  if (!scriptLoaded) {
    try {
      const ok = transport.loadScript(GA4_CONFIG.measurementId);
      if (!ok) {
        scriptFailed = true;
        return false;
      }
      scriptLoaded = true;
    } catch {
      scriptFailed = true;
      return false;
    }
  }

  if (!configSent) {
    try {
      transport.sendConfig(GA4_CONFIG.measurementId, {
        send_page_view: false,
        anonymize_ip: true,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        restricted_data_processing: true,
        cookie_flags: 'SameSite=Lax;Secure',
      });
      configSent = true;
    } catch {
      return false;
    }
  }

  return true;
}

/**
 * Called immediately when consent is rejected or withdrawn, or when entering an admin session.
 */
export function disableAndCleanupAnalytics(): void {
  const env = getRuntimeEnvironment();
  const transport = getTransport();
  try {
    transport.unloadAndDisable(GA4_CONFIG.measurementId, env.hostname);
  } catch {
    // Ignore cleanup errors
  }
  scriptLoaded = false;
  configSent = false;
  lastPageViewSignature = '';
  lastPageViewAt = 0;
}

/**
 * Synchronises GA4 runtime state whenever consent changes.
 * If consent was just granted on an eligible public production page, initializes GA4 and records the current page view.
 * If consent was rejected/withdrawn, immediately stops collection and clears accessible GA4 cookies.
 */
export function syncAnalyticsWithConsent(consentGranted: boolean): boolean {
  if (!consentGranted) {
    disableAndCleanupAnalytics();
    return false;
  }
  const initialized = ensureGa4Initialized();
  if (initialized) {
    const env = getRuntimeEnvironment();
    trackPageView({
      pathname: env.pathname,
      search: env.search,
      title: env.title,
    });
  }
  return initialized;
}

/**
 * Tracks initial page load and client-side React Router navigation.
 * Coordinates with `send_page_view: false` and deduplicates identical back-to-back route events.
 */
export function trackPageView(params?: {
  pathname?: string;
  search?: string;
  title?: string;
}): boolean {
  const env = getRuntimeEnvironment();
  const pathname = params?.pathname ?? env.pathname;
  const search = params?.search ?? env.search;
  const title = params?.title ?? env.title;

  const eligibility = evaluateAnalyticsEligibility(
    { hostname: env.hostname, pathname, isAdminSession: env.isAdminSession },
    hasAnalyticsConsent()
  );
  if (!eligibility.allowed) return false;
  if (!ensureGa4Initialized()) return false;

  const safeUrl = sanitizeAnalyticsPageUrl(env.origin || GA4_CONFIG.websiteUrl, pathname, search);
  const now = Date.now();
  if (
    safeUrl.page_path === lastPageViewSignature &&
    now - lastPageViewAt < PAGEVIEW_DEDUP_WINDOW_MS
  ) {
    return false;
  }
  lastPageViewSignature = safeUrl.page_path;
  lastPageViewAt = now;

  const payload: Record<string, unknown> = {
    page_path: safeUrl.page_path,
    page_location: safeUrl.page_location,
    page_title: (title || 'Your Market Gateway').slice(0, 120),
    page_category: classifyPublicPageCategory(pathname),
  };

  try {
    getTransport().sendEvent('page_view', payload);
    return true;
  } catch {
    return false;
  }
}

/**
 * Central, validated YMG custom event dispatcher with PII scrubbing and duplicate prevention.
 */
export function trackEvent(
  eventName: YmgAnalyticsEventName,
  rawParams?: Record<string, unknown>,
  options?: { transportBeacon?: boolean; dedupWindowMs?: number }
): boolean {
  const env = getRuntimeEnvironment();
  const eligibility = evaluateAnalyticsEligibility(env, hasAnalyticsConsent());
  if (!eligibility.allowed) return false;
  if (!ensureGa4Initialized()) return false;

  const cleanParams = sanitizeEventParams(eventName, rawParams);
  const signature = `${eventName}:${JSON.stringify(cleanParams)}`;
  const now = Date.now();
  const windowMs = options?.dedupWindowMs ?? EVENT_DEDUP_WINDOW_MS;
  const lastSent = recentEventSignatures.get(signature);
  if (lastSent !== undefined && now - lastSent < windowMs) {
    return false;
  }
  recentEventSignatures.set(signature, now);
  if (recentEventSignatures.size > 100) {
    for (const [key, ts] of recentEventSignatures.entries()) {
      if (now - ts > 30_000) recentEventSignatures.delete(key);
    }
  }

  const outboundPayload: Record<string, unknown> = { ...cleanParams };
  if (options?.transportBeacon) {
    outboundPayload.transport_type = 'beacon';
  }

  try {
    getTransport().sendEvent(eventName, outboundPayload);
    return true;
  } catch {
    return false;
  }
}

/**
 * Helper for genuine user-initiated outbound affiliate referral link clicks.
 * Supports both owner-managed partner links and preserved operational affiliate links.
 * Never alters destination URLs or interrupts navigation.
 */
export function trackAffiliateLinkClick(params: {
  brokerSlug: string;
  brokerName: string;
  destinationUrl: string;
  isManagedReferral?: boolean;
  linkPlacement: string;
  pathname?: string;
  selectedJurisdiction?: string;
}): boolean {
  const category = detectAffiliateLinkCategory(params.destinationUrl, params.isManagedReferral);
  if (!category) return false;

  const env = getRuntimeEnvironment();
  return trackEvent(
    'affiliate_link_click',
    {
      broker_slug: params.brokerSlug,
      broker_name: params.brokerName,
      link_placement: params.linkPlacement,
      page_category: classifyPublicPageCategory(params.pathname ?? env.pathname),
      selected_jurisdiction: params.selectedJurisdiction || 'UNSET',
      referral_link_category: category,
      destination_host: extractSafeDestinationHost(params.destinationUrl),
      outcome_scope: 'outbound_click_only',
    },
    { transportBeacon: true, dedupWindowMs: 800 }
  );
}
