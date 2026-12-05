'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Mail, Check, AlertTriangle, Loader2, ArrowRight, LogIn } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { User } from '@supabase/supabase-js';
import { apiFetch } from '@/lib/utils/api-fetch';

export function InviteClient() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  const [tokenInput, setTokenInput] = useState('');
  const [activeToken, setActiveToken] = useState<string | null>(null);

  const [inspectedInfo, setInspectedInfo] = useState<{
    workspace_name: string;
    role: string;
  } | null>(null);

  const [isInspecting, setIsInspecting] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const inspectToken = async (tok: string) => {
    setIsInspecting(true);
    setErrorMsg(null);
    setInspectedInfo(null);

    try {
      const res = await apiFetch('/api/invitations/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tok }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Undangan tidak valid atau sudah kedaluwarsa');
      }

      setInspectedInfo(data.invitation);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memeriksa undangan');
    } finally {
      setIsInspecting(false);
    }
  };

  // 1. Capture token from URL hash on mount, persist to sessionStorage, clear URL hash
  useEffect(() => {
    let capturedToken: string | null = null;

    if (typeof window !== 'undefined') {
      const hash = window.location.hash;
      const match = hash.match(/code=([a-f0-9]+)/i);
      if (match && match[1]) {
        capturedToken = match[1];
        try {
          sessionStorage.setItem('workspace-invite-token', capturedToken);
        } catch {
          // sessionStorage unavailable
        }
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } else {
        try {
          capturedToken = sessionStorage.getItem('workspace-invite-token');
        } catch {
          // ignore
        }
      }
    }

    // 2. Check auth, then apply the captured token (the form is hidden until then)
    const supabase = createClient();
    const userPromise = supabase
      ? supabase.auth.getUser().then(({ data: { user } }) => user)
      : Promise.resolve(null);
    userPromise.then((user) => {
      if (capturedToken) {
        setActiveToken(capturedToken);
        setTokenInput(capturedToken);
      }
      setUser(user);
      setIsCheckingAuth(false);
      if (user && capturedToken) {
        inspectToken(capturedToken);
      }
    });
  }, []);

  const handleManualInspect = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tokenInput.trim();
    if (!trimmed) return;
    setActiveToken(trimmed);
    try {
      sessionStorage.setItem('workspace-invite-token', trimmed);
    } catch {
      // ignore
    }
    inspectToken(trimmed);
  };

  const handleAccept = async () => {
    if (!activeToken) return;

    setIsAccepting(true);
    setErrorMsg(null);

    try {
      const res = await apiFetch('/api/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: activeToken }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal menerima undangan');
      }

      try {
        sessionStorage.removeItem('workspace-invite-token');
      } catch {
        // ignore
      }

      const workspaceId = data.result?.workspace_id;
      if (workspaceId) {
        router.push(`/workspaces/${workspaceId}`);
      } else {
        router.push('/workspaces');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menerima undangan');
    } finally {
      setIsAccepting(false);
    }
  };

  const handleLoginRedirect = () => {
    router.push('/login?next=/invite');
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-16 sm:px-6">
      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xl">
        {/* Header */}
        <div className="border-b border-border bg-surface-hover/30 p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/10 text-accent">
            <Mail className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Undangan Workspace Tim
          </h1>
          <p className="mt-1 text-xs text-muted">
            Bergabunglah ke dalam rencana kerja dan linimasa kompetisi tim di Compe-In.
          </p>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 text-xs">
          {errorMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-rose-500">
              <AlertTriangle size={15} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {isCheckingAuth ? (
            <div className="flex items-center justify-center py-8 text-muted">
              <Loader2 className="animate-spin mr-2" size={16} />
              <span>Memeriksa status masuk...</span>
            </div>
          ) : !user ? (
            /* Unauthenticated user state */
            <div className="space-y-4 text-center py-2">
              <p className="text-muted leading-relaxed">
                Anda perlu masuk ke akun Compe-In terlebih dahulu untuk melihat dan menerima undangan workspace ini.
              </p>
              <button
                type="button"
                onClick={handleLoginRedirect}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover transition-colors shadow-sm w-full"
              >
                <LogIn size={15} />
                <span>Masuk untuk Menerima Undangan</span>
              </button>
            </div>
          ) : (
            /* Authenticated user state */
            <div className="space-y-4">
              {inspectedInfo ? (
                <div className="rounded-xl border border-accent/20 bg-accent/5 p-4 space-y-3">
                  <div className="text-center space-y-1">
                    <span className="text-[11px] text-muted">Anda diundang bergabung ke</span>
                    <h2 className="text-lg font-bold text-foreground">
                      {inspectedInfo.workspace_name}
                    </h2>
                    <span className="inline-block rounded-md bg-accent/20 px-2.5 py-0.5 text-[11px] font-semibold text-accent capitalize">
                      Peran: {inspectedInfo.role}
                    </span>
                  </div>

                  <p className="text-[11px] text-muted text-center leading-relaxed">
                    Sebagai <strong className="text-foreground capitalize">{inspectedInfo.role}</strong>, Anda dapat {inspectedInfo.role === 'editor' ? 'mengedit, menjadwalkan, dan menugaskan pekerjaan bersama tim.' : 'melihat jadwal dan perkembangan rencana kerja tim.'}
                  </p>

                  <div className="pt-2 flex items-center justify-center">
                    <button
                      type="button"
                      onClick={handleAccept}
                      disabled={isAccepting}
                      className="flex items-center justify-center gap-2 rounded-xl bg-accent px-6 py-2.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover transition-colors shadow-sm w-full disabled:opacity-50"
                    >
                      {isAccepting ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <Check size={15} />
                      )}
                      <span>Terima & Masuk ke Workspace</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Manual code input or loading */
                <form onSubmit={handleManualInspect} className="space-y-3">
                  <div className="space-y-1">
                    <label className="font-semibold text-foreground">
                      Kode Token Undangan
                    </label>
                    <input
                      type="text"
                      placeholder="Tempel kode 64-karakter undangan..."
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-mono text-foreground focus:border-accent focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isInspecting || !tokenInput.trim()}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover transition-colors w-full disabled:opacity-50"
                  >
                    {isInspecting ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <ArrowRight size={14} />
                    )}
                    <span>Periksa Undangan</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
