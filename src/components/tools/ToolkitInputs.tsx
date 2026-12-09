import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, HelpCircle, Info, RefreshCw, X } from 'lucide-react';
import {
  INSTRUMENTS,
  SUPPORTED_CURRENCIES,
  getCurrencyDefinition,
  getCurrencySymbol,
  type CurrencyDefinition,
  type InstrumentCategory,
} from '../../../shared/tools/instruments';
import type { ClientFxRateStatus } from '../../lib/tools/useFxRates';

export function ContextualHelpTip({
  label,
  text,
}: {
  label: string;
  text: string;
}) {
  const [open, setOpen] = useState(false);
  const popoverId = useId();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={`Help for ${label}`}
        className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[#5A6577] hover:text-[#101D30] focus:outline-none focus:ring-2 focus:ring-[#C4A269] transition-colors cursor-pointer"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={`Explanation: ${label}`}
          className="absolute left-0 sm:left-auto sm:right-0 top-6 z-40 w-64 sm:w-72 bg-[#101D30] text-[#F8F7F3] border border-[#365B78] rounded-lg p-3 shadow-xl text-[11px] leading-relaxed font-normal"
        >
          <div className="flex items-start justify-between gap-2 mb-1">
            <span className="font-semibold text-[#E5CFA3]">{label}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close help tip"
              className="text-[#CBD5E1] hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[#E2E8F0]">{text}</p>
        </div>
      )}
    </div>
  );
}

