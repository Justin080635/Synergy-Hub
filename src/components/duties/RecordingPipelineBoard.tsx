import React, { useMemo, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { EmptyState } from '../ui';
import { useAuth } from '../../context/AuthContext';
import {
  canViewPipeline,
  computePipelineStageMetadata,
} from '../../domain/dutyPipeline';
import { RecordingPipelineCard } from './RecordingPipelineCard';

interface RecordingPipelineBoardProps {
  compact?: boolean;
  onOpenFullBoard?: () => void;
}

type PipelineFilter = 'all' | 'active' | 'needs_review' | 'overdue' | 'published';

export const RecordingPipelineBoard: React.FC<RecordingPipelineBoardProps> = ({
  compact = false,
  onOpenFullBoard,
}) => {
  const { profile, recordingPipelines } = useAuth();
  const [filter, setFilter] = useState<PipelineFilter>('all');

  const visiblePipelines = useMemo(
    () =>
      recordingPipelines
        .filter((p) => canViewPipeline(profile, p))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [recordingPipelines, profile],
  );

  const filtered = useMemo(() => {
    return visiblePipelines.filter((p) => {
      if (filter === 'active') return p.stage !== 'published';
      if (filter === 'needs_review') return p.stage === 'sent_for_reassessment';
      if (filter === 'overdue') return computePipelineStageMetadata(p).isOverdue;
      if (filter === 'published') return p.stage === 'published';
      return true;
    });
  }, [visiblePipelines, filter]);

  const displayed = compact ? filtered.slice(0, 2) : filtered;

  const counts = useMemo(() => {
    let active = 0;
    let needsReview = 0;
    let overdue = 0;
    let published = 0;
    for (const p of visiblePipelines) {
      if (p.stage === 'published') published += 1;
      else active += 1;
      if (p.stage === 'sent_for_reassessment') needsReview += 1;
      if (computePipelineStageMetadata(p).isOverdue) overdue += 1;
    }
    return { total: visiblePipelines.length, active, needsReview, overdue, published };
  }, [visiblePipelines]);

  return (
    <div className="space-y-4" data-testid="recording-pipeline-board">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0A0A0A] flex items-center gap-2">
            <Disc3 className="w-5 h-5 text-[#0A0A0A]" />
            Recording Pipeline
          </h2>
          <p className="text-xs text-[#5C5C5C] mt-0.5">
            {counts.active} active · {counts.needsReview} in reassessment · {counts.overdue}{' '}
            overdue · {counts.published} published
          </p>
        </div>

        {!compact && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'all', label: `All (${counts.total})` },
                { id: 'active', label: `Active (${counts.active})` },
                { id: 'needs_review', label: `In Review (${counts.needsReview})` },
                { id: 'overdue', label: `Overdue (${counts.overdue})` },
                { id: 'published', label: `Published (${counts.published})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-[#0A0A0A] text-white'
                    : 'bg-[#F3F3EE] text-[#5C5C5C] hover:text-[#0A0A0A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {displayed.length === 0 ? (
        <EmptyState
          illustration="checklist"
          title="No recording pipelines match this view"
          description="Pipelines open automatically when Timestamps or Audio Editor duties are scheduled for a service."
        />
      ) : (
        <div className="space-y-4">
          {displayed.map((pipe) => (
            <RecordingPipelineCard
              key={pipe.id}
              pipeline={pipe}
              compact={compact}
              onOpenFullBoard={onOpenFullBoard}
            />
          ))}
        </div>
      )}
    </div>
  );
};
