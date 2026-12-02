import http from 'node:http';
import https from 'node:https';
import type { LookupAddress } from 'node:dns';
import dns from 'node:dns/promises';
import ipaddr from 'ipaddr.js';
import { ServiceError } from '@/lib/services/errors';

export function isPublicIp(ipStr: string): boolean {
  try {
    const addr = ipaddr.parse(ipStr);
    if (addr.kind() === 'ipv4') {
      return addr.range() === 'unicast';
    } else {
      const v6 = addr as ipaddr.IPv6;
      if (typeof v6.isIPv4MappedAddress === 'function' && v6.isIPv4MappedAddress()) {
        return v6.toIPv4Address().range() === 'unicast';
      }
      return v6.range() === 'unicast';
    }
  } catch {
    return false;
  }
}

function isInternalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost') return true;
  if (
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.lan') ||
    lower.endsWith('.arpa') ||
    lower.endsWith('.home') ||
    lower.endsWith('.corp')
  ) {
    return true;
  }
  return false;
}

export function cleanHtmlToText(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 15000);
}

const MAX_REDIRECTS = 3;
const MAX_BYTES = 1024 * 1024; // 1 MiB
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MiB for guidebook PDFs

/** 'text' accepts HTML/plain pages only; 'document' also accepts PDFs (guidebooks). */
type FetchMode = 'text' | 'document';

interface RequestSuccess {
  type: 'success';
  body: Buffer;
  contentType: string;
  /** URL after redirects (set by fetchPinned). */
  finalUrl?: string;
}

interface RequestRedirect {
  type: 'redirect';
  location: string;
}

function makePinnedRequest(
  url: URL,
  pinnedRecord: LookupAddress,
  parentSignal?: AbortSignal,
  mode: FetchMode = 'text'
): Promise<RequestSuccess | RequestRedirect> {
  const maxBytes = mode === 'document' ? MAX_DOCUMENT_BYTES : MAX_BYTES;
  const { promise, resolve, reject } =
    Promise.withResolvers<RequestSuccess | RequestRedirect>();
  const isHttps = url.protocol === 'https:';
  const requester = isHttps ? https.request : http.request;

  const req = requester(
    {
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: url.pathname + url.search,
      method: 'GET',
      headers: {
        Host: url.host,
        'User-Agent': 'Compe-In-Bot/1.0 (Public Source Extraction)',
        Accept: mode === 'document' ? 'application/pdf, text/html, text/plain' : 'text/html, text/plain',
        'Accept-Encoding': 'identity',
        Connection: 'close',
      },
      servername: url.hostname, // TLS SNI
      lookup: (_hostname, options, callback) => {
        // Pin socket connection directly to the verified IP. Node 20+ asks for
        // `all: true` (autoSelectFamily) and then expects an address array.
        if ((options as { all?: boolean }).all) {
          (callback as unknown as (err: null, addresses: LookupAddress[]) => void)(null, [pinnedRecord]);
        } else {
          callback(null, pinnedRecord.address, pinnedRecord.family);
        }
      },
      timeout: 10000,
    },
    (res) => {
      const statusCode = res.statusCode || 500;

      // Handle redirects
      if (
        [301, 302, 303, 307, 308].includes(statusCode) &&
        res.headers.location
      ) {
        res.resume(); // discard body
        resolve({ type: 'redirect', location: res.headers.location });
        return;
      }

      if (statusCode < 200 || statusCode >= 300) {
        res.resume();
        reject(
          new ServiceError(
            400,
            `Server sumber mengembalikan kode error HTTP ${statusCode}. Silakan salin teks panduan ke tab "Tempel Teks".`
          )
        );
        return;
      }

      const contentType = (res.headers['content-type'] || '').toLowerCase();
      const isPdf =
        contentType.includes('application/pdf') ||
        contentType.includes('application/octet-stream');
      if (isPdf && mode === 'text') {
        res.resume();
        reject(
          new ServiceError(
            400,
            'File dokumen PDF/biner belum dapat dipindai otomatis via URL. Silakan unduh, lalu salin dan tempel teks dari dokumen tersebut ke tab "Tempel Teks".'
          )
        );
        return;
      }

      if (
        !(isPdf && mode === 'document') &&
        !contentType.includes('text/html') &&
        !contentType.includes('text/plain') &&
        !contentType.includes('application/xhtml+xml')
      ) {
        res.resume();
        reject(
          new ServiceError(
            400,
            'Tipe konten web tidak didukung (harus berupa halaman web HTML atau teks). Silakan salin teks langsung ke tab "Tempel Teks".'
          )
        );
        return;
      }

      let totalBytes = 0;
      const chunks: Buffer[] = [];

      res.on('data', (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > maxBytes) {
          req.destroy();
          reject(
            new ServiceError(
              413,
              mode === 'document'
                ? 'Ukuran dokumen melebihi batas 10 MB.'
                : 'Ukuran halaman melebihi batas 1 MB. Silakan salin teks ringkasan ke tab "Tempel Teks".'
            )
          );
          return;
        }
        chunks.push(chunk);
      });

      res.on('end', () => {
        resolve({ type: 'success', body: Buffer.concat(chunks), contentType });
      });

      res.on('error', (err) => {
        reject(new ServiceError(502, `Gagal membaca isi halaman: ${err.message}`));
      });
    }
  );

  req.on('timeout', () => {
    req.destroy();
    reject(
      new ServiceError(
        504,
        'Koneksi ke URL sumber melebihi batas waktu (timeout 10 detik)'
      )
    );
  });

  req.on('error', (err) => {
    reject(
      new ServiceError(
        400,
        `Gagal menghubungi URL sumber (${err.message}). Silakan gunakan tab "Tempel Teks".`
      )
    );
  });

  if (parentSignal) {
    if (parentSignal.aborted) {
      req.destroy();
      reject(new ServiceError(504, 'Permintaan dibatalkan'));
    } else {
      parentSignal.addEventListener('abort', () => {
        req.destroy();
        reject(new ServiceError(504, 'Permintaan dibatalkan'));
      });
    }
  }

  req.end();
  return promise;
}

