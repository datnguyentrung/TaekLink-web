import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Eye, EyeOff, ZoomIn, ZoomOut } from 'lucide-react';
import { computeMotionEnergy, extractTechniqueSpans } from '../core/motion-timeline';
import type { MotionSequence, TechniqueAgent } from '../types';
import styles from '../styles/motionReplay.module.scss';

interface MotionTimelinePanelProps {
  sequence: MotionSequence;
  frameIdx: number;
  onSeekFrame: (index: number) => void;
}

const AGENT_META: Record<
  TechniqueAgent,
  { short: string; energyName: string; color: string; chipClass: string }
> = {
  STANCE: {
    short: 'Tấn',
    energyName: 'Lower body',
    color: '#059669',
    chipClass: styles.chipStance,
  },
  ARM: {
    short: 'Tay',
    energyName: 'Upper body',
    color: '#0284c7',
    chipClass: styles.chipArm,
  },
  KICK: {
    short: 'Chân',
    energyName: 'Body / Root',
    color: '#d97706',
    chipClass: styles.chipKick,
  },
};

export function MotionTimelinePanel({
  sequence,
  frameIdx,
  onSeekFrame,
}: MotionTimelinePanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const scrubbingRef = useRef(false);

  const [timelineZoom, setTimelineZoom] = useState(1);
  const [followPlayhead, setFollowPlayhead] = useState(true);
  const [energyVisible, setEnergyVisible] = useState<Record<TechniqueAgent, boolean>>({
    STANCE: true,
    ARM: true,
    KICK: true,
  });

  const maxFrameIndex = Math.max(1, sequence.frameCount - 1);

  const energy = useMemo(() => computeMotionEnergy(sequence, 800), [sequence]);
  const spans = useMemo(() => extractTechniqueSpans(sequence.frames), [sequence.frames]);

  const svgData = useMemo(() => {
    if (energy.points.length < 2) return null;
    const W = 1000;
    const H = 64;
    const maxV = Math.max(0.001, energy.maxValue);
    const build = (pick: (p: (typeof energy.points)[number]) => number) =>
      energy.points
        .map((p) => {
          const x = (p.frameIdx / maxFrameIndex) * W;
          const y = H - (pick(p) / maxV) * (H - 8) - 4;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    return {
      W,
      H,
      upper: build((p) => p.upper),
      lower: build((p) => p.lower),
      root: build((p) => p.root),
    };
  }, [energy, maxFrameIndex]);

  const centerPlayhead = useCallback(
    (targetIdx: number) => {
      const el = scrollRef.current;
      if (!el || timelineZoom <= 1) return;
      const targetX = (targetIdx / maxFrameIndex) * el.scrollWidth;
      el.scrollLeft = Math.max(0, targetX - el.clientWidth * 0.5);
    },
    [maxFrameIndex, timelineZoom],
  );

  useEffect(() => {
    if (!followPlayhead || timelineZoom <= 1 || scrubbingRef.current) return;
    const el = scrollRef.current;
    if (!el) return;
    const targetX = (frameIdx / maxFrameIndex) * el.scrollWidth;
    if (targetX < el.scrollLeft + 40 || targetX > el.scrollLeft + el.clientWidth - 40) {
      el.scrollLeft = Math.max(0, targetX - el.clientWidth * 0.35);
    }
  }, [followPlayhead, frameIdx, maxFrameIndex, timelineZoom]);

  const clientXToFrame = useCallback(
    (clientX: number): number => {
      const lane = trackRef.current;
      if (!lane) return frameIdx;
      const rect = lane.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return Math.round(ratio * maxFrameIndex);
    },
    [frameIdx, maxFrameIndex],
  );

  const handleTrackPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    scrubbingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    onSeekFrame(clientXToFrame(e.clientX));
  };

  const handleTrackPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    onSeekFrame(clientXToFrame(e.clientX));
  };

  const handleTrackPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const toggleEnergyLine = (agent: TechniqueAgent) => {
    setEnergyVisible((prev) => ({ ...prev, [agent]: !prev[agent] }));
  };

  const pct = (idx: number) => `${(idx / maxFrameIndex) * 100}%`;

  return (
    <section className={styles.timelinePanel} aria-label="Biểu đồ năng lượng và 3 thanh kỹ thuật Tấn, Tay, Chân">
      {/* Compact single-row header: title + legend + zoom */}
      <div className={styles.timelineTopRow}>
        <div className={styles.timelineTitleGroup}>
          <span className={styles.timelineTitle}>Motion Energy &amp; Tấn / Tay / Chân</span>
          <span className={`${styles.legendItem} ${!energyVisible.ARM ? styles.legendOff : ''}`} style={{ color: '#0284c7' }}>
            ● ARM
          </span>
          <span className={`${styles.legendItem} ${!energyVisible.STANCE ? styles.legendOff : ''}`} style={{ color: '#059669' }}>
            ● STANCE
          </span>
          <span className={`${styles.legendItem} ${!energyVisible.KICK ? styles.legendOff : ''}`} style={{ color: '#d97706' }}>
            ● KICK
          </span>
        </div>

        <div className={styles.timelineZoomRow}>
          <button
            type="button"
            className={styles.zoomIconBtn}
            onClick={() => setTimelineZoom((z) => Math.max(1, z - 0.5))}
            disabled={timelineZoom <= 1}
            aria-label="Thu nhỏ biểu đồ"
          >
            <ZoomOut size={13} />
          </button>
          <button
            type="button"
            className={styles.zoomReadoutBtn}
            onClick={() => setTimelineZoom(1)}
            title="Đặt lại zoom 1.0x"
          >
            {timelineZoom.toFixed(1)}x
          </button>
          <button
            type="button"
            className={styles.zoomIconBtn}
            onClick={() => setTimelineZoom((z) => Math.min(8, z + 0.5))}
            disabled={timelineZoom >= 8}
            aria-label="Phóng to biểu đồ"
          >
            <ZoomIn size={13} />
          </button>
          {[1, 2, 4].map((preset) => (
            <button
              key={preset}
              type="button"
              className={`${styles.zoomPresetBtn} ${timelineZoom === preset ? styles.zoomPresetBtnActive : ''}`}
              onClick={() => setTimelineZoom(preset)}
            >
              {preset}x
            </button>
          ))}
          <label className={styles.followLabel}>
            <input
              type="checkbox"
              checked={followPlayhead}
              onChange={(e) => setFollowPlayhead(e.target.checked)}
            />
            <span>Bám</span>
          </label>
          <button
            type="button"
            className={styles.zoomPresetBtn}
            onClick={() => centerPlayhead(frameIdx)}
            disabled={timelineZoom <= 1}
          >
            Giữa
          </button>
        </div>
      </div>

      {/* Light-theme horizontally scrollable zoomed timeline tracks */}
      <div ref={scrollRef} className={styles.timelineScrollBox} data-testid="motion-timeline-scroll">
        <div
          className={styles.timelineScrollInner}
          style={{ width: `${timelineZoom * 100}%` }}
        >
          {/* Energy Chart Row */}
          {svgData ? (
            <div className={styles.laneRow}>
              <div className={styles.laneHeader}>
                <span className={styles.laneLabel}>ENERGY</span>
              </div>
              <div
                ref={trackRef}
                className={styles.energyTrack}
                onPointerDown={handleTrackPointerDown}
                onPointerMove={handleTrackPointerMove}
                onPointerUp={handleTrackPointerUp}
                onPointerCancel={handleTrackPointerUp}
                data-testid="energy-chart-track"
              >
                <svg
                  viewBox={`0 0 ${svgData.W} ${svgData.H}`}
                  className={styles.energySvg}
                  preserveAspectRatio="none"
                >
                  {energyVisible.ARM ? (
                    <polyline points={svgData.upper} fill="none" stroke="#0284c7" strokeWidth="1.8" />
                  ) : null}
                  {energyVisible.STANCE ? (
                    <polyline points={svgData.lower} fill="none" stroke="#059669" strokeWidth="1.8" />
                  ) : null}
                  {energyVisible.KICK ? (
                    <polyline
                      points={svgData.root}
                      fill="none"
                      stroke="#d97706"
                      strokeWidth="1.5"
                      strokeDasharray="4 2"
                    />
                  ) : null}
                  <line
                    x1={(frameIdx / maxFrameIndex) * svgData.W}
                    y1={0}
                    x2={(frameIdx / maxFrameIndex) * svgData.W}
                    y2={svgData.H}
                    stroke="#d71113"
                    strokeWidth="2"
                  />
                </svg>
              </div>
            </div>
          ) : null}

          {/* 3 Independent Technique Lanes: STANCE / ARM / KICK */}
          {(['STANCE', 'ARM', 'KICK'] as const).map((agent) => {
            const meta = AGENT_META[agent];
            const items = spans[agent];
            const isVisible = energyVisible[agent];
            return (
              <div key={agent} className={styles.laneRow}>
                <div className={styles.laneHeader}>
                  <button
                    type="button"
                    className={styles.laneEyeBtn}
                    onClick={() => toggleEnergyLine(agent)}
                    aria-pressed={isVisible}
                    aria-label={`${isVisible ? 'Ẩn' : 'Hiện'} đường ${meta.energyName} (${agent})`}
                    title={`${isVisible ? 'Ẩn' : 'Hiện'} đường ${meta.energyName}`}
                    data-testid={`toggle-energy-${agent.toLowerCase()}`}
                    style={{ color: isVisible ? meta.color : undefined }}
                  >
                    {isVisible ? <Eye size={12} /> : <EyeOff size={12} />}
                  </button>
                  <span className={styles.laneLabel}>
                    {meta.short}
                    <small>{agent}</small>
                  </span>
                </div>

                <div
                  className={styles.techniqueTrack}
                  onPointerDown={handleTrackPointerDown}
                  onPointerMove={handleTrackPointerMove}
                  onPointerUp={handleTrackPointerUp}
                  onPointerCancel={handleTrackPointerUp}
                  data-testid={`lane-${agent.toLowerCase()}`}
                >
                  {items.map((span) => {
                    const leftPct = (span.startFrame / maxFrameIndex) * 100;
                    const widthPct = Math.max(
                      0.4,
                      ((span.endFrame - span.startFrame + 1) / Math.max(1, sequence.frameCount)) * 100,
                    );
                    const isCurrent = frameIdx >= span.startFrame && frameIdx <= span.endFrame;
                    return (
                      <button
                        key={span.id}
                        type="button"
                        className={`${styles.spanChip} ${meta.chipClass} ${isCurrent ? styles.spanChipCurrent : ''}`}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        onClick={() => onSeekFrame(span.startFrame)}
                        title={`${span.label}${span.side ? ` (${span.side})` : ''} · Frame ${span.startFrame + 1}–${span.endFrame + 1}`}
                      >
                        <span className={styles.spanChipText}>
                          {span.label}
                          {span.side && span.side !== 'NONE' ? ` · ${span.side[0]}` : ''}
                        </span>
                      </button>
                    );
                  })}

                  <span
                    className={styles.playheadCursor}
                    style={{ left: pct(frameIdx) }}
                    aria-hidden="true"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
