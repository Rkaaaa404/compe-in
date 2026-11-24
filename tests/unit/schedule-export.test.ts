import { describe, it, expect } from 'vitest';
import { buildScheduleMarkdown } from '@/lib/utils/schedule-export';
import type { JoinedCompetition, Stage, TimeConflict } from '@/types';

const stage = (over: Partial<Stage>): Stage =>
  ({
    id: over.id ?? 's',
    competition_id: 'c1',
    name: 'Tahap',
    type: 'registration',
    is_attendance_required: false,
    start_date: '2026-12-01T00:00:00+07:00',
    end_date: '2026-12-01T23:59:00+07:00',
    is_free: true,
    price_idr: 0,
    price_note: null,
    sort_order: 0,
    ...over,
  }) as Stage;

const joined = (stages: Stage[], over: Partial<JoinedCompetition['competition']> = {}): JoinedCompetition =>
  ({
    user_competition: {
      id: 'uc1',
      user_id: 'u1',
      competition_id: 'c1',
      registered_stage_id: null,
      current_stage_id: null,
      fee_paid_idr: null,
      notes: null,
      progress_status: 'registered',
      status_updated_at: null,
      joined_at: '2026-11-01T00:00:00Z',
    },
    competition: {
      id: 'c1',
      name: 'Huawei ICT Competition',
      slug: 'huawei-ict',
      category: 'hackathon',
      organizer: 'Huawei',
      website_url: 'https://example.com/huawei',
      guidebook_url: null,
      source_url: null,
      ...over,
    },
    stages,
    registered_stage: null,
    current_stage: null,
  }) as unknown as JoinedCompetition;

const NOW = new Date('2026-12-10T05:00:00Z'); // 10 Dec 12:00 WIB

describe('buildScheduleMarkdown', () => {
  it('lists stages by start date with WIB times, status and links', () => {
    const md = buildScheduleMarkdown(
      [
        joined([
          stage({ id: 'b', name: 'Penyisihan', type: 'event', start_date: '2026-12-01T00:00:00+07:00', end_date: '2026-12-31T23:59:00+07:00', sort_order: 1 }),
          stage({ id: 'a', name: 'Registrasi', start_date: '2026-10-01T00:00:00+07:00', end_date: '2026-12-16T23:59:00+07:00', sort_order: 0 }),
        ]),
      ],
      [],
      NOW
    );

    expect(md).toContain('## Huawei ICT Competition');
    expect(md).toContain('- Website: https://example.com/huawei');
    expect(md).toContain('Semua waktu dalam WIB');
    expect(md.indexOf('| Registrasi |')).toBeLessThan(md.indexOf('| Penyisihan |'));
    expect(md).toContain('| Registrasi | Registrasi | 2026-10-01 00:00 | 2026-12-16 23:59 | berjalan |');
    expect(md).toContain('Tidak ada bentrok');
  });

  it('stays valid for competitions without stages and escapes table pipes', () => {
    const md = buildScheduleMarkdown(
      [
        joined([]),
        joined([stage({ name: 'Final | Demo Day', start_date: '2027-01-05T09:00:00+07:00', end_date: '2027-01-05T17:00:00+07:00' })], { id: 'c2', name: 'Lomba B' }),
      ],
      [],
      NOW
    );
    expect(md).toContain('_Belum ada jadwal tahapan._');
    expect(md).toContain('Final \\| Demo Day');
    expect(md).toContain('akan datang');
  });

  it('includes schedule conflicts', () => {
    const conflict: TimeConflict = {
      competition_a: { id: 'c1', name: 'Lomba A', slug: 'a' },
      competition_b: { id: 'c2', name: 'Lomba B', slug: 'b' },
      stage_a: { id: 's1', name: 'Final A', type: 'event', start_date: '', end_date: '' },
      stage_b: { id: 's2', name: 'Final B', type: 'event', start_date: '', end_date: '' },
      overlap_start: '2026-12-20T02:00:00Z',
      overlap_end: '2026-12-20T05:00:00Z',
    };
    const md = buildScheduleMarkdown([], [conflict], NOW);
    expect(md).toContain('Lomba A (Final A) bentrok dengan Lomba B (Final B): 2026-12-20 09:00 – 2026-12-20 12:00 WIB');
  });
});
