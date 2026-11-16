'use client';

import { useState } from 'react';
import { BookmarkPlus, Check } from 'lucide-react';
import type { CompetitionWithStages, FollowStatus } from '@/types';
import {
  JoinCompetitionModal,
  type JoinedSyncData,
} from './JoinCompetitionModal';

interface JoinButtonProps {
  competition: CompetitionWithStages;
  isJoined?: boolean;
  registeredStageId?: string | null;
  feePaidIdr?: number | null;
  notes?: string | null;
  progressStatus?: FollowStatus;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function JoinButton({
  competition,
  isJoined: initialIsJoined = false,
  registeredStageId: initialStageId = null,
  feePaidIdr: initialFee = null,
  notes: initialNotes = null,
  progressStatus: initialProgressStatus,
  className = '',
  size = 'md',
}: JoinButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [localSync, setLocalSync] = useState<JoinedSyncData | null>(null);

  const isJoined = localSync ? localSync.isJoined : initialIsJoined;
  const registeredStageId = localSync
    ? localSync.registeredStageId
    : initialStageId;
  const feePaidIdr = localSync ? localSync.feePaidIdr : initialFee;
  const notes = localSync ? localSync.notes : initialNotes;
  const progressStatus = localSync ? localSync.progressStatus : initialProgressStatus;

  const sizeClasses = {
    sm: 'px-2.5 py-1 text-xs',
    md: 'px-3.5 py-2 text-xs',
    lg: 'px-5 py-2.5 text-sm',
  };

  const handleSuccess = (syncData?: JoinedSyncData) => {
    if (syncData) {
      setLocalSync(syncData);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`flex items-center gap-1.5 rounded-xl font-semibold transition-all ${sizeClasses[size]} ${
          isJoined
            ? 'bg-accent/15 text-accent border border-accent/30 hover:bg-accent/25'
            : 'bg-accent text-accent-foreground hover:bg-accent-hover shadow-xs'
        } ${className}`}
      >
        {isJoined ? (
          <>
            <Check size={14} className="text-accent" />
            <span>Diikuti</span>
          </>
        ) : (
          <>
            <BookmarkPlus size={14} />
            <span>Ikuti</span>
          </>
        )}
      </button>

      <JoinCompetitionModal
        competition={competition}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        isAlreadyJoined={isJoined}
        currentRegisteredStageId={registeredStageId}
        currentFeePaid={feePaidIdr}
        currentNotes={notes}
        currentProgressStatus={progressStatus}
        onSuccess={handleSuccess}
      />
    </>
  );
}
