import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ANALYTICS_EVENT_CATALOG,
  EXAMPLE_CAMPAIGN_PRESETS,
  GA4_CONFIG,
  buildCampaignUrl,
  detectAffiliateLinkCategory,
  isApprovedProductionHostname,
  isExcludedAnalyticsPath,
  sanitizeAnalyticsPageUrl,
  sanitizeEventParams,
} from '../shared/analytics/config.ts';
import {
  CONSENT_STORAGE_KEY,
  getConsentState,
  hasAnalyticsConsent,
  resetConsentForTesting,
  setAnalyticsConsent,
  setConsentStorageForTesting,
  type StorageLike,
} from '../src/lib/consent.ts';
import {
  browserGtagTransport,
  configureAnalyticsForTesting,
  disableAndCleanupAnalytics,
  setAnalyticsAdminSessionState,
  syncAnalyticsWithConsent,
  trackAffiliateLinkClick,
  trackEvent,
  trackPageView,
  type AnalyticsRuntimeEnvironment,
  type AnalyticsTransport,
} from '../src/lib/analytics.ts';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

function createMockTransport(options?: { failLoad?: boolean; throwOnSend?: boolean }) {
  const calls = {
    loadScripts: [] as string[],
    unloads: [] as Array<{ measurementId: string; hostname: string }>,
    configs: [] as Array<{ measurementId: string; config: Record<string, unknown> }>,
    events: [] as Array<{ eventName: string; params: Record<string, unknown> }>,
  };

  const transport: AnalyticsTransport = {
    loadScript(measurementId: string) {
      calls.loadScripts.push(measurementId);
      if (options?.failLoad) {
        throw new Error('Simulated blocked gtag.js network failure');
      }
      return true;
    },
    unloadAndDisable(measurementId: string, hostname: string) {
      calls.unloads.push({ measurementId, hostname });
    },
    sendConfig(measurementId: string, config: Record<string, unknown>) {
      calls.configs.push({ measurementId, config });
    },
    sendEvent(eventName: string, params: Record<string, unknown>) {
      if (options?.throwOnSend) {
        throw new Error('Simulated gtag transport exception');
      }
      calls.events.push({ eventName, params });
    },
  };

  return { transport, calls };
}

function makeEnv(overrides?: Partial<AnalyticsRuntimeEnvironment>): AnalyticsRuntimeEnvironment {
  return {
    hostname: 'yourmarketgateway.com',
    pathname: '/brokers',
    search: '',
    origin: 'https://yourmarketgateway.com',
    title: 'Financial Broker Directory — Your Market Gateway',
    isAdminSession: false,
    ...overrides,
  };
}

test('4B4-1. Confirmed GA4 Measurement ID, property metadata, event catalog & no hardcoded pre-consent tag in index.html', () => {
  assert.equal(GA4_CONFIG.measurementId, 'G-QRQD3J3HT0');
  assert.equal(GA4_CONFIG.streamId, '16614438161');
  assert.equal(GA4_CONFIG.accountName, 'Topquest Limited');
  assert.equal(GA4_CONFIG.propertyName, 'Your Market Gateway');
  assert.equal(GA4_CONFIG.websiteUrl, 'https://yourmarketgateway.com');
  assert.equal(GA4_CONFIG.reportingCurrency, 'GBP');
  assert.match(GA4_CONFIG.reportingTimeZone, /United Kingdom/i);

  // Confirm all 11 required custom YMG events exist in catalog
  const requiredEvents = [
    'broker_profile_view',
    'broker_search',
    'broker_comparison',
    'jurisdiction_selected',
    'affiliate_link_click',
    'calculator_view',
    'calculator_used',
    'education_article_view',
    'calculator_guide_view',
    'platform_view',
    'contact_form_success',
  ];
  const catalogNames = new Set(ANALYTICS_EVENT_CATALOG.map((e) => e.event));
  for (const name of requiredEvents) {
    assert.ok(catalogNames.has(name as any), `Missing documented event: ${name}`);
  }

  // index.html must NOT load gtag.js unconditionally before consent, and must preserve impact-site-verification
  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.ok(
    !indexHtml.includes('googletagmanager.com/gtag/js'),
    'GA4 script must NOT be hardcoded in index.html before consent'
  );
  assert.ok(
    !indexHtml.includes('googletagmanager.com/gtm.js'),
    'Google Tag Manager must NOT be loaded'
  );
  assert.ok(
    indexHtml.includes("name='impact-site-verification' value='af666a5d-1975-4023-adc6-7798d0d761ee'"),
    'impact-site-verification meta tag must be preserved verbatim'
  );
});

