import {
  adminAddAllowedEmail,
  adminGetAccessSettings,
  adminRemoveAllowedEmail,
  adminSetInviteOnly,
} from '@/lib/services/admin-users';
import {
  adminAddAllowedEmailSchema,
  adminInviteOnlySchema,
  adminRemoveAllowedEmailSchema,
} from '@/lib/validators/admin-users';
import { jsonError, jsonOk, parseBody } from '@/lib/utils/route-helpers';

export async function GET() {
  try {
    const settings = await adminGetAccessSettings();
    return jsonOk({
      invite_only: settings.invite_only,
      allowed_emails: settings.allowed_emails,
    });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const { inviteOnly } = await parseBody(
      request,
      adminInviteOnlySchema,
      'Pengaturan mode invite-only tidak valid'
    );
    const result = await adminSetInviteOnly(inviteOnly);
    return jsonOk({ invite_only: result.invite_only });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { email, note } = await parseBody(
      request,
      adminAddAllowedEmailSchema,
      'Format email atau catatan tidak valid'
    );
    const result = await adminAddAllowedEmail(email, note);
    return jsonOk({ email: result.email, note: result.note });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const { email } = await parseBody(
      request,
      adminRemoveAllowedEmailSchema,
      'Format email tidak valid'
    );
    await adminRemoveAllowedEmail(email);
    return jsonOk({ removed: true });
  } catch (err: unknown) {
    return jsonError(err);
  }
}
