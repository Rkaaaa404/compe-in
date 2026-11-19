'use client';

import { useSyncExternalStore } from 'react';
import { Sun, Moon } from 'lucide-react';

const STORAGE_KEY = 'compein-theme';

function getResolvedTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  const explicit = document.documentElement.dataset.theme;
  if (explicit === 'light' || explicit === 'dark') return explicit;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function subscribe(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  mq.addEventListener('change', callback);
  window.addEventListener('storage', callback);
  return () => {
    observer.disconnect();
    mq.removeEventListener('change', callback);
    window.removeEventListener('storage', callback);
  };
}

export function ThemeToggle({ showLabel = false }: { showLabel?: boolean }) {
  const theme = useSyncExternalStore(subscribe, getResolvedTheme, () => 'light');

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures in restricted contexts
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === 'dark' ? 'Aktifkan Light Mode' : 'Aktifkan Dark Mode'}
      title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
      className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface/80 px-2.5 py-2 text-xs font-medium text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
    >
      {theme === 'dark' ? (
        <Sun size={16} className="text-amber-300 shrink-0" />
      ) : (
        <Moon size={16} className="text-primary shrink-0" />
      )}
      {showLabel && (
        <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
      )}
    </button>
  );
}