test('4B4-2. Production hostname restrictions & Admin Portal / Dev environment exclusion', () => {
  // Approved production hostnames
  assert.equal(isApprovedProductionHostname('yourmarketgateway.com'), true);
  assert.equal(isApprovedProductionHostname('www.yourmarketgateway.com'), true);
  assert.equal(isApprovedProductionHostname('YOURMARKETGATEWAY.COM'), true);

  // Disallowed dev, localhost, AI Studio preview, Cloudflare preview, and staging hosts
  assert.equal(isApprovedProductionHostname('localhost'), false);
  assert.equal(isApprovedProductionHostname('localhost:3000'), false);
  assert.equal(isApprovedProductionHostname('127.0.0.1'), false);
  assert.equal(isApprovedProductionHostname('ais-dev-abc123.europe-west3.run.app'), false);
  assert.equal(isApprovedProductionHostname('ais-pre-abc123.europe-west3.run.app'), false);
  assert.equal(isApprovedProductionHostname('yourmarketgateway.pages.dev'), false);
  assert.equal(isApprovedProductionHostname('yourmarketgateway.workers.dev'), false);
  assert.equal(isApprovedProductionHostname('evil-yourmarketgateway.com'), false);
  assert.equal(isApprovedProductionHostname(''), false);

  // Admin & API route exclusion
  assert.equal(isExcludedAnalyticsPath('/admin'), true);
  assert.equal(isExcludedAnalyticsPath('/admin/partnerships'), true);
  assert.equal(isExcludedAnalyticsPath('/ADMIN'), true);
  assert.equal(isExcludedAnalyticsPath('/api/public/brokers'), true);
  assert.equal(isExcludedAnalyticsPath('/brokers'), false);
  assert.equal(isExcludedAnalyticsPath('/tools/position-size'), false);

  // End-to-end runtime exclusion check on localhost, AI Studio preview, /admin, and authenticated admin sessions
  const storage = createMemoryStorage();
  setConsentStorageForTesting(storage);
  resetConsentForTesting();
  setAnalyticsConsent(true);

  const mock = createMockTransport();
  let env = makeEnv({ hostname: 'localhost', pathname: '/brokers' });
  configureAnalyticsForTesting({ transport: mock.transport, envProvider: () => env });
  assert.equal(trackPageView(), false);
  assert.equal(mock.calls.loadScripts.length, 0);

  env = makeEnv({ hostname: 'ais-dev-demo.europe-west3.run.app', pathname: '/' });
  assert.equal(trackPageView(), false);
  assert.equal(mock.calls.loadScripts.length, 0);

  env = makeEnv({ hostname: 'yourmarketgateway.com', pathname: '/admin' });
  assert.equal(trackPageView(), false);
  assert.equal(mock.calls.loadScripts.length, 0);

  env = makeEnv({ hostname: 'yourmarketgateway.com', pathname: '/brokers', isAdminSession: true });
  assert.equal(trackPageView(), false);
  assert.equal(mock.calls.loadScripts.length, 0);
});

