import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ScoreReport } from '../core/scoring';
import type { SessionSummary, SkeletonTrack } from '../pipeline/session';
import { Inspector } from './Inspector';
import type { InspectorTab } from './Inspector';
import type { Review } from './ReviewList';
import { ReviewPlayer } from './ReviewPlayer';
import type { PlayerApi } from './ReviewPlayer';
import type { Mode } from './overlay-renderer';
import { Workspace } from '../../../workbench/Workspace';

interface Props {
  url: string;
  report: ScoreReport;
  track: SkeletonTrack;
  summary?: SessionSummary | null;
  tab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  initialMode?: Mode;
  footer?: ReactNode;
  review?: Review;
}

/** After scoring: the replay on the left, everything about the score on the right. Nothing lives below the fold. */
export function ReviewPanel({ url, report, track, summary, tab, onTabChange, initialMode, footer, review }: Props) {
  const player = useRef<PlayerApi>(null);
  const [time, setTime] = useState(0);
  const seek = (t: number) => {
    player.current?.seek(t);
    // Stacked layout: bring the video back if it has been scrolled away (no-op side by side).
    document.getElementById('poomsae-workspace')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <Workspace id="poomsae-workspace"
      flush
      stickyArena
      arena={<ReviewPlayer ref={player} url={url} report={report} track={track} summary={summary} onTime={setTime} initialMode={initialMode} />}
      panel={<Inspector report={report} summary={summary} tab={tab} onTabChange={onTabChange} replay={{ track, time, seek }} footer={footer} review={review} />}
    />
  );
}