/**
 * Safely fetches HTML/plain text from a public web URL with strict SSRF defense:
 * - Rejects non-http/https schemes and credentials
 * - Rejects normal ports other than 80/443
 * - Rejects loopback, link-local, private RFC1918, RFC4193, and mapped IPv4 addresses
 * - Resolves all DNS records and ensures ALL are public
 * - Pins the validated IP using custom socket lookup to prevent DNS rebinding
 * - Strictly follows at most 3 redirects with re-validation on each hop
 * - Caps response to 1 MiB and extracts text capped to 15,000 characters
 */
export async function fetchSourceText(
  rawUrl: string,
  signal?: AbortSignal
): Promise<string> {
  const result = await fetchPinned(rawUrl, signal, 'text');
  return cleanHtmlToText(result.body.toString('utf-8'));
}

export interface FetchedDocument {
  /** 'pdf' bytes go to the model as a file part; 'text' is cleaned page text. */
  kind: 'pdf' | 'text';
  data: Buffer;
  text: string;
  url: string;
}

/**
 * Turns Google Drive share links (file/d/<id>/view, open?id=<id>) into direct
 * download URLs so guidebooks hosted on Drive can be read. Other URLs pass through.
 */
export function normalizeDocumentUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (u.hostname === 'drive.google.com') {
      const id = u.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] ?? u.searchParams.get('id');
      if (id) return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
    }
  } catch {
    // invalid URLs are rejected by fetchPinned with a proper message
  }
  return rawUrl;
}

/**
 * Fetches a guidebook (PDF up to 10 MB, or an HTML/text page) with the same SSRF
 * defenses as fetchSourceText.
 */
export async function fetchSourceDocument(
  rawUrl: string,
  signal?: AbortSignal
): Promise<FetchedDocument> {
  const url = normalizeDocumentUrl(rawUrl);
  const result = await fetchPinned(url, signal, 'document');
  const isPdf =
    result.contentType.includes('application/pdf') ||
    result.body.subarray(0, 5).toString('latin1') === '%PDF-';
  if (isPdf) {
    return { kind: 'pdf', data: result.body, text: '', url: result.finalUrl ?? url };
  }
  if (result.contentType.includes('application/octet-stream')) {
    throw new ServiceError(400, 'Dokumen bukan PDF atau halaman web yang dapat dibaca.');
  }
  return { kind: 'text', data: result.body, text: cleanHtmlToText(result.body.toString('utf-8')), url: result.finalUrl ?? url };
}

async function fetchPinned(
  rawUrl: string,
  signal: AbortSignal | undefined,
  mode: FetchMode
): Promise<RequestSuccess> {
  let currentUrl = rawUrl;
  let redirectsRemaining = MAX_REDIRECTS;

  while (true) {
    if (signal?.aborted) {
      throw new ServiceError(504, 'Permintaan pengambilan URL dibatalkan (timeout)');
    }

    let parsed: URL;
    try {
      parsed = new URL(currentUrl);
    } catch {
      throw new ServiceError(400, 'Format URL tidak valid');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new ServiceError(400, 'Hanya protokol HTTP dan HTTPS yang didukung');
    }

    if (parsed.username || parsed.password) {
      throw new ServiceError(400, 'URL tidak boleh menyertakan kredensial pengguna');
    }

    const port = parsed.port
      ? parseInt(parsed.port, 10)
      : parsed.protocol === 'https:'
        ? 443
        : 80;

    if (parsed.protocol === 'http:' && port !== 80) {
      throw new ServiceError(400, 'Port HTTP tidak standar tidak diizinkan');
    }
    if (parsed.protocol === 'https:' && port !== 443) {
      throw new ServiceError(400, 'Port HTTPS tidak standar tidak diizinkan');
    }

    if (isInternalHostname(parsed.hostname)) {
      throw new ServiceError(403, 'Akses ke domain internal/lokal ditolak');
    }

    // Resolve DNS and check all returned IP addresses
    let addresses: LookupAddress[];
    try {
      addresses = await dns.lookup(parsed.hostname, { all: true, verbatim: true });
    } catch (dnsErr: unknown) {
      const message = dnsErr instanceof Error ? dnsErr.message : 'DNS lookup failed';
      throw new ServiceError(400, `Gagal menemukan alamat server: ${message}`);
    }

    if (!addresses || addresses.length === 0) {
      throw new ServiceError(400, 'Domain tidak memiliki alamat IP yang valid');
    }

    for (const record of addresses) {
      if (!isPublicIp(record.address)) {
        throw new ServiceError(
          403,
          'Akses ke alamat IP lokal, privat, atau metadata cloud ditolak'
        );
      }
    }

    // Pin the first verified address for socket connection
    const pinnedRecord = addresses[0];

    const result = await makePinnedRequest(parsed, pinnedRecord, signal, mode);

    if (result.type === 'redirect') {
      if (redirectsRemaining <= 0) {
        throw new ServiceError(400, 'Terlalu banyak pengalihan (redirect loop)');
      }
      redirectsRemaining--;
      currentUrl = new URL(result.location, currentUrl).href;
      continue;
    }

    return { ...result, finalUrl: currentUrl };
  }
}
