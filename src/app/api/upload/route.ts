import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'Tidak ada file yang diunggah.' },
        { status: 400 }
      );
    }

    // Validate type and size (max 5MB)
    if (!file.type.startsWith('image/')) {
      return NextResponse.json(
        { success: false, error: 'Hanya file gambar yang diperbolehkan.' },
        { status: 400 }
      );
    }

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { success: false, error: 'Ukuran file maksimal adalah 5MB.' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    // Check if Supabase storage is configured
    const fileExt = file.name.split('.').pop() || 'png';
    const fileName = `${user?.id || 'public'}-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${fileExt}`;
    const filePath = `posters/${fileName}`;

    try {
      const buffer = await file.arrayBuffer();
      const { data: uploadData, error: uploadErr } = await supabase.storage
        .from('competition-posters')
        .upload(filePath, buffer, {
          contentType: file.type,
          upsert: true,
        });

      if (!uploadErr && uploadData) {
        const {
          data: { publicUrl },
        } = supabase.storage.from('competition-posters').getPublicUrl(filePath);

        return NextResponse.json({
          success: true,
          url: publicUrl,
        });
      }
    } catch {
      // Storage upload failed or bucket doesn't exist yet, fall back to base64 Data URL
    }

    // Graceful fallback to Data URL for local dev without storage bucket
    const bytes = await file.arrayBuffer();
    const base64 = Buffer.from(bytes).toString('base64');
    const dataUrl = `data:${file.type};base64,${base64}`;

    return NextResponse.json({
      success: true,
      url: dataUrl,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Gagal mengunggah gambar' },
      { status: 500 }
    );
  }
}
