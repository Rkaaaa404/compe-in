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
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-xs"
      >
        <defs>
          <linearGradient
            id={`${gradId}-wash`}
            x1="4"
            y1="4"
            x2="36"
            y2="36"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#9f90e8" />
            <stop offset="52%" stopColor="#e8a7c4" />
            <stop offset="100%" stopColor="#82c9b4" />
          </linearGradient>
          <linearGradient
            id={`${gradId}-gold`}
            x1="4"
            y1="4"
            x2="36"
            y2="36"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#efe0b6" />
            <stop offset="50%" stopColor="#d6bc7c" />
            <stop offset="100%" stopColor="#b8944f" />
          </linearGradient>
        </defs>

        {/* Outer champagne-gold celestial ring */}
        <circle
          cx="20"
          cy="20"
          r="18.2"
          stroke={`url(#${gradId}-gold)`}
          strokeWidth="1.4"
          strokeOpacity="0.92"
        />

        {/* Pastel watercolor medallion */}
        <circle cx="20" cy="20" r="15.6" fill={`url(#${gradId}-wash)`} />

        {/* Subtle inner hairline ring */}
        <circle
          cx="20"
          cy="20"
          r="13.4"
          stroke="#fffdf7"
          strokeWidth="0.8"
          strokeOpacity="0.55"
        />

        {/* 4-point celestial star crown */}
        <path
          d="M20 7.5L21 10.3L23.8 11.3L21 12.3L20 15.1L19 12.3L16.2 11.3L19 10.3L20 7.5Z"
          fill="#fffdf7"
          fillOpacity="0.96"
        />

        {/* Minimalist trophy chalice */}
        <path
          d="M14.8 16.4h10.4v3.4a5.2 5.2 0 0 1-10.4 0v-3.4Z"
          stroke="#fffdf7"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <path
          d="M14.8 17.6h-1.8a1.6 1.6 0 0 0-1.6 1.6v.3a2.4 2.4 0 0 0 2.4 2.4h1M25.2 17.6h1.8a1.6 1.6 0 0 1 1.6 1.6v.3a2.4 2.4 0 0 1-2.4 2.4h-1"
          stroke="#fffdf7"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <path
          d="M20 25v3.1M16.5 28.6h7"
          stroke="#fffdf7"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>

      {showWordmark && (
        <span className="font-display font-bold text-2xl tracking-wide leading-none flex items-baseline">
          <span className="text-primary">Compe</span>
          <span className="text-foreground">-In</span>
          <span className="ml-1 text-[10px] text-gold align-super" aria-hidden="true">
            ✦
          </span>
        </span>
      )}
    </span>
  );
}
