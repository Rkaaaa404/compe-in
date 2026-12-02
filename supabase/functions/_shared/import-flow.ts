// Telegram competition import (admins only): links and photos are extracted by
// the Next.js route /api/internal/telegram-extract, shown as cards, and saved
// through create_competition_as only after the admin taps a button.
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import {
  answerCallbackQuery,
  editTelegramMessage,
  getTelegramFileBase64,
  requireEnv,
  sendTelegramMessage,
} from './telegram.ts';
import { competitionUrl, escapeHtml } from './reminders.ts';
import {
  buildDraftCard,
  buildEnrichmentLine,
  buildVerificationLine,
  pickPhoto,
  type ImportAction,
  type EnrichmentSummary,
  type ImportItem,
  type SimilarCompetition,
  type TelegramPhotoSize,
  type VerificationSummary,
} from './import.ts';

const MAX_MEDIA = 10;
const MAX_TOTAL_BASE64 = 3_900_000; // stays under the route's 4.4 MB body cap
const ALBUM_SETTLE_MS = 2500;

interface ExtractResponse {
  success: boolean;
  error?: string;
  details?: { code?: string };
  items?: ImportItem[];
  verification?: VerificationSummary;
  enrichment?: EnrichmentSummary;
  imageCount?: number;
}

function appBaseUrl(): string {
  return Deno.env.get('NEXT_INTERNAL_URL') || requireEnv('APP_BASE_URL');
}

// ---------------------------------------------------------------------------
// Incoming photos: queue, then offer "Proses" once an album has settled
// ---------------------------------------------------------------------------

export async function queuePhoto(
  db: SupabaseClient,
  chatId: number,
  sizes: TelegramPhotoSize[] | undefined,
  caption: string | undefined
): Promise<void> {
  const photo = pickPhoto(sizes);
  if (!photo) return;
  const { data: row, error } = await db
    .from('telegram_import_media')
    .insert({ chat_id: chatId, file_id: photo.file_id, caption: caption?.slice(0, 4096) || null })
    .select('id')
    .single();
  if (error) throw error;

  // Album photos arrive as separate updates; only the last one replies.
  await new Promise((r) => setTimeout(r, ALBUM_SETTLE_MS));
  const { data: rows, error: listError } = await db
    .from('telegram_import_media')
    .select('id')
    .eq('chat_id', chatId)
    .order('id', { ascending: false });
  if (listError) throw listError;
  if (!rows || rows[0]?.id !== row.id) return;

  const count = rows.length;
  const over = count > MAX_MEDIA ? `\nHanya ${MAX_MEDIA} gambar pertama yang akan dibaca.` : '';
  await sendTelegramMessage(
    chatId,
    `🖼 ${count} gambar diterima. Kirim lagi jika masih ada, atau tekan <b>Proses</b>.${over}`,
    { inline_keyboard: [[{ text: '▶️ Proses', callback_data: 'imp:p' }, { text: '🗑 Hapus', callback_data: 'imp:c' }]] }
  );
}

async function takeQueuedMedia(db: SupabaseClient, chatId: number) {
  const { data, error } = await db
    .from('telegram_import_media')
    .delete()
    .eq('chat_id', chatId)
    .select('id, file_id, caption');
  if (error) throw error;
  return (data ?? []).sort((a, b) => a.id - b.id).slice(0, MAX_MEDIA);
}

// ---------------------------------------------------------------------------
// Extraction run
// ---------------------------------------------------------------------------

/** Starts extraction on Vercel; the result arrives later through handleImportResult. */
async function startExtract(body: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`${appBaseUrl().replace(/\/$/, '')}/api/internal/telegram-extract`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-internal-secret': requireEnv('TELEGRAM_IMPORT_SECRET') },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (res.status === 202) return { ok: true };
  const json = (await res.json().catch(() => ({}))) as ExtractResponse;
  return { ok: false, error: json.error || `HTTP ${res.status}` };
}

export async function runImport(
  db: SupabaseClient,
  chatId: number,
  userId: string,
  source: { url?: string; caption?: string; mediaFromQueue?: boolean }
): Promise<void> {
  const status = await sendTelegramMessage(
    chatId,
    '⏳ Membaca sumber, menelusuri link/QR/web resmi, lalu mengecek ulang… (bisa 1–3 menit)'
  );
  const statusId = status.messageId;
  const report = (html: string) =>
    statusId ? editTelegramMessage(chatId, statusId, html) : sendTelegramMessage(chatId, html);

  try {
    const body: Record<string, unknown> = {
      callback: { chatId, userId, statusMessageId: statusId ?? null, sourceUrl: source.url ?? null },
    };
    if (source.url) body.url = source.url;
    const captions: string[] = source.caption ? [source.caption] : [];

    if (source.mediaFromQueue) {
      const media = await takeQueuedMedia(db, chatId);
      if (media.length === 0) {
        await report('Tidak ada gambar yang menunggu. Kirim foto poster terlebih dahulu.');
        return;
      }
      const images: { mediaType: string; data: string }[] = [];
      let total = 0;
      for (const m of media) {
        if (m.caption) captions.push(m.caption);
        const file = await getTelegramFileBase64(m.file_id);
        if (!file || total + file.data.length > MAX_TOTAL_BASE64) continue;
        total += file.data.length;
        images.push({ mediaType: 'image/jpeg', data: file.data });
      }
      if (images.length === 0) {
        await report('⚠️ Gambar gagal diunduh dari Telegram. Coba kirim ulang.');
        return;
      }
      body.images = images;
    }
    if (captions.length > 0) body.caption = captions.join('\n\n').slice(0, 4096);

    const started = await startExtract(body);
    if (!started.ok) await report(`⚠️ Gagal memulai pemrosesan: ${escapeHtml(started.error ?? 'kesalahan tidak diketahui')}`);
  } catch (err) {
    console.error('runImport error', err instanceof Error ? err.message : err);
    await report('⚠️ Terjadi kesalahan saat memproses. Coba lagi nanti.');
  }
}

