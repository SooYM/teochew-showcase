import React, { useState } from 'react';

interface QiuLogoProps {
  className?: string;
  /** Use white logo regardless of page theme (e.g. on dark maroon footer) */
  forceWhite?: boolean;
}

/**
 * Official Quest International University (QIU) screen logo.
 * Automatically switches between qiu-logo-black.png (light mode) and qiu-logo-white.png (dark mode)
 * with preserved aspect ratio and clear-space compliance.
 */
export function QiuLogo({ className = 'h-6 w-auto', forceWhite = false }: QiuLogoProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-white"
        style={{ backgroundColor: '#e92d30' }}
      >
        QIU
      </span>
    );
  }

  if (forceWhite) {
    return (
      <img
        src="/images/logos/qiu-logo-white.png"
        alt="Quest International University (QIU)"
        className={`${className} object-contain`}
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <>
      <img
        src="/images/logos/qiu-logo-black.png"
        alt="Quest International University (QIU)"
        className={`${className} qiu-logo-light object-contain`}
        onError={() => setFailed(true)}
      />
      <img
        src="/images/logos/qiu-logo-white.png"
        alt="Quest International University (QIU)"
        className={`${className} qiu-logo-dark object-contain`}
        onError={() => setFailed(true)}
      />
    </>
  );
}
