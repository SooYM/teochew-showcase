import React from 'react';

/**
 * Authentic Teochew Red-Head Boat (红头船) artwork closely matching the official
 * 2027 convention invitation card:
 * - Tall crimson masts with finials & diagonal rigging lines (never clipped at top)
 * - Two billowing ribbed Chinese lug sails with curved bamboo battens, protruding edge knots & soft cloth folds
 * - Chestnut-wood stern/midship with deck ladder & red cabin + Signature Red (#ED1C24) forked twin-horn bow
 * - Round 3D ship eye (船眼) on the red side & traditional circular medallion on the front bow face
 */
function RedHeadBoatVesselSvg({ idPrefix = 'rhb' }: { idPrefix?: string }) {
  const mainBattens = [
    { y1: 42, x1: 88, y2: 50, x2: 118 },
    { y1: 58, x1: 85, y2: 68, x2: 140 },
    { y1: 75, x1: 82, y2: 86, x2: 162 },
    { y1: 93, x1: 79, y2: 104, x2: 184 },
    { y1: 111, x1: 76, y2: 120, x2: 189 },
    { y1: 129, x1: 73, y2: 136, x2: 192 },
    { y1: 147, x1: 70, y2: 152, x2: 194 },
    { y1: 165, x1: 68, y2: 168, x2: 194 },
  ];
  const foreBattens = [
    { y1: 94, x1: 215, y2: 100, x2: 252 },
    { y1: 111, x1: 212, y2: 118, x2: 278 },
    { y1: 128, x1: 208, y2: 135, x2: 286 },
    { y1: 145, x1: 205, y2: 151, x2: 284 },
    { y1: 162, x1: 202, y2: 166, x2: 281 },
  ];

  return (
    <g>
      {/* Fine Diagonal Rigging & Shrouds (绳索) */}
      <g stroke="#C5A15A" strokeWidth="1.25" strokeOpacity="0.86" fill="none">
        <line x1="126" y1="20" x2="42" y2="178" />
        <line x1="126" y1="20" x2="52" y2="180" />
        <line x1="126" y1="20" x2="62" y2="182" />
        <line x1="126" y1="22" x2="188" y2="112" />
        <line x1="126" y1="30" x2="238" y2="74" />
        <line x1="238" y1="74" x2="172" y2="182" />
        <line x1="238" y1="74" x2="186" y2="180" />
        <line x1="130" y1="176" x2="198" y2="132" />
        <line x1="130" y1="180" x2="204" y2="148" />
      </g>

      {/* Aft Crimson Cabin & Wooden Deck Ladder */}
      <g>
        <path d="M36 160 L92 156 L96 190 L36 192 Z" fill="#C8151C" stroke="#5A3622" strokeWidth="1.5" />
        <rect x="42" y="164" width="42" height="8" rx="1.5" fill="#7C4E32" stroke="#292824" strokeWidth="1" />
        <g stroke="#6D4329" strokeWidth="2.1">
          <line x1="84" y1="162" x2="97" y2="192" />
          <line x1="94" y1="162" x2="107" y2="192" />
          <line x1="86" y1="169" x2="96" y2="169" />
          <line x1="89" y1="176" x2="99" y2="176" />
          <line x1="92" y1="183" x2="102" y2="183" />
        </g>
      </g>

      {/* Tall Crimson Masts with Traditional Top Finials */}
      <rect x="122" y="14" width="7" height="178" rx="3" fill={`url(#${idPrefix}-mast)`} />
      <circle cx="125.5" cy="12" r="3.8" fill="#C5A15A" stroke="#8A0C12" strokeWidth="1" />
      <line x1="115" y1="24" x2="136" y2="24" stroke="#C5A15A" strokeWidth="2.2" strokeLinecap="round" />

      <rect x="235" y="68" width="6" height="124" rx="2.5" fill={`url(#${idPrefix}-mast)`} />
      <circle cx="238" cy="66" r="3.2" fill="#C5A15A" stroke="#8A0C12" strokeWidth="1" />

      {/* Main Billowing Ribbed Chinese Lug Sail (Left / Aft) */}
      <g>
        <path
          d="M90 24 Q146 60 186 106 Q197 142 194 178 Q130 187 64 185 Q74 102 90 24 Z"
          fill={`url(#${idPrefix}-sail)`}
          stroke="#A88649"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Subtle Vertical Cloth Shading Panels */}
        <path d="M106 38 Q101 112 94 184" fill="none" stroke="#8C6D3B" strokeOpacity="0.18" strokeWidth="4" />
        <path d="M134 62 Q132 122 128 183" fill="none" stroke="#8C6D3B" strokeOpacity="0.16" strokeWidth="4" />
        <path d="M162 86 Q163 132 161 180" fill="none" stroke="#8C6D3B" strokeOpacity="0.14" strokeWidth="4" />
        {/* Curved Bamboo Battens with Protruding Edge Knots */}
        {mainBattens.map((b, i) => (
          <g key={`mb-${i}`}>
            <path
              d={`M${b.x1 - 3} ${b.y1} Q${(b.x1 + b.x2) / 2} ${Math.min(b.y1, b.y2) - 4} ${b.x2 + 3} ${b.y2}`}
              fill="none"
              stroke="#9A783F"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d={`M${b.x1 - 2} ${b.y1 + 2.2} Q${(b.x1 + b.x2) / 2} ${Math.min(b.y1, b.y2) - 1.5} ${b.x2 + 2} ${b.y2 + 2.2}`}
              fill="none"
              stroke="#292824"
              strokeOpacity="0.14"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        ))}
      </g>

      {/* Fore Billowing Ribbed Chinese Lug Sail (Right / Bow) */}
      <g>
        <path
          d="M218 74 Q256 96 286 122 Q291 148 282 174 Q240 181 198 180 Q206 126 218 74 Z"
          fill={`url(#${idPrefix}-sail)`}
          stroke="#A88649"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <path d="M236 88 Q232 134 228 178" fill="none" stroke="#8C6D3B" strokeOpacity="0.16" strokeWidth="3.5" />
        <path d="M262 104 Q260 140 256 176" fill="none" stroke="#8C6D3B" strokeOpacity="0.14" strokeWidth="3.5" />
        {foreBattens.map((b, i) => (
          <g key={`fb-${i}`}>
            <path
              d={`M${b.x1 - 3} ${b.y1} Q${(b.x1 + b.x2) / 2} ${Math.min(b.y1, b.y2) - 3.5} ${b.x2 + 3} ${b.y2}`}
              fill="none"
              stroke="#9A783F"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <path
              d={`M${b.x1 - 2} ${b.y1 + 2} Q${(b.x1 + b.x2) / 2} ${Math.min(b.y1, b.y2) - 1.2} ${b.x2 + 2} ${b.y2 + 2}`}
              fill="none"
              stroke="#292824"
              strokeOpacity="0.14"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        ))}
      </g>

      {/* Hull: Chestnut Wooden Stern + Iconic Signature Red Bow (红头) + Forked Twin-Horn Prow */}
      <g>
        {/* Wooden Mid/Stern Hull */}
        <path
          d="M28 190 Q102 190 174 184 L162 232 L40 232 Z"
          fill={`url(#${idPrefix}-wood)`}
          stroke="#3A2316"
          strokeWidth="2"
        />
        <g stroke="#4A2D1C" strokeWidth="1.25" opacity="0.72">
          <path d="M30 201 Q100 200 171 196" fill="none" />
          <path d="M34 212 Q100 211 168 208" fill="none" />
          <path d="M37 222 Q100 221 165 219" fill="none" />
        </g>

        {/* Signature Red Painted Side Bow (红头) */}
        <path
          d="M174 184 Q226 178 274 166 L262 230 L162 232 Z"
          fill={`url(#${idPrefix}-redbow)`}
          stroke="#7A0B10"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Iconic Twin-Horned Flat Bow Transom Face */}
        <path
          d="M274 166 L282 156 L287 171 L322 169 L331 156 L335 167 L316 228 L262 230 Z"
          fill={`url(#${idPrefix}-redbow)`}
          stroke="#7A0B10"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Crisp Parchment Sheer Rail & Dark Bow Fenders */}
        <path d="M28 190 Q102 190 174 184 Q226 178 274 166" fill="none" stroke="#F2E9D5" strokeWidth="2.8" strokeLinecap="round" opacity="0.9" />
        <path d="M276 174 C272 183 272 192 278 197" fill="none" stroke="#292824" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M325 174 C321 182 321 190 325 195" fill="none" stroke="#292824" strokeWidth="4.5" strokeLinecap="round" />

        {/* Traditional Round 3D Ship Eye (船眼) */}
        <circle cx="198" cy="203" r="8.2" fill="#FFFFFF" stroke="#292824" strokeWidth="1.6" />
        <circle cx="196.5" cy="203.5" r="3.8" fill="#292824" />
        <circle cx="195.2" cy="201.8" r="1.3" fill="#FFFFFF" />

        {/* Traditional Circular Bagua / Heritage Medallion on Front Red Bow Face */}
        <g transform="translate(297, 201)">
          <circle cx="0" cy="0" r="11" fill="#FFFFFF" stroke="#292824" strokeWidth="1.5" />
          <circle cx="0" cy="0" r="6.5" fill="none" stroke="#292824" strokeWidth="1.3" strokeDasharray="2 1.8" />
          <circle cx="0" cy="0" r="2.4" fill="#ED1C24" />
        </g>
      </g>
    </g>
  );
}