export interface ImportResultCallback {
  type: 'import_result';
  callback: { chatId: number; userId: string; statusMessageId?: number | null; sourceUrl?: string | null };
  result: ExtractResponse;
}

/** Result posted back by /api/internal/telegram-extract (authenticated by the caller). */
export async function handleImportResult(db: SupabaseClient, payload: ImportResultCallback): Promise<void> {
  const { chatId, userId, statusMessageId, sourceUrl } = payload.callback ?? ({} as ImportResultCallback['callback']);
  if (typeof chatId !== 'number' || typeof userId !== 'string') return;
  // The chat must still belong to the same admin.
  const { data: adminId, error } = await db.rpc('telegram_admin_user', { p_chat_id: chatId });
  if (error) throw error;
  if (adminId !== userId) return;

  const report = (html: string) =>
    statusMessageId ? editTelegramMessage(chatId, statusMessageId, html) : sendTelegramMessage(chatId, html);
  const result = payload.result ?? { success: false };

  if (!result.success) {
    await report(
      result.details?.code === 'instagram_blocked'
        ? '⚠️ Post Instagram ini tidak bisa dibaca otomatis.\nKirim screenshot slide-nya sebagai foto (bisa sekaligus album), lalu tekan <b>Proses</b>.'
        : `⚠️ Gagal membaca sumber: ${escapeHtml(result.error ?? 'kesalahan tidak diketahui')}`
    );
    return;
  }
  const items = result.items ?? [];
  if (items.length === 0) {
    await report('Tidak ditemukan informasi lomba pada sumber ini.');
    return;
  }
  const lines = [
    `🔎 Ditemukan <b>${items.length}</b> lomba.`,
    escapeHtml(buildEnrichmentLine(result.enrichment)),
    escapeHtml(buildVerificationLine(result.verification)),
  ].filter(Boolean);
  await report(lines.join('\n'));
  await sendDraftCards(db, chatId, userId, items, sourceUrl ?? null);
}

async function sendDraftCards(
  db: SupabaseClient,
  chatId: number,
  userId: string,
  items: ImportItem[],
  sourceUrl: string | null
): Promise<void> {
  const baseUrl = requireEnv('APP_BASE_URL');
  const batchId = crypto.randomUUID();
  let saveable = 0;

  for (const [i, item] of items.entries()) {
    const { data: similar } = await db.rpc('find_similar_competitions', {
      p_name: item.name,
      p_source_url: (item.rpc?.p_competition.source_url as string | null) ?? sourceUrl,
    });
    const card = buildDraftCard(item, i + 1, (similar ?? []) as SimilarCompetition[], baseUrl);

    if (!item.saveable || !item.rpc) {
      await sendTelegramMessage(chatId, card);
      continue;
    }
    const { data: draft, error } = await db
      .from('telegram_import_drafts')
      .insert({ batch_id: batchId, chat_id: chatId, user_id: userId, payload: item.rpc, summary: card, source_url: sourceUrl })
      .select('id')
      .single();
    if (error) throw error;
    saveable++;
    const sent = await sendTelegramMessage(chatId, card, {
      inline_keyboard: [[
        { text: '✅ Simpan', callback_data: `imp:s:${draft.id}` },
        { text: '✖️ Lewati', callback_data: `imp:x:${draft.id}` },
      ]],
    });
    if (sent.messageId) {
      await db.from('telegram_import_drafts').update({ message_id: sent.messageId }).eq('id', draft.id);
    }
  }

  if (saveable > 1) {
    await sendTelegramMessage(chatId, `Simpan ${saveable} lomba sekaligus?`, {
      inline_keyboard: [[
        { text: '✅ Simpan semua', callback_data: `imp:sa:${batchId}` },
        { text: '✖️ Batal semua', callback_data: `imp:xa:${batchId}` },
      ]],
    });
  }
}

// ---------------------------------------------------------------------------
// Button taps
// ---------------------------------------------------------------------------

