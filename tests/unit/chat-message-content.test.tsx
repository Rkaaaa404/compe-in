import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import React from 'react';
import { ChatMessageContent } from '@/components/chat/ChatMessageContent';

describe('ChatMessageContent Markdown & Link Security', () => {
  it('renders plain Markdown links with Next Link href', () => {
    const html = renderToString(
      <ChatMessageContent content="Cek [STACK 2026](/competitions/stack-2026) sekarang." />
    );
    expect(html).toContain('href="/competitions/stack-2026"');
    expect(html).toContain('STACK 2026');
  });

  it('renders bold-wrapped links correctly', () => {
    const html = renderToString(
      <ChatMessageContent content="Berikut adalah **[STACK 2026](/competitions/stack-2026)** untukmu." />
    );
    expect(html).toContain('href="/competitions/stack-2026"');
    expect(html).toContain('<strong class="font-semibold text-foreground">');
    expect(html).toContain('STACK 2026');
  });

  it('renders links with bold label correctly', () => {
    const html = renderToString(
      <ChatMessageContent content="Kunjungi [**Hackvidia 2026**](/competitions/hackvidia-2026)." />
    );
    expect(html).toContain('href="/competitions/hackvidia-2026"');
    expect(html).toContain('<strong class="font-semibold text-foreground">Hackvidia 2026</strong>');
  });

  it('renders bracketed-label links without breaking', () => {
    const html = renderToString(
      <ChatMessageContent content="Rekomendasi: [[STACK 2026]](/competitions/stack-2026)." />
    );
    expect(html).toContain('href="/competitions/stack-2026"');
    expect(html).toContain('[STACK 2026]');
  });

  it('renders multiple links on a single line without greedy regex collision', () => {
    const html = renderToString(
      <ChatMessageContent content="Ada [Lomba A](/competitions/lomba-a) dan [Lomba B](/competitions/lomba-b) yang buka." />
    );
    expect(html).toContain('href="/competitions/lomba-a"');
    expect(html).toContain('href="/competitions/lomba-b"');
    expect(html).toContain('Lomba A');
    expect(html).toContain('Lomba B');
  });

  it('renders external links with target="_blank" and rel="noopener noreferrer"', () => {
    const html = renderToString(
      <ChatMessageContent content="Kunjungi website resmi di [Hackvidia](https://hackvidia.id)." />
    );
    expect(html).toContain('href="https://hackvidia.id/"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('renders unsafe javascript:, data:, and credential URLs as plain text without active href', () => {
    const html1 = renderToString(
      <ChatMessageContent content="Jangan klik [XSS](javascript:alert(1))." />
    );
    expect(html1).not.toContain('href="javascript:');
    expect(html1).toContain('XSS');

    const html2 = renderToString(
      <ChatMessageContent content="Data URL: [Phish](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)." />
    );
    expect(html2).not.toContain('href="data:');
    expect(html2).toContain('Phish');

    const html3 = renderToString(
      <ChatMessageContent content="Credential: [Leak](https://user:pass@evil.com/login)." />
    );
    expect(html3).not.toContain('href="https://user:pass@evil.com');
  });

  it('disables remote images and renders alt text safely', () => {
    const html = renderToString(
      <ChatMessageContent content="Lihat poster berikut: ![Poster STACK](https://cdn.example.com/poster.jpg)" />
    );
    expect(html).not.toContain('<img');
    expect(html).not.toContain('src="https://cdn.example.com/poster.jpg"');
    expect(html).toContain('[Gambar: Poster STACK]');
  });

  it('strips raw HTML tags to prevent XSS (skipHtml)', () => {
    const html = renderToString(
      <ChatMessageContent content="Teks aman: <script>alert('xss')</script>" />
    );
    expect(html).not.toContain('<script');
    expect(html).toContain('Teks aman:');
  });

  it('renders GFM tables with responsive wrapper container', () => {
    const markdownTable = `
| Nama Lomba | Status | Biaya |
| :--- | :--- | :--- |
| STACK 2026 | Open | Rp50.000 |
| Hackvidia | Closing Soon | Gratis |
    `.trim();

    const html = renderToString(<ChatMessageContent content={markdownTable} />);
    expect(html).toContain('<table');
    expect(html).toContain('<th');
    expect(html).toContain('<td');
    expect(html).toContain('STACK 2026');
    expect(html).toContain('Rp50.000');
    expect(html).toContain('overflow-x-auto');
  });
});
