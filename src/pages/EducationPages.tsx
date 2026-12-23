import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiGet, asArray, YMG_IMAGES } from '../lib/api';
import { usePageMeta } from '../context/YmgContext';
import { trackEvent } from '../lib/analytics';
import { EditorialImage } from '../components/EditorialImage';

interface ArticleSummary {
  id: number;
  slug: string;
  title: string;
  category: string;
  content_type: string;
  summary: string;
  reading_time_minutes: number;
  key_takeaways: string[];
  author_name: string;
  published_at: string;
}

interface ArticleDetail extends ArticleSummary {
  body_markdown: string;
}

interface GlossaryTerm {
  id: number;
  slug: string;
  term: string;
  category: string;
  definition: string;
  practical_example: string;
}

interface FaqItem {
  id: number;
  category: string;
  question: string;
  answer: string;
}

function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[#101D30]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SafeArticleBody({ markdown }: { markdown: string }) {
  const blocks = useMemo(() => markdown.split(/\n\n+/).map((b) => b.trim()).filter(Boolean), [markdown]);

  return (
    <div className="space-y-5 text-[15px] leading-relaxed text-[#334155]">
      {blocks.map((block, idx) => {
        if (block.startsWith('### ')) {
          return (
            <h3 key={idx} className="font-serif text-xl font-medium text-[#101D30] pt-3">
              {block.slice(4)}
            </h3>
          );
        }
        if (block.startsWith('## ')) {
          return (
            <h2 key={idx} className="font-serif text-2xl font-medium text-[#101D30] pt-4 border-t border-[#E2DDD3]">
              {block.slice(3)}
            </h2>
          );
        }
        const lines = block.split('\n');
        if (lines.every((l) => l.trim().startsWith('- ') || l.trim().startsWith('* '))) {
          return (
            <ul key={idx} className="space-y-2.5 pl-5 list-disc marker:text-[#365B78]">
              {lines.map((line, i) => (
                <li key={i}>{renderInlineBold(line.trim().slice(2))}</li>
              ))}
            </ul>
          );
        }
        if (lines.every((l) => /^\d+\.\s/.test(l.trim()))) {
          return (
            <ol key={idx} className="space-y-2.5 pl-5 list-decimal marker:text-[#365B78] marker:font-mono marker:text-xs">
              {lines.map((line, i) => (
                <li key={i}>{renderInlineBold(line.trim().replace(/^\d+\.\s/, ''))}</li>
              ))}
            </ol>
          );
        }
        return <p key={idx}>{renderInlineBold(block)}</p>;
      })}
    </div>
  );
}