type SaveResult = { ok: true; slug: string; name: string } | { ok: false; message: string };

/** Claims the draft first (pending -> saved), so a double tap cannot create two competitions. */
async function saveDraft(db: SupabaseClient, chatId: number, adminId: string, draftId: string): Promise<SaveResult> {
  const { data: draft, error } = await db
    .from('telegram_import_drafts')
    .update({ status: 'saved' })
    .eq('id', draftId)
    .eq('chat_id', chatId)
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString())
    .select('id, payload, summary, message_id')
    .maybeSingle();
  if (error) throw error;
  if (!draft) return { ok: false, message: 'Draf sudah diproses atau kedaluwarsa' };

  const payload = draft.payload as { p_competition: Record<string, unknown>; p_stages: unknown[] };
  const { data: created, error: rpcError } = await db.rpc('create_competition_as', {
    p_user_id: adminId,
    p_competition: payload.p_competition,
    p_stages: payload.p_stages,
  });
  if (rpcError) {
    await db.from('telegram_import_drafts').update({ status: 'pending' }).eq('id', draftId);
    return { ok: false, message: rpcError.message.slice(0, 180) };
  }
  const competition = (created as { competition: { id: string; slug: string; name: string } }).competition;
  await db.from('telegram_import_drafts').update({ competition_id: competition.id }).eq('id', draftId);

  if (draft.message_id) {
    const link = competitionUrl(requireEnv('APP_BASE_URL'), competition.slug);
    await editTelegramMessage(
      chatId,
      draft.message_id,
      `${draft.summary}\n\n✅ <b>Tersimpan</b> — <a href="${escapeHtml(link)}">lihat di Compe-In</a>`
    );
  }
  return { ok: true, slug: competition.slug, name: competition.name };
}

async function skipDrafts(db: SupabaseClient, chatId: number, filter: { id?: string; batchId?: string }) {
  let q = db.from('telegram_import_drafts').update({ status: 'cancelled' }).eq('chat_id', chatId).eq('status', 'pending');
  q = filter.id ? q.eq('id', filter.id) : q.eq('batch_id', filter.batchId!);
  const { data, error } = await q.select('summary, message_id');
  if (error) throw error;
  for (const d of data ?? []) {
    if (d.message_id) await editTelegramMessage(chatId, d.message_id, `${d.summary}\n\n✖️ <i>Dilewati</i>`);
  }
  return (data ?? []).length;
}

export async function handleImportCallback(
  db: SupabaseClient,
  callback: { id: string; data: string; messageId: number; chatId: number },
  action: ImportAction,
  defer: (p: Promise<unknown>) => void
): Promise<void> {
  const { data: adminId, error } = await db.rpc('telegram_admin_user', { p_chat_id: callback.chatId });
  if (error) throw error;
  if (!adminId) {
    await answerCallbackQuery(callback.id, 'Fitur impor khusus admin');
    return;
  }
  const chatId = callback.chatId;
  const doneKeyboard = (text: string) => editTelegramMessage(chatId, callback.messageId, text);

  switch (action.kind) {
    case 'process_media':
      await answerCallbackQuery(callback.id, 'Memproses…');
      await doneKeyboard('▶️ Memproses gambar…');
      defer(runImport(db, chatId, adminId as string, { mediaFromQueue: true }));
      return;
    case 'clear_media': {
      await db.from('telegram_import_media').delete().eq('chat_id', chatId);
      await answerCallbackQuery(callback.id, 'Antrean gambar dihapus');
      await doneKeyboard('🗑 Antrean gambar dihapus.');
      return;
    }
    case 'save': {
      const r = await saveDraft(db, chatId, adminId as string, action.draftId);
      await answerCallbackQuery(callback.id, r.ok ? 'Tersimpan' : r.message);
      return;
    }
    case 'skip': {
      await skipDrafts(db, chatId, { id: action.draftId });
      await answerCallbackQuery(callback.id, 'Dilewati');
      return;
    }
    case 'save_all': {
      await answerCallbackQuery(callback.id, 'Menyimpan…');
      const { data: drafts, error: listError } = await db
        .from('telegram_import_drafts')
        .select('id')
        .eq('chat_id', chatId)
        .eq('batch_id', action.batchId)
        .eq('status', 'pending');
      if (listError) throw listError;
      let saved = 0;
      const failed: string[] = [];
      for (const d of drafts ?? []) {
        const r = await saveDraft(db, chatId, adminId as string, d.id);
        if (r.ok) saved++;
        else failed.push(r.message);
      }
      const extra = failed.length > 0 ? `\n⚠️ ${failed.length} gagal: ${escapeHtml(failed[0])}` : '';
      await doneKeyboard(`✅ ${saved} lomba tersimpan.${extra}`);
      return;
    }
    case 'skip_all': {
      const n = await skipDrafts(db, chatId, { batchId: action.batchId });
      await answerCallbackQuery(callback.id, 'Dibatalkan');
      await doneKeyboard(`✖️ ${n} draf dibatalkan.`);
      return;
    }
  }
}

