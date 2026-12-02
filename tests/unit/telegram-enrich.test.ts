import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findUrls, hubLinks, isFollowableUrl, isLinkHub, nameTokens, normalizeUrl, siteLinks } from '@/lib/ai/enrich';
import { readQrUrls } from '@/lib/ai/qr';
import { buildDraftCard, buildEnrichmentLine } from '../../supabase/functions/_shared/import';

const fixture = (name: string) => new Uint8Array(readFileSync(path.join(__dirname, '../fixtures', name)));

describe('link discovery', () => {
  it('finds full URLs and bare short links, ignoring e-mail domains', () => {
    const caption = 'Daftar di bit.ly/daftar-lomba26 atau https://lomba.id/info. Kontak panitia@himpunan.ac.id, guidebook: s.id/gb-lomba';
    expect(findUrls(caption)).toEqual([
      'https://bit.ly/daftar-lomba26',
      'https://lomba.id/info',
      'https://s.id/gb-lomba',
    ]);
  });

  it('normalizes and rejects bad URLs', () => {
    expect(normalizeUrl('lomba.id/info),')).toBe('https://lomba.id/info');
    expect(normalizeUrl('https://user:pw@lomba.id')).toBeNull();
    expect(normalizeUrl('localhost')).toBeNull();
  });

  it('skips social and chat links but follows sites and Drive guidebooks', () => {
    expect(isFollowableUrl('https://www.instagram.com/lomba')).toBe(false);
    expect(isFollowableUrl('https://chat.whatsapp.com/abc')).toBe(false);
    expect(isFollowableUrl('https://docs.google.com/forms/d/e/x/viewform')).toBe(false);
    expect(isFollowableUrl('https://drive.google.com/file/d/abc/view')).toBe(true);
    expect(isFollowableUrl('https://lomba.id/')).toBe(true);
  });

  it('picks info links from a link hub page', () => {
    expect(isLinkHub('https://linktr.ee/lomba')).toBe(true);
    const html = `
      <a href="https://instagram.com/lomba">Instagram</a>
      <a href="https://drive.google.com/file/d/abc/view">Guidebook Lomba</a>
      <a href="/help">Bantuan</a>
      <a href="https://lomba.id/register"><span>Pendaftaran</span></a>
      <a href="https://shop.example/merch">Merch</a>`;
    // Social links, links back into the hub, and unrelated links are skipped.
    expect(hubLinks(html, 'https://linktr.ee/lomba')).toEqual([
      'https://drive.google.com/file/d/abc/view',
      'https://lomba.id/register',
    ]);
  });
});

describe('same-site links', () => {
  it('finds the competition subpage on an organizer homepage', () => {
    const tokens = nameTokens(['Hackathon Berantas Web Ilegal di Indo']);
    expect(tokens).toEqual(['hackathon', 'berantas', 'ilegal', 'indo']);
    const page = {
      url: 'https://imphnen.dev/',
      anchors: [
        { url: 'https://imphnen.dev/about', label: 'Tentang' },
        { url: 'https://imphnen.dev/hackaton-anti-judol', label: 'Event' },
        { url: 'https://other.dev/hackathon', label: 'Hackathon lain' },
      ],
    };
    // "hackaton" (typo in the path) still matches "hackathon"; other hosts are ignored.
    expect(siteLinks(page, tokens)).toEqual(['https://imphnen.dev/hackaton-anti-judol']);
  });
});

describe('readQrUrls', () => {
  it('decodes a URL QR code from PNG and JPEG posters', () => {
    expect(readQrUrls(fixture('qr-example.png'), 'image/png')).toEqual(['https://example.com/lomba-2026']);
    expect(readQrUrls(fixture('qr-example.jpg'), 'image/jpeg')).toEqual(['https://example.com/lomba-2026']);
  });

  it('returns nothing for unsupported or broken images', () => {
    expect(readQrUrls(new Uint8Array([1, 2, 3]), 'image/jpeg')).toEqual([]);
    expect(readQrUrls(fixture('qr-example.png'), 'image/webp')).toEqual([]);
  });
});

describe('enrichment on cards', () => {
  it('lists the pages that filled in a draft', () => {
    const card = buildDraftCard(
      {
        rpc: null,
        name: 'Lomba',
        summary: [],
        warnings: [],
        saveable: true,
        enrichedFrom: [
          { url: 'https://www.lomba.id/info', viaSearch: false },
          { url: 'https://drive.google.com/uc?id=x', viaSearch: true },
        ],
      },
      1,
      [],
      'https://app.example'
    );
    expect(card).toContain('🌐 Dilengkapi dari: <a href="https://www.lomba.id/info">lomba.id</a>');
    expect(card).toContain('drive.google.com</a> (pencarian)');
  });

  it('summarizes what was explored', () => {
    expect(buildEnrichmentLine({ fetched: 3, used: 2, searched: 1, qr: 1 })).toBe(
      '🌐 Ditelusuri: 1 QR, 1 pencarian web, 2/3 halaman tertaut cocok.'
    );
    expect(buildEnrichmentLine({ fetched: 0, used: 0, searched: 0, qr: 0 })).toBe('');
  });
});
