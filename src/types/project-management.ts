import type { Stage } from './index';

export type WorkspaceKind = 'personal' | 'team';
export type WorkspaceRole = 'owner' | 'editor' | 'viewer';
export type WorkItemKind = 'project' | 'task';
export type WorkStatus = 'todo' | 'in_progress' | 'done';

export interface ProjectFilters {
  workspace_id?: string;
  project_id?: string;
  assignee?: string; // UUID, 'me', or 'unassigned'
  status?: WorkStatus;
}

export interface Workspace {
  id: string;
  name: string;
  kind: WorkspaceKind;
  owner_id: string;
  role: WorkspaceRole;
  revision: number;
  created_at: string;
}

export interface WorkspaceMember {
  workspace_id: string;
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  role: WorkspaceRole;
}

export interface WorkItem {
  id: string;
  workspace_id: string;
  kind: WorkItemKind;
  project_id: string | null;
  parent_id: string | null;
  competition_id: string | null;
  title: string;
  description: string | null;
  assignee_id: string | null;
  start_date: string | null; // YYYY-MM-DD
  end_date: string | null; // YYYY-MM-DD
  target_deadline: string | null; // YYYY-MM-DD
  status: WorkStatus;
  progress: number; // 0-100
  leaf_count: number;
  unscheduled_leaf_count: number;
  deadline_exceeded: boolean;
  waiting_on_predecessor: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorkDependency {
  workspace_id: string;
  predecessor_id: string;
  successor_id: string;
  created_at: string;
}

export interface ProjectOverview {
  workspaces: Workspace[];
  members: WorkspaceMember[];
  items: WorkItem[];
  dependencies: WorkDependency[];
  official_stages: Stage[];
}

export interface ShiftedSchedule {
  item_id: string;
  old_start: string;
  old_end: string;
  new_start: string;
  new_end: string;
}

export interface RemovedDependency {
  predecessor_id: string;
  successor_id: string;
}

export interface ScheduleWarning {
  code: string;
  item_id: string;
}

export interface WorkspaceChangeResult {
  revision: number;
  items: WorkItem[];
  dependencies: WorkDependency[];
  changes: {
    shifted: ShiftedSchedule[];
    deleted_item_ids: string[];
    removed_dependencies: RemovedDependency[];
    converted_summary_ids: string[];
  };
  warnings: ScheduleWarning[];
}

export type WorkspaceCommand =
  | {
      type: 'create_project';
      item_id: string;
      competition_id: string;
    }
  | {
      type: 'create_task';
      item_id: string;
      parent_id: string;
      title: string;
      description?: string | null;
      assignee_id?: string | null;
      start_date?: string | null;
      end_date?: string | null;
      target_deadline?: string | null;
    }
  | {
      type: 'update_item';
      item_id: string;
      patch: {
        title?: string;
        description?: string | null;
        assignee_id?: string | null;
        start_date?: string | null;
        end_date?: string | null;
        target_deadline?: string | null;
        status?: WorkStatus;
        progress?: number;
      };
    }
  | {
      type: 'reparent_task';
      item_id: string;
      parent_id: string;
    }
  | {
      type: 'wrap_task';
      item_id: string;
      group_id: string;
      title: string;
    }
  | {
      type: 'delete_item';
      item_id: string;
    }
  | {
      type: 'add_dependency';
      predecessor_id: string;
      successor_id: string;
    }
  | {
      type: 'remove_dependency';
      predecessor_id: string;
      successor_id: string;
    };

export type WorkspaceManagementCommand =
  | { type: 'rename'; name: string }
  | { type: 'set_member_role'; user_id: string; role: 'editor' | 'viewer' }
  | { type: 'remove_member'; user_id: string }
  | { type: 'leave' }
  | { type: 'transfer_ownership'; user_id: string }
  | { type: 'delete' };

export interface WorkspaceInvitation {
  id: string;
  role: 'editor' | 'viewer';
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  accepted_at: string | null;
  accepted_by: string | null;
}

export interface CreatedInvitation {
  id: string;
  token: string;
  role: 'editor' | 'viewer';
  expires_at: string;
}

export interface InspectedInvitation {
  workspace_name: string;
  role: 'editor' | 'viewer';
}

export interface ProjectMoveResult {
  project_id: string;
  task_count: number;
  cleared_assignee_count: number;
  target_workspace_name?: string;
  success?: boolean;
}