/**
 * Swirling traditional Chinese Maritime Teal waves with layered curling Parchment foam crests
 * closely matching the invitation card artwork.
 */
function CurledMaritimeWaves({
  idPrefix = 'rhb',
  wide = false,
  baseY = 236,
}: {
  idPrefix?: string;
  wide?: boolean;
  baseY?: number;
}) {
  const repeats = wide ? [-220, 80, 380, 680, 980, 1280] : [-40, 180];
  return (
    <>
      {/* Back Deep Teal Swirling Wave Body */}
      <g className="tc-wave-back">
        {repeats.map((x) => (
          <g key={`wb-${x}`} transform={`translate(${x}, ${baseY})`}>
            <path
              d="M0 32 C28 -8 76 -12 108 18 C134 -14 188 -16 218 16 C248 -10 286 -8 308 28 L308 95 L0 95 Z"
              fill={`url(#${idPrefix}-wave-back)`}
            />
            {/* Inner Swirling Teal Current Lines */}
            <path
              d="M20 28 C44 4 74 4 94 24 M126 26 C152 0 184 0 206 24 M236 26 C258 6 284 8 300 26"
              fill="none"
              stroke="#5BA2AD"
              strokeOpacity="0.45"
              strokeWidth="2"
              strokeLinecap="round"
            />
            {/* Curling Foam Spray Claws (Back) */}
            <path
              d="M36 4 C54 -14 82 -10 92 6 C80 -2 64 0 56 10 C48 2 42 4 36 4 Z"
              fill="#F2E9D5"
              opacity="0.88"
            />
            <path
              d="M148 2 C168 -16 196 -12 206 4 C194 -4 176 -2 168 8 C160 0 154 2 148 2 Z"
              fill="#F2E9D5"
              opacity="0.88"
            />
          </g>
        ))}
      </g>

      {/* Foreground Maritime Teal Swirl & Curled Parchment Foam Crests */}
      <g className="tc-wave-front">
        {repeats.map((x) => (
          <g key={`wf-${x}`} transform={`translate(${x - 42}, ${baseY + 14})`}>
            <path
              d="M0 36 C32 0 74 -2 104 28 C138 -6 184 -4 214 28 C246 0 282 2 308 36 L308 90 L0 90 Z"
              fill={`url(#${idPrefix}-wave-front)`}
            />
            {/* Multi-Curl Parchment Foam Crests */}
            <path
              d="M18 24 C34 2 62 0 78 16 C68 10 54 12 46 22 C42 14 30 16 18 24 Z"
              fill="#F2E9D5"
            />
            <path
              d="M54 6 C68 -4 84 0 90 12 C80 6 70 8 64 14 Z"
              fill="#FFFBF0"
            />
            <path
              d="M126 22 C144 -2 174 -2 192 16 C180 8 164 10 156 20 C150 12 138 14 126 22 Z"
              fill="#F2E9D5"
            />
            <path
              d="M164 4 C180 -6 196 -2 202 10 C192 4 182 6 176 12 Z"
              fill="#FFFBF0"
            />
            <path
              d="M234 24 C250 4 278 4 294 20 C282 12 268 14 260 24 C254 16 244 18 234 24 Z"
              fill="#F2E9D5"
            />
            {/* Subtle Antique Gold Water Contour */}
            <path
              d="M0 44 C50 26 100 54 154 38 C208 22 258 50 308 38"
              fill="none"
              stroke="#C5A15A"
              strokeOpacity="0.62"
              strokeWidth="1.8"
            />
          </g>
        ))}
      </g>
    </>
  );
}

