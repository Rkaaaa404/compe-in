/**
 * Normalizes and validates return paths to prevent open redirect vulnerabilities.
 * Allows only same-origin root-relative paths (starting with a single '/').
 * Rejects protocol-relative paths ('//'), backslashes, control characters, and absolute URLs.
 */
export function safeReturnPath(value: string | null | undefined): string {
  if (!value || typeof value !== 'string') {
    return '/dashboard';
  }

  const trimmed = value.trim();

  // Must start with exactly one '/' and NOT followed by another '/' or '\'
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return '/dashboard';
  }

  // Reject backslashes anywhere in the path to avoid Windows or URL normalization bypasses
  if (trimmed.includes('\\')) {
    return '/dashboard';
  }

  // Reject control characters (0x00-0x1F, 0x7F)
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return '/dashboard';
    }
  }

  // Verify URL parsing does not resolve to an external origin
  try {
    const parsed = new URL(trimmed, 'https://localhost');
    if (parsed.origin !== 'https://localhost') {
      return '/dashboard';
    }
    const pathname = parsed.pathname;
    if (
      pathname === '/' ||
      pathname === '/login' ||
      pathname.startsWith('/login/') ||
      pathname === '/auth' ||
      pathname.startsWith('/auth/') ||
      pathname === '/api' ||
      pathname.startsWith('/api/')
    ) {
      return '/dashboard';
    }

    // Return relative pathname + search + hash
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return '/dashboard';
  }
}
