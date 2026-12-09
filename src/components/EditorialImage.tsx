import { useState } from 'react';
import { Landmark } from 'lucide-react';

interface EditorialImageProps {
  src: string;
  alt: string;
  className?: string;
  caption?: string;
  priority?: boolean;
}

export function EditorialImage({
  src,
  alt,
  className = '',
  caption,
  priority = false,
}: EditorialImageProps) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className="m-0 h-full flex flex-col">
      {!failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
          onError={() => setFailed(true)}
          className={`w-full object-cover ${className}`}
        />
      ) : (
        <div
          role="img"
          aria-label={alt}
          className={`w-full bg-[#EFECE5] border border-[#E2DDD3] flex flex-col items-center justify-center p-8 text-center text-[#5A6577] ${className}`}
        >
          <Landmark className="w-8 h-8 text-[#365B78] mb-3" strokeWidth={1.5} />
          <p className="text-sm font-serif text-[#101D30] max-w-xs">{alt}</p>
        </div>
      )}
      {caption && (
        <figcaption className="text-xs font-serif italic text-[#5A6577] mt-2">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
