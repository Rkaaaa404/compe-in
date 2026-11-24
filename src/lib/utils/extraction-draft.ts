import type { CompetitionDraft, StageDraft } from '@/lib/validators/competition';
import { toDateTimeInput } from '@/lib/utils/dates';

/**
 * Maps AI extraction output (from /api/extract or a chat import card) to a
 * CompetitionForm draft with WIB datetime-local inputs. Fields are read
 * defensively since the payload crosses a network/storage boundary.
 */
export function extractionToDraft(
  extracted: Record<string, unknown>,
  targetUrl?: string
): CompetitionDraft {
  const rawStages = Array.isArray(extracted.stages) ? extracted.stages : [];
  const formattedStages: StageDraft[] = rawStages.map(
    (s: Record<string, unknown>, idx: number) => {
      const isFree = typeof s.is_free === 'boolean' ? s.is_free : null;
      const priceIdr =
        typeof s.price_idr === 'number'
          ? s.price_idr
          : isFree === true
            ? 0
            : null;

      return {
        name: typeof s.name === 'string' ? s.name : `Tahap ${idx + 1}`,
        type: (typeof s.type === 'string' ? s.type : 'registration') as StageDraft['type'],
        is_attendance_required: Boolean(s.is_attendance_required),
        start_date: typeof s.start_date === 'string' ? toDateTimeInput(s.start_date) : '',
        end_date: typeof s.end_date === 'string' ? toDateTimeInput(s.end_date) : '',
        is_free: isFree,
        price_idr: priceIdr,
        price_note: typeof s.price_note === 'string' ? s.price_note : '',
        sort_order: idx,
      };
    }
  );

  const formattedData: CompetitionDraft = {
    competition: {
      name: typeof extracted.name === 'string' ? extracted.name : '',
      description: typeof extracted.description === 'string' ? extracted.description : '',
      category: (typeof extracted.category === 'string' ? extracted.category : 'other') as CompetitionDraft['competition']['category'],
      level: typeof extracted.level === 'string' && (extracted.level === 'national' || extracted.level === 'international') ? extracted.level : null,
      organizer: typeof extracted.organizer === 'string' ? extracted.organizer : '',
      website_url: typeof extracted.website_url === 'string' ? extracted.website_url : (targetUrl?.startsWith('http') ? targetUrl : ''),
      guidebook_url: typeof extracted.guidebook_url === 'string' ? extracted.guidebook_url : '',
      source_url: typeof extracted.source_url === 'string' ? extracted.source_url : (targetUrl || ''),
      instagram_url: typeof extracted.instagram_url === 'string' ? extracted.instagram_url : '',
      linkedin_url: '',
      contact_url: typeof extracted.contact_url === 'string' ? extracted.contact_url : '',
      image_path: '',
      prize_pool_idr: typeof extracted.prize_pool_idr === 'number' ? extracted.prize_pool_idr : null,
      prize_details: typeof extracted.prize_details === 'string' ? extracted.prize_details : '',
      team_size_min: typeof extracted.team_size_min === 'number' ? extracted.team_size_min : null,
      team_size_max: typeof extracted.team_size_max === 'number' ? extracted.team_size_max : null,
      visibility: 'public',
      audience_workspace_ids: [],
    },
    stages: formattedStages,
  };

  return formattedData;
}
