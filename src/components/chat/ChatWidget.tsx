'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import {
  MessageSquare,
  X,
  Send,
  Sparkles,
  RotateCcw,
  Bot,
  User,
  Loader2,
  Minimize2,
  ExternalLink,
  ChevronDown,
} from 'lucide-react';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const QUICK_PROMPTS = [
  '🔍 Rekomendasikan lomba hackathon yang dibuka',
  '⏰ Batas pendaftaran terdekat yang masih bisa daftar',
  '⚠️ Cek apakah ada jadwal bentrok di kompetisi saya',
  '🎯 Ada lomba CTF atau UI/UX yang gratis?',
];

export function ChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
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
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll to bottom on message update
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen]);

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputValue).trim();
    if (!text || isLoading) return;

    const userMessage: ChatMessage = {
      id: String(Date.now()),
      role: 'user',
      content: text,
    };

    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInputValue('');
    setIsLoading(true);

    const assistantMsgId = String(Date.now() + 1);
    // Placeholder assistant message
    setMessages((prev) => [
      ...prev,
      { id: assistantMsgId, role: 'assistant', content: '' },
    ]);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: newMessages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });

      if (!response.ok) {
        throw new Error('Gagal menghubungi asisten');
      }

      if (!response.body) {
        throw new Error('Tidak ada stream response');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        accumulated += chunk;

        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMsgId ? { ...msg, content: accumulated } : msg
          )
        );
      }
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === assistantMsgId
            ? {
                ...msg,
                content:
                  'Maaf, terjadi kendala saat memproses jawaban. Silakan coba ajukan pertanyaan kembali.',
              }
            : msg
        )
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetChat = () => {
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
   * Helper to render basic markdown formatting:
   * Bold (**text**), Links ([Label](url)), and paragraphs.
   */
  const renderFormattedContent = (content: string) => {
    // Regex for markdown links: [text](url)
    const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;

    return content.split('\n').map((line, lineIdx) => {
      if (!line.trim()) {
        return <div key={lineIdx} className="h-2" />;
      }

      // Check if bullet point
      const isBullet = line.trim().startsWith('- ') || line.trim().startsWith('* ');
      const cleanLine = isBullet ? line.trim().slice(2) : line;

      // Parse links and bold within line
      const parts: React.ReactNode[] = [];
      let lastIndex = 0;
      let match: RegExpExecArray | null;

      // Simple parser for [text](url)
      const currentText = cleanLine;
      const subParts = currentText.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)/g);

      subParts.forEach((part, partIdx) => {
        if (part.startsWith('[') && part.includes('](')) {
          const m = /\[([^\]]+)\]\(([^)]+)\)/.exec(part);
          if (m) {
            const label = m[1];
            const href = m[2];
            parts.push(
              <Link
                key={partIdx}
                href={href}
                className="font-bold text-accent underline underline-offset-2 hover:opacity-80 inline-flex items-center gap-0.5"
              >
                {label}
              </Link>
            );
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
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 z-40 flex items-center gap-2.5 rounded-full bg-accent px-4 py-3 text-sm font-bold text-accent-foreground shadow-xl transition-all duration-200 hover:scale-105 hover:bg-accent-hover hover:shadow-2xl ring-4 ring-accent/20 animate-in zoom-in-95"
          aria-label="Buka Asisten AI"
        >
          <div className="relative">
            <Bot size={20} />
            <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
          </div>
          <span className="font-bold">Tanya Asisten AI</span>
        </button>
      )}

      {/* Floating Chat Drawer */}
      {isOpen && (
        <div className="fixed bottom-6 right-4 sm:right-6 z-50 flex flex-col w-[calc(100vw-2rem)] sm:w-[410px] h-[560px] max-h-[85vh] rounded-3xl border border-border bg-surface shadow-2xl overflow-hidden transition-all animate-in zoom-in-95 duration-200">
          {/* Chat Header */}
          <div className="flex items-center justify-between border-b border-border bg-surface-hover/80 px-4 py-3.5 backdrop-blur-md">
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
                onClick={handleResetChat}
                className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-foreground transition-colors"
                title="Bersihkan Percakapan"
              >
                <RotateCcw size={15} />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-foreground transition-colors"
                title="Tutup Percakapan"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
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
                        ? 'bg-surface-hover border border-border/80 text-foreground'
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

            {/* Quick Suggestions (if few messages) */}
            {messages.length <= 2 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-[11px] font-semibold text-muted">Contoh pertanyaan cepat:</p>
                <div className="flex flex-col gap-1.5">
                  {QUICK_PROMPTS.map((prompt, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleSendMessage(prompt)}
                      disabled={isLoading}
                      className="w-full text-left rounded-xl border border-border bg-surface px-3 py-2 text-[11px] text-muted hover:border-accent hover:text-foreground hover:bg-accent/5 transition-all text-ellipsis overflow-hidden"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar */}
          <div className="border-t border-border bg-surface p-3">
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
                placeholder="Ketik pertanyaan seputar lomba..."
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                disabled={isLoading}
                className="flex-1 rounded-xl border border-border bg-surface-hover/60 px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
              />

              <button
                type="submit"
                disabled={!inputValue.trim() || isLoading}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground hover:bg-accent-hover transition-colors disabled:opacity-40"
              >
                {isLoading ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Send size={15} />
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
