'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  X,
  Send,
  RotateCcw,
  Bot,
  User,
  Loader2,
  LogIn,
  Expand,
  Shrink,
  Maximize2,
  Minimize2,
  ImagePlus,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import dynamic from 'next/dynamic';
import type { ActionStatus } from '@/lib/ai/actions';
import { ACTION_NONCE_HEADER, CHAT_ATTACHMENT_MAX_CHARS } from '@/lib/ai/chat-constants';

// react-markdown + remark-gfm load only when the chat renders a message,
// not with every page (the widget is mounted in the root layout).
const ChatMessageContent = dynamic(() =>
  import('@/components/chat/ChatMessageContent').then((m) => m.ChatMessageContent)
);

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isError?: boolean;
  /** Nonce from the response header; authorizes action-card markers in content. */
  actionNonce?: string;
  actionStatuses?: Record<number, ActionStatus>;
  /** Thumbnail of a poster the user attached. */
  attachmentPreview?: string;
}

interface PendingAttachment {
  dataUrl: string;
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp';
  name: string;
}

const ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const DEFAULT_ATTACHMENT_PROMPT = 'Tolong buatkan draf lomba dari poster ini.';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Halo! Saya **Compe-In Assistant** 🤖. Selain mencari lomba dan cek bentrok jadwal, sekarang saya bisa:\n\n- **Menjalankan aksi** (ikuti lomba, ubah status/babak, pengingat Telegram) setelah kamu konfirmasi\n- **Smart import** dari link atau poster lomba (lampirkan gambar)\n- **Menyusun rencana mingguan** dan **rekomendasi personal**\n- **Menjawab dari guidebook** resmi lomba, lengkap dengan kutipan\n- **Meringkas tim** dan menambah link ke hub tim\n\nAda yang bisa saya bantu?',
};

const QUICK_PROMPTS = [
  '🗓️ Minggu ini aku harus ngapain aja?',
  '🎯 Rekomendasikan lomba yang cocok buatku',
  '📘 Tanya guidebook: syarat peserta lomba yang aku ikuti',
  '👥 Ringkas progres timku',
  '⚠️ Cek apakah ada jadwal bentrok di kompetisi saya',
];

type ViewMode = 'compact' | 'expanded' | 'fullscreen';

