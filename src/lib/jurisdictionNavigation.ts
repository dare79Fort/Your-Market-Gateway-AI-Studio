export interface JurisdictionRouteEntry {
  iso2: string;
  slug: string;
  name?: string;
}

/**
 * Extracts the country detail slug if `pathname` is a `/countries/:slug` route.
 * Returns `null` for the `/countries` index route and all non-country routes.
 */
export function extractCountryDetailSlug(pathname: string): string | null {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  const match = normalized.match(/^\/countries\/([^/]+)$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/**
 * Resolves the target `/countries/{slug}` URL when the user changes the global
 * jurisdiction selector.
 *
 * - On `/countries/:slug` detail pages: returns `/countries/${encodeURIComponent(slug)}`
 *   using the canonical slug from the jurisdiction registry (or `null` if already on
 *   that exact canonical slug or if no registry entry matches the ISO2 code).
 * - On all other routes (`/`, `/countries`, `/brokers`, `/brokers/:slug`, `/compare`,
 *   `/find-a-broker`, `/regulators`, `/tools`, etc.): returns `null` so the user stays
 *   on the current route while jurisdiction-specific data refreshes in place.
 */
export function resolveJurisdictionNavigationTarget(
  pathname: string,
  nextIso2: string,
  jurisdictions: readonly JurisdictionRouteEntry[]
): string | null {
  const currentSlug = extractCountryDetailSlug(pathname);
  if (!currentSlug) return null;

  const normalizedIso2 = nextIso2.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalizedIso2)) return null;

  const target = jurisdictions.find(
    (j) => String(j.iso2 || '').trim().toUpperCase() === normalizedIso2
  );
  if (!target || !target.slug) return null;

  const canonicalSlug = target.slug.trim();
  if (!canonicalSlug || currentSlug === canonicalSlug) return null;

  return `/countries/${encodeURIComponent(canonicalSlug)}`;
}
