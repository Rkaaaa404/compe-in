import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/auth';
import { isPosterObjectKey } from '@/lib/utils/posters';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

const privateErrorHeaders = { 'Cache-Control': 'private, no-store' };
// Poster object keys are immutable UUIDs (<userId>/<uuid>.<ext>), so safe to cache privately in browser.
const privateImageHeaders = { 'Cache-Control': 'private, max-age=31536000, immutable' };

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const { supabase } = await requireUser();
    const { path } = await params;
    const objectPath = path.join('/');
    if (path.length !== 2 || !isPosterObjectKey(objectPath)) {
      throw new ServiceError(404, 'Poster tidak ditemukan');
    }

    const { data, error } = await supabase.storage
      .from('competition-posters')
      .download(objectPath);
    if (error) {
      // Storage intentionally gives the same response for missing and RLS-hidden objects.
      const status = 'statusCode' in error ? Number(error.statusCode) : 0;
      if ([400, 401, 403, 404].includes(status)) {
        throw new ServiceError(404, 'Poster tidak ditemukan');
      }
      throw new ServiceError(502, 'Layanan poster tidak tersedia saat ini');
    }
    if (!data) throw new ServiceError(502, 'Layanan poster tidak tersedia saat ini');

    return new Response(data, {
      headers: {
        ...privateImageHeaders,
        'Content-Type': data.type || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err: unknown) {
    const response = handleRouteError(err);
    return NextResponse.json(response.body, {
      status: response.status,
      headers: privateErrorHeaders,
    });
  }
}
