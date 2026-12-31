import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { PoomsaeSession, SessionState } from '../pipeline/session';
import { usePageFullscreen } from '../../../workbench/usePageFullscreen';
import { clearCanvas, drawSkeleton, fitOverlay } from './draw';
import { ScoreOverlay } from './ScoreOverlay';
import { accuracyAt } from '../core/deductions';
import { buildOverlayData, OVERLAY_TEXT, OVERLAY_UNIT } from './overlay-data';
import { createRenderer } from './overlay-renderer';
import type { Mode } from './overlay-renderer';
import { PHASE_LABEL } from './format';
import { ViewModes } from './ViewModes';
import { Maximize, Minimize, SwitchCamera } from 'lucide-react';
import controls from '../../../workbench/styles/controls.module.scss';
import styles from './styles/stage.module.scss';

interface Props {
  session: PoomsaeSession;
  state: SessionState;
  /** Shown while idle or after an error (the mode's prompt). */
  emptySlot: ReactNode;
  /** Session actions, docked under the picture. */
  actions: ReactNode;
  /** Controlled overlay mode, shared with ReviewPanel after live recording ends. */
  viewMode?: Mode;
  onViewModeChange?: (mode: Mode) => void;
}

function formatEta(sec: number | null): string | null {
  if (sec === null || !Number.isFinite(sec)) return null;
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `~${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `~${m}m ${String(rem).padStart(2, '0')}s`;
}

/** The single large viewing area. What it shows depends only on mode + phase. */
export function Stage({ session, state, emptySlot, actions, viewMode, onViewModeChange }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<ReturnType<typeof createRenderer> | null>(null);
  // The detailed panel covers most of a phone-sized picture, so small screens start with the light overlay.
  const [initialView] = useState<Mode>(() => (window.matchMedia?.('(max-width: 639px)').matches ? 'subtle' : 'detailed'));
  const [localView, setLocalView] = useState<Mode>(initialView);
  const view = viewMode ?? localView;
  const setView = onViewModeChange ?? setLocalView;
  const viewRef = useRef<Mode>(view);
  const [videoAspect, setVideoAspect] = useState<number | null>(null);
  const [frameAspect, setFrameAspect] = useState<number | null>(null);
  const { mode, phase } = state;
  // The painted frames give the true orientation, including after the phone is turned.
  const aspect = state.camera ? (videoAspect ?? state.camera.width / state.camera.height) : (frameAspect ?? 16 / 9);
  const mirrored = state.camera?.mirrored ?? false;

  // Rebuilt whenever a fresh provisional analysis arrives; the picture array is shared and keeps growing.
  // Before the first one there are no scored stances or techniques yet, but angles and lengths are drawn from the start.
  // `phase` is a dependency because a new run replaces the picture array.
  const renderer = useMemo(() => {
    const detail = state.estimate?.detail;
    const picture = session.getPicture();
    if (detail) return createRenderer(buildOverlayData(detail, picture, aspect));
    if (phase !== 'analyzing' && phase !== 'recording') return null;
    return createRenderer({ pic: picture, techniques: [], stances: [], flow: null, unit: OVERLAY_UNIT, text: OVERLAY_TEXT });
  }, [state.estimate, session, aspect, phase]);
  useEffect(() => {
    rendererRef.current = renderer;
  }, [renderer]);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const isRecordFirstRecording = mode === 'live' && state.liveStrategy === 'record-first-offline' && phase === 'recording';
  const showLive = mode === 'live' && (phase === 'ready' || phase === 'recording' || (phase === 'draining' && state.liveStrategy === 'legacy-ram'));
  const showUploadFrame =
    (mode === 'upload' && (phase === 'analyzing' || phase === 'draining' || phase === 'recognizing' || phase === 'scoring' || phase === 'done')) ||
    (mode === 'live' && state.liveStrategy === 'record-first-offline' && (phase === 'analyzing' || phase === 'draining' || phase === 'recognizing' || phase === 'scoring' || phase === 'done'));
  const busyOverlay =
    phase === 'loading-model' ||
    phase === 'preparing-camera' ||
    phase === 'scoring' ||
    (phase === 'recognizing' && !state.modelError) ||
    (phase === 'draining' && (mode === 'upload' || state.liveStrategy === 'record-first-offline'));
  const showProgressHud = phase === 'analyzing' || phase === 'draining';
  const progressPercent = state.progress !== null ? Math.round(Math.max(0, Math.min(1, state.progress)) * 100) : null;
  const etaText = formatEta(state.etaSeconds);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const paintOverlay = (tSec: number, fallback: (c: HTMLCanvasElement, w: number, h: number) => void, w: number, h: number) => {
      const oc = overlayRef.current;
      const box = boxRef.current;
      const render = rendererRef.current;
      if (oc && box) {
        const { ctx, W, H, place } = fitOverlay(oc, box);
        if (ctx && render) {
          render(ctx, W, H, place, tSec, performance.now() / 1000, viewRef.current, true, session.latestMeasure());
          return;
        }
        ctx?.clearRect(0, 0, oc.width, oc.height);
      }
      fallback(canvas, w, h);
    };
    if (mode === 'upload' || (mode === 'live' && state.liveStrategy === 'record-first-offline')) {
      session.setPreviewListener(({ bitmap, observation, tMs }) => {
        if (bitmap.width <= 0 || bitmap.height <= 0) return;
        const w = bitmap.width;
        const h = bitmap.height;
        setFrameAspect((prev) => (prev && Math.abs(prev - w / h) < 1e-3 ? prev : w / h));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
        paintOverlay(tMs / 1000, (c, cw, ch) => drawSkeleton(c, observation.image, cw, ch), w, h);
      });
    } else if (mode === 'live') {
      session.setPreviewListener(({ observation, tMs }) => {
        const w = 640;
        const h = Math.max(1, Math.round(w / (observation.aspect || 16 / 9)));
        canvas.width = w;
        canvas.height = h;
        clearCanvas(canvas);
        paintOverlay(tMs / 1000, (c, cw, ch) => drawSkeleton(c, observation.image, cw, ch), w, h);
      });
    }
    return () => session.setPreviewListener(null);
  }, [session, mode, state.liveStrategy]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const stream = showLive ? session.getCameraStream() : null;
    if (video.srcObject !== stream) {
      video.srcObject = stream;
      if (stream) void video.play().catch(() => undefined);
    }
    return () => {
      video.srcObject = null;
    };
  }, [session, showLive, phase]);

  useEffect(() => {
    if (phase === 'idle' || phase === 'ready') {
      clearCanvas(canvasRef.current);
      clearCanvas(overlayRef.current);
    }
  }, [phase, mode]);

  // Safari on iPhone can lay a camera <video> out with the sensor's sides swapped, leaving a small picture in a
  // black box. Painting each frame ourselves shows exactly what is analysed, at the size it really has.
  useEffect(() => {
    if (!showLive) return;
    let id = 0;
    const paint = () => {
      const video = videoRef.current;
      const preview = previewRef.current;
      if (video && preview && video.videoWidth && video.videoHeight) {
        const { videoWidth: w, videoHeight: h } = video;
        if (preview.width !== w || preview.height !== h) {
          preview.width = w;
          preview.height = h;
          setVideoAspect(w / h);
        }
        preview.getContext('2d')?.drawImage(video, 0, 0, w, h);
      }
      id = requestAnimationFrame(paint);
    };
    id = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(id);
  }, [showLive]);

  const empty = phase === 'idle' || phase === 'error';
  const { full, toggle: toggleFull } = usePageFullscreen(
    phase !== 'done' && (showLive || showUploadFrame || (mode === 'live' && phase === 'preparing-camera')),
  );

  const fullLabel = full ? 'Thu nhỏ' : 'Toàn màn hình';

  return (
    <div className={styles.stage} data-full={full || undefined}>
      <div className={styles.frame} data-empty={empty || undefined} style={{ ['--ratio' as string]: aspect }}>
        <div ref={boxRef} className={styles.box} data-empty={empty || undefined}>
          {mode === 'live' && <video ref={videoRef} className={styles.source} muted playsInline aria-hidden="true" />}
          {mode === 'live' && (
            <canvas
              ref={previewRef}
              className={`${styles.media} ${styles.preview}`}
              data-mirror={mirrored}
              hidden={!showLive}
              aria-label="Hình từ camera"
            />
          )}
          <canvas
            ref={canvasRef}
            className={`${styles.media} ${styles.canvas}`}
            data-mirror={mirrored}
            hidden={!(showLive || showUploadFrame)}
            aria-label="Khung xương nhận diện"
          />

          {empty && emptySlot}
        </div>

        <canvas ref={overlayRef} className={styles.overlayCanvas} aria-hidden="true" hidden={!(showLive || showUploadFrame)} />

        {!empty && (
          <div className={styles.hud}>
            {(phase === 'analyzing' || (phase === 'recording' && !isRecordFirstRecording)) && (
              <div className={styles.viewModes}>
                <ViewModes value={view} onChange={setView} />
              </div>
            )}

            {isRecordFirstRecording && (
              <div className={styles.recordBadge} role="status" aria-live="polite">
                <i aria-hidden="true" />
                <span>Đang ghi hình (ưu tiên bảo toàn toàn bộ khung hình)</span>
              </div>
            )}

            {showProgressHud && (
              <div className={styles.progressHud} role="status" aria-live="polite">
                <div className={styles.progressHudRow}>
                  <strong>{progressPercent !== null ? `${progressPercent}%` : PHASE_LABEL[phase]}</strong>
                  <span>
                    {state.totalFrames !== null
                      ? `${state.processedFrames} / ${state.totalFrames} khung`
                      : `${state.processedFrames} khung`}
                  </span>
                  {state.remainingFrames !== null && <span>Còn {state.remainingFrames}</span>}
                  {etaText && <span>ETA {etaText}</span>}
                </div>
              </div>
            )}

            {(phase === 'analyzing' || (phase === 'recording' && !isRecordFirstRecording)) && state.estimate?.detail && (
              <ScoreOverlay
                flashes={state.estimate.detail.deductions.filter((d) => d.t >= state.estimateAtSec - 3).slice(-2)}
                accuracy={accuracyAt(state.estimate.detail.deductions, state.estimateAtSec)}
                caption="Kỹ thuật (tạm tính)"
              />
            )}

            {phase === 'ready' && (
              <div className={styles.guide}>
                <span>Đứng trọn trong khung</span>
              </div>
            )}

            {(showLive || showUploadFrame) && (
              <div className={styles.tools}>
                {phase === 'ready' && state.camera?.canSwitch && (
                  <button type="button" onClick={() => void session.switchCamera()} aria-label="Đổi camera" title="Đổi camera">
                    <SwitchCamera size={18} aria-hidden="true" />
                    <span className={controls.label}>Đổi camera</span>
                  </button>
                )}
                <button type="button" onClick={toggleFull} aria-label={fullLabel} title={fullLabel}>
                  {full ? <Minimize size={18} aria-hidden="true" /> : <Maximize size={18} aria-hidden="true" />}
                  <span className={controls.label}>{fullLabel}</span>
                </button>
              </div>
            )}

            {busyOverlay && (
              <div className={styles.busy} role="status">
                <span className={styles.loader} aria-hidden="true">
                  <i />
                  <i />
                </span>
                <strong>{PHASE_LABEL[phase]}</strong>
                {phase === 'draining' && (
                  <small>
                    {state.remainingFrames !== null ? `Còn ${state.remainingFrames} khung hình` : state.metrics ? `Còn ${state.metrics.backlog} khung hình` : ''}
                    {etaText ? ` · ETA ${etaText}` : ''}
                  </small>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {phase === 'analyzing' && state.progress !== null && (
        <div className={styles.progress} aria-hidden="true">
          <span style={{ transform: `scaleX(${Math.max(0, Math.min(1, state.progress))})` }} />
        </div>
      )}
      {actions && <div className={styles.dock}>{actions}</div>}
    </div>
  );
}
