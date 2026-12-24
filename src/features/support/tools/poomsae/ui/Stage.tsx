import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { PoomsaeSession, SessionState } from '../pipeline/session';
import { clearCanvas, drawSkeleton } from './draw';
import { ScoreOverlay } from './ScoreOverlay';
import { accuracyAt } from '../core/deductions';
import { buildOverlayData, OVERLAY_TEXT, OVERLAY_UNIT } from './overlay-data';
import { createRenderer } from './overlay-renderer';
import type { Mode } from './overlay-renderer';
import { PHASE_LABEL } from './format';
import { ViewModes } from './ViewModes';
import { SwitchCamera } from 'lucide-react';
import styles from './styles/stage.module.scss';

interface Props {
  session: PoomsaeSession;
  state: SessionState;
  /** Shown while idle or after an error (the mode's prompt). */
  emptySlot: ReactNode;
  /** Session actions, docked under the picture. */
  actions: ReactNode;
}

/** The single large viewing area. What it shows depends only on mode + phase. */
export function Stage({ session, state, emptySlot, actions }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<ReturnType<typeof createRenderer> | null>(null);
  // The detailed panel covers most of a phone-sized picture, so small screens start with the light overlay.
  const [initialView] = useState<Mode>(() => (window.matchMedia?.('(max-width: 639px)').matches ? 'subtle' : 'detailed'));
  const viewRef = useRef<Mode>(initialView);
  const [view, setView] = useState<Mode>(initialView);
  const [videoAspect, setVideoAspect] = useState<number | null>(null);
  const [frameAspect, setFrameAspect] = useState<number | null>(null);
  const { mode, phase } = state;
  // The <video> knows the true orientation, including after the phone is turned.
  const aspect = state.camera ? (videoAspect ?? state.camera.width / state.camera.height) : (frameAspect ?? 16 / 9);
  const mirrored = state.camera?.mirrored ?? false;
  const readVideoAspect = () => {
    const v = videoRef.current;
    if (v?.videoWidth && v.videoHeight) setVideoAspect(v.videoWidth / v.videoHeight);
  };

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
  const showLive = mode === 'live' && (phase === 'ready' || phase === 'recording' || phase === 'draining');
  const showUploadFrame = mode === 'upload' && (phase === 'analyzing' || phase === 'draining' || phase === 'scoring' || phase === 'done');
  const busyOverlay = phase === 'loading-model' || phase === 'preparing-camera' || phase === 'scoring' || (phase === 'draining' && mode === 'upload');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const paintOverlay = (tSec: number, fallback: (c: HTMLCanvasElement, w: number, h: number) => void, w: number, h: number) => {
      const oc = overlayRef.current;
      const box = boxRef.current;
      const render = rendererRef.current;
      if (oc && box) {
        const dpr = window.devicePixelRatio || 1;
        const cw = Math.round(box.clientWidth * dpr);
        const ch = Math.round(box.clientHeight * dpr);
        if (oc.width !== cw || oc.height !== ch) {
          oc.width = cw;
          oc.height = ch;
        }
        const ctx = oc.getContext('2d');
        if (ctx && render) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          render(ctx, box.clientWidth, box.clientHeight, { w: box.clientWidth, h: box.clientHeight, ox: 0, oy: 0 }, tSec, performance.now() / 1000, viewRef.current, true, session.latestMeasure());
          return;
        }
        ctx?.clearRect(0, 0, oc.width, oc.height);
      }
      fallback(canvas, w, h);
    };
    if (mode === 'upload') {
      session.setPreviewListener(({ bitmap, observation, tMs }) => {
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
  }, [session, mode]);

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

  const empty = phase === 'idle' || phase === 'error';

  return (
    <>
      <div className={styles.frame} data-empty={empty || undefined} style={{ ['--ratio' as string]: aspect }}>
        <div ref={boxRef} className={styles.box} data-empty={empty || undefined}>
          {mode === 'live' && <video
              ref={videoRef}
              className={`${styles.media} ${styles.video}`}
              data-mirror={mirrored}
              muted
              playsInline
              hidden={!showLive}
              onLoadedMetadata={readVideoAspect}
              onResize={readVideoAspect}
            />}
          <canvas
            ref={canvasRef}
            className={`${styles.media} ${styles.canvas}`}
            data-mirror={mirrored}
            hidden={!(showLive || showUploadFrame)}
            aria-label="Khung xương nhận diện"
          />

          <canvas ref={overlayRef} className={styles.overlayCanvas} aria-hidden="true" hidden={!(showLive || showUploadFrame)} />

          {(phase === 'analyzing' || phase === 'recording') && (
            <div className={styles.viewModes}>
              <ViewModes value={view} onChange={setView} />
            </div>
          )}

          {(phase === 'analyzing' || phase === 'recording') && state.estimate?.detail && (
            <ScoreOverlay
              flashes={state.estimate.detail.deductions.filter((d) => d.t >= state.estimateAtSec - 3).slice(-2)}
              accuracy={accuracyAt(state.estimate.detail.deductions, state.estimateAtSec)}
              caption="Kỹ thuật (tạm tính)"
            />
          )}

          {phase === 'ready' && state.camera?.canSwitch && (
            <button type="button" className={styles.switchCamera} onClick={() => void session.switchCamera()}>
              <SwitchCamera size={18} aria-hidden="true" />
              Đổi camera
            </button>
          )}

          {phase === 'ready' && (
            <div className={styles.guide}>
              <span>Đứng trọn trong khung</span>
            </div>
          )}

          {empty && emptySlot}

          {busyOverlay && (
            <div className={styles.busy} role="status">
              <span className={styles.loader} aria-hidden="true">
                <i />
                <i />
              </span>
              <strong>{PHASE_LABEL[phase]}</strong>
              {phase === 'draining' && state.metrics && <small>Còn {state.metrics.backlog} khung hình</small>}
            </div>
          )}
        </div>
      </div>
      {mode === 'upload' && phase === 'analyzing' && state.progress !== null && (
        <div className={styles.progress} aria-hidden="true">
          <span style={{ transform: `scaleX(${state.progress})` }} />
        </div>
      )}
      {actions && <div className={styles.dock}>{actions}</div>}
    </>
  );
}
