import React from 'react';

interface YmgLogoProps {
  /** Visual size preset for the architectural gateway emblem */
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Surface variant: 'light' for white/ivory backgrounds, 'dark' for deep navy backgrounds */
  variant?: 'light' | 'dark';
  /** Render the "Your Market Gateway" serif wordmark beside the emblem */
  showWordmark?: boolean;
  /** Optional subtitle displayed below the wordmark (use in hero/footer only, never in top header) */
  subtitle?: string;
  className?: string;
}

const MARK_SIZE_CLASS: Record<NonNullable<YmgLogoProps['size']>, string> = {
  sm: 'w-7 h-7',
  md: 'w-9 h-9',
  lg: 'w-12 h-12',
  xl: 'w-14 h-14',
};

const WORDMARK_SIZE_CLASS: Record<NonNullable<YmgLogoProps['size']>, string> = {
  sm: 'text-base',
  md: 'text-xl',
  lg: 'text-2xl',
  xl: 'text-3xl',
};

export function YmgLogoMark({
  size = 'md',
  variant = 'light',
  className = '',
}: Pick<YmgLogoProps, 'size' | 'variant' | 'className'>) {
  const isDarkSurface = variant === 'dark';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={`${MARK_SIZE_CLASS[size]} shrink-0 ${className}`}
    >
      {/* Architectural seal background */}
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="11"
        fill={isDarkSurface ? '#182B44' : '#101D30'}
      />
      {/* Refined inner hairline frame */}
      <rect
        x="6.5"
        y="6.5"
        width="51"
        height="51"
        rx="7.5"
        stroke={isDarkSurface ? '#4C7699' : '#365B78'}
        strokeWidth="1.25"
      />
      {/* Global meridian & horizon lines inside the portal */}
      <path
        d="M22 44C22 31.5 26.2 22 32 22C37.8 22 42 31.5 42 44"
        stroke="#5782A3"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <path
        d="M18.5 36.5H45.5"
        stroke="#5782A3"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      {/* Sovereign Gateway Arch & Columns */}
      <path
        d="M17.5 48V29.5C17.5 21.4919 23.9919 15 32 15C40.0081 15 46.5 21.4919 46.5 29.5V48"
        stroke="#F8F7F3"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M22.5 48V30C22.5 24.7533 26.7533 20.5 32 20.5C37.2467 20.5 41.5 24.7533 41.5 30V48"
        stroke="#F8F7F3"
        strokeWidth="1.4"
        strokeOpacity="0.72"
      />
      {/* Heritage Gold threshold baseline */}
      <path
        d="M13.5 48H50.5"
        stroke="#C4A269"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Ascending directional chevron inside portal */}
      <path
        d="M26 42.5L32 34L38 42.5"
        stroke="#F8F7F3"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Keystone compass diamond at arch apex */}
      <path
        d="M32 10.5L35.2 14.5L32 18.5L28.8 14.5L32 10.5Z"
        fill="#C4A269"
      />
    </svg>
  );
}

export function YmgLogo({
  size = 'md',
  variant = 'light',
  showWordmark = true,
  subtitle,
  className = '',
}: YmgLogoProps) {
  const isDarkSurface = variant === 'dark';

  return (
    <span className={`inline-flex items-center gap-3 select-none ${className}`}>
      <YmgLogoMark size={size} variant={variant} />
      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className={`font-serif font-semibold tracking-tight whitespace-nowrap ${WORDMARK_SIZE_CLASS[size]} ${
              isDarkSurface ? 'text-white' : 'text-[#101D30]'
            }`}
          >
            Your Market Gateway
          </span>
          {subtitle && (
            <span
              className={`mt-1 text-[11px] font-medium tracking-wider uppercase ${
                isDarkSurface ? 'text-[#C4A269]' : 'text-[#365B78]'
              }`}
            >
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
