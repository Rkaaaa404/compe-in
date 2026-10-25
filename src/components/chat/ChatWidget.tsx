'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import {
  X,
  Send,
  Sparkles,
  RotateCcw,
  Bot,
  User,
  Loader2,
  LogIn,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { safeLinkHref } from '@/lib/utils/links';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isError?: boolean;
}

const QUICK_PROMPTS = [
  '🔍 Rekomendasikan lomba hackathon yang dibuka',
  '⏰ Batas pendaftaran terdekat yang masih bisa daftar',
  '⚠️ Cek apakah ada jadwal bentrok di kompetisi saya',
  '🎯 Ada lomba CTF atau UI/UX yang gratis?',
];

export function ChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Halo! Saya **Compe-In Assistant** 🤖. Saya bisa membantu merekomendasikan lomba, membandingkan deadline dan biaya, atau memeriksa bentrok jadwal antar kompetisi Anda.\n\nAda yang ingin Anda tanyakan?',
    },
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeAbortCtrlRef = useRef<AbortController | null>(null);

  // Watch auth session
  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUser(user);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user && activeAbortCtrlRef.current) {
        activeAbortCtrlRef.current.abort();
      }
    });

    return () => {
      subscription.unsubscribe();
      if (activeAbortCtrlRef.current) {
        activeAbortCtrlRef.current.abort();
      }
    };
  }, []);

  // Auto-scroll to bottom on message update
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen && user) {
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen, user]);

  const handleLogin = async () => {
    const supabase = createClient();
    if (!supabase) return;
    const currentPath =
      window.location.pathname + window.location.search + window.location.hash;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(currentPath)}`,
      },
    });
    if (error) {
      alert(`Gagal masuk dengan Google: ${error.message}`);
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputValue).trim();
    if (!text || isLoading) return;

    if (text.length > 8000) {
      setErrorMessage('Pesan terlalu panjang (maksimal 8000 karakter).');
      return;
    }

    setErrorMessage(null);

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
    };

    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInputValue('');
    setIsLoading(true);

    const assistantMsgId = crypto.randomUUID();
    setMessages((prev) => [
      ...prev,
      { id: assistantMsgId, role: 'assistant', content: '' },
    ]);

    // Build history for API: omit welcome, empty, and failed messages
    const validHistory = messages.filter(
      (m) =>
        m.id !== 'welcome' &&
        !m.isError &&
        m.content.trim().length > 0 &&
        m.content.trim().length <= 8000
    );

    const historyCandidates = [...validHistory.slice(-19), userMessage];
    let totalChars = historyCandidates.reduce(
      (sum, m) => sum + m.content.length,
      0
    );
    let startIndex = 0;
    while (startIndex < historyCandidates.length - 1 && totalChars > 30000) {
      totalChars -= historyCandidates[startIndex].content.length;
      startIndex++;
    }
    const selectedHistory = historyCandidates.slice(startIndex);
    const abortCtrl = new AbortController();
    activeAbortCtrlRef.current = abortCtrl;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: selectedHistory.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
        signal: abortCtrl.signal,
      });

      if (!response.ok) {
        let errText = 'Gagal menghubungi asisten';
        try {
          const errJson = await response.json();
          if (errJson?.error) errText = errJson.error;
        } catch {
          errText = await response.text();
        }
        throw new Error(errText || `Server error (${response.status})`);
      }

      if (!response.body) {
        throw new Error('Tidak ada stream response dari server');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      const textChunks: string[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          const finalChunk = decoder.decode();
          if (finalChunk) {
            textChunks.push(finalChunk);
            const content = textChunks.join('');
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantMsgId ? { ...msg, content } : msg
              )
            );
          }
          break;
        }

        textChunks.push(decoder.decode(value, { stream: true }));
        const content = textChunks.join('');
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMsgId ? { ...msg, content } : msg
          )
        );
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Terjadi kendala saat memproses jawaban.';
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === assistantMsgId
            ? {
                ...msg,
                content: `⚠️ ${message}`,
                isError: true,
              }
            : msg
        )
      );
    } finally {
      setIsLoading(false);
      activeAbortCtrlRef.current = null;
    }
  };

  const handleResetChat = () => {
    if (activeAbortCtrlRef.current) {
      activeAbortCtrlRef.current.abort();
      activeAbortCtrlRef.current = null;
    }
    setIsLoading(false);
    setErrorMessage(null);
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content:
          'Riwayat obrolan telah dibersihkan. Apa yang ingin Anda tanyakan seputar kompetisi?',
      },
    ]);
  };

  /**
   * Helper to render markdown formatting and validate links against XSS/insecure protocols
   */
  const renderFormattedContent = (content: string) => {
    return content.split('\n').map((line, lineIdx) => {
      if (!line.trim()) {
        return <div key={lineIdx} className="h-2" />;
      }

      const isBullet =
        line.trim().startsWith('- ') || line.trim().startsWith('* ');
      const cleanLine = isBullet ? line.trim().slice(2) : line;

      const parts: React.ReactNode[] = [];
      const subParts = cleanLine.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)/g);

      subParts.forEach((part, partIdx) => {
        if (part.startsWith('[') && part.includes('](')) {
          const m = /\[([^\]]+)\]\(([^)]+)\)/.exec(part);
          if (m) {
            const label = m[1];
            const rawHref = m[2];
            const safeHref = safeLinkHref(rawHref);

            if (safeHref) {
              parts.push(
                <Link
                  key={partIdx}
                  href={safeHref}
                  className="font-bold text-accent underline underline-offset-2 hover:opacity-80 inline-flex items-center gap-0.5"
                >
                  {label}
                </Link>
              );
            } else {
              parts.push(<span key={partIdx}>{label}</span>);
            }
            return;
          }
        }

        if (part.startsWith('**') && part.endsWith('**')) {
          parts.push(
            <strong key={partIdx} className="font-bold text-foreground">
              {part.slice(2, -2)}
            </strong>
          );
          return;
        }

        parts.push(part);
      });

      return (
        <p
          key={lineIdx}
          className={`leading-relaxed ${
            isBullet ? 'flex items-start gap-1.5 pl-2' : ''
          }`}
        >
          {isBullet && <span className="text-accent mt-0.5">•</span>}
          <span>{parts}</span>
        </p>
      );
    });
  };

  return (
    <>
      {/* Floating Action Button (FAB) */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex h-12 w-12 sm:h-auto sm:w-auto items-center justify-center gap-2.5 rounded-full bg-accent p-0 sm:px-4 sm:py-3 text-sm font-bold text-accent-foreground shadow-xl transition-all duration-200 hover:scale-105 hover:bg-accent-hover hover:shadow-2xl ring-4 ring-accent/20 animate-in zoom-in-95"
          aria-label="Buka Asisten AI"
        >
          <div className="relative">
            <Bot size={20} />
            <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
          </div>
          <span className="hidden sm:inline font-bold">Tanya Asisten AI</span>
        </button>
      )}

      {/* Floating Chat Drawer */}
      {isOpen && (
        <div className="fixed inset-x-0 bottom-0 sm:inset-x-auto sm:right-6 sm:bottom-6 z-50 flex flex-col w-full sm:w-[420px] h-[88dvh] max-h-[92dvh] sm:h-[560px] sm:max-h-[85vh] rounded-t-3xl sm:rounded-3xl border-t border-x sm:border border-border bg-surface shadow-2xl overflow-hidden transition-all animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
          {/* Mobile Drag Indicator */}
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-border sm:hidden shrink-0" />

          {/* Chat Header */}
          <div className="flex items-center justify-between border-b border-border bg-surface-hover/80 px-4 py-3 sm:py-3.5 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <div className="relative flex h-9 w-9 items-center justify-center rounded-2xl bg-accent text-accent-foreground shadow-sm">
                <Bot size={20} />
                <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-surface" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                  Compe-In Assistant
                  <Sparkles size={12} className="text-accent" />
                </h3>
                <p className="text-[11px] text-muted">Didukung Gemini AI & Live Database</p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleResetChat}
                className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-foreground transition-colors"
                title="Bersihkan Percakapan"
              >
                <RotateCcw size={16} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-foreground transition-colors"
                title="Tutup Percakapan"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto touch-momentum p-4 space-y-4 text-xs">
            {messages.map((message) => {
              const isAssistant = message.role === 'assistant';

              return (
                <div
                  key={message.id}
                  className={`flex gap-2.5 ${
                    isAssistant ? 'items-start' : 'items-end justify-end'
                  }`}
                >
                  {isAssistant && (
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent text-xs">
                      <Bot size={14} />
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-xs space-y-1 ${
                      isAssistant
                        ? message.isError
                          ? 'bg-rose-500/10 border border-rose-500/20 text-rose-500'
                          : 'bg-surface-hover border border-border/80 text-foreground'
                        : 'bg-accent text-accent-foreground font-medium rounded-br-xs'
                    }`}
                  >
                    {isAssistant && !message.content && isLoading ? (
                      <div className="flex items-center gap-2 text-muted py-1">
                        <Loader2 size={13} className="animate-spin text-accent" />
                        <span>Sedang mencari data & memproses...</span>
                      </div>
                    ) : (
                      renderFormattedContent(message.content)
                    )}
                  </div>

                  {!isAssistant && (
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-background text-xs">
                      <User size={13} />
                    </div>
                  )}
                </div>
              );
            })}

            {/* Quick Suggestions (if few messages & authenticated) */}
            {user && messages.length <= 2 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-[11px] font-semibold text-muted">Contoh pertanyaan cepat:</p>
                <div className="flex flex-col gap-1.5">
                  {QUICK_PROMPTS.map((prompt, idx) => (
                    <button
                      type="button"
                      key={idx}
                      onClick={() => handleSendMessage(prompt)}
                      disabled={isLoading}
                      className="w-full text-left rounded-xl border border-border bg-surface px-3.5 py-2.5 min-h-[42px] flex items-center text-xs sm:text-[11px] text-muted hover:border-accent hover:text-foreground hover:bg-accent/5 transition-all text-ellipsis overflow-hidden"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="px-4 py-2 bg-rose-500/10 border-t border-rose-500/20 text-rose-500 text-[11px]">
              {errorMessage}
            </div>
          )}

          {/* Bottom Area: Sign-in CTA for Guests OR Input Bar for Users */}
          {!user ? (
            <div className="border-t border-border bg-surface p-4 pb-safe sm:pb-4 text-center space-y-2.5">
              <p className="text-xs text-muted">
                Masuk dengan akun Google untuk berinteraksi dengan Asisten AI Compe-In.
              </p>
              <button
                type="button"
                onClick={handleLogin}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-accent text-accent-foreground text-sm sm:text-xs font-semibold hover:bg-accent-hover transition-colors shadow-sm"
              >
                <LogIn size={16} /> Masuk dengan Google
              </button>
            </div>
          ) : (
            <div className="border-t border-border bg-surface p-3 pb-safe sm:pb-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-center gap-2"
              >
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={8000}
                  placeholder="Ketik pertanyaan seputar lomba..."
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  disabled={isLoading}
                  className="flex-1 rounded-xl border border-border bg-surface-hover/60 px-3.5 py-2.5 min-h-[44px] text-sm sm:text-xs text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={!inputValue.trim() || isLoading}
                  className="flex h-11 w-11 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground hover:bg-accent-hover transition-colors disabled:opacity-40"
                >
                  {isLoading ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Send size={16} />
                  )}
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </>
  );
}
