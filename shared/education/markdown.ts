// Deliberately small, shared Markdown subset for trusted editorial text stored by
// the CMS. Both renderers must treat labels and ordinary text as text, not HTML.
import { CANONICAL_ORIGIN } from '../seo/urls.ts';

export type EducationInline =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; children: EducationInline[] }
  | { kind: 'link'; text: string; href: string };

export type EducationBlock =
  | { kind: 'heading'; level: 2 | 3; content: EducationInline[] }
  | { kind: 'paragraph'; content: EducationInline[] }
  | { kind: 'list'; ordered: boolean; items: EducationInline[][] };

// Only explicit HTTPS links and same-origin root-relative paths are supported.
// Never allow protocol-relative URLs, credentials, raw control characters, or
// arbitrary URI schemes. URL validation is shared by React and Worker HTML.
export function safeEducationHref(href: string): string | null {
  if (!href || /[\s\\<>"'\u0000-\u001f\u007f-\u009f]/u.test(href)) return null;
  const rootRelative = href.startsWith('/') && !href.startsWith('//');
  if (!rootRelative && !/^https:\/\/[^/]/i.test(href)) return null;
  try {
    const url = new URL(href, CANONICAL_ORIGIN);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return null;
    if (rootRelative && url.origin !== CANONICAL_ORIGIN) return null;
    return href;
  } catch {
    return null;
  }
}

export function parseEducationInline(text: string): EducationInline[] {
  const tokens: EducationInline[] = [];
  // Support strong text and labelled links with a URL (including one level of
  // balanced parentheses). Images, arbitrary HTML and other Markdown features
  // remain literal text; rejected links remain inert text.
  const pattern = /\*\*([^*\r\n]+)\*\*|(!?)\[([^\[\]\r\n]+)\]\(((?:[^\s()]|\([^\s()]*\))+)\)/g;
  let offset = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index!;
    if (index > offset) tokens.push({ kind: 'text', text: text.slice(offset, index) });
    if (match[1] !== undefined) {
      tokens.push({ kind: 'strong', children: parseEducationInline(match[1]) });
    } else {
      const href = match[2] === '!' ? null : safeEducationHref(match[4]);
      if (href) tokens.push({ kind: 'link', text: match[3], href });
      else tokens.push({ kind: 'text', text: match[0] });
    }
    offset = index + match[0].length;
  }
  if (offset < text.length) tokens.push({ kind: 'text', text: text.slice(offset) });
  return tokens;
}

export function parseEducationMarkdown(markdown: string): EducationBlock[] {
  return markdown.replace(/\r\n?/g, '\n').split(/\n[\t ]*\n+/)
    .map(block => block.trim()).filter(Boolean).map(block => {
      if (block.startsWith('### ')) {
        return { kind: 'heading', level: 3, content: parseEducationInline(block.slice(4)) };
      }
      if (block.startsWith('## ')) {
        return { kind: 'heading', level: 2, content: parseEducationInline(block.slice(3)) };
      }
      const lines = block.split('\n').map(line => line.trim());
      if (lines.every(line => /^[-*] /.test(line))) {
        return { kind: 'list', ordered: false, items: lines.map(line => parseEducationInline(line.slice(2))) };
      }
      if (lines.every(line => /^\d+\.\s/.test(line))) {
        return { kind: 'list', ordered: true, items: lines.map(line => parseEducationInline(line.replace(/^\d+\.\s/, ''))) };
      }
      return { kind: 'paragraph', content: parseEducationInline(block) };
    });
}
