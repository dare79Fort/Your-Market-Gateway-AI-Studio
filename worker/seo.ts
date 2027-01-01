import { educationCategoryLabel } from '../shared/education/categories.ts';
import { CANONICAL_ORIGIN, canonicalPath, canonicalUrl } from '../shared/seo/urls.ts';
import { TOOL_CATALOG, getToolBySlug } from '../shared/tools/catalog.ts';
import { getToolGuideBySlug } from '../shared/tools/guides/index.ts';
import type { YmgAsyncDb } from './db.ts';
import { parseEducationMarkdown, type EducationInline } from '../shared/education/markdown.ts';

type Page = {
  title: string;
  description: string;
  sections?: [string, string][];
  articleMarkdown?: string;
  links?: [string, string][];
  noindex?: boolean;
  redirect?: string;
};
type Row = Record<string, string>;
const directories: Record<string, [string, string, string]> = {
  '/brokers': ['Financial Broker Directory', 'Compare published brokers and their legal entities, regulatory licences and eligibility by jurisdiction.', "SELECT slug, name AS label FROM brokers WHERE publication_status='published' AND admission_status!='research_candidate' ORDER BY name"],
  '/countries': ['Countries & Jurisdictions', 'Explore country-specific financial regulation, broker access, leverage limits and investor protection.', "SELECT slug, name AS label FROM jurisdictions WHERE publication_status='published' AND research_status NOT IN ('discovered','research_only') ORDER BY name"],
  '/regulators': ['Financial Regulators', 'Explore financial regulators, official registers, licensing frameworks and consumer protection.', "SELECT slug, official_name AS label FROM regulators ORDER BY official_name"],
  '/products': ['Financial Products', 'Understand financial product mechanics, ownership distinctions, regulatory considerations and principal risks.', "SELECT slug, name AS label FROM financial_products ORDER BY name"],
  '/education': ['Financial Markets Education', 'Explore independent financial markets education, trading risk, regulatory verification and broker research guides.', "SELECT slug, title AS label FROM education_articles WHERE publication_status='published' ORDER BY title"],
};
const staticPages: Record<string, [string, string]> = {
  '/': ['Global Financial Broker Discovery & Regulatory Research', 'Compare financial brokers by jurisdiction, verified legal entity, regulatory licence, and consumer protection with Your Market Gateway.'],
  '/find-a-broker': ['Find a Broker', 'Research financial brokers by country and product, including eligibility, regulatory status and material restrictions.'],
  '/compare': ['Compare Brokers', 'Compare broker legal entities, regulatory licences, product availability and consumer protections side by side.'],
  '/platforms': ['Trading Platforms', 'Explore trading platforms, their features, supported operating systems and broker availability.'],
  '/tools': ["Traders’ Toolkit", 'Explore trading calculators for risk, position sizing, pip value, financing, margin and currency conversion.'],
  '/tools/guides': ["Traders’ Toolkit Help Centre", 'Step-by-step guides, formulas, worked examples and methodology for trading calculators.'],
  '/trader-protection': ['Trader Protection', 'Learn about financial market risks, regulatory verification, investor protections and warning signs.'],
  '/glossary': ['Financial Markets Glossary', 'Explore definitions of financial market, trading, regulatory and risk management terms.'],
  '/faq': ['Frequently Asked Questions', 'Answers to common questions about broker research, regulatory verification, eligibility and Your Market Gateway.'],
  '/about': ['About Your Market Gateway', 'Learn about Your Market Gateway, its independent financial broker research and educational approach.'],
  '/methodology': ['Research Methodology', 'Understand the evidence, publication criteria, legal entity mapping and jurisdiction research behind Your Market Gateway.'],
  '/legal/risk-disclosure': ['Risk Disclosure', 'Understand the risks of financial markets, leveraged trading and the limitations of informational broker research.'],
  '/legal/affiliate-disclosure': ['Affiliate Disclosure', 'Learn how Your Market Gateway discloses affiliate relationships and separates commercial arrangements from research.'],
  '/legal/privacy': ['Privacy Policy', 'Information about the handling of personal data and privacy at Your Market Gateway.'],
  '/legal/terms': ['Terms of Use', 'Terms governing the use of Your Market Gateway’s information, research and educational resources.'],
  '/legal/cookies': ['Cookie Policy', 'Information about cookies and browser storage used by Your Market Gateway.'],
  '/legal/corporate': ['Corporate & Legal Information', 'Corporate and legal information about Your Market Gateway and its operator, Topquest Limited.'],
  '/contact': ['Contact Your Market Gateway', 'Contact the Your Market Gateway team about research, corrections and general enquiries.'],
};
export const STATIC_SITEMAP_PATHS = [
  ...Object.keys(staticPages), ...Object.keys(directories),
  ...TOOL_CATALOG.flatMap(t => [`/tools/${t.slug}`, `/tools/${t.slug}/guide`]),
];
const primaryLinks: [string, string][] = Object.entries(directories).map(([p, v]) => [p, v[0]]);
const text = (v: unknown): string => typeof v === 'string' ? v.trim() : '';
function fields(row: Row, pairs: [string, string][]): [string, string][] {
  return pairs.map(([label, key]): [string, string] => [label, text(row[key])]).filter(([, value]) => value.length > 0);
}
export function isPublicDocument(path: string): boolean {
  return !path.startsWith('/api/') && path !== '/api' && path !== '/admin' &&
    !path.startsWith('/admin/') && (!/\.[a-z0-9]+$/i.test(path) || path === '/index.html');
}
// Only normalise the two production hosts. Preview hosts and API/webhook/referral URLs retain their original behaviour.
export function productionRedirect(url: URL, method: string): string | null {
  if (!['GET', 'HEAD'].includes(method) || !['yourmarketgateway.com', 'www.yourmarketgateway.com'].includes(url.hostname)) return null;
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return null;
  const targetPath = canonicalPath(url.pathname);
  if (url.origin === CANONICAL_ORIGIN && targetPath === url.pathname) return null;
  return CANONICAL_ORIGIN + targetPath + url.search;
}
function page(title: string, description: string, sections?: [string, string][], links?: [string, string][], noindex = false): Page {
  return { title, description, sections, links, noindex };
}
export async function resolvePublicPage(path: string, db?: YmgAsyncDb): Promise<Page | null> {
  const directory = directories[path];
  if (directory) {
    const [title, description, sql] = directory;
    if (!db) throw new Error('Public research database unavailable');
    const rows = await db.all<Row>(sql);
    return page(title, description, [], rows.map(r => [path + '/' + encodeURIComponent(r.slug), r.label]));
  }
  if (staticPages[path]) {
    const [title, description] = staticPages[path];
    if (path === '/tools' || path === '/tools/guides') {
      return page(title, description, [], TOOL_CATALOG.map(t => [`/tools/${t.slug}${path === '/tools/guides' ? '/guide' : ''}`, t.title]));
    }
    if (['/glossary', '/faq', '/platforms'].includes(path)) {
      if (!db) throw new Error('Public research database unavailable');
      const sql = path === '/glossary'
        ? 'SELECT term AS heading, definition AS content FROM glossary_terms ORDER BY term'
        : path === '/faq'
          ? 'SELECT question AS heading, answer AS content FROM faqs WHERE jurisdiction_id IS NULL ORDER BY display_order'
          : 'SELECT name AS heading, description AS content FROM trading_platforms ORDER BY name';
      const rows = await db.all<Row>(sql);
      return page(title, description, rows.map(r => [r.heading, r.content]));
    }
    return page(title, description, [], path === '/' ? [...primaryLinks, ['/tools', 'Traders’ Toolkit'], ['/methodology','Research Methodology']] : primaryLinks);
  }
  const toolMatch = path.match(/^\/tools\/([^/]+)(\/guide)?$/);
  if (toolMatch) {
    const tool = getToolBySlug(toolMatch[1]);
    if (!tool) return null;
    const guide = getToolGuideBySlug(tool.slug);
    if (toolMatch[2]) return guide ? page(guide.seoTitle, guide.seoDescription, [['Calculation methodology', tool.formulaNote]], [[`/tools/${tool.slug}`, tool.title]]) : null;
    return page(tool.title, tool.summary, [['Calculation methodology', tool.formulaNote]], [[`/tools/${tool.slug}/guide`, 'Calculator guide']]);
  }
  const match = path.match(/^\/(brokers|countries|regulators|products|education)\/([^/]+)$/);
  if (!match) return null;
  if (!db) throw new Error('Public research database unavailable');
  const [, kind, slug] = match;
  if (kind === 'brokers') {
    const r = await db.get<Row>("SELECT name, overview, headquarters, info_limitations, admission_status FROM brokers WHERE slug=? AND publication_status='published'", slug);
    return r ? page(r.name + ' Broker Profile & Legal Entities', text(r.overview) || `Research on ${r.name}: legal entities, licences and jurisdiction eligibility.`, fields(r, [['Headquarters','headquarters'], ['Information limitations','info_limitations']]), [['/brokers','Broker directory']], r.admission_status === 'research_candidate') : null;
  }
  if (kind === 'countries') {
    const r = await db.get<Row>("SELECT slug, name, official_name, local_currency, forex_regulation, cfd_regulation, local_licensing_requirements, consumer_protection, investor_compensation, research_status FROM jurisdictions WHERE (slug=? OR UPPER(iso2)=UPPER(?)) AND publication_status='published'", slug, slug);
    if (!r) return null;
    if (r.slug !== slug) return { title: '', description: '', redirect: '/countries/' + encodeURIComponent(r.slug) };
    return page(r.name + ' Financial Regulation & Broker Guide', text(r.forex_regulation) || `Financial regulation and broker research for ${r.name}.`, fields(r, [['Official name','official_name'], ['Local currency','local_currency'], ['CFD regulation','cfd_regulation'], ['Licensing requirements','local_licensing_requirements'], ['Consumer protection','consumer_protection'], ['Investor compensation','investor_compensation']]), [['/countries','Jurisdictions']], ['discovered','research_only'].includes(r.research_status));
  }
  if (kind === 'regulators') {
    const r = await db.get<Row>('SELECT r.official_name, r.abbreviation, r.responsibilities, r.licensing_framework, r.consumer_protection, r.investor_compensation, j.name AS jurisdiction_name FROM regulators r JOIN jurisdictions j ON r.jurisdiction_id=j.id WHERE r.slug=?', slug);
    return r ? page(`${r.abbreviation} (${r.official_name})`, text(r.responsibilities) || `Financial regulatory authority in ${r.jurisdiction_name}.`, fields(r, [['Jurisdiction','jurisdiction_name'], ['Licensing framework','licensing_framework'], ['Consumer protection','consumer_protection'], ['Investor compensation','investor_compensation']]), [['/regulators','Regulatory authorities']]) : null;
  }
  if (kind === 'products') {
    const r = await db.get<Row>('SELECT name, description, ownership_distinction, how_it_works, principal_risks, regulatory_considerations FROM financial_products WHERE slug=?', slug);
    return r ? page(r.name, text(r.description) || `${r.name}: mechanics, risks and regulation.`, fields(r, [['How it works','how_it_works'], ['Ownership','ownership_distinction'], ['Principal risks','principal_risks'], ['Regulatory considerations','regulatory_considerations']]), [['/products','Financial products']]) : null;
  }
  const r = await db.get<Row>("SELECT title, summary, category, author_name, body_markdown FROM education_articles WHERE slug=? AND publication_status='published'", slug);
  return r ? { ...page(r.title, r.summary, fields({ ...r, category: educationCategoryLabel(r.category) }, [['Category','category'], ['Author','author_name']]), [['/education','Education centre']]), articleMarkdown: r.body_markdown } : null;
}
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch]!);
}
function renderEducationInline(tokens: EducationInline[]): string {
  return tokens.map(token => {
    if (token.kind === 'strong') return `<strong>${renderEducationInline(token.children)}</strong>`;
    if (token.kind === 'link') return `<a class="text-[#365B78] underline underline-offset-2 break-words" href="${escapeHtml(token.href)}">${escapeHtml(token.text)}</a>`;
    return escapeHtml(token.text);
  }).join('');
}
function renderEducationArticle(markdown: string): string {
  const blocks = parseEducationMarkdown(markdown).map(block => {
    if (block.kind === 'heading') return `<h${block.level} class="font-semibold mt-4">${renderEducationInline(block.content)}</h${block.level}>`;
    if (block.kind === 'list') {
      const tag = block.ordered ? 'ol' : 'ul';
      return `<${tag} class="pl-5 ${block.ordered ? 'list-decimal' : 'list-disc'}">${block.items.map(item => `<li>${renderEducationInline(item)}</li>`).join('')}</${tag}>`;
    }
    return `<p class="whitespace-pre-line">${renderEducationInline(block.content)}</p>`;
  }).join('');
  return `<article class="mt-6 space-y-5">${blocks}</article>`;
}
// The same first-response HTML is served to visitors and crawlers. React replaces this
// accessible, research-backed initial content after loading; no crawler detection or hidden text.
export function renderPublicHtml(template: string, path: string, p: Page | null): string {
  const title = (p?.title || 'Page Not Found') + ' — Your Market Gateway';
  const description = p?.description || 'The requested published resource could not be found.';
  const canonical = canonicalUrl(path);
  const e = escapeHtml;
  const head = [
    `<title>${e(title)}</title>`,
    `<meta name="description" content="${e(description)}">`,
    `<meta property="og:title" content="${e(title)}">`,
    `<meta property="og:description" content="${e(description)}">`,
    `<meta name="twitter:title" content="${e(title)}">`,
    `<meta name="twitter:description" content="${e(description)}">`,
    ...(p ? [`<link rel="canonical" href="${e(canonical)}">`, `<meta property="og:url" content="${e(canonical)}">`] : []),
    ...(!p || p.noindex ? ['<meta name="robots" content="noindex, follow">'] : []),
  ].join('\n');
  const main = `<main class="max-w-[1280px] mx-auto px-6 py-12"><h1 class="font-serif text-3xl">${e(p?.title || 'Page Not Found')}</h1><p class="mt-4">${e(description)}</p>` +
    (p?.sections || []).map(([label, value]) => `<section class="mt-6"><h2 class="font-semibold">${e(label)}</h2><p class="whitespace-pre-line">${e(value)}</p></section>`).join('') +
    (p?.articleMarkdown !== undefined ? renderEducationArticle(p.articleMarkdown) : '') +
    `<nav aria-label="Related resources" class="mt-6"><ul>${(p?.links || [['/','Home']]).map(([href, label]) => `<li><a href="${e(href)}">${e(label)}</a></li>`).join('')}</ul></nav></main>`;
  return template.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\b[^>]*(?:name|property)\s*=\s*["'](?:description|og:title|og:description|og:url|twitter:title|twitter:description|robots)["'][^>]*>/gi, '')
    .replace(/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/gi, '')
    .replace(/<\/head>/i, () => head + '\n</head>')
    .replace(/<div id="root"><\/div>/i, () => `<div id="root">${main}</div>`);
}
