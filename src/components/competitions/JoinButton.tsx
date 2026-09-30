'use client';

import { useState } from 'react';
import { BookmarkPlus, Check, Sparkles } from 'lucide-react';
import type { CompetitionWithStages } from '@/types';
import { JoinCompetitionModal } from './JoinCompetitionModal';

interface JoinButtonProps {
  competition: CompetitionWithStages;
  isJoined?: boolean;
  registeredStageId?: string | null;
  feePaidIdr?: number | null;
  notes?: string | null;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function JoinButton({
  competition,
  isJoined = false,
  registeredStageId = null,
  feePaidIdr = null,
  notes = null,
  className = '',
  size = 'md',
}: JoinButtonProps) {
  const [isOpen, setIsOpen] = useState(false);

  const sizeClasses = {
    sm: 'px-2.5 py-1 text-xs',
    md: 'px-3.5 py-2 text-xs',
    lg: 'px-5 py-2.5 text-sm',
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
      />
    </>
  );
}