export function ChatWidget() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    if (pathname === '/login') setIsOpen(false);
  }
  const [viewMode, setViewMode] = useState<ViewMode>('compact');
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [isPreparingAttachment, setIsPreparingAttachment] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const prevNonFullscreenModeRef = useRef<'compact' | 'expanded'>('compact');
  const currentUserIdRef = useRef<string | null | undefined>(undefined);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const messageContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);
  const activeAbortCtrlRef = useRef<AbortController | null>(null);

  // Watch auth session and isolate chat state across users
  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;

    // INITIAL_SESSION (first event) records the current user; no extra
    // getUser() round-trip is needed for this UI-only state.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const newUserId = session?.user?.id ?? null;
      setUser(session?.user ?? null);

      // Initial session resolution: record user ID without clearing conversation
      if (currentUserIdRef.current === undefined) {
        currentUserIdRef.current = newUserId;
        return;
      }

      // Actual user change or logout
      if (currentUserIdRef.current !== newUserId) {
        currentUserIdRef.current = newUserId;

        // Abort in-flight request
        if (activeAbortCtrlRef.current) {
          const ctrl = activeAbortCtrlRef.current;
          activeAbortCtrlRef.current = null;
          ctrl.abort();
        }

        // Clear state back to initial welcome
        setMessages([WELCOME_MESSAGE]);
        setAttachment(null);
        setInputValue('');
        setIsLoading(false);
        setErrorMessage(null);
        setIsOpen(false);
        document.body.style.overflow = '';
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Sync native dialog state & modal/nonmodal behavior
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (!isOpen) {
      if (dialog.open) {
        dialog.close();
      }
      document.body.style.overflow = '';
      return;
    }

    if (viewMode === 'fullscreen') {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }

    const isModal = viewMode === 'fullscreen';

    if (dialog.open) {
      dialog.close();
    }

    if (isModal) {
      dialog.showModal();
    } else {
      dialog.show();
    }
  }, [isOpen, viewMode]);

  // Clean up body scroll lock on unmount
  useEffect(() => {
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  // Auto-scroll message container on message updates (when open)
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // Release the scroll lock when navigating to /login (the chat closes above)
  useEffect(() => {
    if (pathname === '/login') {
      document.body.style.overflow = '';
    }
  }, [pathname]);

  const openChat = () => {
    setIsOpen(true);
    requestAnimationFrame(() => {
      if (user) {
        inputRef.current?.focus();
      }
    });
  };

  const closeChat = () => {
    setIsOpen(false);
    document.body.style.overflow = '';
    if (viewMode === 'fullscreen') {
      setViewMode(prevNonFullscreenModeRef.current);
    }
    requestAnimationFrame(() => {
      fabRef.current?.focus();
    });
  };

  const changeViewMode = (newMode: ViewMode) => {
    if (newMode === viewMode) return;

    const currentActiveElement = document.activeElement as HTMLElement | null;
    const currentScrollTop = messageContainerRef.current?.scrollTop;

    if (viewMode !== 'fullscreen') {
      prevNonFullscreenModeRef.current = viewMode;
    }

    setViewMode(newMode);

    requestAnimationFrame(() => {
      if (messageContainerRef.current && currentScrollTop !== undefined) {
        messageContainerRef.current.scrollTop = currentScrollTop;
      }
      if (currentActiveElement && currentActiveElement.focus) {
        currentActiveElement.focus();
      }
    });
  };

  const handleResetChat = () => {
    if (activeAbortCtrlRef.current) {
      const ctrl = activeAbortCtrlRef.current;
      activeAbortCtrlRef.current = null;
      ctrl.abort();
    }
    setIsLoading(false);
    setErrorMessage(null);
    setAttachment(null);
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content:
          'Riwayat obrolan telah dibersihkan. Apa yang ingin Anda tanyakan seputar kompetisi?',
      },
    ]);
  };

  const handleActionStatusChange = (messageId: string, index: number, status: ActionStatus) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId ? { ...m, actionStatuses: { ...m.actionStatuses, [index]: status } } : m
      )
    );
  };

  const handlePickAttachment = async (file: File | undefined) => {
    if (!file) return;
    if (!(ATTACHMENT_TYPES as readonly string[]).includes(file.type)) {
      setErrorMessage('Lampiran harus berupa gambar JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMessage('Gambar terlalu besar (maksimal 15 MB sebelum dikompres).');
      return;
    }
    setErrorMessage(null);
    setIsPreparingAttachment(true);
    try {
      const { compressPosterImage } = await import('@/lib/utils/image-compression');
      const { blob } = await compressPosterImage(file, 'jpg');
      const dataUrl = await blobToDataUrl(blob);
      const mediaType = blob.type as PendingAttachment['mediaType'];
      if (
        !(ATTACHMENT_TYPES as readonly string[]).includes(mediaType) ||
        dataUrl.length > CHAT_ATTACHMENT_MAX_CHARS
      ) {
        throw new Error('Gambar tidak dapat dikompres di bawah batas ukuran.');
      }
      setAttachment({ dataUrl, mediaType, name: file.name });
      inputRef.current?.focus();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal memproses gambar.');
    } finally {
      setIsPreparingAttachment(false);
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const sentAttachment = textToSend ? null : attachment;
    const text =
      (textToSend || inputValue).trim() || (sentAttachment ? DEFAULT_ATTACHMENT_PROMPT : '');
    if (!text || isLoading || isPreparingAttachment) return;

    if (text.length > 8000) {
      setErrorMessage('Pesan terlalu panjang (maksimal 8000 karakter).');
      return;
    }

    setErrorMessage(null);

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      attachmentPreview: sentAttachment?.dataUrl,
    };

    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInputValue('');
    if (sentAttachment) setAttachment(null);
    setIsLoading(true);

    const assistantMsgId = crypto.randomUUID();
    setMessages((prev) => [
      ...prev,
      { id: assistantMsgId, role: 'assistant', content: '' },
    ]);

    // Action-card markers become short notes (with the user's decision) for the model.
    // Loaded on send so the card parser (zod) stays out of every page's bundle.
    const { markersToHistoryText } = await import('@/lib/ai/actions');
    const validHistory = messages
      .filter((m) => m.id !== 'welcome' && !m.isError)
      .map((m) =>
        m.role === 'assistant'
          ? { ...m, content: markersToHistoryText(m.content, m.actionNonce, m.actionStatuses) }
          : m
      )
      .filter((m) => m.content.trim().length > 0 && m.content.trim().length <= 8000);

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
          ...(sentAttachment
            ? { attachment: { dataUrl: sentAttachment.dataUrl, mediaType: sentAttachment.mediaType } }
            : {}),
        }),
        signal: abortCtrl.signal,
      });

      // Request guard
      if (activeAbortCtrlRef.current !== abortCtrl) return;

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

      const actionNonce = response.headers.get(ACTION_NONCE_HEADER) ?? undefined;
      setMessages((prev) =>
        prev.map((msg) => (msg.id === assistantMsgId ? { ...msg, actionNonce } : msg))
      );

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      const textChunks: string[] = [];

      while (true) {
        const { done, value } = await reader.read();

        // Request guard
        if (activeAbortCtrlRef.current !== abortCtrl) return;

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
      if (activeAbortCtrlRef.current !== abortCtrl) return;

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
      if (activeAbortCtrlRef.current === abortCtrl) {
        activeAbortCtrlRef.current = null;
        setIsLoading(false);
      }
    }
  };

  if (pathname === '/login') {
    return null;
  }

  const dialogModeClasses =
    viewMode === 'fullscreen'
      ? 'fixed inset-0 m-0 p-0 w-full h-[100dvh] max-w-none max-h-none rounded-none border-0 z-50 bg-surface text-foreground shadow-2xl backdrop:bg-background/80 backdrop:backdrop-blur-sm'
      : viewMode === 'expanded'
      ? 'fixed inset-x-0 bottom-0 sm:inset-auto sm:right-6 sm:bottom-6 z-50 m-0 p-0 w-full sm:w-[min(760px,calc(100vw-48px))] h-[88dvh] sm:h-[min(800px,90dvh)] max-h-[92dvh] sm:max-h-none rounded-t-2xl sm:rounded-2xl border border-border bg-surface text-foreground shadow-2xl overflow-hidden'
      : 'fixed inset-x-0 bottom-0 sm:inset-auto sm:right-6 sm:bottom-6 z-50 m-0 p-0 w-full sm:w-[min(420px,calc(100vw-48px))] h-[88dvh] sm:h-[min(560px,85dvh)] max-h-[92dvh] sm:max-h-none rounded-t-2xl sm:rounded-2xl border border-border bg-surface text-foreground shadow-2xl overflow-hidden';

  return (
    <>
      {/* Floating Action Button */}
      {!isOpen && (
        <button
          ref={fabRef}
          type="button"
          onClick={openChat}
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex h-12 w-12 sm:h-auto sm:w-auto items-center justify-center gap-2.5 rounded-full bg-accent p-0 sm:px-4 sm:py-3 text-sm font-bold text-accent-foreground shadow-xl transition-all duration-200 hover:scale-105 hover:bg-accent-hover hover:shadow-2xl ring-4 ring-accent/20 animate-in zoom-in-95 min-h-[44px] min-w-[44px]"
          aria-label="Buka Asisten AI"
        >
          <div className="relative">
            <Bot size={20} />
            <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
            </span>
          </div>
          <span className="hidden sm:inline">Tanya AI</span>
        </button>
      )}

      {/* Persistent Native Dialog */}
      <dialog
        ref={dialogRef}
        id="chat-widget-dialog"
        aria-labelledby="chat-widget-title"
        onCancel={(e) => {
          e.preventDefault();
          if (viewMode === 'fullscreen') {
            changeViewMode(prevNonFullscreenModeRef.current);
          } else {
            closeChat();
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            if (viewMode === 'fullscreen') {
              changeViewMode(prevNonFullscreenModeRef.current);
            } else {
              closeChat();
            }
          }
        }}
        className={`open:flex [&:not([open])]:hidden flex-col ${dialogModeClasses}`}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground shadow-xs">
              <Bot size={18} />
            </div>
            <div className="min-w-0">
              <h2
                id="chat-widget-title"
                className="text-sm font-bold text-foreground truncate"
              >
                Compe-In Assistant
              </h2>
              <p className="text-[11px] text-muted flex items-center gap-1.5 truncate">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                AI Rekomendasi &amp; Jadwal
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {/* Reset button */}
            <button
              type="button"
              onClick={handleResetChat}
              disabled={isLoading}
              aria-label="Bersihkan obrolan"
              title="Bersihkan obrolan"
              className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-xl text-muted hover:bg-surface-hover hover:text-foreground transition-colors disabled:opacity-40 min-h-[44px] min-w-[44px]"
            >
              <RotateCcw size={16} />
            </button>

            {/* Resize compact/expanded toggle (hidden on mobile, disabled in fullscreen) */}
            <button
              type="button"
              onClick={() =>
                changeViewMode(viewMode === 'expanded' ? 'compact' : 'expanded')
              }
              disabled={viewMode === 'fullscreen'}
              aria-label={
                viewMode === 'expanded' ? 'Perkecil chat' : 'Perbesar chat'
              }
              title={
                viewMode === 'expanded' ? 'Perkecil chat' : 'Perbesar chat'
              }
              className="hidden sm:flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-xl text-muted hover:bg-surface-hover hover:text-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed min-h-[44px] min-w-[44px]"
            >
              {viewMode === 'expanded' ? <Shrink size={16} /> : <Expand size={16} />}
            </button>

            {/* Fullscreen toggle */}
            <button
              type="button"
              onClick={() =>
                changeViewMode(
                  viewMode === 'fullscreen'
                    ? prevNonFullscreenModeRef.current
                    : 'fullscreen'
                )
              }
              aria-label={
                viewMode === 'fullscreen' ? 'Keluar layar penuh' : 'Layar penuh'
              }
              title={
                viewMode === 'fullscreen' ? 'Keluar layar penuh' : 'Layar penuh'
              }
              className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-xl text-muted hover:bg-surface-hover hover:text-foreground transition-colors min-h-[44px] min-w-[44px]"
            >
              {viewMode === 'fullscreen' ? (
                <Minimize2 size={16} />
              ) : (
                <Maximize2 size={16} />
              )}
            </button>

            {/* Close button */}
            <button
              type="button"
              onClick={closeChat}
              aria-label="Tutup chat"
              title="Tutup chat"
              className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-xl text-muted hover:bg-surface-hover hover:text-foreground transition-colors min-h-[44px] min-w-[44px]"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Message area with centering bound for wide screens */}
        <div
          ref={messageContainerRef}
          className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5"
        >
          <div className="mx-auto w-full max-w-[960px] space-y-4">
            {messages.map((message) => {
              const isAssistant = message.role === 'assistant';
              return (
                <div
                  key={message.id}
                  className={`flex items-start gap-2.5 ${
                    isAssistant ? 'justify-start' : 'justify-end'
                  }`}
                >
                  {isAssistant && (
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground text-xs mt-0.5">
                      <Bot size={13} />
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] sm:max-w-[80%] rounded-2xl px-4 py-3 shadow-xs space-y-1 ${
                      isAssistant
                        ? message.isError
                          ? 'bg-rose-500/10 border border-rose-500/20 text-rose-500'
                          : 'bg-surface-hover border border-border/80 text-foreground'
                        : 'bg-accent text-accent-foreground font-medium rounded-br-xs'
                    }`}
                  >
                    {isAssistant ? (
                      !message.content && isLoading ? (
                        <div className="flex items-center gap-2 text-muted py-1">
                          <Loader2 size={13} className="animate-spin text-accent" />
                          <span>Sedang mencari data &amp; memproses...</span>
                        </div>
                      ) : (
                        <ChatMessageContent
                          content={message.content}
                          actionNonce={message.actionNonce}
                          actionStatuses={message.actionStatuses}
                          onActionStatusChange={(index, status) =>
                            handleActionStatusChange(message.id, index, status)
                          }
                        />
                      )
                    ) : (
                      <>
                        {message.attachmentPreview && (
                          // eslint-disable-next-line @next/next/no-img-element -- local data URL preview
                          <img
                            src={message.attachmentPreview}
                            alt="Poster terlampir"
                            className="mb-1 max-h-40 rounded-lg object-contain"
                          />
                        )}
                        <div className="whitespace-pre-wrap break-words">{message.content}</div>
                      </>
                    )}
                  </div>

                  {!isAssistant && (
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-background text-xs mt-0.5">
                      <User size={13} />
                    </div>
                  )}
                </div>
              );
            })}

            {/* Quick Suggestions */}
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
                      className="w-full text-left rounded-xl border border-border bg-surface px-3.5 py-2.5 min-h-[44px] flex items-center text-xs text-muted hover:border-accent hover:text-foreground hover:bg-accent/5 transition-all text-ellipsis overflow-hidden"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Error Banner */}
        {errorMessage && (
          <div className="px-4 py-2 bg-rose-500/10 border-t border-rose-500/20 text-rose-500 text-[11px] shrink-0">
            {errorMessage}
          </div>
        )}

        {/* Bottom Area: Sign-in CTA for Guests OR Input Bar for Users */}
        {!user ? (
          <div className="border-t border-border bg-surface p-4 pb-safe sm:pb-4 text-center space-y-2.5 shrink-0">
            <p className="text-xs text-muted">
              Masuk dengan akun Google untuk berinteraksi dengan Asisten AI Compe-In.
            </p>
            <Link
              href={`/login?next=${encodeURIComponent(pathname || '/dashboard')}`}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-accent text-accent-foreground text-sm sm:text-xs font-semibold hover:bg-accent-hover transition-colors shadow-sm"
            >
              <LogIn size={16} /> Masuk dengan Google
            </Link>
          </div>
        ) : (
          <div className="border-t border-border bg-surface p-3 pb-safe sm:p-4 sm:pb-4 shrink-0">
            <div className="mx-auto w-full max-w-[960px]">
              {attachment && (
                <div className="mb-2 flex items-center gap-2 rounded-xl border border-border bg-surface-hover/60 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local data URL preview */}
                  <img src={attachment.dataUrl} alt="" className="h-10 w-10 rounded-md object-cover" />
                  <span className="min-w-0 flex-1 truncate text-xs text-muted">{attachment.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    aria-label="Hapus lampiran"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-center gap-2"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    handlePickAttachment(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoading || isPreparingAttachment}
                  aria-label="Lampirkan poster lomba"
                  title="Lampirkan poster lomba (smart import)"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border text-muted hover:text-foreground hover:bg-surface-hover transition-colors disabled:opacity-40 min-h-[44px] min-w-[44px]"
                >
                  {isPreparingAttachment ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <ImagePlus size={16} />
                  )}
                </button>
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={8000}
                  placeholder={
                    attachment
                      ? 'Tambahkan pesan (opsional)...'
                      : 'Tanya, tempel link lomba, atau minta aksi...'
                  }
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  disabled={isLoading}
                  className="flex-1 rounded-xl border border-border bg-surface-hover/60 px-3.5 py-2.5 min-h-[44px] text-sm text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={(!inputValue.trim() && !attachment) || isLoading || isPreparingAttachment}
                  aria-label="Kirim pesan"
                  className="flex h-11 w-11 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground hover:bg-accent-hover transition-colors disabled:opacity-40 min-h-[44px] min-w-[44px]"
                >
                  {isLoading ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Send size={16} />
                  )}
                </button>
              </form>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
