import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Download, Loader2, Maximize2, Minimize2, Pause, Play, RotateCcw, ShieldCheck, Waves, X } from 'lucide-react';
import { exportVideoWithMode } from '../pipeline/export-video';
import type { ScoreReport } from '../core/scoring';
import { accuracyAt, deductionColor, KIND_LABEL, subjectLabel, visibleAt } from '../core/deductions';
import { flowCount } from '../core/handflow';
import type { FlowStatus } from '../core/handflow';
import type { SessionSummary, SkeletonTrack } from '../pipeline/session';
import type { ConfidenceTier, GapCause } from '../pipeline/integrity';
import { buildOverlayData, smoothTrack, toPicture } from './overlay-data';
import { createRenderer } from './overlay-renderer';
import type { Mode, OverlayDragId, OverlayOffset, OverlayOffsets, OverlayRenderer } from './overlay-renderer';
import { ScoreOverlay } from './ScoreOverlay';
import { ViewModes } from './ViewModes';
import { fitOverlay } from './draw';
import { usePageFullscreen } from '../../../workbench/usePageFullscreen';
import controls from '../../../workbench/styles/controls.module.scss';
import { formatClock, mmss } from './format';
import styles from './styles/review.module.scss';

export interface PlayerApi {
  seek: (t: number) => void;
}

const RATES = [0.25, 0.5, 1];
const FLOW_COLOR: Record<FlowStatus, string> = { smooth: '#22c55e', slow: '#f5a524', broken: '#fb923c', slowBroken: '#ef4444' };
const FLOW_LABEL: Record<FlowStatus, string> = { smooth: 'Mượt', slow: 'Chậm', broken: 'Đứt quãng', slowBroken: 'Chậm và đứt quãng' };
const FLOW_NAME = Object.entries(FLOW_LABEL) as [FlowStatus, string][];

const CONFIDENCE_LABEL: Record<ConfidenceTier, string> = {
  high: 'Độ tin cậy cao',
  medium: 'Độ tin cậy trung bình',
  low: 'Độ tin cậy thấp',
};

const GAP_CAUSE_LABEL: Record<GapCause, string> = {
  recorded_not_analyzed: 'Đã ghi nhưng chưa phân tích hết',
  inference_failed: 'Lỗi suy luận AI',
  invalid_landmarks: 'Khớp xương mờ / thiếu độ tin cậy',
  occlusion_or_person_lost: 'Khuất người hoặc ra khỏi khung hình',
  absent_in_source: 'Thiếu khung hình từ nguồn video',
};

interface Props {
  url: string;
  report: ScoreReport;
  track: SkeletonTrack;
  summary?: SessionSummary | null;
  /** Playback position, in quarter seconds, for highlighting the list beside the video. */
  onTime?: (t: number) => void;
  /** Initial overlay mode (e.g. carried over from live camera). */
  initialMode?: Mode;
}

