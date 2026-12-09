import { useState } from 'react';
import { getBrokerLogoUrl } from '../lib/brokerLogos';

export type BrokerLogoSize = 'xs' | 'sm' | 'md' | 'lg';

interface BrokerLogoProps {
  slug: string;
  name: string;
  monogram?: string;
  size?: BrokerLogoSize;
  /** Use on dark navy hero surfaces for subtle outer ring contrast */
  onDark?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<BrokerLogoSize, { box: string; text: string }> = {
  xs: { box: 'w-7 h-7 p-1 rounded', text: 'text-[10px]' },
  sm: { box: 'w-9 h-9 p-1.5 rounded-md', text: 'text-xs' },
  md: { box: 'w-11 h-11 p-1.5 rounded-lg', text: 'text-sm' },
  lg: { box: 'w-14 h-14 p-2 rounded-xl', text: 'text-xl' },
};

export function BrokerLogo({
  slug,
  name,
  monogram,
  size = 'md',
  onDark = false,
  className = '',
}: BrokerLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const logoUrl = getBrokerLogoUrl(slug);
  const sz = SIZE_CLASSES[size];

  if (logoUrl && !imgFailed) {
    return (
      <div
        className={`${sz.box} bg-white ${
          onDark ? 'ring-1 ring-white/25 shadow-sm' : 'border border-[#E2DDD3] shadow-2xs'
        } flex items-center justify-center shrink-0 overflow-hidden select-none ${className}`}
      >
        <img
          src={logoUrl}
          alt={`${name} icon`}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  const fallbackText = (monogram || name.slice(0, 2)).toUpperCase();
  return (
    <div
      className={`${sz.box} ${
        onDark
          ? 'bg-white/10 border border-white/20 text-white'
          : 'bg-[#101D30] text-white'
      } font-serif font-bold ${sz.text} flex items-center justify-center shrink-0 select-none ${className}`}
      aria-label={`${name} monogram`}
    >
      {fallbackText}
    </div>
  );
}
