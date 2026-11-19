import { describe, it, expect } from 'vitest';
import {
  isMilestoneStage,
  doStagesOverlap,
  computeGanttLanes,
  getChronologicalAgenda,
} from '@/lib/utils/gantt';
import type { Stage, JoinedCompetition } from '@/types';

describe('Gantt Utilities & Lane Packing', () => {
  describe('isMilestoneStage', () => {
    it('identifies announcement and evaluation stages as milestones', () => {
      expect(
        isMilestoneStage({
          type: 'announcement',
          start_date: '2026-10-12T02:00:00Z',
          end_date: '2026-10-12T10:00:00Z',
        })
      ).toBe(true);

      expect(
        isMilestoneStage({
          type: 'evaluation',
          start_date: '2026-10-12T00:00:00Z',
          end_date: '2026-10-14T00:00:00Z',
        })
      ).toBe(true);
    });

    it('identifies stages shorter than or equal to 24 hours as milestones', () => {
      expect(
        isMilestoneStage({
          type: 'event',
          start_date: '2026-12-16T01:00:00Z',
          end_date: '2026-12-16T11:00:00Z', // 10 hours
        })
      ).toBe(true);

      expect(
        isMilestoneStage({
          type: 'event',
          start_date: '2026-10-24T01:00:00Z',
          end_date: '2026-10-24T09:00:00Z', // 8 hours
        })
      ).toBe(true);
    });

    it('identifies multi-day spans (registration/submission/workshop) as span bars', () => {
      expect(
        isMilestoneStage({
          type: 'registration',
          start_date: '2026-08-10T00:00:00Z',
          end_date: '2026-10-09T16:00:00Z', // ~60 days
        })
      ).toBe(false);

      expect(
        isMilestoneStage({
          type: 'workshop',
          start_date: '2026-10-07T09:00:00Z',
          end_date: '2026-11-18T11:00:00Z', // ~42 days
        })
      ).toBe(false);
    });
  });

  describe('doStagesOverlap', () => {
    it('returns true when time intervals intersect', () => {
      const a = { start_date: '2026-10-01T00:00:00Z', end_date: '2026-10-10T00:00:00Z' };
      const b = { start_date: '2026-10-05T00:00:00Z', end_date: '2026-10-15T00:00:00Z' };
      expect(doStagesOverlap(a, b)).toBe(true);
      expect(doStagesOverlap(b, a)).toBe(true);
    });

    it('returns false when intervals are strictly sequential without overlap', () => {
      const a = { start_date: '2026-10-01T00:00:00Z', end_date: '2026-10-05T00:00:00Z' };
      const b = { start_date: '2026-10-05T00:00:00Z', end_date: '2026-10-10T00:00:00Z' };
      expect(doStagesOverlap(a, b)).toBe(false);
      expect(doStagesOverlap(b, a)).toBe(false);
    });

    it('considers bufferMs when checking overlap proximity', () => {
      const a = { start_date: '2026-10-01T00:00:00Z', end_date: '2026-10-05T00:00:00Z' };
      const b = { start_date: '2026-10-05T01:00:00Z', end_date: '2026-10-10T00:00:00Z' };
      // 1 hour gap, so bufferMs of 2 hours triggers overlap
      expect(doStagesOverlap(a, b, 0)).toBe(false);
      expect(doStagesOverlap(a, b, 2 * 3600 * 1000)).toBe(true);
    });
  });

  describe('computeGanttLanes', () => {
    it('handles empty input gracefully', () => {
      const result = computeGanttLanes([]);
      expect(result.stagedItems).toEqual([]);
      expect(result.laneCount).toBe(1);
    });

    it('places sequential non-overlapping stages in a single lane (lane 0)', () => {
      const stages = [
        { id: '1', start_date: '2026-08-01T00:00:00Z', end_date: '2026-08-10T00:00:00Z' },
        { id: '2', start_date: '2026-08-11T00:00:00Z', end_date: '2026-08-20T00:00:00Z' },
        { id: '3', start_date: '2026-08-21T00:00:00Z', end_date: '2026-08-30T00:00:00Z' },
      ];

      const { stagedItems, laneCount } = computeGanttLanes(stages);
      expect(laneCount).toBe(1);
      expect(stagedItems.every((item) => item.laneIndex === 0)).toBe(true);
    });

    it('places identical concurrent stages (e.g. FinTechathon previous bug) into separate sub-lanes', () => {
      const stages = [
        {
          id: 'fin-reg',
          name: 'Start of Registration',
          start_date: '2026-08-10T00:00:00Z',
          end_date: '2026-10-09T16:00:00Z',
        },
        {
          id: 'fin-sub',
          name: 'Submission of Works for the Preliminaries',
          start_date: '2026-08-10T00:00:00Z',
          end_date: '2026-10-09T16:00:00Z',
        },
        {
          id: 'fin-ann',
          name: 'Announcement of Shortlisted',
          start_date: '2026-10-12T02:00:00Z',
          end_date: '2026-10-12T10:00:00Z',
        },
      ];

      const { stagedItems, laneCount } = computeGanttLanes(stages);
      expect(laneCount).toBe(2);

      const reg = stagedItems.find((s) => s.id === 'fin-reg')!;
      const sub = stagedItems.find((s) => s.id === 'fin-sub')!;
      const ann = stagedItems.find((s) => s.id === 'fin-ann')!;

      // One is in lane 0, the other in lane 1
      expect(reg.laneIndex).not.toBe(sub.laneIndex);
      expect([0, 1]).toContain(reg.laneIndex);
      expect([0, 1]).toContain(sub.laneIndex);

      // The announcement happens after both, so it returns to lane 0
      expect(ann.laneIndex).toBe(0);
    });

    it('packs STACK 2026 schedule with multiple parallel segments into zero-collision lanes', () => {
      const stackStages = [
        {
          id: 's0',
          name: 'Free Registration',
          start_date: '2026-10-19T17:00:00Z',
          end_date: '2026-11-05T16:59:00Z',
        },
        {
          id: 's1',
          name: 'Preliminary Submission',
          start_date: '2026-10-19T17:00:00Z',
          end_date: '2026-11-10T16:59:00Z',
        },
        {
          id: 's2',
          name: 'Semifinal Announcement',
          start_date: '2026-11-18T10:00:00Z',
          end_date: '2026-11-18T16:59:00Z',
        },
        {
          id: 's3',
          name: 'Semifinal Submission',
          start_date: '2026-11-18T10:00:00Z',
          end_date: '2026-11-30T16:59:00Z',
        },
        {
          id: 's4',
          name: 'Top 10 Announcement',
          start_date: '2026-12-07T10:00:00Z',
          end_date: '2026-12-07T16:59:00Z',
        },
        {
          id: 's5',
          name: 'Product Improvement',
          start_date: '2026-12-07T10:00:00Z',
          end_date: '2026-12-16T01:00:00Z',
        },
        {
          id: 's6',
          name: 'Final Day',
          start_date: '2026-12-16T01:00:00Z',
          end_date: '2026-12-16T11:00:00Z',
        },
      ];

      const { stagedItems, laneCount } = computeGanttLanes(stackStages);

      expect(laneCount).toBe(2);

      // Verify that no two stages sharing the same lane have overlapping times
      const lane0 = stagedItems.filter((s) => s.laneIndex === 0);
      const lane1 = stagedItems.filter((s) => s.laneIndex === 1);

      for (let i = 0; i < lane0.length - 1; i++) {
        expect(doStagesOverlap(lane0[i], lane0[i + 1])).toBe(false);
      }
      for (let i = 0; i < lane1.length - 1; i++) {
        expect(doStagesOverlap(lane1[i], lane1[i + 1])).toBe(false);
      }
    });

    it('allocates 3 distinct sub-lanes for 3 overlapping stages', () => {
      const stages = [
        { id: '1', start_date: '2026-09-01T00:00:00Z', end_date: '2026-09-20T00:00:00Z' },
        { id: '2', start_date: '2026-09-05T00:00:00Z', end_date: '2026-09-25T00:00:00Z' },
        { id: '3', start_date: '2026-09-10T00:00:00Z', end_date: '2026-09-15T00:00:00Z' },
      ];

      const { stagedItems, laneCount } = computeGanttLanes(stages);
      expect(laneCount).toBe(3);
      const indices = new Set(stagedItems.map((s) => s.laneIndex));
      expect(indices.size).toBe(3);
      expect(indices.has(0)).toBe(true);
      expect(indices.has(1)).toBe(true);
      expect(indices.has(2)).toBe(true);
    });
  });

  describe('getChronologicalAgenda', () => {
    it('flattens and sorts stages by deadline chronologically with status flags', () => {
      const mockComp: JoinedCompetition = {
        competition: {
          id: 'c1',
          name: 'FinTechathon 2026',
          slug: 'fintechathon-2026',
          category: 'hackathon',
          level: 'international',
          organizer: 'Tsinghua University PBCSF & WeBank',
          description: 'Shenzhen FinTechathon International Track',
          website_url: null,
          guidebook_url: null,
          source_url: null,
          instagram_url: null,
          linkedin_url: null,
          contact_url: null,
          image_path: null,
          prize_pool_idr: null,
          prize_details: null,
          team_size_min: null,
          team_size_max: null,
          visibility: 'public',
          audience_workspace_ids: [],
          status: 'ongoing',
          created_by: 'u1',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
          last_verified_at: '2026-01-01T00:00:00Z',
        },
        user_competition: {
          id: 'uc1',
          user_id: 'u1',
          competition_id: 'c1',
          registered_stage_id: 's1',
          current_stage_id: null,
          fee_paid_idr: 0,
          notes: null,
          progress_status: 'registered',
          status_updated_at: null,
          joined_at: '2026-01-01T00:00:00Z',
        },
        registered_stage: null,
        stages: [
          {
            id: 's2',
            competition_id: 'c1',
            name: 'Grand Final & Awards Ceremony',
            type: 'event',
            start_date: '2026-11-21T01:00:00Z',
            end_date: '2026-11-23T10:00:00Z',
            is_attendance_required: true,
            is_free: true,
            price_idr: 0,
            price_note: null,
            sort_order: 1,
            created_at: '2026-01-01T00:00:00Z',
          },
          {
            id: 's1',
            competition_id: 'c1',
            name: 'Pendaftaran & Pengumpulan Berkas Karya',
            type: 'registration',
            start_date: '2026-08-30T16:00:00Z',
            end_date: '2026-10-20T15:59:00Z',
            is_attendance_required: false,
            is_free: true,
            price_idr: 0,
            price_note: null,
            sort_order: 0,
            created_at: '2026-01-01T00:00:00Z',
          },
        ],
      };

      // Simulated reference date: 2026-10-25 (Today: between s1 deadline Oct 20 and Grand Final Nov 21)
      const now = new Date('2026-10-25T00:00:00Z');
      const conflictSet = new Set<string>();

      const agenda = getChronologicalAgenda([mockComp], conflictSet, now);

      expect(agenda).toHaveLength(2);
      expect(agenda[0].stage.id).toBe('s1');
      expect(agenda[0].status).toBe('past');
      expect(agenda[1].stage.id).toBe('s2');
      expect(agenda[1].status).toBe('upcoming');
    });
  });
});
