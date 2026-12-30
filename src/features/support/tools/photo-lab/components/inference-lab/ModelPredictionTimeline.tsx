import { useEffect, useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  buildTimelineChips,
  estimateSmoothingDelayFrames,
  findWarmupRange,
  getAlignedPredictionPosition,
} from '../../inference/timeline-reconciler';
import type {
  ModelRunState,
  PredictionViewMode,
  SmoothingConfig,
} from '../../inference/types';
import styles from '../../styles/photoLab.module.scss';

interface ModelPredictionTimelineProps {
  model: ModelRunState;
  currentFrameIndex: number;
  maxFrameIndex: number;
  viewMode: PredictionViewMode;
  compensateDelay: boolean;
  stride: 4 | 8;
  smoothingConfig: SmoothingConfig;
  onSeekFrame: (frameIndex: number) => void;
}

const TRACKS: readonly ('stance' | 'arm' | 'kick')[] = ['stance', 'arm', 'kick'];

export function ModelPredictionTimeline({
  model,
  currentFrameIndex,
  maxFrameIndex,
  viewMode,
  compensateDelay,
  stride,
  smoothingConfig,
  onSeekFrame,
}: ModelPredictionTimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [followPlayhead, setFollowPlayhead] = useState(true);

  const effectiveMode: 'raw' | 'smoothed' = viewMode === 'raw' ? 'raw' : 'smoothed';
  const totalFrames = Math.max(1, maxFrameIndex + 1);

  const alignForHead = (head: 'stance' | 'arm' | 'kick') => ({
    compensateDelay,
    smoothingExtraDelayFrames:
      effectiveMode === 'smoothed'
        ? estimateSmoothingDelayFrames(smoothingConfig, head, stride)
        : 0,
  });

  const warmup = useMemo(
    () =>
      findWarmupRange(model.predictions, {
        compensateDelay,
        smoothingExtraDelayFrames:
          effectiveMode === 'smoothed'
            ? estimateSmoothingDelayFrames(smoothingConfig, 'stance', stride)
            : 0,
      }),
    [compensateDelay, effectiveMode, model.predictions, smoothingConfig, stride],
  );

  const chipsByHead = useMemo(
    () => ({
      stance: buildTimelineChips(model.predictions, 'stance', effectiveMode, alignForHead('stance')),
      arm: buildTimelineChips(model.predictions, 'arm', effectiveMode, alignForHead('arm')),
      kick: buildTimelineChips(model.predictions, 'kick', effectiveMode, alignForHead('kick')),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [compensateDelay, effectiveMode, model.predictions, smoothingConfig, stride],
  );

  // Confidence curve SVG aligned to the exact same frame coordinate as the chips
  const confSvg = useMemo(() => {
    const okPreds = model.predictions.filter((p) => p.status === 'ok' && p.heads);
    if (okPreds.length < 2) return null;
    const W = 1000;
    const H = 88;
    const pts = (head: 'stance' | 'arm' | 'kick') => {
      const align = alignForHead(head);
      return okPreds
        .map((p) => {
          const pos = getAlignedPredictionPosition(p, align);
          const x = (pos.frameIndex / Math.max(1, maxFrameIndex)) * W;
          const pair = p.heads?.[head];
          const conf = pair
            ? effectiveMode === 'raw'
              ? pair.raw.confidence
              : pair.smoothed.confidence
            : 0;
          const y = H - conf * (H - 10) - 5;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    };
    return {
      W,
      H,
      stance: pts('stance'),
      arm: pts('arm'),
      kick: pts('kick'),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compensateDelay, effectiveMode, maxFrameIndex, model.predictions, smoothingConfig, stride]);

  // Only scroll when playhead actually exits the visible viewport (never jitter on single-frame steps)
  useEffect(() => {
    if (!followPlayhead || zoom <= 1) return;
    const el = scrollRef.current;
    if (!el) return;
    const ratio = currentFrameIndex / Math.max(1, maxFrameIndex);
    const playheadX = ratio * el.scrollWidth;
    if (playheadX < el.scrollLeft + 24 || playheadX > el.scrollLeft + el.clientWidth - 24) {
      el.scrollLeft = Math.max(0, playheadX - el.clientWidth * 0.5);
    }
  }, [currentFrameIndex, followPlayhead, maxFrameIndex, zoom]);

  const handleScrub = (clientX: number, rect: DOMRect) => {
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeekFrame(Math.round(ratio * maxFrameIndex));
  };

  const playheadPct = (currentFrameIndex / Math.max(1, maxFrameIndex)) * 100;
  const warmupWidthPct = warmup ? ((warmup.endFrame + 1) / totalFrames) * 100 : 0;

  return (
    <>
      <div className={styles.timelineHeader}>
        <span className={styles.sectionTitle}>
          Confidence &amp; 3 Timeline độc lập ({effectiveMode.toUpperCase()}
          {compensateDelay ? ' · Đã bù trễ' : ' · Causal gốc'})
        </span>
        <div className={styles.zoomControls}>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setZoom((z) => Math.max(1, z - 0.5))}
            disabled={zoom <= 1}
            aria-label="Thu nhỏ timeline"
          >
            <ZoomOut size={14} />
          </Button>
          <span className={styles.zoomLabel}>{zoom.toFixed(1)}x</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setZoom((z) => Math.min(8, z + 0.5))}
            disabled={zoom >= 8}
            aria-label="Phóng to timeline"
          >
            <ZoomIn size={14} />
          </Button>
          {[1, 2, 4].map((preset) => (
            <Button
              key={preset}
              variant={zoom === preset ? 'primary' : 'ghost'}
              size="sm"
              onClick={() => setZoom(preset)}
            >
              {preset}x
            </Button>
          ))}
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={followPlayhead}
              onChange={(e) => setFollowPlayhead(e.target.checked)}
            />
            <span>Bám playhead</span>
          </label>
        </div>
      </div>

      <div className={styles.energyLegend}>
        <span className={styles.legendUpper}>● ARM</span>
        <span className={styles.legendLower}>● STANCE</span>
        <span className={styles.legendRoot}>● KICK</span>
        <span className={styles.pillMuted}>
          Bấm biểu đồ để tua · Phím ←/→ tua từng frame (Shift+←/→ tua 5 frames)
        </span>
      </div>

      <div ref={scrollRef} className={styles.timelineScroll}>
        <div
          className={styles.timelineScrollInner}
          style={{ width: `${zoom * 100}%`, position: 'relative' }}
        >
          <div className={styles.trackRow}>
            <span className={styles.trackLabel}>CONF</span>
            <div
              style={{ width: '100%', cursor: 'ew-resize', position: 'relative' }}
              onClick={(e) => handleScrub(e.clientX, e.currentTarget.getBoundingClientRect())}
            >
              <svg
                viewBox={`0 0 ${confSvg?.W ?? 1000} ${confSvg?.H ?? 88}`}
                className={styles.energySvg}
                preserveAspectRatio="none"
              >
                {warmup ? (
                  <rect
                    x={0}
                    y={0}
                    width={((warmup.endFrame + 1) / totalFrames) * (confSvg?.W ?? 1000)}
                    height={confSvg?.H ?? 88}
                    fill="rgba(251, 191, 36, 0.16)"
                  />
                ) : null}
                {confSvg ? (
                  <>
                    <polyline points={confSvg.arm} fill="none" stroke="#38bdf8" strokeWidth="2" />
                    <polyline points={confSvg.stance} fill="none" stroke="#34d399" strokeWidth="2" />
                    <polyline
                      points={confSvg.kick}
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth="1.5"
                      strokeDasharray="4 2"
                    />
                  </>
                ) : null}
                <line
                  x1={(playheadPct / 100) * (confSvg?.W ?? 1000)}
                  y1={0}
                  x2={(playheadPct / 100) * (confSvg?.W ?? 1000)}
                  y2={confSvg?.H ?? 88}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
              </svg>
            </div>
          </div>

          {TRACKS.map((head) => {
            const chips = chipsByHead[head];
            return (
              <div key={head} className={styles.trackRow}>
                <span className={styles.trackLabel}>{head.toUpperCase()}</span>
                <div
                  className={styles.trackLane}
                  onClick={(e) => handleScrub(e.clientX, e.currentTarget.getBoundingClientRect())}
                >
                  {warmupWidthPct > 0 ? (
                    <div
                      className={styles.inferWarmupZone}
                      style={{ width: `${warmupWidthPct}%` }}
                      title={`Warm-up frames 0–${warmup?.endFrame}`}
                    >
                      WARM-UP
                    </div>
                  ) : null}
                  {chips.map((chip) => {
                    const left = (chip.startFrame / totalFrames) * 100;
                    // Exact non-overlapping width proportional to covered frames
                    const width = ((chip.endFrame - chip.startFrame + 1) / totalFrames) * 100;
                    const chipClass = chip.isLowConfidence
                      ? styles.inferChipLowConf
                      : chip.isNone
                        ? styles.inferChipNone
                        : styles.chipVerified;
                    return (
                      <button
                        key={chip.key}
                        type="button"
                        tabIndex={-1}
                        className={`${styles.trackChip} ${chipClass}`}
                        style={{
                          left: `${left}%`,
                          width: `${width}%`,
                          boxSizing: 'border-box',
                          borderRight: '1px solid rgba(255, 255, 255, 0.25)',
                          overflow: 'hidden',
                        }}
                        title={`${chip.label} (${Math.round(chip.confidence * 100)}%) · f${chip.startFrame}–f${chip.endFrame}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSeekFrame(Math.round((chip.startFrame + chip.endFrame) / 2));
                        }}
                      >
                        <span className={styles.inferChipText}>
                          {chip.isLowConfidence ? 'LOW' : chip.label}
                        </span>
                      </button>
                    );
                  })}
                  <div
                    className={styles.inferPlayheadLine}
                    style={{ left: `${playheadPct}%` }}
                    aria-hidden="true"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