test('4B4-3. Consent enforcement: off by default, acceptance loads GA4 with privacy flags, rejection & withdrawal halt collection', () => {
  const storage = createMemoryStorage();
  setConsentStorageForTesting(storage);
  resetConsentForTesting();

  const mock = createMockTransport();
  const env = makeEnv({ hostname: 'yourmarketgateway.com', pathname: '/' });
  configureAnalyticsForTesting({ transport: mock.transport, envProvider: () => env });

  // 1. Default state: unset -> analytics OFF, zero script requests, zero events
  assert.equal(getConsentState().decision, 'unset');
  assert.equal(hasAnalyticsConsent(), false);
  assert.equal(trackPageView(), false);
  assert.equal(trackEvent('calculator_view', { calculator_slug: 'position-size' }), false);
  assert.equal(mock.calls.loadScripts.length, 0);
  assert.equal(mock.calls.events.length, 0);

  // 2. Explicit Rejection persists and keeps analytics strictly disabled
  const rejected = setAnalyticsConsent(false);
  assert.equal(rejected.decision, 'rejected');
  assert.equal(rejected.analytics, false);
  assert.ok(storage.getItem(CONSENT_STORAGE_KEY)?.includes('"rejected"'));
  syncAnalyticsWithConsent(false);
  assert.equal(trackPageView(), false);
  assert.equal(mock.calls.loadScripts.length, 0);

  // 3. Explicit Acceptance initializes GA4 with privacy-hardened config & sends initial page_view
  const accepted = setAnalyticsConsent(true);
  assert.equal(accepted.decision, 'accepted');
  assert.equal(accepted.analytics, true);
  assert.equal(syncAnalyticsWithConsent(true), true);
  assert.deepEqual(mock.calls.loadScripts, ['G-QRQD3J3HT0']);
  assert.equal(mock.calls.configs.length, 1);
  assert.equal(mock.calls.configs[0].config.send_page_view, false);
  assert.equal(mock.calls.configs[0].config.allow_google_signals, false);
  assert.equal(mock.calls.configs[0].config.allow_ad_personalization_signals, false);
  assert.equal(mock.calls.configs[0].config.restricted_data_processing, true);
  assert.equal(mock.calls.events.length, 1);
  assert.equal(mock.calls.events[0].eventName, 'page_view');

  // 4. Withdrawal immediately disables GA4, triggers cookie/script cleanup, and blocks future events
  setAnalyticsConsent(false);
  syncAnalyticsWithConsent(false);
  assert.ok(mock.calls.unloads.length >= 1);
  assert.equal(mock.calls.unloads[mock.calls.unloads.length - 1].measurementId, 'G-QRQD3J3HT0');
  assert.equal(trackPageView({ pathname: '/brokers' }), false);
  assert.equal(trackEvent('broker_profile_view', { broker_slug: 'pepperstone' }), false);
  assert.equal(mock.calls.events.length, 1); // No new events after withdrawal

  // 5. Authenticated admin sign-in also disables analytics immediately
  setAnalyticsConsent(true);
  syncAnalyticsWithConsent(true);
  setAnalyticsAdminSessionState(true);
  assert.ok(mock.calls.unloads.length >= 2);
});

test('4B4-4. Initial and subsequent SPA route tracking, UTM preservation & duplicate prevention', () => {
  const storage = createMemoryStorage();
  setConsentStorageForTesting(storage);
  resetConsentForTesting();
  setAnalyticsConsent(true);

  const mock = createMockTransport();
  let env = makeEnv({
    hostname: 'yourmarketgateway.com',
    pathname: '/compare',
    search: '?utm_source=youtube&utm_medium=video&utm_campaign=your_trade_mentor_broker_comparison&email=user@example.com&token=secret123',
    title: 'Compare Financial Brokers — Your Market Gateway',
  });
  configureAnalyticsForTesting({ transport: mock.transport, envProvider: () => env });

  // Initial route tracking with clean UTM preserved and sensitive query params stripped
  assert.equal(trackPageView(), true);
  assert.equal(mock.calls.events.length, 1);
  const firstPv = mock.calls.events[0];
  assert.equal(firstPv.eventName, 'page_view');
  assert.match(String(firstPv.params.page_location), /utm_source=youtube/);
  assert.match(String(firstPv.params.page_location), /utm_campaign=your_trade_mentor_broker_comparison/);
  assert.ok(!String(firstPv.params.page_location).includes('user@example.com'));
  assert.ok(!String(firstPv.params.page_location).includes('secret123'));

  // Immediate duplicate page_view on same path is suppressed
  assert.equal(trackPageView(), false);
  assert.equal(mock.calls.events.length, 1);

  // Subsequent SPA client-side route navigation tracks cleanly
  env = makeEnv({
    hostname: 'yourmarketgateway.com',
    pathname: '/tools/position-size',
    search: '',
    title: 'Position Size Calculator — Your Market Gateway',
  });
  assert.equal(trackPageView(), true);
  assert.equal(mock.calls.events.length, 2);
  assert.equal(mock.calls.events[1].params.page_path, '/tools/position-size');
  assert.equal(mock.calls.events[1].params.page_category, 'calculator');

  // Duplicate custom event within dedup window is suppressed
  assert.equal(
    trackEvent('calculator_view', {
      calculator_slug: 'position-size',
      calculator_category: 'risk',
      selected_jurisdiction: 'GB',
    }),
    true
  );
  assert.equal(
    trackEvent('calculator_view', {
      calculator_slug: 'position-size',
      calculator_category: 'risk',
      selected_jurisdiction: 'GB',
    }),
    false
  );
  assert.equal(mock.calls.events.length, 3);
});

