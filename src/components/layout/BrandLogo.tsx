import { useId } from 'react';

interface BrandLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export function BrandLogo({
  size = 30,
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
          <linearGradient id={`${gradId}-bg`} x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#9b8af0" />
            <stop offset="55%" stopColor="#5cc9be" />
            <stop offset="100%" stopColor="#f4a8a0" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="32" height="32" rx="10" fill={`url(#${gradId}-bg)`} />
        {/* Stylized ascending trophy cup + spark */}
        <path
          d="M12.5 11.5h11v4.2a5.5 5.5 0 0 1-11 0v-4.2Z"
          stroke="#ffffff"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <path
          d="M12.5 13h-2a1.8 1.8 0 0 0-1.8 1.8v.4a2.8 2.8 0 0 0 2.8 2.8h1M23.5 13h2a1.8 1.8 0 0 1 1.8 1.8v.4a2.8 2.8 0 0 1-2.8 2.8h-1"
          stroke="#ffffff"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <path
          d="M18 21.2v3.8M14.2 25.5h7.6"
          stroke="#ffffff"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="26.5" cy="9" r="1.6" fill="#ffffff" fillOpacity="0.92" />
      </svg>

      {showWordmark && (
        <span className="font-bold text-lg tracking-tight leading-none">
          <span className="bg-gradient-to-r from-primary via-accent to-primary bg-clip-text text-transparent">
            Compe
          </span>
          <span className="text-foreground">-In</span>
        </span>
      )}
    </span>
  );
}
