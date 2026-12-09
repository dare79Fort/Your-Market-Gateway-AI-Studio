import { useEffect } from 'react';

/**
 * Injects a Schema.org JSON-LD <script type="application/ld+json"> into document.head
 * and cleans it up cleanly on unmount or dependency change.
 */
export function useStructuredData(id: string, data: Record<string, unknown> | null) {
  const serialized = data ? JSON.stringify(data) : '';

  useEffect(() => {
    if (typeof document === 'undefined' || !serialized) return;
    const scriptId = `ymg-jsonld-${id}`;
    let el = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!el) {
      el = document.createElement('script');
      el.id = scriptId;
      el.type = 'application/ld+json';
      document.head.appendChild(el);
    }
    el.textContent = serialized;

    return () => {
      const existing = document.getElementById(scriptId);
      if (existing && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }
    };
  }, [id, serialized]);
}
