import { describe, expect, it } from 'vitest';
import {
  linkHubItemPatchSchema,
  linkHubItemSchema,
  linkUrlSchema,
  reorderLinkHubSchema,
} from '@/lib/validators/link-hubs';

describe('linkUrlSchema', () => {
  it('accepts http(s) URLs and normalizes bare domains to https', () => {
    expect(linkUrlSchema.parse('https://drive.google.com/drive/folders/abc')).toBe('https://drive.google.com/drive/folders/abc');
    expect(linkUrlSchema.parse('  github.com/team/repo ')).toBe('https://github.com/team/repo');
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'mailto:team@example.com',
    'https://user:pass@example.com',
    '/internal/path',
    '//evil.example.com',
    'https://exa mple.com',
    '',
  ])('rejects %s', (url) => {
    expect(linkUrlSchema.safeParse(url).success).toBe(false);
  });

  it('rejects URLs longer than 2048 characters', () => {
    expect(linkUrlSchema.safeParse(`https://example.com/${'a'.repeat(2048)}`).success).toBe(false);
  });
});

describe('linkHubItemSchema', () => {
  it('defaults the category and trims the label', () => {
    expect(linkHubItemSchema.parse({ label: '  Figma  ', url: 'https://figma.com/file/x' })).toEqual({
      label: 'Figma',
      url: 'https://figma.com/file/x',
      category: 'other',
    });
  });

  it('rejects unknown categories and long labels', () => {
    expect(linkHubItemSchema.safeParse({ label: 'x', url: 'https://a.io', category: 'video' }).success).toBe(false);
    expect(linkHubItemSchema.safeParse({ label: 'x'.repeat(81), url: 'https://a.io' }).success).toBe(false);
  });
});

describe('linkHubItemPatchSchema', () => {
  it('only carries provided fields (no default category)', () => {
    expect(linkHubItemPatchSchema.parse({ label: 'Baru' })).toEqual({ label: 'Baru' });
  });

  it('rejects empty patches', () => {
    expect(linkHubItemPatchSchema.safeParse({}).success).toBe(false);
  });
});

describe('reorderLinkHubSchema', () => {
  it('requires uuid ids', () => {
    expect(reorderLinkHubSchema.safeParse({ orderedIds: ['not-a-uuid'] }).success).toBe(false);
    expect(reorderLinkHubSchema.safeParse({ orderedIds: ['11111111-1111-4111-8111-111111111111'] }).success).toBe(true);
  });
});