test('4B4-5. Affiliate link click tracking supports preserved & managed links without altering destinations', () => {
  const storage = createMemoryStorage();
  setConsentStorageForTesting(storage);
  resetConsentForTesting();
  setAnalyticsConsent(true);

  const mock = createMockTransport();
  const env = makeEnv({ hostname: 'yourmarketgateway.com', pathname: '/brokers/ic-markets' });
  configureAnalyticsForTesting({ transport: mock.transport, envProvider: () => env });

  // Preserved operational affiliate URLs are detected accurately
  assert.equal(detectAffiliateLinkCategory('https://ic.com/?camp=26058', false), 'preserved_affiliate_link');
  assert.equal(
    detectAffiliateLinkCategory('https://portal.blueberrymarkets.com/rc/6gklvo990h', false),
    'preserved_affiliate_link'
  );
  assert.equal(
    detectAffiliateLinkCategory('https://go.tickmill.com/visit/?bta=37570&brand=tickmill', false),
    'preserved_affiliate_link'
  );
  // Owner-managed referral redirect URLs
  assert.equal(
    detectAffiliateLinkCategory('/api/referrals/go/pep-uk-fx', true),
    'managed_partner_referral'
  );
  // Plain informational official website is NOT classified as an affiliate click
  assert.equal(detectAffiliateLinkCategory('https://www.interactivebrokers.co.uk', false), null);

  // Dispatch preserved affiliate click
  const okPreserved = trackAffiliateLinkClick({
    brokerSlug: 'ic-markets',
    brokerName: 'IC Markets',
    destinationUrl: 'https://ic.com/?camp=26058',
    isManagedReferral: false,
    linkPlacement: 'broker_profile_header_cta',
    selectedJurisdiction: 'GB',
  });
  assert.equal(okPreserved, true);

  // Dispatch managed partner referral click
  const okManaged = trackAffiliateLinkClick({
    brokerSlug: 'pepperstone',
    brokerName: 'Pepperstone',
    destinationUrl: '/api/referrals/go/pep-uk-fx',
    isManagedReferral: true,
    linkPlacement: 'broker_profile_header_cta',
    selectedJurisdiction: 'GB',
  });
  assert.equal(okManaged, true);

  // Plain informational official site click does NOT emit affiliate_link_click
  const okInfo = trackAffiliateLinkClick({
    brokerSlug: 'interactive-brokers',
    brokerName: 'Interactive Brokers',
    destinationUrl: 'https://www.interactivebrokers.co.uk',
    isManagedReferral: false,
    linkPlacement: 'broker_profile_header_cta',
    selectedJurisdiction: 'GB',
  });
  assert.equal(okInfo, false);

  assert.equal(mock.calls.events.length, 2);
  const icEvt = mock.calls.events[0];
  assert.equal(icEvt.eventName, 'affiliate_link_click');
  assert.equal(icEvt.params.broker_slug, 'ic-markets');
  assert.equal(icEvt.params.referral_link_category, 'preserved_affiliate_link');
  assert.equal(icEvt.params.outcome_scope, 'outbound_click_only');
  assert.equal(icEvt.params.transport_type, 'beacon');

  const pepEvt = mock.calls.events[1];
  assert.equal(pepEvt.params.referral_link_category, 'managed_partner_referral');
  assert.equal(pepEvt.params.outcome_scope, 'outbound_click_only');
});

