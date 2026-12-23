import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useYmg } from '../context/YmgContext';
import {
  setAnalyticsAdminSessionState,
  syncAnalyticsWithConsent,
  trackPageView,
} from '../lib/analytics';
import { hasAnalyticsConsent, subscribeConsent } from '../lib/consent';

/**
 * Coordinates GA4 route-change tracking, consent synchronisation, and admin-session exclusion
 * centrally within React Router. Never loads GA4 scripts or transmits events without consent
 * or outside approved public production hostnames.
 */
export function AnalyticsTracker() {
  const location = useLocation();
  const { adminToken, adminUser } = useYmg();

  const isAdminSession = Boolean(adminToken || adminUser);

  useEffect(() => {
    setAnalyticsAdminSessionState(isAdminSession);
  }, [isAdminSession]);

  useEffect(() => {
    const unsubscribe = subscribeConsent((state) => {
      syncAnalyticsWithConsent(state.decision === 'accepted' && state.analytics === true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (isAdminSession) return;
    if (!hasAnalyticsConsent()) return;

    // Defer one tick so route-level usePageMeta updates document.title before page_view dispatch
    const timer = window.setTimeout(() => {
      trackPageView({
        pathname: location.pathname,
        search: location.search,
        title: document.title,
      });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [location.pathname, location.search, isAdminSession]);

  return null;
}