export function EducationCentrePage() {
  usePageMeta(
    'Trader Education Centre',
    'Independent financial markets education, broker verification guides, risk management primers, and regulatory literacy.'
  );

  const [articles, setArticles] = useState<ArticleSummary[]>([]);
  const [category, setCategory] = useState('');
  const [contentType, setContentType] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (contentType) params.set('type', contentType);
    setLoading(true);
    apiGet<{ articles?: ArticleSummary[] }>(`/api/public/education?${params.toString()}`)
      .then((res) => setArticles(asArray(res?.articles)))
      .catch(() => setArticles([]))
      .finally(() => setLoading(false));
  }, [category, contentType]);

  const categories = [
    '',
    'Regulation & Safety',
    'Product Mechanics',
    'Risk Management',
    'Trading Costs',
    'Platform Literacy',
    'Trader Protection',
  ];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
      {/* Header split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pb-10 border-b border-[#E2DDD3] items-end">
        <div className="lg:col-span-7">
          <div className="flex items-center gap-2.5 mb-3">
            <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
            <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#365B78]">
              Independent Financial Education
            </p>
          </div>
          <h1 className="font-serif text-4xl sm:text-5xl text-[#101D30] tracking-tight leading-[1.08]">
            Trader Education Centre
          </h1>
          <p className="mt-4 text-base text-[#334155] max-w-2xl leading-relaxed">
            Evidence-based guides on how brokerage regulation works, how spreads and financing costs compound, and how to separate product ownership from leveraged derivatives. Educational material only — never investment advice.
          </p>
          <div className="mt-6 flex flex-wrap gap-6 text-sm">
            <Link to="/trader-protection" className="text-[#365B78] hover:text-[#101D30] font-medium hover:underline inline-flex items-center gap-1.5 transition-colors">
              Trader Protection Centre <ArrowRight className="w-4 h-4" />
            </Link>
            <Link to="/glossary" className="text-[#365B78] hover:text-[#101D30] font-medium hover:underline inline-flex items-center gap-1.5 transition-colors">
              Financial Glossary <ArrowRight className="w-4 h-4" />
            </Link>
            <Link to="/faq" className="text-[#365B78] hover:text-[#101D30] font-medium hover:underline inline-flex items-center gap-1.5 transition-colors">
              Frequently Asked Questions <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
        <div className="lg:col-span-5">
          <EditorialImage
            src={YMG_IMAGES.educationDesk}
            alt="Financial research desk with notebooks and market reference materials"
            className="w-full h-56 object-cover rounded-xl border border-[#E2DDD3] shadow-[0_12px_28px_-14px_rgba(16,29,48,0.18)]"
          />
        </div>
      </div>

      {/* Filters */}
      <div className="py-6 border-b border-[#E2DDD3] flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-5 text-sm">
          {categories.map((cat) => (
            <button
              key={cat || 'all'}
              type="button"
              onClick={() => setCategory(cat)}
              className={`pb-1 transition-colors cursor-pointer ${
                category === cat
                  ? 'text-[#101D30] font-semibold border-b-2 border-[#C4A269]'
                  : 'text-[#5A6577] hover:text-[#101D30]'
              }`}
            >
              {cat || 'All Topics'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="edu-type-select" className="text-[#5A6577] uppercase font-mono">
            Format
          </label>
          <select
            id="edu-type-select"
            value={contentType}
            onChange={(e) => setContentType(e.target.value)}
            className="border border-[#D8D2C6] bg-white rounded-lg px-3 py-1.5 text-sm text-[#101D30] focus:border-[#365B78]"
          >
            <option value="">All formats</option>
            <option value="guide">Guide</option>
            <option value="article">Article</option>
            <option value="tutorial">Tutorial</option>
            <option value="protection">Trader Protection</option>
          </select>
        </div>
      </div>

      {/* Articles list */}
      {loading ? (
        <p className="py-12 text-sm text-[#5A6577]">Loading published educational material...</p>
      ) : articles.length === 0 ? (
        <div className="py-12 border-b border-[#E2DDD3]">
          <p className="text-sm text-[#5A6577]">No published articles match the selected filter.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 py-10">
          {articles.map((article) => (
            <article key={article.id} className="ymg-card ymg-card-interactive p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-[#5A6577]">
                  {article.category} · {article.content_type} · {article.reading_time_minutes} min read
                </p>
                <h2 className="mt-2 font-serif text-xl font-medium text-[#101D30] leading-snug">
                  <Link to={`/education/${article.slug}`} className="hover:text-[#365B78] transition-colors">
                    {article.title}
                  </Link>
                </h2>
                <p className="mt-3 text-sm text-[#334155] leading-relaxed">{article.summary}</p>
              </div>
              <div className="mt-5 pt-4 border-t border-[#EFECE5] flex items-center justify-between text-xs text-[#5A6577]">
                <span>{article.author_name}</span>
                <Link
                  to={`/education/${article.slug}`}
                  className="text-[#365B78] hover:text-[#101D30] font-medium hover:underline inline-flex items-center gap-1 transition-colors"
                >
                  Read guide <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function ArticleDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<{
    article: ArticleDetail;
    related: Array<{ slug: string; title: string; category: string; reading_time_minutes: number }>;
  } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!slug) return;
    setError('');
    apiGet<{
      article: ArticleDetail;
      related: Array<{ slug: string; title: string; category: string; reading_time_minutes: number }>;
    }>(`/api/public/education/${slug}`)
      .then((res) => {
        setData(res);
        if (res?.article?.slug) {
          trackEvent('education_article_view', {
            article_slug: res.article.slug,
            content_category: res.article.category || 'education',
            content_type: res.article.content_type || 'article',
            reading_time_minutes: res.article.reading_time_minutes || 0,
          });
        }
      })
      .catch((err) => setError(err.message));
  }, [slug]);

  usePageMeta(
    data?.article?.title || 'Educational Guide',
    data?.article?.summary || 'Independent financial markets education from Your Market Gateway.'
  );

  if (error) {
    return (
      <div className="max-w-[900px] mx-auto px-4 sm:px-6 py-16">
        <p className="text-sm text-[#B42318] mb-4">{error}</p>
        <Link to="/education" className="text-sm text-[#365B78] hover:underline inline-flex items-center gap-1.5">
          <ArrowLeft className="w-4 h-4" /> Return to Education Centre
        </Link>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="max-w-[900px] mx-auto px-4 sm:px-6 py-16 text-sm text-[#5A6577]">
        Loading guide...
      </div>
    );
  }

  const { article, related } = data;

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="mb-8">
        <Link
          to="/education"
          className="text-xs font-mono uppercase tracking-wider text-[#5A6577] hover:text-[#365B78] inline-flex items-center gap-1.5 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Education Centre
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
        <article className="lg:col-span-8">
          <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#365B78]">
            {article.category} · {article.content_type} · {article.reading_time_minutes} min read
          </p>
          <h1 className="mt-3 font-serif text-3xl sm:text-4xl text-[#101D30] tracking-tight leading-tight">
            {article.title}
          </h1>
          <p className="mt-4 text-base text-[#334155] leading-relaxed">{article.summary}</p>
          <div className="mt-5 pb-6 border-b border-[#E2DDD3] flex flex-wrap gap-x-6 gap-y-1 text-xs text-[#5A6577] font-mono">
            <span>Author: {article.author_name}</span>
            <span>Published: {article.published_at?.slice(0, 10) || 'Verified edition'}</span>
            <span>Status: Educational Information Only</span>
          </div>

          {article.key_takeaways && article.key_takeaways.length > 0 && (
            <div className="my-8 ymg-card border-t-2 border-t-[#C4A269] p-6">
              <p className="text-xs font-mono uppercase tracking-wider text-[#365B78] mb-3">
                Key Research Takeaways
              </p>
              <ul className="space-y-2 text-sm text-[#334155] list-disc pl-5 marker:text-[#365B78]">
                {article.key_takeaways.map((point, idx) => (
                  <li key={idx}>{point}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-6">
            <SafeArticleBody markdown={article.body_markdown} />
          </div>

          <div className="mt-10 rounded-xl border border-[#E2DDD3] bg-[#EFECE5]/80 p-5 text-xs text-[#334155] leading-relaxed">
            <strong className="text-[#101D30]">Educational Notice:</strong> This material is published by Your Market Gateway (Topquest Limited, United Kingdom) solely for independent educational and informational purposes. It does not constitute financial, investment, tax, or legal advice, nor a recommendation to open an account or trade any financial instrument.
          </div>
        </article>

        <aside className="lg:col-span-4 space-y-8">
          <div className="border-t-2 border-[#C4A269] pt-5">
            <p className="text-xs font-mono uppercase tracking-wider text-[#5A6577] mb-4">
              Further Reading
            </p>
            <div className="space-y-5">
              {related.map((item) => (
                <div key={item.slug} className="border-b border-[#E2DDD3] pb-4 last:border-b-0">
                  <p className="text-[11px] font-mono uppercase text-[#5A6577]">
                    {item.category} · {item.reading_time_minutes} min
                  </p>
                  <Link
                    to={`/education/${item.slug}`}
                    className="mt-1 block font-serif text-base text-[#101D30] hover:text-[#365B78] transition-colors"
                  >
                    {item.title}
                  </Link>
                </div>
              ))}
            </div>
          </div>

          <div className="ymg-card p-6">
            <p className="text-xs font-mono uppercase tracking-wider text-[#5A6577] mb-2">
              Apply What You Learned
            </p>
            <h3 className="font-serif text-lg text-[#101D30]">Verify a Broker’s Legal Entity</h3>
            <p className="mt-2 text-sm text-[#334155] leading-relaxed">
              Check which exact legal entity, regulator, and compensation scheme applies to your country of residence before depositing funds.
            </p>
            <div className="mt-4 flex flex-col gap-2 text-sm">
              <Link to="/find-a-broker" className="text-[#365B78] hover:text-[#101D30] font-medium hover:underline inline-flex items-center gap-1 transition-colors">
                Open Guided Broker Discovery <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/regulators" className="text-[#365B78] hover:text-[#101D30] font-medium hover:underline inline-flex items-center gap-1 transition-colors">
                Browse Official Regulatory Registers <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export function TraderProtectionPage() {
  usePageMeta(
    'Trader Protection Centre',
    'How to verify broker licences on official regulatory registers, recognise clone firms and unregulated offshore solicitation, and check investor compensation coverage.'
  );

  const [articles, setArticles] = useState<ArticleSummary[]>([]);

  useEffect(() => {
    apiGet<{ articles?: ArticleSummary[] }>('/api/public/education?type=protection')
      .then((res) => setArticles(asArray(res?.articles)))
      .catch(() => setArticles([]));
  }, []);

  const verificationSteps = [
    {
      step: '01',
      title: 'Identify the exact contracting legal entity',
      body: 'Global broker brands operate multiple separate companies across different jurisdictions. Read the footer and client agreement on the account-opening screen to confirm the exact legal company name—not merely the brand logo.',
    },
    {
      step: '02',
      title: 'Search the regulator’s official public register independently',
      body: 'Do not rely solely on licence badges or links hosted on a broker website. Navigate directly to the authority’s register (e.g. FCA, ASIC, MAS, CySEC, FINRA BrokerCheck, NFA BASIC) and match the licence number, firm name, and authorised domain.',
    },
    {
      step: '03',
      title: 'Check permissions and product scope',
      body: 'A representative office registration, payment licence, or general company incorporation certificate does not authorise a firm to issue retail derivatives or hold client trading funds.',
    },
    {
      step: '04',
      title: 'Verify clone-firm warnings and withdrawal rules',
      body: 'Cross-check official regulator warning lists for clone websites impersonating legitimate firms. Confirm client money segregation terms, negative balance protection, and whether an investor compensation scheme applies to your specific entity.',
    },
  ];

  const redFlags = [
    'Guaranteed returns, risk-free trading algorithms, or managed account promises with fixed monthly yields.',
    'Pressure to fund an account quickly via cryptocurrency wallets, wire transfers to unrelated third-party companies, or remote desktop software.',
    'Refusal to process withdrawals unless an upfront "tax", "release fee", or "liquidity deposit" is paid separately.',
    'Claiming "global regulation" while onboarding residents into an lightly supervised offshore entity with no retail investor compensation.',
    'Solicitation via unsolicited messaging groups impersonating regulated analysts or well-known financial brands.',
  ];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="pb-10 border-b border-[#E2DDD3] max-w-3xl">
        <div className="flex items-center gap-2.5 mb-3">
          <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
          <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#B42318]">
            Consumer Safeguards & Regulatory Literacy
          </p>
        </div>
        <h1 className="font-serif text-4xl sm:text-5xl text-[#101D30] tracking-tight leading-[1.08]">
          Trader Protection Centre
        </h1>
        <p className="mt-4 text-base text-[#334155] leading-relaxed">
          Practical verification protocols for confirming whether a financial broker is genuinely authorised in your jurisdiction, detecting clone firms, and understanding the boundaries of statutory investor protection.
        </p>
      </div>

      {/* 4-step verification checklist */}
      <section className="py-12 border-b border-[#E2DDD3]">
        <div className="flex items-center gap-2 mb-6">
          <ShieldCheck className="w-5 h-5 text-[#146C43]" />
          <h2 className="font-serif text-2xl text-[#101D30]">Four-Step Independent Verification Protocol</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {verificationSteps.map((item) => (
            <div key={item.step} className="ymg-card border-t-2 border-t-[#C4A269]/75 p-6">
              <p className="font-mono text-xs text-[#365B78] mb-2">STEP {item.step}</p>
              <h3 className="font-serif text-lg text-[#101D30]">{item.title}</h3>
              <p className="mt-2.5 text-sm text-[#334155] leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Red flags */}
      <section className="py-12 border-b border-[#E2DDD3] grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5">
          <div className="flex items-center gap-2 mb-3">
            <ShieldAlert className="w-5 h-5 text-[#B42318]" />
            <h2 className="font-serif text-2xl text-[#101D30]">Common Scam & Clone-Firm Warning Signs</h2>
          </div>
          <p className="text-sm text-[#334155] leading-relaxed">
            If a trading platform displays any of these characteristics, pause all transfers immediately and check the official warning register published by your domestic financial regulator.
          </p>
          <div className="mt-6">
            <Link
              to="/regulators"
              className="inline-flex items-center gap-2 bg-[#101D30] text-white px-5 py-2.5 text-sm font-medium hover:bg-[#365B78] rounded-lg transition-colors"
            >
              Inspect Official Regulatory Registers <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
        <div className="lg:col-span-7">
          <ul className="divide-y divide-[#EFECE5] ymg-card overflow-hidden">
            {redFlags.map((flag, idx) => (
              <li key={idx} className="p-4 text-sm text-[#334155] flex items-start gap-3">
                <span className="font-mono text-xs text-[#B42318] pt-0.5 tabular-nums">0{idx + 1}</span>
                <span>{flag}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Protection briefings */}
      {articles.length > 0 && (
        <section className="py-12">
          <h2 className="font-serif text-2xl text-[#101D30] mb-6">Protection Briefings & Guides</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {articles.map((a) => (
              <div key={a.id} className="ymg-card ymg-card-interactive p-6">
                <p className="text-xs font-mono uppercase text-[#5A6577]">
                  {a.category} · {a.reading_time_minutes} min read
                </p>
                <h3 className="mt-2 font-serif text-xl text-[#101D30]">
                  <Link to={`/education/${a.slug}`} className="hover:text-[#365B78] transition-colors">
                    {a.title}
                  </Link>
                </h3>
                <p className="mt-2 text-sm text-[#334155] leading-relaxed">{a.summary}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function GlossaryPage() {
  usePageMeta(
    'Financial & Regulatory Glossary',
    'Clear definitions of brokerage, regulatory, trading cost, margin, and investor protection terminology.'
  );

  const [terms, setTerms] = useState<GlossaryTerm[]>([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');

  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (category) params.set('category', category);
    apiGet<{ terms?: GlossaryTerm[] }>(`/api/public/glossary?${params.toString()}`)
      .then((res) => setTerms(asArray(res?.terms)))
      .catch(() => setTerms([]));
  }, [query, category]);

  const categories = ['', 'Regulation', 'Trading Mechanics', 'Costs & Execution', 'Consumer Protection', 'Instruments'];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="pb-8 border-b border-[#E2DDD3] max-w-3xl">
        <div className="flex items-center gap-2.5 mb-3">
          <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
          <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#365B78]">
            Reference Dictionary
          </p>
        </div>
        <h1 className="font-serif text-4xl text-[#101D30] tracking-tight">
          Financial & Regulatory Glossary
        </h1>
        <p className="mt-3 text-base text-[#334155] leading-relaxed">
          Plain-language explanations of brokerage structures, regulatory protections, order execution, and trading cost terminology.
        </p>
      </div>

      <div className="py-6 border-b border-[#E2DDD3] flex flex-col md:flex-row gap-4 md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#5A6577] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter terms (e.g. leverage, segregation, CFD, FSCS)..."
            className="w-full pl-9 pr-3 py-2 border border-[#D8D2C6] rounded-lg bg-white text-sm text-[#101D30] focus:outline-none focus:border-[#365B78] transition-colors"
          />
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          {categories.map((cat) => (
            <button
              key={cat || 'all'}
              type="button"
              onClick={() => setCategory(cat)}
              className={`cursor-pointer pb-0.5 transition-colors ${
                category === cat
                  ? 'text-[#101D30] font-semibold border-b-2 border-[#C4A269]'
                  : 'text-[#5A6577] hover:text-[#101D30]'
              }`}
            >
              {cat || 'All'}
            </button>
          ))}
        </div>
      </div>

      <div className="divide-y divide-[#E2DDD3]">
        {terms.map((t) => (
          <div key={t.id} className="py-6 grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4">
              <h2 className="font-serif text-xl text-[#101D30]">{t.term}</h2>
              <p className="mt-1 text-xs font-mono uppercase text-[#365B78]">{t.category}</p>
            </div>
            <div className="lg:col-span-8 space-y-2">
              <p className="text-sm text-[#334155] leading-relaxed">{t.definition}</p>
              {t.practical_example && (
                <p className="text-xs text-[#5A6577] leading-relaxed">
                  <strong className="text-[#101D30]">Practical context:</strong> {t.practical_example}
                </p>
              )}
            </div>
          </div>
        ))}
        {terms.length === 0 && (
          <p className="py-12 text-sm text-[#5A6577]">No glossary terms match your search.</p>
        )}
      </div>
    </div>
  );
}

export function FaqPage() {
  usePageMeta(
    'Frequently Asked Questions',
    'Answers about Your Market Gateway methodology, broker entity verification, regulatory coverage, and commercial independence.'
  );

  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);

  useEffect(() => {
    apiGet<{ faqs?: FaqItem[] }>('/api/public/faqs')
      .then((res) => {
        const list = asArray<FaqItem>(res?.faqs);
        setFaqs(list);
        if (list.length > 0) setOpenId(list[0].id);
      })
      .catch(() => setFaqs([]));
  }, []);

  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="pb-8 border-b border-[#E2DDD3]">
        <div className="flex items-center gap-2.5 mb-3">
          <span className="ymg-gold-rule shrink-0" aria-hidden="true" />
          <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#365B78]">
            Platform & Research Reference
          </p>
        </div>
        <h1 className="font-serif text-4xl text-[#101D30] tracking-tight">
          Frequently Asked Questions
        </h1>
        <p className="mt-3 text-base text-[#334155] leading-relaxed">
          How Your Market Gateway verifies broker entities, separates editorial research from future commercial links, and handles country-specific regulatory restrictions.
        </p>
      </div>

      <div className="divide-y divide-[#EFECE5] ymg-card px-6 mt-6">
        {faqs.map((faq) => {
          const isOpen = openId === faq.id;
          return (
            <div key={faq.id} className="py-5">
              <button
                type="button"
                onClick={() => setOpenId(isOpen ? null : faq.id)}
                className="w-full flex items-start justify-between gap-4 text-left cursor-pointer"
                aria-expanded={isOpen}
              >
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-[#365B78] mb-1">
                    {faq.category}
                  </p>
                  <h2 className="font-serif text-lg text-[#101D30]">{faq.question}</h2>
                </div>
                {isOpen ? (
                  <ChevronUp className="w-5 h-5 text-[#C4A269] shrink-0 mt-1" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-[#5A6577] shrink-0 mt-1" />
                )}
              </button>
              {isOpen && (
                <p className="mt-3 text-sm text-[#334155] leading-relaxed pr-8">{faq.answer}</p>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-10 ymg-card border-t-2 border-t-[#C4A269] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <BookOpen className="w-5 h-5 text-[#365B78] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-[#101D30]">Have a factual correction or research inquiry?</p>
            <p className="text-xs text-[#5A6577] mt-0.5">
              Submit regulatory updates, broken register links, or broker inquiries to our research desk.
            </p>
          </div>
        </div>
        <Link
          to="/contact"
          className="text-sm font-medium text-[#365B78] hover:text-[#101D30] hover:underline shrink-0 inline-flex items-center gap-1 transition-colors"
        >
          Contact YMG <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
