import { NextResponse } from 'next/server';
import { z } from 'zod/v4';
import {
  createTelegramDeepLink,
  getTelegramLinkStatus,
  setTelegramReminders,
  unlinkTelegram,
} from '@/lib/services/telegram';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const toggleSchema = z.object({ remindersEnabled: z.boolean() });

function errorResponse(err: unknown) {
  const res = handleRouteError(err);
  return NextResponse.json(res.body, { status: res.status, headers: NO_STORE });
}

/** Return the caller's current Telegram link status. */
export async function GET() {
  try {
    const status = await getTelegramLinkStatus();
    return NextResponse.json({ success: true, status }, { headers: NO_STORE });
  } catch (err: unknown) {
    return errorResponse(err);
  }
}

/** Issue a one-time deep link to connect the caller's Telegram chat. */
export async function POST() {
  try {
    const url = await createTelegramDeepLink();
    return NextResponse.json({ success: true, url }, { headers: NO_STORE });
  } catch (err: unknown) {
    return errorResponse(err);
  }
}

/** Toggle reminders for the linked chat. */
export async function PATCH(request: Request) {
  try {
    const parsed = toggleSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new ServiceError(400, 'Data pengingat tidak valid');
    }
    await setTelegramReminders(parsed.data.remindersEnabled);
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (err: unknown) {
    return errorResponse(err);
  }
}

/** Disconnect Telegram. */
export async function DELETE() {
  try {
    await unlinkTelegram();
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (err: unknown) {
    return errorResponse(err);
  }
}
