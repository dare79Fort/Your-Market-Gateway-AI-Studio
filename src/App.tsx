/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { YmgProvider } from './context/YmgContext';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { BrokersDirectoryPage } from './pages/BrokersDirectoryPage';
import { FindBrokerPage } from './pages/FindBrokerPage';
import { BrokerProfilePage } from './pages/BrokerProfilePage';
import { CompareBrokersPage } from './pages/CompareBrokersPage';
import { JurisdictionDetailPage, JurisdictionsIndexPage } from './pages/JurisdictionsPage';
import { RegulatorDetailPage, RegulatorsIndexPage } from './pages/RegulatorsPage';
import { PlatformsPage, ProductDetailPage, ProductsIndexPage } from './pages/ProductsPlatformsPage';
import {
  ArticleDetailPage,
  EducationCentrePage,
  FaqPage,
  GlossaryPage,
  TraderProtectionPage,
} from './pages/EducationPages';
import {
  AboutPage,
  ContactPage,
  LegalDocumentPage,
  MethodologyPage,
} from './pages/CorporateTrustPages';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { ErrorBoundary } from './components/ErrorBoundary';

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
          <Layout>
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
          </Layout>
        </YmgProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
