import { describe, it, expect } from 'vitest';

interface StageInterval {
  id: string;
  is_attendance_required: boolean;
  start_date: string;
  end_date: string;
}

function computeIntervalConflicts(
  aStages: StageInterval[],
  bStages: StageInterval[]
) {
  const overlaps: { start: string; end: string }[] = [];

  for (const sa of aStages.filter((s) => s.is_attendance_required)) {
    for (const sb of bStages.filter((s) => s.is_attendance_required)) {
      const aStart = new Date(sa.start_date).getTime();
      const aEnd = new Date(sa.end_date).getTime();
      const bStart = new Date(sb.start_date).getTime();
      const bEnd = new Date(sb.end_date).getTime();

      if (aEnd > aStart && bEnd > bStart) {
        if (aStart < bEnd && bStart < aEnd) {
          const overlapStart = Math.max(aStart, bStart);
          const overlapEnd = Math.min(aEnd, bEnd);
          if (overlapEnd > overlapStart) {
            overlaps.push({
              start: new Date(overlapStart).toISOString(),
              end: new Date(overlapEnd).toISOString(),
            });
          }
        }
      }
    }
  }

  return overlaps;
}

describe('Time Conflict Detection Rules', () => {
  it('detects genuine overlap between attendance stages', () => {
    // A: 10:00 - 11:00 UTC
    // B: 10:30 - 11:30 UTC
    // Overlap: 10:30 - 11:00 UTC
    const a = [
      {
        id: 's1',
        is_attendance_required: true,
        start_date: '2026-11-15T10:00:00.000Z',
        end_date: '2026-11-15T11:00:00.000Z',
      },
    ];
    const b = [
      {
        id: 's2',
        is_attendance_required: true,
        start_date: '2026-11-15T10:30:00.000Z',
        end_date: '2026-11-15T11:30:00.000Z',
      },
    ];

    const conflicts = computeIntervalConflicts(a, b);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].start).toBe('2026-11-15T10:30:00.000Z');
    expect(conflicts[0].end).toBe('2026-11-15T11:00:00.000Z');
  });

  it('does NOT count touching endpoints as conflict', () => {
    // A: 10:00 - 11:00 UTC
    // B: 11:00 - 12:00 UTC
    const a = [
      {
        id: 's1',
        is_attendance_required: true,
        start_date: '2026-11-15T10:00:00.000Z',
        end_date: '2026-11-15T11:00:00.000Z',
      },
    ];
    const b = [
      {
        id: 's2',
        is_attendance_required: true,
        start_date: '2026-11-15T11:00:00.000Z',
        end_date: '2026-11-15T12:00:00.000Z',
      },
    ];

    const conflicts = computeIntervalConflicts(a, b);
    expect(conflicts).toHaveLength(0);
  });

  it('ignores zero-duration instants (end_date === start_date)', () => {
    const a = [
      {
        id: 's1',
        is_attendance_required: true,
        start_date: '2026-11-15T10:00:00.000Z',
        end_date: '2026-11-15T12:00:00.000Z',
      },
    ];
    const b = [
      {
        id: 's2',
        is_attendance_required: true,
        start_date: '2026-11-15T10:30:00.000Z',
        end_date: '2026-11-15T10:30:00.000Z', // instant inside A
      },
    ];

    const conflicts = computeIntervalConflicts(a, b);
    expect(conflicts).toHaveLength(0);
  });

  it('ignores stages that do not require attendance', () => {
    const a = [
      {
        id: 's1',
        is_attendance_required: false, // registration
        start_date: '2026-11-15T10:00:00.000Z',
        end_date: '2026-11-15T11:00:00.000Z',
      },
    ];
    const b = [
      {
        id: 's2',
        is_attendance_required: true,
        start_date: '2026-11-15T10:30:00.000Z',
        end_date: '2026-11-15T11:30:00.000Z',
      },
    ];

    const conflicts = computeIntervalConflicts(a, b);
    expect(conflicts).toHaveLength(0);
  });
});
