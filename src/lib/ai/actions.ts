import { z } from 'zod';
import { FOLLOW_STATUSES, FOLLOW_STATUS_LABELS } from '@/types';
import { LINK_HUB_CATEGORIES } from '@/types/link-hubs';
import { extractionOutputSchema } from '@/lib/validators/ai';

/**
 * Chat "action cards". Write tools never change data themselves: they return a
 * resolved proposal that the chat route embeds in the text stream as a marker.
 * The client renders it as a card, and only a click on "Konfirmasi" calls the
 * existing REST endpoints with the user's own session.
 *
 * Markers carry a per-response nonce sent in a response header that the model
 * never sees, so text produced by the model (or injected via tool data) can't
 * forge a card.
 */

const competitionRef = {
  competitionId: z.string().uuid(),
  competitionName: z.string().max(200),
  competitionSlug: z.string().max(200),
};

export const chatActionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('follow'), ...competitionRef }),
  z.object({ kind: z.literal('unfollow'), ...competitionRef }),
  z.object({
    kind: z.literal('set_status'),
    ...competitionRef,
    from: z.enum(FOLLOW_STATUSES),
    to: z.enum(FOLLOW_STATUSES),
  }),
  z.object({
    kind: z.literal('set_stage'),
    ...competitionRef,
    stageId: z.string().uuid().nullable(),
    stageName: z.string().max(200).nullable(),
    fromStageName: z.string().max(200).nullable(),
  }),
  z.object({ kind: z.literal('telegram_reminders'), enabled: z.boolean() }),
  z.object({
    kind: z.literal('add_hub_link'),
    workspaceId: z.string().uuid(),
    workspaceName: z.string().max(200),
    ...competitionRef,
    hubId: z.string().uuid().nullable(),
    label: z.string().min(1).max(80),
    url: z.string().url().max(2048),
    category: z.enum(LINK_HUB_CATEGORIES),
  }),
  z.object({ kind: z.literal('import_draft'), draft: extractionOutputSchema }),
]);

export type ChatAction = z.infer<typeof chatActionSchema>;

export { ACTION_NONCE_HEADER } from '@/lib/ai/chat-constants';
const MARKER_PREFIX = '[[compein-action:';
const MARKER_RE = /\[\[compein-action:([a-f0-9]{16,64}):([A-Za-z0-9_-]+)\]\]/g;
/** An unfinished marker at the end of a streaming message. */
const PARTIAL_MARKER_RE = /\[\[compein-action[^\]]*\]?$/;

function toBase64Url(text: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): string {
  const binary = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

export function createActionNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function encodeActionMarker(action: ChatAction, nonce: string): string {
  return `\n\n${MARKER_PREFIX}${nonce}:${toBase64Url(JSON.stringify(action))}]]\n\n`;
}

/** Neutralizes marker look-alikes in model text so they render as plain text. */
export function neutralizeMarkers(text: string): string {
  return text.split(MARKER_PREFIX).join('[[compein‑action:');
}

export type MessageSegment =
  | { type: 'text'; text: string }
  | { type: 'action'; action: ChatAction; index: number };

/**
 * Splits an assistant message into text and action cards. Markers with a wrong
 * nonce or invalid payload are dropped; a trailing partial marker (still
 * streaming) is hidden.
 */
export function parseMessageSegments(content: string, nonce: string | undefined): MessageSegment[] {
  const segments: MessageSegment[] = [];
  let last = 0;
  let index = 0;
  for (const match of content.matchAll(MARKER_RE)) {
    const before = content.slice(last, match.index);
    if (before.trim()) segments.push({ type: 'text', text: before });
    last = match.index + match[0].length;
    if (!nonce || match[1] !== nonce) continue;
    try {
      const parsed = chatActionSchema.safeParse(JSON.parse(fromBase64Url(match[2])));
      if (parsed.success) segments.push({ type: 'action', action: parsed.data, index: index++ });
    } catch {
      // malformed payload: drop it
    }
  }
  const rest = content.slice(last).replace(PARTIAL_MARKER_RE, '');
  if (rest.trim()) segments.push({ type: 'text', text: rest });
  return segments;
}

export type ActionStatus = 'pending' | 'done' | 'dismissed' | 'error';

/** One-line Indonesian description of an action, used on cards and in chat history. */
export function describeAction(action: ChatAction): string {
  switch (action.kind) {
    case 'follow':
      return `Ikuti ${action.competitionName}`;
    case 'unfollow':
      return `Berhenti mengikuti ${action.competitionName}`;
    case 'set_status':
      return `Ubah status ${action.competitionName}: ${FOLLOW_STATUS_LABELS[action.from]} → ${FOLLOW_STATUS_LABELS[action.to]}`;
    case 'set_stage':
      return `Ubah babak aktif ${action.competitionName}: ${action.fromStageName ?? 'belum diatur'} → ${action.stageName ?? 'kosongkan'}`;
    case 'telegram_reminders':
      return action.enabled ? 'Nyalakan pengingat Telegram' : 'Matikan pengingat Telegram';
    case 'add_hub_link':
      return `Tambah link "${action.label}" ke hub ${action.competitionName} (tim ${action.workspaceName})`;
    case 'import_draft':
      return `Draf lomba baru: ${action.draft.name}`;
  }
}

const STATUS_WORDS: Record<ActionStatus, string> = {
  pending: 'belum dikonfirmasi',
  done: 'sudah dikonfirmasi pengguna dan berhasil',
  dismissed: 'ditolak pengguna',
  error: 'gagal dijalankan',
};

/**
 * Replaces markers with a short note for the history sent back to the model,
 * so it knows what was proposed and what the user decided.
 */
export function markersToHistoryText(
  content: string,
  nonce: string | undefined,
  statuses: Record<number, ActionStatus> = {}
): string {
  return parseMessageSegments(content, nonce)
    .map((s) =>
      s.type === 'text'
        ? s.text.trim()
        : `(Kartu aksi: ${describeAction(s.action)}; status: ${STATUS_WORDS[statuses[s.index] ?? 'pending']})`
    )
    .join('\n\n');
}
