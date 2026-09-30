'use client';

import Link from 'next/link';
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
  Trophy,
} from 'lucide-react';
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
    label: 'Timeline Saya',
    icon: <LayoutDashboard size={18} />,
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
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    if (!supabase) return;

    // Get initial session
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUser(user);
      if (user) {
        if (process.env.NEXT_PUBLIC_ADMIN_EMAIL && user.email === process.env.NEXT_PUBLIC_ADMIN_EMAIL) {
          setRole('admin');
        } else {
          supabase
            .from('users')
            .select('role')
            .eq('id', user.id)
            .single()
            .then(({ data }) => {
              if (data) setRole(data.role as UserRole);
            });
        }
      }
    });

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        if (process.env.NEXT_PUBLIC_ADMIN_EMAIL && session.user.email === process.env.NEXT_PUBLIC_ADMIN_EMAIL) {
          setRole('admin');
        } else {
          supabase
            .from('users')
            .select('role')
            .eq('id', session.user.id)
            .single()
            .then(({ data }) => {
              if (data) setRole(data.role as UserRole);
            });
        }
      } else {
        setRole('user');
      }
    });

    return () => subscription.unsubscribe();
  }, [supabase]);

  const handleLogin = async () => {
    if (!supabase) return;
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
  };

  const handleLogout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null);
    setRole('user');
  };

  const visibleLinks = NAV_LINKS.filter((link) => {
    if (link.adminOnly && role !== 'admin') return false;
    if (link.authRequired && !user) return false;
    return true;
  });

  return (
    <nav className="sticky top-0 z-50 border-b border-border bg-surface/80 backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          {/* Logo */}
          <Link
            href="/dashboard"
            className="flex items-center gap-2 font-bold text-lg tracking-tight"
          >
            <Trophy size={24} className="text-accent" />
            <span className="hidden sm:inline">
              <span className="text-accent">Compe</span>
              <span className="text-foreground">-In</span>
            </span>
          </Link>

          {/* Desktop nav links */}
          <div className="hidden md:flex items-center gap-1">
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

          {/* Right side: user actions */}
          <div className="flex items-center gap-3">
            {user ? (
              <div className="flex items-center gap-3">
                {/* User avatar */}
                <div className="hidden sm:flex items-center gap-2">
                  {user.user_metadata?.avatar_url ? (
                    <img
                      src={user.user_metadata.avatar_url}
                      alt={user.user_metadata?.full_name ?? 'User'}
                      className="h-8 w-8 rounded-full ring-2 ring-border"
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
                  <span className="hidden sm:inline">Keluar</span>
                </button>
              </div>
            ) : (
              <button
                onClick={handleLogin}
                className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:bg-accent-hover transition-colors"
              >
                <LogIn size={18} />
                Masuk
              </button>
            )}

            {/* Mobile menu toggle */}
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="md:hidden rounded-lg p-2 text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
              aria-label="Toggle menu"
            >
              {isMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      {isMenuOpen && (
        <div className="md:hidden border-t border-border bg-surface">
          <div className="space-y-1 px-4 py-3">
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
                    flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium
                    transition-colors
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
        </div>
      )}
    </nav>
  );
}
