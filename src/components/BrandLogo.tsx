import React from 'react';

export interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * Custom brushed-gold compass shield crest for The Lost & Found Detective.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 36, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={className}
  >
    <defs>
      <linearGradient id="lfdGoldStroke" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FEF3C7" />
        <stop offset="45%" stopColor="#F59E0B" />
        <stop offset="100%" stopColor="#B45309" />
      </linearGradient>
      <radialGradient id="lfdCoreGlow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(32 28) rotate(90) scale(22)">
        <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.32" />
        <stop offset="100%" stopColor="#09090D" stopOpacity="0" />
      </radialGradient>
    </defs>

    {/* Obsidian Shield Base */}
    <path
      d="M32 5L54 13.5V30.5C54 44.2 44.6 54.4 32 59C19.4 54.4 10 44.2 10 30.5V13.5L32 5Z"
      fill="#0D0D12"
      stroke="url(#lfdGoldStroke)"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
    <path
      d="M32 5L54 13.5V30.5C54 44.2 44.6 54.4 32 59C19.4 54.4 10 44.2 10 30.5V13.5L32 5Z"
      fill="url(#lfdCoreGlow)"
    />

    {/* Precision Compass Ring */}
    <circle
      cx="32"
      cy="30"
      r="13.5"
      stroke="url(#lfdGoldStroke)"
      strokeWidth="1.6"
      strokeDasharray="3 2.5"
      opacity="0.85"
    />

    {/* Location Pin + Star Center */}
    <path
      d="M32 19C27.58 19 24 22.58 24 27C24 32.8 32 41 32 41C32 41 40 32.8 40 27C40 22.58 36.42 19 32 19Z"
      fill="#15151C"
      stroke="url(#lfdGoldStroke)"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <circle cx="32" cy="27" r="3.2" fill="#FBBF24" />
  </svg>
);
