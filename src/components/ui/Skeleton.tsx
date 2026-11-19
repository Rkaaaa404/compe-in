import type { HTMLAttributes } from 'react';

interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  className?: string;
}

/**
 * Pastel shimmer skeleton block that adapts to Light (parchment/gold)
 * and Dark (twilight/periwinkle) themes.
 */
export function Skeleton({ className = '', ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`skeleton-shimmer rounded-xl ${className}`}
      {...props}
    />
  );
}

interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  label?: string;
}

const SPINNER_SIZES = {
  sm: 'h-4 w-4 border-2',
  md: 'h-6 w-6 border-2',
  lg: 'h-9 w-9 border-[2.5px]',
};

/**
 * Minimalist dual-tone loading spinner matching Compe-In's pastel palette.
 */
export function LoadingSpinner({
  size = 'md',
  className = '',
  label = 'Memuat...',
}: LoadingSpinnerProps) {
  return (
    <span
      role="status"
      aria-label={label}
      className={`inline-block rounded-full border-gold-soft/40 border-t-primary animate-spin ${SPINNER_SIZES[size]} ${className}`}
    />
  );
}