test('4B4-6. Calculator events & strict sensitive data / PII exclusion', () => {
  const storage = createMemoryStorage();
  setConsentStorageForTesting(storage);
  resetConsentForTesting();
  setAnalyticsConsent(true);

  const mock = createMockTransport();
  const env = makeEnv({ hostname: 'yourmarketgateway.com', pathname: '/tools/position-size' });
  configureAnalyticsForTesting({ transport: mock.transport, envProvider: () => env });

  // Attempt to pass sensitive financial & personal fields into calculator_used and contact_form_success
  const cleanCalc = sanitizeEventParams('calculator_used', {
    calculator_slug: 'position-size',
    calculator_category: 'risk',
    selected_jurisdiction: 'GB',
    interaction_type: 'input_calculation',
    account_balance: 50000,
    risk_amount: 500,
    lot_size: 1.25,
    email: 'trader@example.com',
    token: 'ymg_ext_1234567890abcdef',
  });
  assert.deepEqual(cleanCalc, {
    calculator_slug: 'position-size',
    calculator_category: 'risk',
    selected_jurisdiction: 'GB',
    interaction_type: 'input_calculation',
  });

  const cleanContact = sanitizeEventParams('contact_form_success', {
    selected_jurisdiction: 'GB',
    page_category: 'contact',
    enquiry_recorded: true,
    name: 'Jane Trader',
    email: 'jane@example.com',
    subject: 'Private issue',
    message: 'My account number is 1234567890',
  });
  assert.deepEqual(cleanContact, {
    selected_jurisdiction: 'GB',
    page_category: 'contact',
    enquiry_recorded: true,
  });

  // Even if an email or token is smuggled into an allowed field, value scrubbing strips it
  const smuggled = sanitizeEventParams('broker_profile_view', {
    broker_slug: 'user@example.com',
    broker_name: 'Bearer eyJhbGciOiJIUzI1NiJ9.abcdef1234567890',
    admission_status: 'verified_comparison',
  });
  assert.deepEqual(smuggled, { admission_status: 'verified_comparison' });

  // URL sanitiser drops arbitrary sensitive query params
  const urlCheck = sanitizeAnalyticsPageUrl(
    'https://yourmarketgateway.com',
    '/contact',
    '?email=jane@example.com&utm_source=newsletter&utm_medium=email&utm_campaign=digest&password=abc'
  );
  assert.equal(
    urlCheck.page_location,
    'https://yourmarketgateway.com/contact?utm_source=newsletter&utm_medium=email&utm_campaign=digest'
  );

  // Dispatch calculator_used via runtime
  assert.equal(
    trackEvent('calculator_used', {
      calculator_slug: 'position-size',
      calculator_category: 'risk',
      selected_jurisdiction: 'GB',
      interaction_type: 'worked_example',
      balance: 25000,
    }),
    true
  );
  assert.equal(mock.calls.events[0].params.balance, undefined);
  assert.equal(mock.calls.events[0].params.calculator_slug, 'position-size');
});

test('4B4-7. Marketing UTM campaign URL builder, 6 channel presets & analytics script failure resilience', () => {
  // All 6 documented campaign presets are valid production YMG URLs with proper UTMs
  assert.equal(EXAMPLE_CAMPAIGN_PRESETS.length, 6);
  const channels = EXAMPLE_CAMPAIGN_PRESETS.map((p) => p.label.toLowerCase()).join(' | ');
  assert.match(channels, /youtube/);
  assert.match(channels, /telegram/);
  assert.match(channels, /social/);
  assert.match(channels, /email/);
  assert.match(channels, /educational/);
  assert.match(channels, /calculator/);

  for (const preset of EXAMPLE_CAMPAIGN_PRESETS) {
    assert.ok(preset.url.startsWith('https://yourmarketgateway.com/'));
    assert.match(preset.url, /utm_source=/);
    assert.match(preset.url, /utm_medium=/);
    assert.match(preset.url, /utm_campaign=/);
  }

  // Builder normalises valid inputs and blocks admin routes or external broker URLs
  const valid = buildCampaignUrl({
    path: '/tools/position-size?ignored_param=secret',
    utm_source: 'YouTube',
    utm_medium: 'Video',
    utm_campaign: 'Your Trade Mentor Risk Guide',
    utm_content: 'Pinned Link',
  });
  assert.equal(valid.ok, true);
  assert.equal(
    valid.url,
    'https://yourmarketgateway.com/tools/position-size?utm_source=youtube&utm_medium=video&utm_campaign=your_trade_mentor_risk_guide&utm_content=pinned_link'
  );

  const blockedAdmin = buildCampaignUrl({
    path: '/admin',
    utm_source: 'email',
    utm_medium: 'email',
    utm_campaign: 'test',
  });
  assert.equal(blockedAdmin.ok, false);

  const blockedExternal = buildCampaignUrl({
    path: 'https://ic.com/?camp=26058',
    utm_source: 'youtube',
    utm_medium: 'video',
    utm_campaign: 'never_modify_affiliate_urls',
  });
  assert.equal(blockedExternal.ok, false);

  // Script load failure & send exception must NEVER throw or break application flow
  const storage = createMemoryStorage();
  setConsentStorageForTesting(storage);
  resetConsentForTesting();
  setAnalyticsConsent(true);

  const failingLoad = createMockTransport({ failLoad: true });
  const env = makeEnv({ hostname: 'yourmarketgateway.com', pathname: '/brokers' });
  configureAnalyticsForTesting({ transport: failingLoad.transport, envProvider: () => env });
  assert.doesNotThrow(() => {
    const res = trackPageView();
    assert.equal(res, false);
  });

  const failingSend = createMockTransport({ throwOnSend: true });
  configureAnalyticsForTesting({ transport: failingSend.transport, envProvider: () => env });
  assert.doesNotThrow(() => {
    const res = trackEvent('broker_profile_view', { broker_slug: 'pepperstone' });
    assert.equal(res, false);
  });

  // Cleanup test overrides
  disableAndCleanupAnalytics();
  configureAnalyticsForTesting({ transport: null, envProvider: null });
  setConsentStorageForTesting(null);
});

