import { useState } from 'react';
import { Landmark } from 'lucide-react';

interface EditorialImageProps {
  src: string;
  alt: string;
  className?: string;
  caption?: string;
}

export function EditorialImage({ src, alt, className = '', caption }: EditorialImageProps) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className="m-0 h-full flex flex-col">
      {!failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className={`w-full object-cover ${className}`}
        />
      ) : (
        <div
          role="img"
          aria-label={alt}
          className={`w-full bg-[#ECEAE4] border border-[#E2DED6] flex flex-col items-center justify-center p-8 text-center text-[#5B6472] ${className}`}
        >
          <Landmark className="w-8 h-8 text-[#1A4B84] mb-3" strokeWidth={1.5} />
          <p className="text-sm font-serif text-[#0F1B2D] max-w-xs">{alt}</p>
        </div>
      )}
      {caption && (
        <figcaption className="text-xs font-serif italic text-[#5B6472] mt-2">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
