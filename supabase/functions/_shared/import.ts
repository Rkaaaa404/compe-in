// Pure helpers for the Telegram competition import (no Deno/network APIs, so
// vitest can cover them). The I/O flow lives in import-flow.ts.
import { competitionUrl, escapeHtml } from './reminders.ts';

export type ImportAction =
  | { kind: 'save' | 'skip'; draftId: string }
  | { kind: 'save_all' | 'skip_all'; batchId: string }
  | { kind: 'process_media' | 'clear_media' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** callback_data is at most 64 bytes: "imp:<op>[:<uuid>]". */
export function parseImportCallback(data: string | undefined): ImportAction | null {
  if (!data) return null;
  const [prefix, op, id] = data.split(':');
  if (prefix !== 'imp') return null;
  if (op === 'p' && id === undefined) return { kind: 'process_media' };
  if (op === 'c' && id === undefined) return { kind: 'clear_media' };
  if (!id || !UUID.test(id)) return null;
  if (op === 's') return { kind: 'save', draftId: id };
  if (op === 'x') return { kind: 'skip', draftId: id };
  if (op === 'sa') return { kind: 'save_all', batchId: id };
  if (op === 'xa') return { kind: 'skip_all', batchId: id };
  return null;
}

/** First http(s) URL in a message, plus the remaining text as context. */
export function splitUrlMessage(text: string): { url: string; rest: string } | null {
  const m = /https?:\/\/[^\s<>"']+/i.exec(text);
  if (!m) return null;
  const url = m[0].replace(/[),.;!?]+$/, '');
  const rest = (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
  return { url, rest };
}

export interface TelegramPhotoSize {
  file_id: string;
  width: number;
  height: number;
  file_size?: number;
}

/** Largest size whose longest side is at most 1280 px (Telegram's own "large" preview). */
export function pickPhoto(sizes: TelegramPhotoSize[] | undefined): TelegramPhotoSize | null {
  if (!sizes || sizes.length === 0) return null;
  const fitting = sizes.filter((s) => Math.max(s.width, s.height) <= 1280);
  const pool = fitting.length > 0 ? fitting : sizes;
  return pool.reduce((best, s) => (s.width * s.height > best.width * best.height ? s : best));
}

export interface ImportItem {
  rpc: { p_competition: Record<string, unknown>; p_stages: Record<string, unknown>[] } | null;
  name: string;
  summary: string[];
  warnings: string[];
  saveable: boolean;
  enrichedFrom?: { url: string; viaSearch: boolean }[];
}

export interface SimilarCompetition {
  name: string;
  slug: string;
}

export function buildDraftCard(
  item: ImportItem,
  position: number,
  similar: SimilarCompetition[],
  baseUrl: string
): string {
  const lines = [`<b>${position}. ${escapeHtml(item.name)}</b>`, ...item.summary.map(escapeHtml)];
  const pages = item.enrichedFrom ?? [];
  if (pages.length > 0) {
    const links = pages.map((p) => {
      let host = p.url;
      try {
        host = new URL(p.url).hostname.replace(/^www[.]/, '');
      } catch {
        // keep the raw URL
      }
      return `<a href="${escapeHtml(p.url)}">${escapeHtml(host)}</a>${p.viaSearch ? ' (pencarian)' : ''}`;
    });
    lines.push(`🌐 Dilengkapi dari: ${links.join(', ')}`);
  }
  for (const w of item.warnings) lines.push(`⚠️ ${escapeHtml(w)}`);
  for (const s of similar) {
    lines.push(`⚠️ Mungkin sudah ada: <a href="${escapeHtml(competitionUrl(baseUrl, s.slug))}">${escapeHtml(s.name)}</a>`);
  }
  if (!item.saveable) lines.push('', '<i>Tidak bisa disimpan otomatis. Tambahkan lewat web.</i>');
  return lines.join('\n');
}

export interface VerificationSummary {
  corrected: number;
  removed: number;
  rounds: number;
}

export function buildVerificationLine(v: VerificationSummary | undefined): string {
  if (!v || v.rounds === 0) return '⚠️ Cek ulang otomatis tidak berjalan; periksa data dengan teliti.';
  if (v.corrected === 0 && v.removed === 0) return '✔ Dicek ulang: tidak ada koreksi.';
  const parts = [];
  if (v.corrected > 0) parts.push(`${v.corrected} koreksi`);
  if (v.removed > 0) parts.push(`${v.removed} info tak berdasar dihapus`);
  return `✔ Dicek ulang: ${parts.join(', ')}.`;
}

export interface EnrichmentSummary {
  fetched: number;
  used: number;
  searched: number;
  qr: number;
}

export function buildEnrichmentLine(e: EnrichmentSummary | undefined): string {
  if (!e) return '';
  const parts = [];
  if (e.qr > 0) parts.push(`${e.qr} QR`);
  if (e.searched > 0) parts.push(`${e.searched} pencarian web`);
  if (e.fetched > 0) parts.push(`${e.used}/${e.fetched} halaman tertaut cocok`);
  return parts.length > 0 ? `🌐 Ditelusuri: ${parts.join(', ')}.` : '';
}