interface FakeScriptNode {
  tagName: 'SCRIPT';
  async: boolean;
  src: string;
  attrs: Record<string, string>;
  onerror: (() => void) | null;
  parentNode: { removeChild(node: FakeScriptNode): void } | null;
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
}

function createBrowserDomShim(hostname = 'yourmarketgateway.com') {
  const appendedScripts: FakeScriptNode[] = [];
  const cookieWrites: string[] = [];

  const head = {
    appendChild(node: FakeScriptNode) {
      node.parentNode = {
        removeChild(target: FakeScriptNode) {
          const idx = appendedScripts.indexOf(target);
          if (idx >= 0) appendedScripts.splice(idx, 1);
          target.parentNode = null;
        },
      };
      appendedScripts.push(node);
      return node;
    },
  };

  let rawCookie = `_ga=GA1.1.123456.7890; _ga_${GA4_CONFIG.measurementId.replace(/^G-/, '')}=GS1.1.test`;
  const fakeDocument = {
    title: 'Position Size Calculator — Your Market Gateway',
    head,
    get cookie() {
      return rawCookie;
    },
    set cookie(val: string) {
      cookieWrites.push(val);
    },
    createElement(tag: string): FakeScriptNode {
      assert.equal(tag.toLowerCase(), 'script');
      const node: FakeScriptNode = {
        tagName: 'SCRIPT',
        async: false,
        src: '',
        attrs: {},
        onerror: null,
        parentNode: null,
        setAttribute(name: string, value: string) {
          this.attrs[name] = value;
        },
        getAttribute(name: string) {
          return this.attrs[name] ?? null;
        },
      };
      return node;
    },
    querySelector(selector: string) {
      if (selector.includes('data-ymg-ga4-script="true"')) {
        return appendedScripts.find((s) => s.attrs['data-ymg-ga4-script'] === 'true') ?? null;
      }
      return null;
    },
    querySelectorAll(selector: string) {
      if (selector.includes('data-ymg-ga4-script="true"')) {
        return appendedScripts.filter((s) => s.attrs['data-ymg-ga4-script'] === 'true');
      }
      return [];
    },
  };

  const fakeWindow: Record<string, unknown> = {
    location: {
      hostname,
      pathname: '/tools/position-size',
      search: '',
      origin: `https://${hostname}`,
    },
  };

  return { fakeWindow, fakeDocument, appendedScripts, cookieWrites };
}

