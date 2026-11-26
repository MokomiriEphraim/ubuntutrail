import React, { useState } from 'react';

interface UbuntuTrailLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export const UbuntuTrailLogo: React.FC<UbuntuTrailLogoProps> = ({
  size = 'md',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const dimensions =
    size === 'sm'
      ? 'w-8 h-8 rounded-lg'
      : size === 'lg'
      ? 'w-14 h-14 rounded-2xl'
      : size === 'xl'
      ? 'w-20 h-20 rounded-2xl'
      : 'w-10 h-10 rounded-xl';

  if (imgFailed) {
    return (
      <div
        className={`${dimensions} bg-[#0b1f3a] border border-[#f2b632]/75 flex items-center justify-center shrink-0 shadow-md ${className}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 40 40" fill="none" className="w-2/3 h-2/3">
          <circle cx="20" cy="20" r="15" stroke="#f2b632" strokeWidth="2.2" />
          <path
            d="M9 24L14 16H26L31 24"
            stroke="#fdfbf7"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M14 29C17 25.5 23 25.5 26 22.5"
            stroke="#f2b632"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`${dimensions} overflow-hidden bg-[#0b1f3a] border border-[#f2b632]/75 shrink-0 shadow-md ${className}`}
    >
      <img
        src="/src/assets/images/ubuntutrail_crest_1795643842603.jpg"
        alt="UbuntuTrail crest logo"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover scale-115"
      />
    </div>
  );
};
