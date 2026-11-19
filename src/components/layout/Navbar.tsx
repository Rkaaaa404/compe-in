'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useEffect, useState, useMemo } from 'react';
import {
  Search,
  CalendarDays,
  LayoutDashboard,
  Plus,
  LogIn,
  LogOut,
  Shield,
  Menu,
  X,
  Users,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { ThemeToggle } from './ThemeToggle';
import { createClient } from '@/lib/supabase/client';
import type { User } from '@supabase/supabase-js';
import type { UserRole } from '@/types';

interface NavLink {
  href: string;
  label: string;
  icon: React.ReactNode;
  authRequired?: boolean;
  adminOnly?: boolean;
}

const NAV_LINKS: NavLink[] = [
  { href: '/dashboard', label: 'Dashboard', icon: <Search size={18} /> },
  { href: '/calendar', label: 'Kalender', icon: <CalendarDays size={18} /> },
  {
    href: '/my',
    label: 'Kompetisi Saya',
    icon: <LayoutDashboard size={18} />,
    authRequired: true,
  },
  {
    href: '/workspaces',
    label: 'Tim',
    icon: <Users size={18} />,
    authRequired: true,
  },
  {
    href: '/competitions/new',
    label: 'Tambah',
    icon: <Plus size={18} />,
  },
  {
    href: '/admin',
    label: 'Admin',
    icon: <Shield size={18} />,
    adminOnly: true,
  },
];

export default function Navbar() {
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>('user');
  const [canCreateCompetition, setCanCreateCompetition] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    if (!isMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isMenuOpen]);
  useEffect(() => {
    if (!supabase) return;

    let activeUserId: string | null = null;

    const loadUserAccess = async (userId: string) => {
      activeUserId = userId;
      setCanCreateCompetition(false);
      try {
        const [roleRes, restrictedRes] = await Promise.all([
          supabase
            .from('users')
            .select('role')
            .eq('id', userId)
            .single(),
          supabase.rpc('is_catalog_restricted'),
        ]);
        if (activeUserId !== userId) return;
        setRole(roleRes.data?.role === 'admin' ? 'admin' : 'user');
        if (!restrictedRes.error && typeof restrictedRes.data === 'boolean') {
          setCanCreateCompetition(!restrictedRes.data);
        } else {
          setCanCreateCompetition(false);
        }
      } catch {
        if (activeUserId !== userId) return;
        setRole('user');
        setCanCreateCompetition(false);
      }
    };

    // Get initial session
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUser(user);
      if (user) {
        void loadUserAccess(user.id);
      } else {
        activeUserId = null;
        setCanCreateCompetition(false);
      }
    });

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        void loadUserAccess(session.user.id);
      } else {
        activeUserId = null;
        setRole('user');
        setCanCreateCompetition(false);
        if (event === 'SIGNED_OUT' && pathname !== '/login') {
          window.location.replace('/login');
        }
      }
    });

    return () => {
      activeUserId = null;
      subscription.unsubscribe();
    };
  }, [pathname, supabase]);

  const handleLogout = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) {
      alert(`Gagal keluar: ${error.message}`);
      return;
    }
    setUser(null);
    setRole('user');
    setCanCreateCompetition(false);
    window.location.replace('/login');
  };

  if (pathname === '/login') {
    return null;
  }
  const visibleLinks = NAV_LINKS.filter((link) => {
    if (link.adminOnly && role !== 'admin') return false;
    if (link.authRequired && !user) return false;
    if (link.href === '/competitions/new' && (!user || !canCreateCompetition)) return false;
    return true;
  });

  return (
    <nav className="sticky top-0 z-50 border-b border-border bg-surface/80 backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          {/* Logo */}
          <Link
            href="/dashboard"
            className="flex items-center"
          >
            <BrandLogo />
          </Link>

          {/* Desktop nav links */}
          <div className="hidden lg:flex items-center gap-1">
            {visibleLinks.map((link) => {
              const isActive =
                pathname === link.href ||
                (link.href !== '/dashboard' && pathname.startsWith(link.href));
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`
                    flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium
                    transition-colors duration-150
                    ${
                      isActive
                        ? 'bg-accent/10 text-accent'
                        : 'text-muted hover:bg-surface-hover hover:text-foreground'
                    }
                  `}
                >
                  {link.icon}
                  {link.label}
                </Link>
              );
            })}
          </div>

          {/* Right side: desktop user actions + mobile burger toggle */}
          <div className="flex items-center gap-2">
            <div className="hidden lg:flex items-center gap-2.5">
              <ThemeToggle />
              {user ? (
                <div className="flex items-center gap-3">
                  {/* User avatar */}
                  <div className="flex items-center gap-2">
                    {user.user_metadata?.avatar_url ? (
                      <Image
                        src={user.user_metadata.avatar_url}
                        alt={user.user_metadata?.full_name ?? 'User'}
                        width={32}
                        height={32}
                        className="h-8 w-8 rounded-full ring-2 ring-border object-cover"
                        unoptimized
                      />
                    ) : (
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-foreground text-sm font-bold">
                        {(user.email?.[0] ?? 'U').toUpperCase()}
                      </div>
                    )}
                    <span className="text-sm font-medium text-muted max-w-24 truncate">
                      {user.user_metadata?.full_name?.split(' ')[0] ?? user.email?.split('@')[0]}
                    </span>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
                    title="Logout"
                  >
                    <LogOut size={18} />
                    <span>Keluar</span>
                  </button>
                </div>
              ) : (
                <Link
                  href={`/login?next=${encodeURIComponent(pathname || '/dashboard')}`}
                  className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:bg-accent-hover transition-colors"
                >
                  <LogIn size={18} />
                  Masuk
                </Link>
              )}
            </div>
            {/* Mobile & tablet burger toggle */}
            <button
              type="button"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="lg:hidden rounded-lg p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
              aria-label={isMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              aria-expanded={isMenuOpen}
              aria-controls="mobile-nav-menu"
            >
              {isMenuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile & tablet burger drawer */}
      {isMenuOpen && (
        <>
          <div
            className="lg:hidden fixed inset-x-0 top-16 bottom-0 z-40 bg-background/60 backdrop-blur-xs"
            onClick={() => setIsMenuOpen(false)}
            aria-hidden="true"
          />
          <div
            id="mobile-nav-menu"
            className="lg:hidden relative z-50 border-t border-border bg-surface shadow-lg max-h-[calc(100dvh-4rem)] overflow-y-auto"
          >
          {user && (
            <div className="px-4 py-3 border-b border-border flex items-center gap-3 bg-surface-hover/50">
              {user.user_metadata?.avatar_url ? (
                <Image
                  src={user.user_metadata.avatar_url}
                  alt={user.user_metadata?.full_name ?? 'User'}
                  width={36}
                  height={36}
                  className="h-9 w-9 rounded-full ring-2 ring-border object-cover shrink-0"
                  unoptimized
                />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-accent-foreground text-sm font-bold shrink-0">
                  {(user.email?.[0] ?? 'U').toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-foreground truncate">
                  {user.user_metadata?.full_name ?? user.email?.split('@')[0]}
                </div>
                <div className="text-xs text-muted truncate">{user.email}</div>
              </div>
              <span className="shrink-0 text-xs font-medium px-2 py-0.5 rounded-full bg-accent/10 text-accent border border-accent/20">
                {role === 'admin' ? 'Admin' : 'Peserta'}
              </span>
            </div>
          )}

          <div className="space-y-1 px-3 py-3">
            {visibleLinks.map((link) => {
              const isActive =
                pathname === link.href ||
                (link.href !== '/dashboard' && pathname.startsWith(link.href));
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setIsMenuOpen(false)}
                  className={`
                    flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium min-h-[44px]
                    transition-colors
                    ${
                      isActive
                        ? 'bg-accent/10 text-accent font-semibold'
                        : 'text-muted hover:bg-surface-hover hover:text-foreground'
                    }
                  `}
                >
                  {link.icon}
                  {link.label}
                </Link>
              );
            })}

            <div className="pt-2 mt-1 border-t border-border space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-medium text-muted">Tema Tampilan</span>
                <ThemeToggle showLabel />
              </div>
              {user ? (
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    void handleLogout();
                  }}
                  className="w-full flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium min-h-[44px] text-rose-500 hover:bg-rose-500/10 transition-colors"
                >
                  <LogOut size={18} />
                  Keluar
                </button>
              ) : (
                <Link
                  href={`/login?next=${encodeURIComponent(pathname || '/dashboard')}`}
                  onClick={() => setIsMenuOpen(false)}
                  className="w-full flex items-center justify-center gap-2 rounded-xl px-3.5 py-3 text-sm font-semibold min-h-[44px] bg-accent text-accent-foreground hover:bg-accent-hover transition-colors"
                >
                  <LogIn size={18} />
                  Masuk
                </Link>
              )}
            </div>
          </div>
          </div>
        </>
      )}
    </nav>
  );
}
