import { NextResponse } from 'next/server';
import { z } from 'zod/v4';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

export const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

export function jsonOk(body: Record<string, unknown> = {}) {
  return NextResponse.json({ success: true, ...body }, { headers: NO_STORE_HEADERS });
}

export function jsonError(err: unknown) {
  const res = handleRouteError(err);
  return NextResponse.json(res.body, { status: res.status, headers: NO_STORE_HEADERS });
}

const uuidSchema = z.string().uuid();

/** Throws 404 for malformed route ids so they never reach the database. */
export function assertUuid(value: string, label = 'ID'): string {
  if (!uuidSchema.safeParse(value).success) {
    throw new ServiceError(404, `${label} tidak ditemukan`);
  }
  return value;
}

export async function parseBody<S extends z.ZodType>(request: Request, schema: S, message: string): Promise<z.output<S>> {
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) {
    throw new ServiceError(400, parsed.error.issues[0]?.message || message, parsed.error.format());
  }
  return parsed.data;
}