test('4B4-8. Real browserGtagTransport pushes native JavaScript Arguments objects (not Arrays) in exact gtag.js command order', () => {
  const prevWindow = (globalThis as any).window;
  const prevDocument = (globalThis as any).document;
  const { fakeWindow, fakeDocument, appendedScripts } = createBrowserDomShim('yourmarketgateway.com');

  (globalThis as any).window = fakeWindow;
  (globalThis as any).document = fakeDocument;

  try {
    const storage = createMemoryStorage();
    setConsentStorageForTesting(storage);
    resetConsentForTesting();
    configureAnalyticsForTesting({
      transport: browserGtagTransport,
      envProvider: () =>
        makeEnv({
          hostname: 'yourmarketgateway.com',
          pathname: '/tools/position-size',
          title: 'Position Size Calculator — Your Market Gateway',
        }),
    });

    // Before consent: zero dataLayer, zero gtag, zero injected scripts
    assert.equal(trackPageView(), false);
    assert.equal(fakeWindow.dataLayer, undefined);
    assert.equal(fakeWindow.gtag, undefined);
    assert.equal(appendedScripts.length, 0);

    // Grant analytics consent and dispatch initial page_view + calculator_view
    setAnalyticsConsent(true);
    assert.equal(syncAnalyticsWithConsent(true), true);
    assert.equal(
      trackEvent('calculator_view', {
        calculator_slug: 'position-size',
        calculator_category: 'risk',
        selected_jurisdiction: 'GB',
      }),
      true
    );

    // Verify script tag injection and window globals
    assert.equal(appendedScripts.length, 1);
    assert.equal(appendedScripts[0].async, true);
    assert.equal(
      appendedScripts[0].src,
      'https://www.googletagmanager.com/gtag/js?id=G-QRQD3J3HT0'
    );
    assert.equal(appendedScripts[0].attrs['data-ymg-ga4-script'], 'true');
    assert.equal(typeof fakeWindow.gtag, 'function');
    assert.equal(fakeWindow['ga-disable-G-QRQD3J3HT0'], false);

    // CRITICAL REGRESSION GUARD: Every single command entry in window.dataLayer MUST be a native
    // JavaScript Arguments object (`[object Arguments]`), NOT a plain Array (`[object Array]`),
    // because Google's gtag.js runtime silently ignores plain Arrays pushed to window.dataLayer.
    const dataLayer = fakeWindow.dataLayer as unknown as ArrayLike<unknown>[];
    assert.ok(Array.isArray(dataLayer), 'window.dataLayer must be an array');
    assert.equal(
      dataLayer.length,
      6,
      'Expected consent default, set send_page_view:false, js, config, page_view, calculator_view'
    );

    for (let i = 0; i < dataLayer.length; i += 1) {
      const entry = dataLayer[i];
      assert.equal(
        Object.prototype.toString.call(entry),
        '[object Arguments]',
        `window.dataLayer[${i}] must be a native [object Arguments] object for gtag.js compatibility`
      );
      assert.equal(
        Array.isArray(entry),
        false,
        `window.dataLayer[${i}] must NOT be a plain Array`
      );
    }

    // Verify exact gtag.js initialization & event command sequence
    // 0: consent default (analytics granted only after explicit user consent; all ad_* denied)
    assert.equal(dataLayer[0][0], 'consent');
    assert.equal(dataLayer[0][1], 'default');
    assert.deepEqual(dataLayer[0][2], {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });

    // 1: set send_page_view: false at tag level to prevent duplicate automatic initial page_view
    assert.equal(dataLayer[1][0], 'set');
    assert.deepEqual(dataLayer[1][1], { send_page_view: false });

    // 2: js initialization timestamp
    assert.equal(dataLayer[2][0], 'js');
    assert.ok(dataLayer[2][1] instanceof Date);

    // 3: config for confirmed GA4 Measurement ID with privacy hardening
    assert.equal(dataLayer[3][0], 'config');
    assert.equal(dataLayer[3][1], 'G-QRQD3J3HT0');
    assert.deepEqual(dataLayer[3][2], {
      send_page_view: false,
      anonymize_ip: true,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      restricted_data_processing: true,
      cookie_flags: 'SameSite=Lax;Secure',
    });

    // 4: page_view event explicitly targeted to G-QRQD3J3HT0
    assert.equal(dataLayer[4][0], 'event');
    assert.equal(dataLayer[4][1], 'page_view');
    assert.equal((dataLayer[4][2] as Record<string, unknown>).send_to, 'G-QRQD3J3HT0');
    assert.equal((dataLayer[4][2] as Record<string, unknown>).page_path, '/tools/position-size');
    assert.equal((dataLayer[4][2] as Record<string, unknown>).page_category, 'calculator');

    // 5: calculator_view event explicitly targeted to G-QRQD3J3HT0
    assert.equal(dataLayer[5][0], 'event');
    assert.equal(dataLayer[5][1], 'calculator_view');
    assert.equal((dataLayer[5][2] as Record<string, unknown>).send_to, 'G-QRQD3J3HT0');
    assert.equal((dataLayer[5][2] as Record<string, unknown>).calculator_slug, 'position-size');
  } finally {
    disableAndCleanupAnalytics();
    configureAnalyticsForTesting({ transport: null, envProvider: null });
    setConsentStorageForTesting(null);
    (globalThis as any).window = prevWindow;
    (globalThis as any).document = prevDocument;
  }
});

