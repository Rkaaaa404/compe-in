/**
 * Validates and sanitizes link URLs to prevent XSS, javascript: URI execution,
 * data: URI attacks, and unauthorized protocol navigation.
 *
 * Allowed schemes:
 * - http: and https:
 * - Valid root-relative internal paths (starting with a single '/')
 *
 * Rejects credentials, protocol-relative paths ('//'), backslashes, control characters.
 */
export function safeLinkHref(value: string | null | undefined): string | null {
  if (!value || typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (trimmed.length === 0) return null;

  // Reject control characters
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return null;
  }

  // Reject backslashes
  if (trimmed.includes('\\')) return null;

  // Internal root-relative path
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return null;
    return trimmed;
  }

  // External URL check
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    // Reject embedded credentials (e.g. https://user:pass@example.com)
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Validates contact links (supports http, https, mailto, tel).
 * For tel and mailto, checks for nonempty target without CR/LF.
 * If not a valid action scheme, returns null so it renders as plain text.
 */
export function safeContactHref(value: string | null | undefined): string | null {
  if (!value || typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (trimmed.length === 0) return null;

  // Reject control characters including CR and LF
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return null;
  }

  // Check mailto:
  if (trimmed.toLowerCase().startsWith('mailto:')) {
    const email = trimmed.slice(7).trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return `mailto:${email}`;
    }
    return null;
  }

  // Check tel:
  if (trimmed.toLowerCase().startsWith('tel:')) {
    const phone = trimmed.slice(4).trim();
    if (/^[+0-9\s()-]{5,25}$/.test(phone)) {
      return `tel:${phone.replace(/\s+/g, '')}`;
    }
    return null;
  }

  // Check standard HTTP/HTTPS
  return safeLinkHref(trimmed);
}
