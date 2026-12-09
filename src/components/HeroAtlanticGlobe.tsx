import { useState } from 'react';
import atlanticGlobeUrl from '../assets/images/ymg_atlantic_globe_transparent.webp';

/**
 * Bespoke Atlantic-oriented metallic navy-and-gold hero globe for Your Market Gateway.
 * Integrates seamlessly over the warm ivory homepage surface with genuine alpha
 * transparency, restrained 3D-layered gold orbital arcs extending beyond the sphere,
 * subtle studio ground depth, and a pure-vector fallback if the image fails to load.
 */
export function HeroAtlanticGlobe() {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      className="relative w-full max-w-[380px] sm:max-w-[450px] lg:max-w-[540px] mx-auto aspect-[640/580] select-none pointer-events-none lg:origin-center lg:scale-[1.22] xl:scale-[1.23] lg:-translate-x-2"
      role="img"
      aria-label="Illuminated metallic navy-and-gold Atlantic globe showing Europe, Africa, and the Americas with fine heritage-gold orbital connectivity arcs"
    >
      {/* Layer 1 (Back-plane): Soft studio ground shadow & back-half orbital rings behind the sphere */}
      <svg
        viewBox="0 0 640 580"
        className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="ymg-globe-ground-penumbra" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#101D30" stopOpacity="0.14" />
            <stop offset="52%" stopColor="#101D30" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#101D30" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ymg-globe-ground-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#101D30" stopOpacity="0.18" />
            <stop offset="65%" stopColor="#101D30" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#101D30" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ymg-orbit-back-primary" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#C4A269" stopOpacity="0.08" />
            <stop offset="22%" stopColor="#C4A269" stopOpacity="0.46" />
            <stop offset="50%" stopColor="#A68449" stopOpacity="0.28" />
            <stop offset="78%" stopColor="#C4A269" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#C4A269" stopOpacity="0.08" />
          </linearGradient>
          <linearGradient id="ymg-orbit-back-secondary" x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="#C4A269" stopOpacity="0.06" />
            <stop offset="45%" stopColor="#C4A269" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#C4A269" stopOpacity="0.08" />
          </linearGradient>
          {/* Clip strictly to upper half of rotated primary orbit so back arc sits cleanly behind sphere */}
          <clipPath id="ymg-back-primary-clip">
            <rect x="-40" y="-40" width="720" height="316" />
          </clipPath>
          <clipPath id="ymg-back-secondary-clip">
            <rect x="-40" y="-40" width="720" height="316" />
          </clipPath>
        </defs>

        {/* Soft, restrained elliptical studio shadow directly beneath the southern pole */}
        <ellipse cx="320" cy="516" rx="188" ry="30" fill="url(#ymg-globe-ground-penumbra)" />
        <ellipse cx="320" cy="513" rx="116" ry="15" fill="url(#ymg-globe-ground-core)" />

        {/* Delicate exterior meridian calibration arc (upper-right architectural cartography accent) */}
        <path
          d="M 452 74 A 244 244 0 0 1 558 232"
          fill="none"
          stroke="#C4A269"
          strokeWidth="0.9"
          strokeOpacity="0.34"
        />
        <g stroke="#C4A269" strokeWidth="1" strokeOpacity="0.42">
          <line x1="452" y1="74" x2="456" y2="67" />
          <line x1="494" y1="106" x2="500" y2="101" />
          <line x1="528" y1="149" x2="535" y2="145" />
          <line x1="550" y1="195" x2="558" y2="192" />
        </g>

        {/* Back-half of primary tilted gold orbital ellipse (passes behind sphere) */}
        <g transform="rotate(-17 320 274)" clipPath="url(#ymg-back-primary-clip)">
          <ellipse
            cx="320"
            cy="274"
            rx="290"
            ry="88"
            fill="none"
            stroke="url(#ymg-orbit-back-primary)"
            strokeWidth="1.15"
          />
          <ellipse
            cx="320"
            cy="274"
            rx="302"
            ry="94"
            fill="none"
            stroke="#C4A269"
            strokeWidth="0.65"
            strokeOpacity="0.22"
            strokeDasharray="2 7"
          />
        </g>

        {/* Back-half of secondary cross-orbital meridian ring */}
        <g transform="rotate(24 320 274)" clipPath="url(#ymg-back-secondary-clip)">
          <ellipse
            cx="320"
            cy="274"
            rx="258"
            ry="126"
            fill="none"
            stroke="url(#ymg-orbit-back-secondary)"
            strokeWidth="0.9"
            strokeDasharray="3 5.5"
          />
        </g>
      </svg>

      {/* Layer 2 (Mid-plane): Complete genuinely transparent Atlantic metallic navy-and-gold sphere */}
      <div className="absolute left-[17.5%] top-[11.38%] w-[65%] aspect-square">
        {!imgFailed ? (
          <img
            src={atlanticGlobeUrl}
            alt="Illuminated metallic navy-and-gold Atlantic globe showing Europe, Africa, and the Americas"
            fetchPriority="high"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-contain block [filter:drop-shadow(0_18px_26px_rgba(16,29,48,0.16))]"
          />
        ) : (
          /* Resilient pure-vector fallback matching YMG Midnight Navy & Heritage Gold identity */
          <svg
            viewBox="0 0 420 420"
            className="w-full h-full block [filter:drop-shadow(0_18px_26px_rgba(16,29,48,0.16))]"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="ymg-fallback-sphere" cx="38%" cy="32%" r="68%">
                <stop offset="0%" stopColor="#264366" />
                <stop offset="52%" stopColor="#13233A" />
                <stop offset="100%" stopColor="#091322" />
              </radialGradient>
            </defs>
            <circle cx="210" cy="210" r="204" fill="url(#ymg-fallback-sphere)" stroke="#C4A269" strokeOpacity="0.35" strokeWidth="1" />
            <ellipse cx="210" cy="210" rx="135" ry="204" fill="none" stroke="#C4A269" strokeOpacity="0.22" strokeWidth="0.9" />
            <ellipse cx="210" cy="210" rx="68" ry="204" fill="none" stroke="#C4A269" strokeOpacity="0.22" strokeWidth="0.9" />
            <ellipse cx="210" cy="210" rx="204" ry="74" fill="none" stroke="#C4A269" strokeOpacity="0.22" strokeWidth="0.9" />
            <line x1="6" y1="210" x2="414" y2="210" stroke="#C4A269" strokeOpacity="0.24" strokeWidth="0.9" />
          </svg>
        )}
      </div>

      {/* Layer 3 (Front-plane): Front-half gold orbital lines, restrained connectivity nodes & metallic edge highlight */}
      <svg
        viewBox="0 0 640 580"
        className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="ymg-orbit-front-primary" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#C4A269" stopOpacity="0.16" />
            <stop offset="18%" stopColor="#C4A269" stopOpacity="0.72" />
            <stop offset="50%" stopColor="#E6D1A3" stopOpacity="0.86" />
            <stop offset="82%" stopColor="#C4A269" stopOpacity="0.74" />
            <stop offset="100%" stopColor="#C4A269" stopOpacity="0.14" />
          </linearGradient>
          <linearGradient id="ymg-orbit-front-secondary" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#C4A269" stopOpacity="0.1" />
            <stop offset="48%" stopColor="#D6BA82" stopOpacity="0.54" />
            <stop offset="100%" stopColor="#C4A269" stopOpacity="0.12" />
          </linearGradient>
          <linearGradient id="ymg-rim-specular" x1="15%" y1="10%" x2="80%" y2="85%">
            <stop offset="0%" stopColor="#E8D5AC" stopOpacity="0.42" />
            <stop offset="35%" stopColor="#C4A269" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#101D30" stopOpacity="0" />
          </linearGradient>
          <clipPath id="ymg-front-primary-clip">
            <rect x="-40" y="274" width="720" height="340" />
          </clipPath>
          <clipPath id="ymg-front-secondary-clip">
            <rect x="-40" y="274" width="720" height="340" />
          </clipPath>
        </defs>

        {/* Subtle metallic rim light along upper-left curve of the sphere */}
        <circle
          cx="320"
          cy="274"
          r="204"
          fill="none"
          stroke="url(#ymg-rim-specular)"
          strokeWidth="1.25"
        />

        {/* Front-half of primary tilted gold orbital ellipse (sweeps cleanly in front of sphere & beyond its edges) */}
        <g transform="rotate(-17 320 274)" clipPath="url(#ymg-front-primary-clip)">
          <ellipse
            cx="320"
            cy="274"
            rx="290"
            ry="88"
            fill="none"
            stroke="url(#ymg-orbit-front-primary)"
            strokeWidth="1.35"
          />
          <ellipse
            cx="320"
            cy="274"
            rx="302"
            ry="94"
            fill="none"
            stroke="#C4A269"
            strokeWidth="0.7"
            strokeOpacity="0.32"
            strokeDasharray="2 7"
          />
        </g>

        {/* Front-half of secondary cross-orbital meridian ring */}
        <g transform="rotate(24 320 274)" clipPath="url(#ymg-front-secondary-clip)">
          <ellipse
            cx="320"
            cy="274"
            rx="258"
            ry="126"
            fill="none"
            stroke="url(#ymg-orbit-front-secondary)"
            strokeWidth="0.95"
            strokeDasharray="3 5.5"
          />
        </g>

        {/* Subtle fine geodesic pointers connecting major Atlantic hubs outward to orbital anchors */}
        <path
          d="M 424 186 Q 512 166 592 189"
          fill="none"
          stroke="#C4A269"
          strokeWidth="0.85"
          strokeOpacity="0.45"
        />
        <path
          d="M 218 226 Q 112 276 47 355"
          fill="none"
          stroke="#C4A269"
          strokeWidth="0.85"
          strokeOpacity="0.42"
        />

        {/* Restrained orbital connectivity waypoints placed cleanly on the exact rotated ellipses */}
        {/* Western Americas orbital apex (-17 deg primary ellipse left apex) */}
        <g transform="translate(42.7 358.8)">
          <circle cx="0" cy="0" r="6.5" fill="#F8F7F3" fillOpacity="0.72" stroke="#C4A269" strokeWidth="0.9" strokeOpacity="0.7" />
          <circle cx="0" cy="0" r="2.6" fill="#C4A269" />
        </g>

        {/* European / EMEA orbital apex (-17 deg primary ellipse right apex) */}
        <g transform="translate(597.3 189.2)">
          <circle cx="0" cy="0" r="6.5" fill="#F8F7F3" fillOpacity="0.72" stroke="#C4A269" strokeWidth="0.9" strokeOpacity="0.7" />
          <circle cx="0" cy="0" r="2.6" fill="#C4A269" />
        </g>

        {/* South Atlantic / Africa orbital apex (+24 deg secondary ellipse lower-right apex) */}
        <g transform="translate(555.7 378.9)">
          <circle cx="0" cy="0" r="5" fill="#F8F7F3" fillOpacity="0.6" stroke="#C4A269" strokeWidth="0.85" strokeOpacity="0.58" />
          <circle cx="0" cy="0" r="2.1" fill="#A68449" />
        </g>

        {/* North Atlantic orbital apex (+24 deg secondary ellipse upper-left apex) */}
        <g transform="translate(84.3 169.1)">
          <circle cx="0" cy="0" r="4.5" fill="#F8F7F3" fillOpacity="0.6" stroke="#C4A269" strokeWidth="0.8" strokeOpacity="0.54" />
          <circle cx="0" cy="0" r="1.9" fill="#C4A269" />
        </g>
      </svg>
    </div>
  );
}