test('4B4-9. Real browserGtagTransport handles withdrawal and same-session re-acceptance cleanly without leaving analytics_storage denied or duplicating scripts', () => {
  const prevWindow = (globalThis as any).window;
  const prevDocument = (globalThis as any).document;
  const { fakeWindow, fakeDocument, appendedScripts, cookieWrites } = createBrowserDomShim(
    'yourmarketgateway.com'
  );

  (globalThis as any).window = fakeWindow;
  (globalThis as any).document = fakeDocument;

  try {
    const storage = createMemoryStorage();
    setConsentStorageForTesting(storage);
    resetConsentForTesting();
    configureAnalyticsForTesting({
      transport: browserGtagTransport,
      envProvider: () =>
        makeEnv({
          hostname: 'yourmarketgateway.com',
          pathname: '/brokers',
          title: 'Financial Broker Directory — Your Market Gateway',
        }),
    });

    // 1. Initial consent acceptance
    setAnalyticsConsent(true);
    assert.equal(syncAnalyticsWithConsent(true), true);
    assert.equal(appendedScripts.length, 1);

    // Simulate gtag.js having loaded into browser memory
    fakeWindow.google_tag_manager = { 'G-QRQD3J3HT0': { loaded: true } };

    // 2. Withdraw analytics consent -> must disable GA, send consent update denied, remove script, expire cookies
    setAnalyticsConsent(false);
    syncAnalyticsWithConsent(false);
    assert.equal(fakeWindow['ga-disable-G-QRQD3J3HT0'], true);
    assert.equal(appendedScripts.length, 0);
    assert.ok(cookieWrites.some((c) => c.startsWith('_ga=')));
    assert.ok(cookieWrites.some((c) => c.startsWith('_ga_QRQD3J3HT0=')));

    const dataLayer = fakeWindow.dataLayer as ArrayLike<unknown>[];
    const denyEntry = dataLayer[dataLayer.length - 1];
    assert.equal(Object.prototype.toString.call(denyEntry), '[object Arguments]');
    assert.equal(denyEntry[0], 'consent');
    assert.equal(denyEntry[1], 'update');
    assert.deepEqual(denyEntry[2], {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });

    const countAfterWithdraw = dataLayer.length;
    assert.equal(trackEvent('broker_profile_view', { broker_slug: 'pepperstone' }), false);
    assert.equal(dataLayer.length, countAfterWithdraw, 'No events may be queued while withdrawn');

    // 3. Re-accept analytics in the same session -> must clear ga-disable, emit consent update granted,
    //    avoid injecting a duplicate gtag.js script when already in memory, and resume page_view dispatch
    setAnalyticsConsent(true);
    assert.equal(syncAnalyticsWithConsent(true), true);
    assert.equal(fakeWindow['ga-disable-G-QRQD3J3HT0'], false);
    assert.equal(
      appendedScripts.length,
      0,
      'Must not re-inject duplicate gtag.js script when google_tag_manager is already loaded in memory'
    );

    const newEntries = dataLayer.slice(countAfterWithdraw);
    assert.equal(newEntries.length, 3, 'Expected consent update granted, config, and page_view');
    for (const entry of newEntries) {
      assert.equal(Object.prototype.toString.call(entry), '[object Arguments]');
    }
    assert.equal(newEntries[0][0], 'consent');
    assert.equal(newEntries[0][1], 'update');
    assert.deepEqual(newEntries[0][2], {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
    assert.equal(newEntries[1][0], 'config');
    assert.equal(newEntries[1][1], 'G-QRQD3J3HT0');
    assert.equal(newEntries[2][0], 'event');
    assert.equal(newEntries[2][1], 'page_view');
  } finally {
    disableAndCleanupAnalytics();
    configureAnalyticsForTesting({ transport: null, envProvider: null });
    setConsentStorageForTesting(null);
    (globalThis as any).window = prevWindow;
    (globalThis as any).document = prevDocument;
  }
});
