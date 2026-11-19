import { useId } from 'react';

interface BrandLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export function BrandLogo({
  size = 34,
  showWordmark = true,
  className = '',
}: BrandLogoProps) {
  const gradId = useId();

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-xs"
      >
        <defs>
          <linearGradient
            id={`${gradId}-bg`}
            x1="2"
            y1="2"
            x2="34"
            y2="34"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#8a7de0" />
            <stop offset="52%" stopColor="#cf92b8" />
            <stop offset="100%" stopColor="#7dc4b2" />
          </linearGradient>
        </defs>

        {/* Soft-squircle pastel emblem */}
        <rect x="2" y="2" width="32" height="32" rx="10" fill={`url(#${gradId}-bg)`} />

        {/* Subtle warm ivory inner hairline frame */}
        <rect
          x="4.25"
          y="4.25"
          width="27.5"
          height="27.5"
          rx="7.75"
          stroke="#fffdf7"
          strokeOpacity="0.45"
          strokeWidth="0.9"
        />

        {/* Geometric ascending crest / minimalist trophy-ribbon */}
        <path
          d="M11.5 23.5L15 13.5L18 17.5L21 12L24.5 23.5"
          stroke="#fffdf7"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M12.5 26.2H23.5"
          stroke="#fffdf7"
          strokeWidth="2"
          strokeLinecap="round"
          strokeOpacity="0.9"
        />
        <circle cx="21" cy="9.2" r="1.4" fill="#fffdf7" fillOpacity="0.95" />
      </svg>

      {showWordmark && (
        <span className="font-display font-bold text-xl tracking-tight leading-none">
          <span className="text-primary">Compe</span>
          <span className="text-foreground">-In</span>
        </span>
      )}
    </span>
  );
}
