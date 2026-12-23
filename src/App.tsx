/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { YmgProvider } from './context/YmgContext';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AnalyticsTracker } from './components/AnalyticsTracker';
import { ConsentManager } from './components/ConsentManager';

// Route-level code splitting to keep initial landing bundle lean
const BrokersDirectoryPage = lazy(() =>
  import('./pages/BrokersDirectoryPage').then((m) => ({ default: m.BrokersDirectoryPage }))
);
const FindBrokerPage = lazy(() =>
  import('./pages/FindBrokerPage').then((m) => ({ default: m.FindBrokerPage }))
);
const BrokerProfilePage = lazy(() =>
  import('./pages/BrokerProfilePage').then((m) => ({ default: m.BrokerProfilePage }))
);
const CompareBrokersPage = lazy(() =>
  import('./pages/CompareBrokersPage').then((m) => ({ default: m.CompareBrokersPage }))
);
const JurisdictionsIndexPage = lazy(() =>
  import('./pages/JurisdictionsPage').then((m) => ({ default: m.JurisdictionsIndexPage }))
);
const JurisdictionDetailPage = lazy(() =>
  import('./pages/JurisdictionsPage').then((m) => ({ default: m.JurisdictionDetailPage }))
);
const RegulatorsIndexPage = lazy(() =>
  import('./pages/RegulatorsPage').then((m) => ({ default: m.RegulatorsIndexPage }))
);
const RegulatorDetailPage = lazy(() =>
  import('./pages/RegulatorsPage').then((m) => ({ default: m.RegulatorDetailPage }))
);
const ProductsIndexPage = lazy(() =>
  import('./pages/ProductsPlatformsPage').then((m) => ({ default: m.ProductsIndexPage }))
);
const ProductDetailPage = lazy(() =>
  import('./pages/ProductsPlatformsPage').then((m) => ({ default: m.ProductDetailPage }))
);
const PlatformsPage = lazy(() =>
  import('./pages/ProductsPlatformsPage').then((m) => ({ default: m.PlatformsPage }))
);
const EducationCentrePage = lazy(() =>
  import('./pages/EducationPages').then((m) => ({ default: m.EducationCentrePage }))
);
const ArticleDetailPage = lazy(() =>
  import('./pages/EducationPages').then((m) => ({ default: m.ArticleDetailPage }))
);
const TraderProtectionPage = lazy(() =>
  import('./pages/EducationPages').then((m) => ({ default: m.TraderProtectionPage }))
);
const GlossaryPage = lazy(() =>
  import('./pages/EducationPages').then((m) => ({ default: m.GlossaryPage }))
);
const FaqPage = lazy(() =>
  import('./pages/EducationPages').then((m) => ({ default: m.FaqPage }))
);
const AboutPage = lazy(() =>
  import('./pages/CorporateTrustPages').then((m) => ({ default: m.AboutPage }))
);
const MethodologyPage = lazy(() =>
  import('./pages/CorporateTrustPages').then((m) => ({ default: m.MethodologyPage }))
);
const LegalDocumentPage = lazy(() =>
  import('./pages/CorporateTrustPages').then((m) => ({ default: m.LegalDocumentPage }))
);
const ContactPage = lazy(() =>
  import('./pages/CorporateTrustPages').then((m) => ({ default: m.ContactPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const ToolsHubPage = lazy(() =>
  import('./pages/tools/ToolsHubPage').then((m) => ({ default: m.ToolsHubPage }))
);
const ToolkitHelpCentrePage = lazy(() =>
  import('./pages/tools/ToolkitHelpCentrePage').then((m) => ({ default: m.ToolkitHelpCentrePage }))
);
const ToolGuidePage = lazy(() =>
  import('./pages/tools/ToolGuidePage').then((m) => ({ default: m.ToolGuidePage }))
);
const ToolDetailPage = lazy(() =>
  import('./pages/tools/ToolDetailPage').then((m) => ({ default: m.ToolDetailPage }))
);

function RouteLoadingFallback() {
  return (
    <div className="max-w-[1280px] mx-auto px-6 py-20 text-center">
      <div className="inline-flex items-center gap-2.5 text-sm text-[#5A6577]">
        <span className="w-4 h-4 rounded-full border-2 border-[#C4A269] border-t-transparent animate-spin" />
        <span>Loading view…</span>
      </div>
    </div>
  );
}

function NotFoundPage() {
  return (
    <div className="max-w-[720px] mx-auto px-4 sm:px-6 py-20 text-center">
      <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#5B6472] mb-3">Error 404</p>
      <h1 className="font-serif text-4xl text-[#0F1B2D]">Page Not Found</h1>
      <p className="mt-3 text-sm text-[#4A5568]">
        The requested broker profile, jurisdiction dossier, or resource could not be found in our published directory.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-4 text-sm">
        <Link to="/" className="bg-[#0F1B2D] text-white px-5 py-2.5 hover:bg-[#1A4B84] transition-colors">
          Return Home
        </Link>
        <Link to="/brokers" className="border border-[#D7D2C8] bg-white text-[#0F1B2D] px-5 py-2.5 hover:border-[#0F1B2D]">
          Browse Brokers
        </Link>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <YmgProvider>
          <AnalyticsTracker />
          <Layout>
            <Suspense fallback={<RouteLoadingFallback />}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/brokers" element={<BrokersDirectoryPage />} />
                <Route path="/brokers/:slug" element={<BrokerProfilePage />} />
                <Route path="/find-a-broker" element={<FindBrokerPage />} />
                <Route path="/compare" element={<CompareBrokersPage />} />
                <Route path="/countries" element={<JurisdictionsIndexPage />} />
                <Route path="/countries/:slug" element={<JurisdictionDetailPage />} />
                <Route path="/regulators" element={<RegulatorsIndexPage />} />
                <Route path="/regulators/:slug" element={<RegulatorDetailPage />} />
                <Route path="/products" element={<ProductsIndexPage />} />
                <Route path="/products/:slug" element={<ProductDetailPage />} />
                <Route path="/platforms" element={<PlatformsPage />} />
                <Route path="/education" element={<EducationCentrePage />} />
                <Route path="/education/:slug" element={<ArticleDetailPage />} />
                <Route path="/tools" element={<ToolsHubPage />} />
                <Route path="/tools/guides" element={<ToolkitHelpCentrePage />} />
                <Route path="/tools/help" element={<Navigate to="/tools/guides" replace />} />
                <Route path="/tools/:toolSlug/guide" element={<ToolGuidePage />} />
                <Route path="/tools/:toolSlug" element={<ToolDetailPage />} />
                <Route path="/traders-toolkit" element={<Navigate to="/tools" replace />} />
                <Route path="/trader-protection" element={<TraderProtectionPage />} />
                <Route path="/glossary" element={<GlossaryPage />} />
                <Route path="/faq" element={<FaqPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/methodology" element={<MethodologyPage />} />
                <Route path="/legal/risk-disclosure" element={<LegalDocumentPage docType="risk-disclosure" />} />
                <Route path="/legal/affiliate-disclosure" element={<LegalDocumentPage docType="affiliate-disclosure" />} />
                <Route path="/legal/privacy" element={<LegalDocumentPage docType="privacy" />} />
                <Route path="/legal/cookies" element={<LegalDocumentPage docType="cookies" />} />
                <Route path="/legal/terms" element={<LegalDocumentPage docType="terms" />} />
                <Route path="/legal/corporate" element={<LegalDocumentPage docType="corporate" />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/admin" element={<AdminDashboardPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </Layout>
          <ConsentManager />
        </YmgProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