/** Replays the analysed video with the recorded skeleton, deduction pop-ups, running accuracy and a finish summary. */
export const ReviewPlayer = forwardRef<PlayerApi, Props>(function ReviewPlayer({ url, report, track, summary, onTime, initialMode = 'subtle' }, ref) {
  const detail = report.detail;
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [offsets, setOffsets] = useState<OverlayOffsets>({});
  const [hoverDrag, setHoverDrag] = useState(false);
  const dragRef = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const overlayDragRef = useRef<{ id: OverlayDragId; startX: number; startY: number; startOffset: OverlayOffset; rectW: number; rectH: number } | null>(null);
  const suppressClickRef = useRef(false);
  const rendererRef = useRef<OverlayRenderer | null>(null);
  const { full, toggle: toggleFull } = usePageFullscreen();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [ratio, setRatio] = useState(16 / 9);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(report.durationSec);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [flowOn, setFlowOn] = useState(true);
  const [exporting, setExporting] = useState<number | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportAbort = useRef<AbortController | null>(null);
  const live = useRef<{ mode: Mode; flowOn: boolean; zoom: number; offsets: OverlayOffsets }>({ mode, flowOn, zoom: 1, offsets: {} });
  const data = useMemo(() => {
    if (!detail) return null;
    const pic = toPicture(track);
    // hand flow is measured on the recorded frames; only what is drawn is smoothed
    return { ...buildOverlayData(detail, pic, ratio), pic: smoothTrack(pic, ratio) };
  }, [detail, track, ratio]);

  // Jumping from a list or a timeline mark stops on that frame; the user presses play to watch it.
  const seek = useCallback((time: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.pause();
    v.currentTime = Math.max(0, time);
  }, []);
  useImperativeHandle(ref, () => ({ seek }), [seek]);

  useEffect(() => {
    live.current = { mode, flowOn, zoom, offsets };
  }, [mode, flowOn, zoom, offsets]);

  // Metadata: aspect, duration. MediaRecorder files report an infinite duration until the end has been seeked once.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const fallback = (detail?.t0 ?? 0) + report.durationSec;
    const onMeta = () => {
      if (video.videoHeight) setRatio(video.videoWidth / video.videoHeight);
      if (Number.isFinite(video.duration)) setDur(video.duration);
      else {
        setDur(fallback);
        const restore = () => {
          video.removeEventListener('seeked', restore);
          video.currentTime = 0;
          if (Number.isFinite(video.duration)) setDur(video.duration);
        };
        video.addEventListener('seeked', restore);
        video.currentTime = 1e7;
      }
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => setPlaying(false);
    video.addEventListener('loadedmetadata', onMeta);
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('ended', onEnded);
    if (video.readyState >= 1) onMeta();
    return () => {
      video.removeEventListener('loadedmetadata', onMeta);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('ended', onEnded);
    };
  }, [detail, report.durationSec]);

  // Draw the overlay for the frame on screen, every animation frame.
  useEffect(() => {
    if (!data) {
      rendererRef.current = null;
      return;
    }
    const render = createRenderer(data);
    rendererRef.current = render;
    let raf = 0;
    let last = -1;
    const loop = () => {
      const v = videoRef.current;
      const c = canvasRef.current;
      const b = boxRef.current;
      if (v && c && b) {
        const { ctx, W, H, place } = fitOverlay(c, b, live.current.zoom);
        if (ctx) {
          render(ctx, W, H, place, v.currentTime, performance.now() / 1000, live.current.mode, live.current.flowOn, undefined, live.current.offsets);
        }
        if (Math.abs(v.currentTime - last) > 0.03) {
          last = v.currentTime;
          setT(v.currentTime);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      if (rendererRef.current === render) rendererRef.current = null;
    };
  }, [data]);

  const quarter = Math.floor(t * 4) / 4;
  useEffect(() => onTime?.(quarter), [quarter, onTime]);

  const toggle = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      if (v.ended) v.currentTime = 0;
      void v.play().catch(() => undefined);
    } else v.pause();
  };

  const changeRate = (r: number) => {
    setRate(r);
    if (videoRef.current) videoRef.current.playbackRate = r;
  };

  useEffect(() => () => exportAbort.current?.abort(), []);

  const handleDownload = useCallback(async () => {
    if (exporting !== null) {
      exportAbort.current?.abort();
      exportAbort.current = null;
      setExporting(null);
      return;
    }
    const ctrl = new AbortController();
    exportAbort.current = ctrl;
    setExportError(null);
    setExporting(0);
    try {
      await exportVideoWithMode({
        url,
        mode,
        data,
        flowOn,
        durationSec: dur,
        offsets,
        onProgress: (ratio) => setExporting(ratio),
        signal: ctrl.signal,
      });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setExportError(err instanceof Error ? err.message : 'Không tải được video.');
      }
    } finally {
      if (exportAbort.current === ctrl) exportAbort.current = null;
      setExporting(null);
    }
  }, [exporting, url, mode, data, flowOn, dur, offsets]);

  const modeLabel = mode === 'off' ? 'gốc' : mode === 'subtle' ? 'Tinh gọn' : 'Chi tiết';
  const downloadLabel = exporting !== null ? `Hủy xuất (${Math.round(exporting * 100)}%)` : `Tải video (${modeLabel})`;

  const deductions = detail?.deductions ?? [];
  const flow = data?.flow ?? null;
  const fc = flowCount(flow);
  const length = dur || 1;
  const at = (time: number) => `${Math.min(100, (time / length) * 100)}%`;

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Mouse-wheel zoom (1x..5x) centered around the cursor inside the review frame.
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - (rect.left + rect.width / 2);
      const cy = e.clientY - (rect.top + rect.height / 2);
      setZoom((prev) => {
        const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
        const next = Math.max(1, Math.min(5, Number((prev * factor).toFixed(2))));
        if (next === 1) {
          setPan({ x: 0, y: 0 });
        } else if (next !== prev) {
          const ratio = next / prev;
          setPan((p) => {
            const maxX = (rect.width * (next - 1)) / 2;
            const maxY = (rect.height * (next - 1)) / 2;
            return {
              x: Math.max(-maxX, Math.min(maxX, cx - (cx - p.x) * ratio)),
              y: Math.max(-maxY, Math.min(maxY, cy - (cy - p.y) * ratio)),
            };
          });
        }
        return next;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const isInteractiveTarget = (target: EventTarget | null) =>
    target instanceof Element &&
    Boolean(target.closest('button, a, input, select, textarea, [role="button"], [role="tablist"], [role="radio"]'));

  const hitOverlayAt = (clientX: number, clientY: number) => {
    const c = canvasRef.current;
    const render = rendererRef.current;
    if (!c || !render || live.current.mode === 'off') return null;
    const rect = c.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const cx = ((clientX - rect.left) / rect.width) * c.clientWidth;
    const cy = ((clientY - rect.top) / rect.height) * c.clientHeight;
    const hit = render.hitTest(cx, cy);
    return hit ? { hit, rect } : null;
  };

  const hasOffsets = Object.values(offsets).some((o) => !!o && (Math.abs(o.dx) > 0.002 || Math.abs(o.dy) > 0.002));

  const handleFramePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isInteractiveTarget(e.target)) return;
    const found = hitOverlayAt(e.clientX, e.clientY);
    if (found) {
      const { hit, rect } = found;
      overlayDragRef.current = {
        id: hit.id,
        startX: e.clientX,
        startY: e.clientY,
        startOffset: live.current.offsets[hit.id] ?? { dx: 0, dy: 0 },
        rectW: rect.width,
        rectH: rect.height,
      };
      e.stopPropagation();
      suppressClickRef.current = true;
      (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
      return;
    }
    if (zoom <= 1) return;
    dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false };
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
  };

  const handleFramePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const od = overlayDragRef.current;
    if (od) {
      const dx = od.startOffset.dx + (e.clientX - od.startX) / od.rectW;
      const dy = od.startOffset.dy + (e.clientY - od.startY) / od.rectH;
      setOffsets((prev) => ({ ...prev, [od.id]: { dx, dy } }));
      return;
    }
    const d = dragRef.current;
    if (!d) {
      setHoverDrag(Boolean(hitOverlayAt(e.clientX, e.clientY)));
      return;
    }
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) > 4) d.moved = true;
    const el = frameRef.current;
    const maxX = el ? (el.clientWidth * (zoom - 1)) / 2 : 0;
    const maxY = el ? (el.clientHeight * (zoom - 1)) / 2 : 0;
    setPan({
      x: Math.max(-maxX, Math.min(maxX, d.px + dx)),
      y: Math.max(-maxY, Math.min(maxY, d.py + dy)),
    });
  };

  const handleFramePointerUp = () => {
    if (overlayDragRef.current) {
      overlayDragRef.current = null;
      return;
    }
    if (dragRef.current && !dragRef.current.moved) {
      toggle();
    }
    dragRef.current = null;
  };

  const handleFrameDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isInteractiveTarget(e.target)) return;
    const found = hitOverlayAt(e.clientX, e.clientY);
    if (found) {
      setOffsets((prev) => {
        const next = { ...prev };
        delete next[found.hit.id];
        return next;
      });
      return;
    }
    resetZoom();
  };

  return (
    <div className={styles.player} data-full={full || undefined}>
      <div
        ref={frameRef}
        className={styles.frame}
        style={{ ['--ratio' as string]: ratio, cursor: overlayDragRef.current ? 'grabbing' : hoverDrag || zoom > 1 ? 'grab' : undefined }}
        onPointerDown={handleFramePointerDown}
        onPointerMove={handleFramePointerMove}
        onPointerUp={handleFramePointerUp}
        onDoubleClick={handleFrameDoubleClick}
      >
        <div
          className={styles.zoomLayer}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          }}
        >
          <div ref={boxRef} className={styles.box}>
            <video
              title="Cuộn chuột để phóng to / thu nhỏ, kéo để di chuyển, nhấp đúp để đặt lại"
              ref={videoRef}
              src={url}
              muted
              playsInline
              preload="auto"
              className={styles.video}
              onClick={() => {
                if (suppressClickRef.current) {
                  suppressClickRef.current = false;
                  return;
                }
                if (zoom <= 1) toggle();
              }}
            />
          </div>
          <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
        </div>
        {zoom > 1 && (
          <button
            type="button"
            className={styles.zoomBadge}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              resetZoom();
            }}
            title="Đặt lại tỷ lệ phóng (hoặc nhấp đúp)"
          >
            {zoom.toFixed(1)}× · Đặt lại
          </button>
        )}
        <div className={styles.hud}>
          <ScoreOverlay flashes={visibleAt(deductions, t)} accuracy={accuracyAt(deductions, t)} />
        </div>

        <div className={styles.tools}>
          <ViewModes value={mode} onChange={setMode} />
          <button type="button" className={styles.toggle} aria-label="Luồng tay" title="Luồng tay" aria-pressed={flowOn} onClick={() => setFlowOn((x) => !x)}>
            <Waves size={16} aria-hidden="true" /> <span className={controls.label}>Luồng tay</span>
          </button>
          {hasOffsets && (
            <button
              type="button"
              className={styles.toggle}
              aria-label="Đặt lại vị trí nhãn"
              title="Đặt lại vị trí tất cả thẻ/nhãn đã kéo"
              onClick={() => setOffsets({})}
            >
              <RotateCcw size={15} aria-hidden="true" /> <span className={controls.label}>Đặt lại nhãn</span>
            </button>
          )}
          <button
            type="button"
            className={styles.toggle}
            aria-label={downloadLabel}
            title={downloadLabel}
            onClick={() => void handleDownload()}
          >
            {exporting !== null ? (
              <>
                <Loader2 size={16} aria-hidden="true" />
                <span className={controls.label}>{Math.round(exporting * 100)}%</span>
                <X size={14} aria-hidden="true" />
              </>
            ) : (
              <>
                <Download size={16} aria-hidden="true" />
                <span className={controls.label}>Tải video</span>
              </>
            )}
          </button>
        </div>
        {exportError && (
          <p role="alert" style={{ margin: 0, padding: '4px 10px', fontSize: 12, color: '#ff8a8a' }}>
            {exportError}
          </p>
        )}
      </div>

      <div className={styles.transport}>
        <div className={styles.timeline}>
          <div className={styles.marks}>
            {deductions.map((d, i) => (
              <button
                key={`${d.t}-${i}`}
                type="button"
                style={{ left: at(d.t), ['--tone' as string]: deductionColor(d.points) }}
                title={`−${d.points.toFixed(1)} ${KIND_LABEL[d.kind]} ${subjectLabel(d)}`}
                aria-label={`Điểm trừ ${d.points.toFixed(1)} ${KIND_LABEL[d.kind]} tại ${formatClock(d.t)}`}
                onClick={() => seek(d.t)}
              />
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={length}
            step={0.01}
            value={Math.min(t, length)}
            style={{ ['--played' as string]: at(t) }}
            aria-label="Vị trí video"
            aria-valuetext={formatClock(t)}
            onChange={(e) => {
              const v = videoRef.current;
              if (v) v.currentTime = Number(e.target.value);
            }}
          />
          <div className={styles.flow}>
            {flow?.transitions.map((x, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Chuyển tiếp ${x.t0.toFixed(1)}–${x.t1.toFixed(1)} giây: ${FLOW_LABEL[x.status]}`}
                title={`${FLOW_LABEL[x.status]}, ${x.t0.toFixed(1)}–${x.t1.toFixed(1)} s`}
                onClick={() => seek(x.t0)}
                style={{ left: at(x.t0), width: `${Math.max(0.6, ((x.t1 - x.t0) / length) * 100)}%`, ['--tone' as string]: FLOW_COLOR[x.status] }}
              />
            ))}
          </div>
        </div>

        <div className={styles.buttons}>
          <button type="button" className={styles.iconButton} data-primary onClick={toggle} aria-label={playing ? 'Tạm dừng' : 'Phát'}>
            {playing ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
          </button>
          <span className={styles.clock}>
            {formatClock(t)} / {formatClock(dur)}
          </span>
          <span className={styles.rates} role="group" aria-label="Tốc độ phát">
            {RATES.map((r) => (
              <button key={r} type="button" aria-pressed={rate === r} onClick={() => changeRate(r)}>
                {r}×
              </button>
            ))}
          </span>
          <button
            type="button"
            className={styles.iconButton}
            aria-label={full ? 'Thu nhỏ' : 'Toàn màn hình'}
            title={full ? 'Thu nhỏ' : 'Toàn màn hình'}
            onClick={toggleFull}
          >
            {full ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
          </button>
        </div>

        <p className={styles.legend}>
          <b>
            Luồng tay: {fc.smooth}/{fc.total} chuyển tiếp mượt
          </b>
          {FLOW_NAME.map(([k, n]) => (
            <span key={k}>
              <i style={{ background: FLOW_COLOR[k] }} />
              {n}
            </span>
          ))}
        </p>

        {summary?.integrity && (summary.integrity.confidenceTier || (summary.integrity.gaps && summary.integrity.gaps.length > 0)) && (
          <div className={styles.integrityBar}>
            <div className={styles.integrityBadges}>
              {summary.integrity.confidenceTier && (
                <span className={styles.tierBadge} data-tier={summary.integrity.confidenceTier}>
                  {summary.integrity.confidenceTier === 'high' ? (
                    <ShieldCheck size={13} aria-hidden="true" />
                  ) : (
                    <AlertTriangle size={13} aria-hidden="true" />
                  )}
                  {CONFIDENCE_LABEL[summary.integrity.confidenceTier]}
                </span>
              )}
              {summary.integrity.officialScoreEligible !== undefined && (
                <span
                  className={styles.eligibleBadge}
                  data-eligible={summary.integrity.officialScoreEligible ? 'true' : 'false'}
                >
                  {summary.integrity.officialScoreEligible
                    ? 'Đủ điều kiện chấm chính thức'
                    : 'Chưa đủ điều kiện chấm chính thức'}
                </span>
              )}
            </div>
            {summary.integrity.gaps && summary.integrity.gaps.length > 0 && (
              <details className={styles.gapsDetails}>
                <summary>
                  <AlertTriangle size={13} aria-hidden="true" />
                  Phát hiện {summary.integrity.gaps.length} khoảng trống dữ liệu (&gt;{(summary.integrity.gapThresholdSec ?? 0.25).toFixed(2)}s)
                </summary>
                <ul className={styles.gapsList}>
                  {summary.integrity.gaps.map((g, idx) => (
                    <li key={`${g.fromSeq}-${g.toSeq}-${idx}`}>
                      <button type="button" onClick={() => seek(g.startSec)}>
                        <span className={styles.gapTime}>
                          {mmss(g.startSec)}–{mmss(g.endSec)} ({g.durationSec.toFixed(2)}s)
                        </span>
                        <span className={styles.gapCause}>{GAP_CAUSE_LABEL[g.cause]}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
