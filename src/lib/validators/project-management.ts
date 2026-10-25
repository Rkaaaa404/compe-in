import { z } from 'zod/v4';

export const workStatusEnum = z.enum(['todo', 'in_progress', 'done']);
export const workspaceRoleEnum = z.enum(['editor', 'viewer']);

export const projectFiltersSchema = z.object({
  workspace_id: z.string().uuid().optional(),
  project_id: z.string().uuid().optional(),
  assignee: z
    .string()
    .refine(
      (v) =>
        v === 'me' ||
        v === 'unassigned' ||
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
      { message: 'Filter penerima tugas tidak valid' }
    )
    .optional(),
  status: workStatusEnum.optional(),
});

export const createTeamWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama workspace minimal 1 karakter')
    .max(120, 'Nama workspace maksimal 120 karakter'),
});

export const workspaceCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('create_project'),
    item_id: z.string().uuid(),
    competition_id: z.string().uuid(),
  }),
  z.object({
    type: z.literal('create_task'),
    item_id: z.string().uuid(),
    parent_id: z.string().uuid(),
    title: z.string().trim().min(1, 'Judul tugas wajib diisi').max(200, 'Judul maksimal 200 karakter'),
    description: z.string().max(10000).nullable().optional(),
    assignee_id: z.string().uuid().nullable().optional(),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD').nullable().optional(),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD').nullable().optional(),
    target_deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD').nullable().optional(),
  }),
  z.object({
    type: z.literal('update_item'),
    item_id: z.string().uuid(),
    patch: z.object({
      title: z.string().trim().min(1, 'Judul tugas wajib diisi').max(200, 'Judul maksimal 200 karakter').optional(),
      description: z.string().max(10000).nullable().optional(),
      assignee_id: z.string().uuid().nullable().optional(),
      start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD').nullable().optional(),
      end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD').nullable().optional(),
      target_deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD').nullable().optional(),
      status: workStatusEnum.optional(),
      progress: z.number().int().min(0).max(100).optional(),
    }),
  }),
  z.object({
    type: z.literal('reparent_task'),
    item_id: z.string().uuid(),
    parent_id: z.string().uuid(),
  }),
  z.object({
    type: z.literal('wrap_task'),
    item_id: z.string().uuid(),
    group_id: z.string().uuid(),
    title: z.string().trim().min(1, 'Judul kelompok wajib diisi').max(200, 'Judul maksimal 200 karakter'),
  }),
  z.object({
    type: z.literal('delete_item'),
    item_id: z.string().uuid(),
  }),
  z.object({
    type: z.literal('add_dependency'),
    predecessor_id: z.string().uuid(),
    successor_id: z.string().uuid(),
  }),
  z.object({
    type: z.literal('remove_dependency'),
    predecessor_id: z.string().uuid(),
    successor_id: z.string().uuid(),
  }),
]);

export const workspaceChangeRequestSchema = z.object({
  expected_revision: z.union([
    z.number().int().nonnegative(),
    z.string().regex(/^\d+$/).transform(Number),
  ]),
  command: workspaceCommandSchema,
  preview: z.boolean().default(false),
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
  expected_revision: z.union([
    z.number().int().nonnegative(),
    z.string().regex(/^\d+$/).transform(Number),
  ]),
  command: workspaceManagementCommandSchema,
});

export const createInvitationSchema = z.object({
  role: workspaceRoleEnum,
});

export const inspectOrAcceptInvitationSchema = z.object({
  token: z.string().trim().min(1, 'Token undangan wajib diisi'),
});

export const moveProjectRequestSchema = z.object({
  target_workspace_id: z.string().uuid(),
  source_revision: z.union([
    z.number().int().nonnegative(),
    z.string().regex(/^\d+$/).transform(Number),
  ]),
  target_revision: z.union([
    z.number().int().nonnegative(),
    z.string().regex(/^\d+$/).transform(Number),
  ]),
  preview: z.boolean().default(false),
});
