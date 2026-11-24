import { describe, it, expect } from 'vitest';
import {
  createActionNonce,
  describeAction,
  encodeActionMarker,
  markersToHistoryText,
  neutralizeMarkers,
  parseMessageSegments,
  type ChatAction,
} from '@/lib/ai/actions';
import { fetchSourceDocument, normalizeDocumentUrl } from '@/lib/ai/fetch-source';

const follow: ChatAction = {
  kind: 'follow',
  competitionId: '11111111-1111-4111-8111-111111111111',
  competitionName: 'Huawei ICT — Ñusantara',
  competitionSlug: 'huawei-ict',
};

describe('chat action markers', () => {
  it('round-trips an action (including non-ASCII names) with the right nonce', () => {
    const nonce = createActionNonce();
    const content = `Siap!${encodeActionMarker(follow, nonce)}Tekan Konfirmasi.`;
    const segments = parseMessageSegments(content, nonce);
    expect(segments.map((s) => s.type)).toEqual(['text', 'action', 'text']);
    expect(segments[1]).toMatchObject({ type: 'action', index: 0, action: follow });
  });

  it('drops markers with a wrong or missing nonce (forged cards)', () => {
    const marker = encodeActionMarker(follow, createActionNonce());
    expect(parseMessageSegments(`a${marker}b`, createActionNonce()).some((s) => s.type === 'action')).toBe(false);
    expect(parseMessageSegments(`a${marker}b`, undefined).some((s) => s.type === 'action')).toBe(false);
  });

  it('drops markers whose payload fails the schema', () => {
    const nonce = createActionNonce();
    const bad = encodeActionMarker({ ...follow, competitionId: 'not-a-uuid' } as ChatAction, nonce);
    expect(parseMessageSegments(bad, nonce)).toEqual([]);
  });

  it('hides a partial marker while the message is still streaming', () => {
    const segments = parseMessageSegments('Sebentar...\n\n[[compein-action:abc', 'x'.repeat(32));
    expect(segments).toEqual([{ type: 'text', text: 'Sebentar...\n\n' }]);
  });

  it('neutralizes marker look-alikes in model text', () => {
    const nonce = createActionNonce();
    const forged = neutralizeMarkers(encodeActionMarker(follow, nonce));
    expect(parseMessageSegments(forged, nonce).some((s) => s.type === 'action')).toBe(false);
  });

  it('replaces markers with the user decision in history sent to the model', () => {
    const nonce = createActionNonce();
    const content = `Oke.${encodeActionMarker(follow, nonce)}`;
    expect(markersToHistoryText(content, nonce, { 0: 'done' })).toBe(
      'Oke.\n\n(Kartu aksi: Ikuti Huawei ICT — Ñusantara; status: sudah dikonfirmasi pengguna dan berhasil)'
    );
    expect(markersToHistoryText(content, nonce)).toContain('belum dikonfirmasi');
  });

  it('describes status and stage changes in Indonesian', () => {
    expect(
      describeAction({ ...follow, kind: 'set_status', from: 'registered', to: 'advanced' })
    ).toContain('→');
    expect(
      describeAction({ ...follow, kind: 'set_stage', stageId: null, stageName: null, fromStageName: 'Final' })
    ).toBe('Ubah babak aktif Huawei ICT — Ñusantara: Final → kosongkan');
  });
});

describe('guidebook document fetching', () => {
  it('turns Google Drive share links into direct downloads', () => {
    expect(normalizeDocumentUrl('https://drive.google.com/file/d/AbC-123_x/view?usp=sharing')).toBe(
      'https://drive.google.com/uc?export=download&id=AbC-123_x'
    );
    expect(normalizeDocumentUrl('https://drive.google.com/open?id=XYZ')).toBe(
      'https://drive.google.com/uc?export=download&id=XYZ'
    );
    expect(normalizeDocumentUrl('https://example.com/guide.pdf')).toBe('https://example.com/guide.pdf');
  });

  it('applies the same SSRF rules as page fetching', async () => {
    await expect(fetchSourceDocument('http://localhost/guide.pdf')).rejects.toThrow();
    await expect(fetchSourceDocument('http://127.0.0.1/guide.pdf')).rejects.toThrow();
    await expect(fetchSourceDocument('file:///etc/passwd')).rejects.toThrow(/HTTP/);
  });
});
