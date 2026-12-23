import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import {
  closeConsentPreferencesModal,
  getConsentState,
  openConsentPreferencesModal,
  setAnalyticsConsent,
  subscribeConsent,
  subscribeConsentPreferencesModal,
  type ConsentState,
} from '../lib/consent';

/**
 * Lightweight, accessible UK/international privacy & cookie consent manager.
 * - Analytics disabled by default until explicit acceptance.
 * - Equally prominent Accept and Reject choices.
 * - Persistent preferences with instant withdrawal and GA cookie cleanup.
 * - Hidden on Admin Portal routes.
 */
export function ConsentManager() {
  const location = useLocation();
  const [consent, setConsent] = useState<ConsentState>(() => getConsentState());
  const [modalOpen, setModalOpen] = useState(false);
  const [draftAnalytics, setDraftAnalytics] = useState<boolean>(() => getConsentState().analytics);

  const isAdminRoute = location.pathname.startsWith('/admin');

  useEffect(() => {
    const unsubConsent = subscribeConsent((next) => {
      setConsent(next);
      setDraftAnalytics(next.analytics);
    });
    const unsubModal = subscribeConsentPreferencesModal((open) => {
      setDraftAnalytics(getConsentState().analytics);
      setModalOpen(open);
    });
    return () => {
      unsubConsent();
      unsubModal();
    };
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeConsentPreferencesModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  if (isAdminRoute) return null;

  const handleAccept = () => {
    setAnalyticsConsent(true);
    closeConsentPreferencesModal();
  };

  const handleReject = () => {
    setAnalyticsConsent(false);
    closeConsentPreferencesModal();
  };

  const handleSaveCustom = () => {
    setAnalyticsConsent(draftAnalytics);
    closeConsentPreferencesModal();
  };

  const showBanner = consent.decision === 'unset' && !modalOpen;

  return (
    <>
      {showBanner && (
        <aside
          role="region"
          aria-label="Cookie and Analytics Consent"
          className="fixed bottom-0 inset-x-0 z-50 bg-[#101D30] text-[#E2E8F0] border-t-2 border-t-[#C4A269] shadow-[0_-8px_30px_rgba(16,29,48,0.22)]"
        >
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
            <div className="space-y-1 max-w-3xl">
              <p className="text-xs sm:text-sm font-semibold text-white">
                Privacy &amp; Analytics Preferences
              </p>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                Essential storage keeps core site features working. With your consent, we use Google Analytics 4 (without advertising personalisation or Google Signals) to understand website traffic and improve our independent research and trading calculators. Analytics stay off until you choose.{' '}
                <Link to="/legal/cookies" className="text-[#E5CFA3] underline hover:text-white">
                  Cookie Policy
                </Link>{' '}
                ·{' '}
                <Link to="/legal/privacy" className="text-[#E5CFA3] underline hover:text-white">
                  Privacy Policy
                </Link>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleReject}
                className="px-4 py-2 text-xs font-semibold text-white bg-transparent border border-[#CBD5E1]/60 hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5CFA3]"
              >
                Reject Optional
              </button>
              <button
                type="button"
                onClick={handleAccept}
                className="px-4 py-2 text-xs font-semibold text-[#101D30] bg-[#E5CFA3] hover:bg-white rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Accept Analytics
              </button>
              <button
                type="button"
                onClick={() => openConsentPreferencesModal()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5CFA3]"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Manage Preferences</span>
              </button>
            </div>
          </div>
        </aside>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#101D30]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeConsentPreferencesModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ymg-consent-modal-title"
            className="w-full max-w-xl bg-white border border-[#D8D2C6] rounded-xl shadow-[0_24px_60px_-12px_rgba(16,29,48,0.3)] overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#E2DDD3] bg-[#F8F7F3] flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[#365B78] shrink-0" />
                <h2 id="ymg-consent-modal-title" className="font-serif text-xl font-semibold text-[#101D30]">
                  Cookie &amp; Analytics Preferences
                </h2>
              </div>
              <button
                type="button"
                onClick={() => closeConsentPreferencesModal()}
                aria-label="Close cookie preferences"
                className="p-1.5 text-[#5A6577] hover:text-[#101D30] rounded-lg hover:bg-[#EFECE5] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-5 max-h-[75vh] overflow-y-auto text-sm text-[#334155]">
              <p className="text-xs leading-relaxed text-[#475569]">
                Your Market Gateway (operated by Topquest Limited, United Kingdom) keeps optional analytics disabled by default. You can grant, reject, or withdraw analytics consent at any time. Withdrawing consent immediately stops analytics collection and removes accessible Google Analytics cookies.
              </p>

              {/* Category 1: Essential */}
              <div className="border border-[#E2DDD3] rounded-lg p-4 space-y-1.5 bg-[#FCFBF9]">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-[#101D30]">
                    1. Essential Website Functionality
                  </h3>
                  <span className="text-xs font-mono font-medium text-[#146C43]">
                    Always Active
                  </span>
                </div>
                <p className="text-xs text-[#475569] leading-relaxed">
                  Required for core site navigation, storing your manual jurisdiction selection, calculator preferences, broker comparison tray, security controls, and remembering your consent decision. Does not track you across websites.
                </p>
              </div>

              {/* Category 2: Optional Analytics */}
              <div className="border border-[#E2DDD3] rounded-lg p-4 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="ymg-consent-analytics-toggle" className="text-sm font-semibold text-[#101D30] cursor-pointer">
                    2. Optional Website Analytics (Google Analytics 4)
                  </label>
                  <button
                    id="ymg-consent-analytics-toggle"
                    type="button"
                    role="switch"
                    aria-checked={draftAnalytics}
                    onClick={() => setDraftAnalytics((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#365B78] ${
                      draftAnalytics ? 'bg-[#365B78]' : 'bg-[#CBD5E1]'
                    }`}
                  >
                    <span className="sr-only">Enable optional Google Analytics 4</span>
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                        draftAnalytics ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
                <p className="text-xs text-[#475569] leading-relaxed">
                  Helps us measure aggregate visitor numbers, traffic sources, popular trading calculators, educational guides, and outbound broker link clicks on <span className="font-mono">yourmarketgateway.com</span>. Advertising personalisation, remarketing, and Google Signals are disabled. Contact form messages, personal details, and calculator financial inputs are never sent.
                </p>
                <p className="text-[11px] font-mono text-[#5A6577]">
                  Current saved choice:{' '}
                  {consent.decision === 'accepted' && consent.analytics
                    ? 'Analytics Accepted'
                    : consent.decision === 'rejected'
                      ? 'Optional Analytics Rejected'
                      : 'Not yet chosen (Analytics Off)'}
                </p>
              </div>

              <div className="text-xs text-[#5A6577] flex flex-wrap gap-3">
                <Link
                  to="/legal/cookies"
                  onClick={() => closeConsentPreferencesModal()}
                  className="text-[#365B78] hover:text-[#101D30] underline"
                >
                  Read Cookie Policy
                </Link>
                <span aria-hidden="true">·</span>
                <Link
                  to="/legal/privacy"
                  onClick={() => closeConsentPreferencesModal()}
                  className="text-[#365B78] hover:text-[#101D30] underline"
                >
                  Read Privacy Policy
                </Link>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#E2DDD3] bg-[#F8F7F3] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleReject}
                  className="px-3.5 py-2 text-xs font-semibold text-[#101D30] bg-white border border-[#D8D2C6] hover:border-[#101D30] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Reject Optional
                </button>
                <button
                  type="button"
                  onClick={handleAccept}
                  className="px-3.5 py-2 text-xs font-semibold text-[#101D30] bg-white border border-[#D8D2C6] hover:border-[#101D30] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Accept Analytics
                </button>
              </div>
              <button
                type="button"
                onClick={handleSaveCustom}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Save Preferences
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