interface AnimatedRedHeadBoatProps {
  className?: string;
}

/**
 * Full-width animated Red-Head Boat (红头船) hero scene inspired by the official invitation card.
 * Generous top headroom ensures masts and tall lug sails are NEVER clipped on any screen width.
 */
export function AnimatedRedHeadBoat({ className = '' }: AnimatedRedHeadBoatProps) {
  return (
    <div
      className={`tc-boat-stage relative w-full overflow-hidden select-none ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 1200 320"
        preserveAspectRatio="xMidYMax slice"
        className="block h-52 w-full sm:h-64 lg:h-72"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="hero-sun" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ED1C24" stopOpacity="0.90" />
            <stop offset="65%" stopColor="#D62329" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#C5A15A" stopOpacity="0.16" />
          </linearGradient>
          <linearGradient id="hero-mast" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#9E0E14" />
            <stop offset="50%" stopColor="#ED1C24" />
            <stop offset="100%" stopColor="#8A0C12" />
          </linearGradient>
          <linearGradient id="hero-sail" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFDF7" />
            <stop offset="58%" stopColor="#F2E9D5" />
            <stop offset="100%" stopColor="#DEC89E" />
          </linearGradient>
          <linearGradient id="hero-wood" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#8E5B3C" />
            <stop offset="100%" stopColor="#5C3823" />
          </linearGradient>
          <linearGradient id="hero-redbow" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FF2B34" />
            <stop offset="55%" stopColor="#ED1C24" />
            <stop offset="100%" stopColor="#B81218" />
          </linearGradient>
          <linearGradient id="hero-wave-back" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#2A6E79" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#19454D" stopOpacity="0.96" />
          </linearGradient>
          <linearGradient id="hero-wave-front" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#21545C" />
            <stop offset="100%" stopColor="#123238" />
          </linearGradient>
        </defs>

        {/* Ceremonial Red Sun Disc */}
        <g opacity="0.9">
          <circle cx="865" cy="136" r="76" fill="none" stroke="#C5A15A" strokeOpacity="0.28" strokeWidth="1.5" />
          <circle cx="865" cy="136" r="56" fill="url(#hero-sun)" />
        </g>

        {/* Subtle Malaysian Architectural Skyline (Petronas Twin Towers + Sultan Abdul Samad) */}
        <g className="tc-skyline" fill="#21545C" opacity="0.22">
          <path d="M168 270 V132 L176 112 L180 78 L184 112 L192 132 V270 Z" />
          <path d="M214 270 V132 L222 112 L226 78 L230 112 L238 132 V270 Z" />
          <rect x="190" y="168" width="26" height="7" rx="1.5" />
          <rect x="258" y="212" width="136" height="58" rx="2" />
          <path d="M312 212 V168 Q326 148 340 168 V212 Z" />
          <circle cx="326" cy="180" r="6" fill="#F2E9D5" opacity="0.72" />
          <path d="M270 212 Q282 192 294 212 Z" />
          <path d="M358 212 Q370 192 382 212 Z" />
          <rect x="108" y="202" width="26" height="68" rx="2" />
          <rect x="140" y="182" width="20" height="88" rx="2" />
        </g>

        {/* Sailing Red-Head Boat Centered with Full Mast & Sail Clearance */}
        <g className="tc-boat-float">
          <g transform="translate(455, 42) scale(0.96)">
            <RedHeadBoatVesselSvg idPrefix="hero" />
          </g>
        </g>

        {/* Swirling Traditional Chinese Maritime Teal Waves */}
        <CurledMaritimeWaves idPrefix="hero" wide baseY={252} />
      </svg>
    </div>
  );
}

interface RedHeadBoatLoaderProps {
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Reusable Sailing Red-Head Boat Loading Indicator (replaces generic circular spinners).
 */
export function RedHeadBoatLoader({
  label,
  size = 'md',
  className = '',
}: RedHeadBoatLoaderProps) {
  const uid = React.useId().replace(/:/g, '');
  const dims =
    size === 'lg'
      ? 'h-36 w-52 sm:h-40 sm:w-60'
      : size === 'sm'
        ? 'h-16 w-24'
        : 'h-24 w-36';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex flex-col items-center justify-center gap-2.5 text-center ${className}`}
    >
      <div
        className={`relative overflow-hidden rounded-[20px] border-2 shadow-sm ${dims}`}
        style={{
          borderColor: 'var(--accent-gold-border, #C5A15A)',
          background:
            'radial-gradient(circle at 78% 24%, rgba(237, 28, 36, 0.22), transparent 56%), linear-gradient(180deg, var(--bg-surface) 0%, var(--bg-soft) 100%)',
        }}
      >
        <svg
          viewBox="0 0 360 300"
          preserveAspectRatio="xMidYMax meet"
          className="h-full w-full"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id={`${uid}-mast`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#9E0E14" />
              <stop offset="50%" stopColor="#ED1C24" />
              <stop offset="100%" stopColor="#8A0C12" />
            </linearGradient>
            <linearGradient id={`${uid}-sail`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFDF7" />
              <stop offset="58%" stopColor="#F2E9D5" />
              <stop offset="100%" stopColor="#DEC89E" />
            </linearGradient>
            <linearGradient id={`${uid}-wood`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#8E5B3C" />
              <stop offset="100%" stopColor="#5C3823" />
            </linearGradient>
            <linearGradient id={`${uid}-redbow`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FF2B34" />
              <stop offset="55%" stopColor="#ED1C24" />
              <stop offset="100%" stopColor="#B81218" />
            </linearGradient>
            <linearGradient id={`${uid}-wave-back`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#2A6E79" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#19454D" stopOpacity="0.96" />
            </linearGradient>
            <linearGradient id={`${uid}-wave-front`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#21545C" />
              <stop offset="100%" stopColor="#123238" />
            </linearGradient>
          </defs>

          <g className="tc-boat-sail-loader">
            <g transform="translate(8, 22) scale(0.95)">
              <RedHeadBoatVesselSvg idPrefix={uid} />
            </g>
          </g>
          <CurledMaritimeWaves idPrefix={uid} baseY={236} />
        </svg>
      </div>
      {label && (
        <span className="text-sm font-bold" style={{ color: 'var(--text-secondary)' }}>
          {label}
        </span>
      )}
    </div>
  );
}

/**
 * Compact inline sailing Red-Head Boat spinner (replaces generic circular spinners inside buttons & badges).
 */
export function RedHeadBoatSpinner({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={`tc-boat-mini inline-block shrink-0 ${className}`}
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M9 5 L17 12 L17.5 20 L7.5 20.5 Z" fill="#F2E9D5" stroke="#C5A15A" strokeWidth="1.2" />
      <path d="M19.5 10 L25.5 14 L25 19.5 L18.5 20 Z" fill="#F2E9D5" stroke="#C5A15A" strokeWidth="1.1" />
      <line x1="12" y1="4" x2="12" y2="21" stroke="#ED1C24" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="21.5" y1="9" x2="21.5" y2="20" stroke="#ED1C24" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M4.5 21 L16 20.5 L15 25 L6 25 Z" fill="#7C4E32" />
      <path d="M16 20.5 L27.5 18.5 L26 25 L15 25 Z" fill="#ED1C24" />
      <circle cx="19.5" cy="22.5" r="1.2" fill="#FFFFFF" />
      <path d="M2 27.5 Q8 24.5 14 27.5 T26 27.5 T31 27.5" fill="none" stroke="#21545C" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M2 27.5 Q8 24.5 14 27.5 T26 27.5 T31 27.5" fill="none" stroke="#F2E9D5" strokeWidth="0.9" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}
