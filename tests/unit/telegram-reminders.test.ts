import { describe, expect, it } from 'vitest';
import {
  buildReminderMessage,
  escapeHtml,
  parseStartToken,
  safeEqual,
  wibDate,
  type DueReminder,
} from '../../supabase/functions/_shared/reminders';

const TOKEN = 'a'.repeat(48);

describe('wibDate', () => {
  it('uses the WIB calendar day, not UTC', () => {
    // 2026-11-12 18:30 UTC = 2026-11-13 01:30 WIB
    expect(wibDate(new Date('2026-11-12T18:30:00Z'))).toBe('2026-11-13');
    // 2026-11-12 16:59 UTC = 2026-11-12 23:59 WIB
    expect(wibDate(new Date('2026-11-12T16:59:00Z'))).toBe('2026-11-12');
  });

  it('matches the 01:00 UTC cron run to the same WIB day', () => {
    expect(wibDate(new Date('2026-11-12T01:00:00Z'))).toBe('2026-11-12');
  });
});

describe('parseStartToken', () => {
  it('extracts a valid deep-link token', () => {
    expect(parseStartToken(`/start ${TOKEN}`)).toBe(TOKEN);
    expect(parseStartToken(`/start@CompeInBot ${TOKEN}`)).toBe(TOKEN);
  });

  it('rejects missing, malformed or extra payloads', () => {
    expect(parseStartToken('/start')).toBeNull();
    expect(parseStartToken('/start abc')).toBeNull();
    expect(parseStartToken(`/start ${TOKEN.toUpperCase()}`)).toBeNull();
    expect(parseStartToken(`/start ${TOKEN} extra`)).toBeNull();
    expect(parseStartToken(undefined)).toBeNull();
  });
});

describe('safeEqual', () => {
  it('compares secrets exactly', () => {
    expect(safeEqual('secret', 'secret')).toBe(true);
    expect(safeEqual('secret', 'secreT')).toBe(false);
    expect(safeEqual('secret', 'secret2')).toBe(false);
    expect(safeEqual(null, 'secret')).toBe(false);
    expect(safeEqual('', '')).toBe(false);
  });
});

describe('buildReminderMessage', () => {
  const base: DueReminder = {
    user_id: 'u1',
    chat_id: 1,
    stage_id: 's1',
    kind: 'submission',
    stage_name: 'Submit <Proposal>',
    stage_end: '2026-11-15T16:59:00Z',
    competition_name: 'Hack & Build',
    competition_slug: 'hack-build',
  };

  it('escapes user content and links to the competition', () => {
    const msg = buildReminderMessage(base, 'https://compe-in.vercel.app/');
    expect(msg).toContain('Hack &amp; Build');
    expect(msg).toContain('Submit &lt;Proposal&gt;');
    expect(msg).toContain('href="https://compe-in.vercel.app/competitions/hack-build"');
    expect(msg).toContain('Deadline Submisi');
    expect(msg).toContain('23.59 WIB');
  });

  it('uses registration copy for registration reminders', () => {
    expect(buildReminderMessage({ ...base, kind: 'registration', days_remaining: 1 }, 'https://x.test')).toContain('H-1 Pendaftaran Ditutup');
    expect(buildReminderMessage({ ...base, kind: 'registration', days_remaining: 0 }, 'https://x.test')).toContain('H-0 (Hari Ini!) Pendaftaran Ditutup');
  });

  it('uses H-0 announcement copy for announcement reminders', () => {
    const msg = buildReminderMessage({ ...base, kind: 'announcement' }, 'https://x.test');
    expect(msg).toContain('Hari Ini Pengumuman (H-0)');
    expect(msg).toContain('Jadwal:');
  });

  it('escapes HTML metacharacters', () => {
    expect(escapeHtml('<a>&')).toBe('&lt;a&gt;&amp;');
  });
});
