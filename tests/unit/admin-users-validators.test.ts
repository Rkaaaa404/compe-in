import { describe, it, expect } from 'vitest';
import {
  adminAddAllowedEmailSchema,
  adminCreateTeamSchema,
  adminInviteOnlySchema,
  adminRemoveAllowedEmailSchema,
  adminSearchSchema,
  adminSetTeamMemberSchema,
  adminSetUserBanSchema,
  adminSetUserRoleSchema,
  adminUpdateUserSchema,
} from '@/lib/validators/admin-users';

const uuid = '0b6f7c1e-3a2d-4c8b-9f1e-2d3c4b5a6f70';

describe('admin user management validators', () => {
  it('defaults and coerces search params', () => {
    expect(adminSearchSchema.parse({})).toEqual({ q: '', page: 1 });
    expect(adminSearchSchema.parse({ q: '  rayka ', page: '3' })).toEqual({ q: 'rayka', page: 3 });
    expect(adminSearchSchema.safeParse({ page: '0' }).success).toBe(false);
  });

  it('accepts only known roles', () => {
    expect(adminSetUserRoleSchema.safeParse({ role: 'admin' }).success).toBe(true);
    expect(adminSetUserRoleSchema.safeParse({ role: 'owner' }).success).toBe(false);
    expect(adminSetTeamMemberSchema.safeParse({ role: 'viewer' }).success).toBe(true);
    expect(adminSetTeamMemberSchema.safeParse({ role: 'owner' }).success).toBe(false);
  });

  it('validates team creation input', () => {
    expect(adminCreateTeamSchema.parse({ name: '  Tim A ', ownerId: uuid })).toEqual({ name: 'Tim A', ownerId: uuid });
    expect(adminCreateTeamSchema.safeParse({ name: '   ', ownerId: uuid }).success).toBe(false);
    expect(adminCreateTeamSchema.safeParse({ name: 'x'.repeat(121), ownerId: uuid }).success).toBe(false);
    expect(adminCreateTeamSchema.safeParse({ name: 'Tim', ownerId: 'nope' }).success).toBe(false);
  });

  it('validates ban/unban and union user update payloads', () => {
    expect(adminSetUserBanSchema.parse({ banned: true, reason: '  Spam  ' })).toEqual({
      banned: true,
      reason: 'Spam',
    });
    expect(adminSetUserBanSchema.safeParse({ banned: false }).success).toBe(true);
    expect(adminSetUserBanSchema.safeParse({ banned: true, reason: 'x'.repeat(301) }).success).toBe(false);
    expect(adminUpdateUserSchema.safeParse({ role: 'admin' }).success).toBe(true);
    expect(adminUpdateUserSchema.safeParse({ banned: true }).success).toBe(true);
    expect(adminUpdateUserSchema.safeParse({}).success).toBe(false);
  });

  it('validates invite-only and email allowlist payloads', () => {
    expect(adminInviteOnlySchema.parse({ inviteOnly: true })).toEqual({ inviteOnly: true });
    expect(adminInviteOnlySchema.safeParse({ inviteOnly: 'yes' }).success).toBe(false);
    expect(
      adminAddAllowedEmailSchema.parse({ email: '  User@Example.COM ', note: '  Tim A ' })
    ).toEqual({ email: 'user@example.com', note: 'Tim A' });
    expect(adminAddAllowedEmailSchema.safeParse({ email: 'not-an-email' }).success).toBe(false);
    expect(adminRemoveAllowedEmailSchema.parse({ email: ' USER@example.com ' })).toEqual({
      email: 'user@example.com',
    });
  });
});
