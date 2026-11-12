import { z } from 'zod/v4';
import { LINK_HUB_CATEGORIES } from '@/types/link-hubs';
import { safeLinkHref } from '@/lib/utils/links';

/** Absolute http(s) URL without credentials; normalized via safeLinkHref. */
export const linkUrlSchema = z
  .string()
  .trim()
  .min(1, 'URL wajib diisi')
  .max(2048, 'URL maksimal 2048 karakter')
  .transform((value, ctx) => {
    // Only bare domains ("github.com/x") get an https:// prefix; paths and
    // protocol-relative URLs are rejected rather than reinterpreted.
    const isBareDomain = /^[a-z0-9-]+(\.[a-z0-9-]+)+(?::\d+)?(?:[/?#]|$)/i.test(value);
    const withScheme = isBareDomain ? `https://${value}` : value;
    const safe = safeLinkHref(withScheme);
    if (!safe || !/^https?:\/\//i.test(safe) || safe.length > 2048) {
      ctx.addIssue({ code: 'custom', message: 'URL harus berupa tautan http(s) yang valid' });
      return z.NEVER;
    }
    return safe;
  });

const labelSchema = z.string().trim().min(1, 'Judul link wajib diisi').max(80, 'Judul maksimal 80 karakter');
const categorySchema = z.enum(LINK_HUB_CATEGORIES, 'Kategori link tidak valid');

export const linkHubItemSchema = z.object({
  label: labelSchema,
  url: linkUrlSchema,
  category: categorySchema.default('other'),
});

// Explicit optional fields (no defaults) so a patch only carries what changed.
export const linkHubItemPatchSchema = z
  .object({
    label: labelSchema.optional(),
    url: linkUrlSchema.optional(),
    category: categorySchema.optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Tidak ada perubahan');

export const createLinkHubSchema = z.object({
  competitionId: z.string().uuid('ID kompetisi tidak valid'),
});

export const reorderLinkHubSchema = z.object({
  orderedIds: z.array(z.string().uuid()).max(200),
});

export type LinkHubItemInput = z.infer<typeof linkHubItemSchema>;
export type LinkHubItemPatch = z.infer<typeof linkHubItemPatchSchema>;