export function formatMoney(value: number, currency: string, decimals?: number): string {
  if (!Number.isFinite(value)) return '—';
  const def = getCurrencyDefinition(currency);
  const dec = decimals !== undefined ? decimals : def?.displayDecimals ?? 2;
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const sym = getCurrencySymbol(currency);
  const formatted = abs.toLocaleString('en-GB', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
  return `${sign}${sym}${formatted}`;
}

export function formatNum(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  return value.toLocaleString('en-GB', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function NumberField({
  id,
  label,
  value,
  onChange,
  min,
  max,
  step = 'any',
  suffix,
  prefix,
  hint,
  helpText,
}: {
  id: string;
  label: string;
  value: number | string;
  onChange: (val: number) => void;
  min?: number;
  max?: number;
  step?: number | 'any';
  suffix?: string;
  prefix?: string;
  hint?: string;
  helpText?: string;
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-1.5 mb-1.5">
        <label htmlFor={id} className="block text-xs font-semibold text-[#101D30]">
          {label}
        </label>
        {helpText && <ContextualHelpTip label={label} text={helpText} />}
      </div>
      <div className="relative flex items-center">
        {prefix && (
          <span className="absolute left-3 text-xs font-mono text-[#5A6577] pointer-events-none">
            {prefix}
          </span>
        )}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            onChange(Number.isFinite(parsed) ? parsed : 0);
          }}
          className={`w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg py-2.5 text-sm font-mono tabular-nums text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors ${
            prefix ? 'pl-9' : 'pl-3.5'
          } ${suffix ? 'pr-16' : 'pr-3.5'}`}
        />
        {suffix && (
          <span className="absolute right-3 text-xs font-mono text-[#5A6577] pointer-events-none">
            {suffix}
          </span>
        )}
      </div>
      {hint && <p className="text-[11px] text-[#5A6577] mt-1 leading-snug">{hint}</p>}
    </div>
  );
}

const CURRENCY_REGIONS: Array<CurrencyDefinition['region']> = [
  'Major / G10',
  'Africa & Middle East',
  'Asia-Pacific',
  'Europe & Americas',
];

export function CurrencySelect({
  id,
  label,
  value,
  onChange,
  unavailableCurrencies = [],
  helpText,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (code: string) => void;
  unavailableCurrencies?: string[];
  helpText?: string;
}) {
  const unavailableSet = new Set(unavailableCurrencies.map((c) => c.toUpperCase()));
  return (
    <div>
      <div className="flex items-center justify-between gap-1.5 mb-1.5">
        <label htmlFor={id} className="block text-xs font-semibold text-[#101D30]">
          {label}
        </label>
        {helpText && <ContextualHelpTip label={label} text={helpText} />}
      </div>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3.5 py-2.5 text-sm text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
      >
        {CURRENCY_REGIONS.map((region) => (
          <optgroup key={region} label={region}>
            {SUPPORTED_CURRENCIES.filter((c) => c.region === region).map((c) => {
              const missing = unavailableSet.has(c.code);
              return (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                  {missing ? ' (manual rate needed)' : ''}
                </option>
              );
            })}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

const CATEGORY_LABELS: Record<InstrumentCategory, string> = {
  major_fx: 'Major Forex Pairs',
  minor_fx: 'Minor & Cross Forex Pairs',
  metals: 'Precious Metals',
  indices: 'Equity Indices (CFDs)',
  commodities: 'Energy Commodities',
};

export function InstrumentSelect({
  id,
  label = 'Trading Instrument',
  value,
  onChange,
  helpText,
}: {
  id: string;
  label?: string;
  value: string;
  onChange: (symbol: string) => void;
  helpText?: string;
}) {
  const categories: InstrumentCategory[] = [
    'major_fx',
    'minor_fx',
    'metals',
    'indices',
    'commodities',
  ];
  return (
    <div>
      <div className="flex items-center justify-between gap-1.5 mb-1.5">
        <label htmlFor={id} className="block text-xs font-semibold text-[#101D30]">
          {label}
        </label>
        {helpText && <ContextualHelpTip label={label} text={helpText} />}
      </div>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-[#FCFBF9] border border-[#D8D2C6] rounded-lg px-3.5 py-2.5 text-sm text-[#101D30] focus:bg-white focus:border-[#365B78] transition-colors"
      >
        {categories.map((cat) => (
          <optgroup key={cat} label={CATEGORY_LABELS[cat]}>
            {INSTRUMENTS.filter((i) => i.category === cat).map((inst) => (
              <option key={inst.symbol} value={inst.symbol}>
                {inst.displayName}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  helpText,
}: {
  label?: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  helpText?: string;
}) {
  return (
    <div>
      {label && (
        <div className="flex items-center justify-between gap-1.5 mb-1.5">
          <p className="text-xs font-semibold text-[#101D30]">{label}</p>
          {helpText && <ContextualHelpTip label={label} text={helpText} />}
        </div>
      )}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EFECE5] border border-[#E2DDD3] rounded-lg w-full sm:w-auto">
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`flex-1 sm:flex-initial px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#101D30] text-white shadow-2xs'
                  : 'text-[#334155] hover:text-[#101D30] hover:bg-white/70'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ResultMetricCard({
  label,
  value,
  subtext,
  emphasis = 'default',
}: {
  label: string;
  value: string;
  subtext?: string;
  emphasis?: 'default' | 'primary' | 'positive' | 'caution' | 'negative';
}) {
  const toneStyles: Record<string, string> = {
    default: 'bg-white border-[#E2DDD3] text-[#101D30]',
    primary: 'bg-[#101D30] border-[#101D30] text-white border-t-2 border-t-[#C4A269]',
    positive: 'bg-white border-[#E2DDD3] border-t-2 border-t-[#146C43] text-[#146C43]',
    caution: 'bg-white border-[#E2DDD3] border-t-2 border-t-[#C4A269] text-[#9A5B13]',
    negative: 'bg-white border-[#E2DDD3] border-t-2 border-t-[#B42318] text-[#B42318]',
  };

  return (
    <div className={`border rounded-xl p-4.5 shadow-[0_1px_2px_rgba(16,29,48,0.03)] ${toneStyles[emphasis]}`}>
      <p
        className={`text-xs font-medium ${
          emphasis === 'primary' ? 'text-[#CBD5E1]' : 'text-[#5A6577]'
        }`}
      >
        {label}
      </p>
      <p
        className={`mt-1.5 font-mono text-xl sm:text-2xl font-semibold tabular-nums break-words ${
          emphasis === 'primary' ? 'text-white' : ''
        }`}
      >
        {value}
      </p>
      {subtext && (
        <p
          className={`mt-1 text-[11px] leading-snug ${
            emphasis === 'primary' ? 'text-[#E5CFA3]' : 'text-[#5A6577]'
          }`}
        >
          {subtext}
        </p>
      )}
    </div>
  );
}

export function CopySummaryButton({
  summaryText,
  label = 'Copy Summary',
}: {
  summaryText: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#101D30] bg-white border border-[#D8D2C6] hover:border-[#365B78] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
    >
      {copied ? (
        <>
          <Check className="w-3.5 h-3.5 text-[#146C43]" />
          <span>Copied</span>
        </>
      ) : (
        <>
          <Copy className="w-3.5 h-3.5 text-[#365B78]" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

const STATUS_BADGE: Record<
  ClientFxRateStatus,
  { label: string; tone: string }
> = {
  published_recent: {
    label: 'Published Daily Reference',
    tone: 'text-[#146C43] bg-[#ECFDF3] border-[#ABEFC6]',
  },
  cached: {
    label: 'Cached Reference',
    tone: 'text-[#365B78] bg-[#EEF4F8] border-[#C8DAE8]',
  },
  stale: {
    label: 'Stale Cache — Refresh',
    tone: 'text-[#9A5B13] bg-[#FDF8EE] border-[#E8D5B5]',
  },
  offline_fallback: {
    label: 'Illustrative Offline Fallback',
    tone: 'text-[#9A5B13] bg-[#FDF8EE] border-[#E8D5B5]',
  },
};

export function FxRateSourceStrip({
  sourceLabel,
  asOfDate,
  rateStatus = 'offline_fallback',
  retrievedAt,
  isLive,
  isIllustrativeFallback,
  unavailableCurrencies = [],
  loading,
  onRefresh,
}: {
  sourceLabel: string;
  asOfDate: string;
  rateStatus?: ClientFxRateStatus;
  retrievedAt?: string;
  isLive: boolean;
  isIllustrativeFallback?: boolean;
  unavailableCurrencies?: string[];
  loading: boolean;
  onRefresh: () => void;
}) {
  const badge = STATUS_BADGE[rateStatus] || STATUS_BADGE.offline_fallback;
  const retrievedUtc = retrievedAt
    ? `${retrievedAt.slice(11, 16)} UTC`
    : null;

  return (
    <div className="px-4 py-3 bg-[#F8F7F3] border border-[#E2DDD3] rounded-lg text-xs text-[#5A6577] space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[#101D30]">FX Reference Source:</span>
          <span>{sourceLabel}</span>
          <span
            className={`px-2 py-0.5 text-[11px] font-semibold border rounded ${badge.tone}`}
          >
            {badge.label}
          </span>
          <span className="font-mono text-[#101D30]">{asOfDate}</span>
          {retrievedUtc && (
            <span className="text-[11px] text-[#5A6577]">· fetched {retrievedUtc}</span>
          )}
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 font-medium text-[#365B78] hover:text-[#101D30] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Refreshing…' : 'Refresh Rates'}</span>
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5A6577]">
        <span className="inline-flex items-center gap-1">
          <Info className="w-3 h-3 text-[#365B78] shrink-0" />
          Daily reference rates for educational planning — not executable live broker quotes. Manual price/rate overrides are supported.
        </span>
        {(isIllustrativeFallback || !isLive) && (
          <span className="text-[#9A5B13] font-medium">
            Fallback rates active — verify against your broker before trading.
          </span>
        )}
        {unavailableCurrencies.length > 0 && (
          <span className="text-[#9A5B13]">
            Manual rate required for: {unavailableCurrencies.join(', ')}.
          </span>
        )}
      </div>
    </div>
  );
}

export function RegulatoryLeverageWarning({
  jurisdictionName,
  selectedLeverage,
  jurisdictionCap,
  retailCfdRestricted,
}: {
  jurisdictionName: string;
  selectedLeverage: number;
  jurisdictionCap: number | null;
  retailCfdRestricted: boolean;
}) {
  if (!retailCfdRestricted && !(jurisdictionCap !== null && selectedLeverage > jurisdictionCap)) {
    return null;
  }

  return (
    <div className="bg-[#FDF8EE] border border-[#E8D5B5] rounded-xl p-4 text-xs text-[#7C4A10] flex items-start gap-3">
      <AlertTriangle className="w-4 h-4 shrink-0 text-[#9A5B13] mt-0.5" />
      <div className="space-y-1 leading-relaxed">
        <p className="font-semibold text-[#101D30]">
          Jurisdiction Regulatory Notice — {jurisdictionName}
        </p>
        {retailCfdRestricted ? (
          <p>
            Over-the-counter (OTC) retail CFDs on metals, indices, and commodities are prohibited for retail clients in {jurisdictionName}. Calculations are provided strictly for international educational reference.
          </p>
        ) : (
          <p>
            Your entered leverage (1:{selectedLeverage}) exceeds the standard retail regulatory ceiling of{' '}
            <span className="font-mono font-semibold text-[#101D30]">1:{jurisdictionCap}</span> for this asset class in {jurisdictionName}. Higher leverage is typically restricted to verified professional clients or offshore entities outside local investor protection schemes.
          </p>
        )}
      </div>
    </div>
  );
}
