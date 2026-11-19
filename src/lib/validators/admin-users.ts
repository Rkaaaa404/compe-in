import { z } from 'zod/v4';

export const ADMIN_USERS_PAGE_SIZE = 25;

export const adminSearchSchema = z.object({
  q: z.string().trim().max(120).optional().default(''),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
});

export const adminSetUserRoleSchema = z.object({
  role: z.enum(['user', 'admin'], { message: 'Peran pengguna tidak valid' }),
});

export const adminSetUserBanSchema = z.object({
  banned: z.boolean({ message: 'Status blokir tidak valid' }),
  reason: z.string().trim().max(300, 'Alasan blokir maksimal 300 karakter').optional().nullable(),
});

export const adminUpdateUserSchema = z.union([
  adminSetUserRoleSchema,
  adminSetUserBanSchema,
]);

export const adminCreateTeamSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama tim wajib diisi')
    .max(120, 'Nama tim maksimal 120 karakter'),
  ownerId: z.string().uuid('Pemilik tim tidak valid'),
});

export const adminSetTeamMemberSchema = z.object({
  role: z.enum(['editor', 'viewer'], { message: 'Peran anggota tidak valid' }),
});
