'use client';

import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import Link from 'next/link';
import { safeLinkHref } from '@/lib/utils/links';
import { parseMessageSegments, type ActionStatus } from '@/lib/ai/actions';
import { ChatActionCard } from '@/components/chat/ChatActionCard';

interface ChatMessageContentProps {
  content: string;
  /** Per-response nonce; only markers carrying it render as action cards. */
  actionNonce?: string;
  actionStatuses?: Record<number, ActionStatus>;
  onActionStatusChange?: (index: number, status: ActionStatus) => void;
}

export function ChatMessageContent({
  content,
  actionNonce,
  actionStatuses = {},
  onActionStatusChange,
}: ChatMessageContentProps) {
  const segments = parseMessageSegments(content, actionNonce);
  return (
    <div className="chat-markdown text-sm leading-relaxed text-foreground break-words space-y-2">
      {segments.map((segment, i) =>
        segment.type === 'text' ? (
          <MarkdownBlock key={i} text={segment.text} />
        ) : (
          <ChatActionCard
            key={i}
            action={segment.action}
            status={actionStatuses[segment.index] ?? 'pending'}
            onStatusChange={(status) => onActionStatusChange?.(segment.index, status)}
          />
        )
      )}
    </div>
  );
}

function MarkdownBlock({ text }: { text: string }) {
  return (
    <ReactMarkdown
      skipHtml
      remarkPlugins={[remarkGfm]}
      urlTransform={(url) => safeLinkHref(url) ?? ''}
      components={{
        // Disable remote images; render alt text safely
        img({ alt }) {
          return <span className="text-muted italic">{alt ? `[Gambar: ${alt}]` : ''}</span>;
        },

        // Safe anchor rendering
        a({ href, children }) {
          const safeHref = safeLinkHref(href);
          if (!safeHref) {
            return <>{children}</>;
          }

          // In-app relative link
          if (safeHref.startsWith('/')) {
            return (
              <Link
                href={safeHref}
                className="text-accent underline font-semibold hover:text-accent-hover transition-colors break-words"
              >
                {children}
              </Link>
            );
          }

          // External link
          return (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline font-semibold hover:text-accent-hover transition-colors break-words"
            >
              {children}
            </a>
          );
        },

        // Paragraph
        p({ children }) {
          return <p className="mb-2 last:mb-0 leading-relaxed break-words">{children}</p>;
        },

        // Strong emphasis
        strong({ children }) {
          return <strong className="font-semibold text-foreground">{children}</strong>;
        },

        // Lists
        ul({ children }) {
          return <ul className="mb-2 list-disc pl-5 space-y-1 last:mb-0">{children}</ul>;
        },
        ol({ children }) {
          return <ol className="mb-2 list-decimal pl-5 space-y-1 last:mb-0">{children}</ol>;
        },
        li({ children }) {
          return <li className="leading-relaxed break-words">{children}</li>;
        },

        // Code
        pre({ children }) {
          return (
            <div className="my-2 max-w-full overflow-x-auto rounded-xl bg-surface-hover/80 p-3 text-xs font-mono text-foreground border border-border">
              <pre>{children}</pre>
            </div>
          );
        },
        code({ children }) {
          return (
            <code className="rounded bg-surface-hover px-1.5 py-0.5 font-mono text-xs text-accent font-medium">
              {children}
            </code>
          );
        },

        // Headings
        h1({ children }) {
          return <h1 className="text-base font-bold text-foreground mt-3 mb-1.5">{children}</h1>;
        },
        h2({ children }) {
          return <h2 className="text-sm font-bold text-foreground mt-2.5 mb-1">{children}</h2>;
        },
        h3({ children }) {
          return <h3 className="text-sm font-semibold text-foreground mt-2 mb-1">{children}</h3>;
        },

        // GFM Tables
        table({ children }) {
          return (
            <div className="my-2 max-w-full overflow-x-auto rounded-xl border border-border">
              <table className="min-w-full divide-y divide-border text-xs sm:text-sm">
                {children}
              </table>
            </div>
          );
        },
        thead({ children }) {
          return <thead className="bg-surface-hover/80">{children}</thead>;
        },
        tbody({ children }) {
          return <tbody className="divide-y divide-border/60 bg-surface">{children}</tbody>;
        },
        tr({ children }) {
          return <tr>{children}</tr>;
        },
        th({ children }) {
          return (
            <th className="px-3 py-2 text-left font-semibold text-foreground border-b border-border">
              {children}
            </th>
          );
        },
        td({ children }) {
          return (
            <td className="px-3 py-2 text-foreground/90 whitespace-normal break-words">
              {children}
            </td>
          );
        },

        // Blockquote
        blockquote({ children }) {
          return (
            <blockquote className="border-l-2 border-accent pl-3 my-2 text-muted italic">
              {children}
            </blockquote>
          );
        },
      }}
    >
      {text}
    </ReactMarkdown>
  );
}
