import type { WorkspaceKind, WorkspaceRole } from './workspaces';

export const LINK_HUB_CATEGORIES = [
  'drive',
  'repo',
  'design',
  'doc',
  'submission',
  'communication',
  'other',
] as const;

export type LinkHubCategory = (typeof LINK_HUB_CATEGORIES)[number];

export const LINK_HUB_CATEGORY_LABELS: Record<LinkHubCategory, string> = {
  drive: 'Drive & Berkas',
  repo: 'Repository',
  design: 'Desain',
  doc: 'Dokumen',
  submission: 'Submisi',
  communication: 'Komunikasi',
  other: 'Lainnya',
};

export interface LinkHubItem {
  id: string;
  hub_id: string;
  label: string;
  url: string;
  category: LinkHubCategory;
  sort_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LinkHubCompetition {
  id: string;
  name: string;
  slug: string;
  organizer: string | null;
  website_url: string | null;
  guidebook_url: string | null;
  instagram_url: string | null;
}

export interface LinkHub {
  id: string;
  workspace_id: string;
  competition_id: string;
  created_at: string;
}

export interface LinkHubDetail extends LinkHub {
  competition: LinkHubCompetition;
  items: LinkHubItem[];
}

/** A hub as listed on a team page. */
export interface LinkHubSummary extends LinkHub {
  competition: Pick<LinkHubCompetition, 'id' | 'name' | 'slug'>;
  item_count: number;
}

/** A workspace's relation to one competition, for the competition detail page. */
export interface CompetitionHubEntry {
  workspace_id: string;
  workspace_name: string;
  workspace_kind: WorkspaceKind;
  role: WorkspaceRole;
  hub_id: string | null;
  item_count: number;
}
