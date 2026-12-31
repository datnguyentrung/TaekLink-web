import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, LocateFixed, ZoomIn, ZoomOut } from 'lucide-react';
import { formatTechnique } from '../../inference/timeline-reconciler';
import type { ModelRunState } from '../../inference/types';
import styles from '../../styles/photoLab.module.scss';

interface ModelPredictionTimelineProps {
  model: ModelRunState;
  currentFrameIndex: number;
  maxFrameIndex: number;
  onSeekFrame: (frameIndex: number) => void;
}

type TrackHead = 'stance' | 'arm' | 'kick';

const TRACKS: readonly TrackHead[] = ['stance', 'arm', 'kick'];

const TRACK_COLORS: Record<TrackHead, string> = {
  stance: '#059669',
  arm: '#0284c7',
  kick: '#d97706',
};

const TRACK_LINE_COLORS: Record<TrackHead, string> = {
  stance: '#34d399',
  arm: '#38bdf8',
  kick: '#fbbf24',
};

const TRACK_LABELS: Record<TrackHead, string> = {
  stance: 'Tấn (STANCE)',
  arm: 'Tay (ARM)',
  kick: 'Chân (KICK)',
};

export function ModelPredictionTimeline({
  model,
  currentFrameIndex,
  maxFrameIndex,
  onSeekFrame,
}: ModelPredictionTimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [followPlayhead, setFollowPlayhead] = useState(true);
  const [lineVisible, setLineVisible] = useState<Record<TrackHead, boolean>>({
    stance: true,
    arm: true,
    kick: true,
  });

  const toggleLine = (head: TrackHead) => {
    setLineVisible((prev) => ({ ...prev, [head]: !prev[head] }));
  };

  const totalFrames = Math.max(1, maxFrameIndex + 1);

  const confSvg = useMemo(() => {
    if (model.predictions.length < 2) return null;
    const W = 1000;
    const H = 88;
    const pts = (head: 'stance' | 'arm' | 'kick') =>
      model.predictions
        .map((p) => {
          const x = (p.frame_index / Math.max(1, maxFrameIndex)) * W;
          const y = H - (p.heads[head]?.confidence ?? 0) * (H - 10) - 5;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    return { W, H, stance: pts('stance'), arm: pts('arm'), kick: pts('kick') };
  }, [maxFrameIndex, model.predictions]);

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

  return (
    <div className={styles.inferTimelineWrap}>
      <div className={styles.inferTimelineToolbar}>
        <div className={styles.inferLegendCompact}>
          <button
            type="button"
            className={`${styles.inferLegendBtn} ${styles.legendLower} ${
              !lineVisible.stance ? styles.legendHidden : ''
            }`}
            onClick={() => toggleLine('stance')}
            aria-pressed={lineVisible.stance}
            title={`${lineVisible.stance ? 'Ẩn' : 'Hiện'} đường Tấn (STANCE)`}
          >
            ● Stance
          </button>
          <button
            type="button"
            className={`${styles.inferLegendBtn} ${styles.legendUpper} ${
              !lineVisible.arm ? styles.legendHidden : ''
            }`}
            onClick={() => toggleLine('arm')}
            aria-pressed={lineVisible.arm}
            title={`${lineVisible.arm ? 'Ẩn' : 'Hiện'} đường Tay (ARM)`}
          >
            ● Arm
          </button>
          <button
            type="button"
            className={`${styles.inferLegendBtn} ${styles.legendRoot} ${
              !lineVisible.kick ? styles.legendHidden : ''
            }`}
            onClick={() => toggleLine('kick')}
            aria-pressed={lineVisible.kick}
            title={`${lineVisible.kick ? 'Ẩn' : 'Hiện'} đường Chân (KICK)`}
          >
            ● Kick
          </button>
        </div>

        <div className={styles.inferZoomBar}>
          <button
            type="button"
            className={styles.inferMiniIconBtn}
            onClick={() => setZoom((z) => Math.max(1, z - 0.5))}
            disabled={zoom <= 1}
            aria-label="Thu nhỏ timeline"
            title="Thu nhỏ"
          >
            <ZoomOut size={13} aria-hidden="true" />
          </button>
          <span className={styles.inferZoomVal}>{zoom.toFixed(1)}x</span>
          <button
            type="button"
            className={styles.inferMiniIconBtn}
            onClick={() => setZoom((z) => Math.min(8, z + 0.5))}
            disabled={zoom >= 8}
            aria-label="Phóng to timeline"
            title="Phóng to"
          >
            <ZoomIn size={13} aria-hidden="true" />
          </button>

          <div className={styles.inferZoomPresets} role="group" aria-label="Mức phóng to">
            {[1, 2, 4].map((preset) => (
              <button
                key={preset}
                type="button"
                className={`${styles.inferZoomPresetBtn} ${
                  zoom === preset ? styles.inferZoomPresetBtnActive : ''
                }`}
                onClick={() => setZoom(preset)}
              >
                {preset}x
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`${styles.inferMiniIconBtn} ${
              followPlayhead ? styles.inferMiniIconBtnActive : ''
            }`}
            onClick={() => setFollowPlayhead((v) => !v)}
            aria-pressed={followPlayhead}
            aria-label="Bám playhead"
            title={followPlayhead ? 'Đang bám playhead' : 'Tắt bám playhead'}
          >
            <LocateFixed size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className={`${styles.inferTimelineBody} ${
          zoom > 1 ? styles.inferTimelineBodyScrollable : ''
        }`}
      >
        <div
          className={styles.inferTimelineInner}
          style={{ width: `${zoom * 100}%` }}
        >
          <div className={styles.inferConfChartRow}>
            <span className={styles.inferTrackTag}>CONF</span>
            <div
              className={styles.inferConfChartStage}
              onClick={(e) => handleScrub(e.clientX, e.currentTarget.getBoundingClientRect())}
            >
              <svg
                viewBox={`0 0 ${confSvg?.W ?? 1000} ${confSvg?.H ?? 88}`}
                className={styles.inferConfSvg}
                preserveAspectRatio="none"
              >
                {confSvg ? (
                  <>
                    {lineVisible.arm ? (
                      <polyline points={confSvg.arm} fill="none" stroke="#38bdf8" strokeWidth="2" />
                    ) : null}
                    {lineVisible.stance ? (
                      <polyline points={confSvg.stance} fill="none" stroke="#34d399" strokeWidth="2" />
                    ) : null}
                    {lineVisible.kick ? (
                      <polyline
                        points={confSvg.kick}
                        fill="none"
                        stroke="#fbbf24"
                        strokeWidth="1.5"
                        strokeDasharray="4 2"
                      />
                    ) : null}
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

          <div className={styles.inferTrackStack}>
            {TRACKS.map((head) => {
              const events = model.events.filter((e) => e.group === head);
              const isVisible = lineVisible[head];
              return (
                <div key={head} className={styles.inferTrackRow}>
                  <span
                    className={`${styles.inferTrackTag} ${!isVisible ? styles.legendHidden : ''}`}
                    style={{ color: isVisible ? TRACK_COLORS[head] : undefined }}
                  >
                    <button
                      type="button"
                      className={styles.trackEyeBtn}
                      onClick={() => toggleLine(head)}
                      aria-pressed={isVisible}
                      aria-label={`${isVisible ? 'Ẩn' : 'Hiện'} đường ${TRACK_LABELS[head]} trên biểu đồ CONF`}
                      title={`${isVisible ? 'Ẩn' : 'Hiện'} đường ${TRACK_LABELS[head]}`}
                      data-testid={`toggle-conf-${head}`}
                      style={{ color: isVisible ? TRACK_LINE_COLORS[head] : undefined }}
                    >
                      {isVisible ? (
                        <Eye size={13} aria-hidden="true" />
                      ) : (
                        <EyeOff size={13} aria-hidden="true" />
                      )}
                    </button>
                    <span>{head.toUpperCase()}</span>
                  </span>
                  <div
                    className={styles.inferTrackLane}
                    onClick={(e) => handleScrub(e.clientX, e.currentTarget.getBoundingClientRect())}
                  >
                    {events.map((event) => {
                      const left = (event.start_frame / totalFrames) * 100;
                      const width = ((event.end_frame - event.start_frame + 1) / totalFrames) * 100;
                      const technique = formatTechnique(event.label, event.side);
                      return (
                        <button
                          key={event.start_frame}
                          type="button"
                          tabIndex={-1}
                          className={`${styles.trackChip} ${styles.chipVerified}`}
                          style={{
                            left: `${left}%`,
                            width: `${width}%`,
                            boxSizing: 'border-box',
                            borderRight: '1px solid rgba(255, 255, 255, 0.25)',
                            overflow: 'hidden',
                            background: TRACK_COLORS[head],
                          }}
                          title={`${technique} (${Math.round(event.confidence * 100)}%) · f${event.start_frame}–f${event.end_frame}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSeekFrame(Math.round((event.start_frame + event.end_frame) / 2));
                          }}
                        >
                          <span className={styles.inferChipText}>{technique}</span>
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
      </div>
    </div>
  );
}
