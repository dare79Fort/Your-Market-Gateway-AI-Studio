import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BookOpen, ExternalLink, X } from 'lucide-react';
import type { ToolCatalogItem } from '../../../shared/tools/catalog';
import type { GuideWorkedExample, ToolGuideContent } from '../../../shared/tools/guides';
import { ToolGuideRenderer } from './ToolGuideRenderer';

export function ToolGuideDrawer({
  open,
  onClose,
  tool,
  guide,
  onLoadExample,
}: {
  open: boolean;
  onClose: () => void;
  tool: ToolCatalogItem;
  guide: ToolGuideContent;
  onLoadExample?: (example: GuideWorkedExample) => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#101D30]/55 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ymg-guide-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl bg-[#FCFBF9] h-full flex flex-col shadow-2xl border-l border-[#D8D2C6]">
        {/* Sticky Drawer Header */}
        <div className="px-5 sm:px-7 py-4 bg-[#101D30] text-white border-b border-[#365B78] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#E5CFA3] flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              <span>How to Use This Tool · Inputs Preserved</span>
            </p>
            <h2
              id="ymg-guide-drawer-title"
              className="font-serif text-lg sm:text-xl font-semibold text-white truncate mt-0.5"
            >
              {guide.seoTitle}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={`/tools/${tool.slug}/guide`}
              onClick={onClose}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E5CFA3] border border-[#365B78] hover:bg-[#365B78]/40 rounded-lg transition-colors whitespace-nowrap"
            >
              <span>Full Guide Page</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Close guide and return to calculator"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#101D30] bg-[#E5CFA3] hover:bg-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          </div>
        </div>

        {/* Scrollable Documentation Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6">
          <ToolGuideRenderer
            tool={tool}
            guide={guide}
            variant="drawer"
            idPrefix="drawer-guide"
            onLoadExample={
              onLoadExample
                ? (ex) => {
                    onLoadExample(ex);
                    onClose();
                  }
                : undefined
            }
          />
        </div>

        {/* Sticky Footer Bar */}
        <div className="px-5 sm:px-7 py-3.5 bg-white border-t border-[#E2DDD3] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#101D30] hover:bg-[#365B78] rounded-lg transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Calculator (Inputs Kept)</span>
          </button>

          <div className="flex items-center gap-4 text-xs font-medium">
            <Link
              to={`/tools/${tool.slug}/guide`}
              onClick={onClose}
              className="text-[#365B78] hover:text-[#101D30] underline decoration-[#C4A269] underline-offset-4"
            >
              Open Full Guide Page
            </Link>
            <Link
              to="/tools/guides"
              onClick={onClose}
              className="text-[#5A6577] hover:text-[#101D30]"
            >
              Help Centre
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
