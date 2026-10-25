import { describe, it, expect } from 'vitest';
import { isPublicIp, cleanHtmlToText } from '@/lib/ai/fetch-source';

describe('SSRF Protection & IP Validation', () => {
  it('identifies loopback addresses as private/non-public', () => {
    expect(isPublicIp('127.0.0.1')).toBe(false);
    expect(isPublicIp('127.0.0.2')).toBe(false);
    expect(isPublicIp('::1')).toBe(false);
  });

  it('identifies link-local and cloud metadata addresses as private/non-public', () => {
    expect(isPublicIp('169.254.169.254')).toBe(false);
    expect(isPublicIp('fe80::1')).toBe(false);
  });

  it('identifies RFC1918 private ranges as private/non-public', () => {
    expect(isPublicIp('10.0.0.1')).toBe(false);
    expect(isPublicIp('10.255.255.255')).toBe(false);
    expect(isPublicIp('172.16.0.1')).toBe(false);
    expect(isPublicIp('172.31.255.255')).toBe(false);
    expect(isPublicIp('192.168.0.1')).toBe(false);
    expect(isPublicIp('192.168.1.100')).toBe(false);
  });

  it('identifies IPv4-mapped IPv6 private addresses as private/non-public', () => {
    expect(isPublicIp('::ffff:127.0.0.1')).toBe(false);
    expect(isPublicIp('::ffff:169.254.169.254')).toBe(false);
    expect(isPublicIp('::ffff:192.168.1.1')).toBe(false);
    expect(isPublicIp('::ffff:10.0.0.5')).toBe(false);
  });

  it('allows genuine public unicast IPv4 and IPv6 addresses', () => {
    expect(isPublicIp('8.8.8.8')).toBe(true);
    expect(isPublicIp('1.1.1.1')).toBe(true);
    expect(isPublicIp('104.16.132.229')).toBe(true);
    expect(isPublicIp('2606:4700:4700::1111')).toBe(true);
    expect(isPublicIp('::ffff:8.8.8.8')).toBe(true);
  });

  it('cleans HTML to plain text and strips scripts and styles', () => {
    const html = `
      <html>
        <head>
          <title>Competition</title>
          <script>alert("hack")</script>
          <style>body { color: red; }</style>
        </head>
        <body>
          <h1>Hackathon 2026</h1>
          <p>Registration opens <b>1 Nov</b> &amp; closes 15 Nov.</p>
        </body>
      </html>
    `;
    const cleaned = cleanHtmlToText(html);
    expect(cleaned).not.toContain('alert');
    expect(cleaned).not.toContain('color: red');
    expect(cleaned).toContain('Hackathon 2026');
    expect(cleaned).toContain('Registration opens 1 Nov & closes 15 Nov.');
  });
});
