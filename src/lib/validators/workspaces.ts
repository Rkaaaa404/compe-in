import { z } from 'zod/v4';

export const workspaceRoleEnum = z.enum(['editor', 'viewer']);

const revisionSchema = z.union([
  z.number().int().nonnegative(),
  z.string().regex(/^\d+$/).transform(Number),
]);

export const createTeamWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama workspace minimal 1 karakter')
    .max(120, 'Nama workspace maksimal 120 karakter'),
});

export const workspaceManagementCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('rename'),
    name: z.string().trim().min(1, 'Nama workspace minimal 1 karakter').max(120, 'Nama workspace maksimal 120 karakter'),
  }),
  z.object({
    type: z.literal('set_member_role'),
    user_id: z.string().uuid(),
    role: workspaceRoleEnum,
  }),
  z.object({
    type: z.literal('remove_member'),
    user_id: z.string().uuid(),
  }),
  z.object({
    type: z.literal('leave'),
  }),
  z.object({
    type: z.literal('transfer_ownership'),
    user_id: z.string().uuid(),
  }),
  z.object({
    type: z.literal('delete'),
  }),
]);

export const workspaceManageRequestSchema = z.object({
  expected_revision: revisionSchema,
  command: workspaceManagementCommandSchema,
});

export const createInvitationSchema = z.object({
  role: workspaceRoleEnum,
});

export const inspectOrAcceptInvitationSchema = z.object({
  token: z.string().trim().min(1, 'Token undangan wajib diisi'),
});
