import { CORPORATE_INFO } from '../corporate.ts';

export const CANONICAL_ORIGIN = CORPORATE_INFO.websiteUrl;
export function canonicalPath(pathname: string): string {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/index.html') return '/';
  if (path === '/traders-toolkit') return '/tools';
  if (path === '/tools/help') return '/tools/guides';
  return path;
}
export function canonicalUrl(pathname: string): string {
  return CANONICAL_ORIGIN + canonicalPath(pathname);
}
