import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  createMediaPipePoseAdapter,
  defaults,
  MOTION_ID_TO_EXERCISE,
  startMotionSession,
  type LiveMotionUpdate,
  type MotionEvent,
  type MotionId,
  type MotionSessionHandle,
  type MotionSessionOptions,
  type PoseDetector,
} from '@/features/motion-core';
import { useGameStore } from '../state/useGameStore';
import {
  resolveProductionPoseAssets,
  type ProductionPoseAssetConfig,
} from '../adventure/motion/production-pose-assets';

export type CameraRuntimePhase =
  | 'IDLE'
  | 'REQUESTING_PERMISSION'
  | 'CALIBRATING'
  | 'COUNTDOWN'
  | 'ACTIVE'
  | 'PAUSED'
  | 'TRACKING_LOST'
  | 'ERROR'
  | 'COMPLETED';

export interface CameraRuntimeCleanupRefs {
  session: MotionSessionHandle | null;
  pose: PoseDetector | null;
  stream: MediaStream | null;
  video: HTMLVideoElement | null;
}

/**
 * Idempotently stops the active motion session, stops all MediaStreamTracks,
 * closes the MediaPipe PoseDetector, and clears `video.srcObject`.
 */
export function cleanupCameraRuntimeResources(refs: CameraRuntimeCleanupRefs): void {
  if (refs.session) {
    try {
      refs.session.stop();
    } catch {
      // Ignore cleanup errors during teardown.
    }
    refs.session = null;
  }

  if (refs.pose) {
    try {
      refs.pose.close();
    } catch {
      // Ignore MediaPipe close errors during teardown.
    }
    refs.pose = null;
  }

  const videoStream = (refs.video?.srcObject as MediaStream | null) ?? null;
  const streams = new Set<MediaStream>();
  if (refs.stream) streams.add(refs.stream);
  if (videoStream) streams.add(videoStream);

  for (const stream of streams) {
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore track stop errors.
      }
    }
  }
  refs.stream = null;

  if (refs.video) {
    refs.video.srcObject = null;
  }
}

export interface AiCameraModuleProps {
  targetReps: number;
  durationSec: number;
  motionId?: MotionId;
  targetY?: number;
  confidence?: number;
  autoStart?: boolean;
  headless?: boolean;
  createPoseDetector?: (assets: ProductionPoseAssetConfig) => Promise<PoseDetector>;
  startSession?: (options: MotionSessionOptions) => MotionSessionHandle;
  renderOverlay?: (context: {
    videoEl: HTMLVideoElement | null;
    update: LiveMotionUpdate | null;
    phase: CameraRuntimePhase;
  }) => ReactNode;
  onSample?: (update: LiveMotionUpdate) => void;
  onEvent?: (event: MotionEvent) => void;
  onPhaseChange?: (phase: CameraRuntimePhase, message?: string | null) => void;
  onComplete: (reps: number, outcome: 'PASS' | 'FAIL' | 'INCONCLUSIVE') => void;
  onCancel?: (reason: 'USER_EXIT' | 'CAMERA_ERROR' | 'BACKGROUNDED') => void;
  onFallbackQuiz: () => void;
}

/**
 * Production AI Camera Runtime (Milestone B2).
 * - Wraps `LiveMotionSession` + `MediaPipePoseAdapter` with versioned static assets.
 * - Enforces front camera (`facingMode: 'user'`), 3s ready-gate calibration + 3-2-1 countdown.
 * - Never records or uploads video/landmarks; strictly stops tracks & closes PoseDetector
 *   on unmount, cancel, and `visibilitychange` (tab hidden).
 */
export function AiCameraModule({
  targetReps,
  durationSec,
  motionId = 'HIGH_KNEE_RAISE',
  targetY,
  confidence,
  autoStart = false,
  headless = false,
  createPoseDetector = (assets) =>
    createMediaPipePoseAdapter({
      modelAssetPath: assets.modelAssetPath,
      wasmRoot: assets.wasmRoot,
    }),
  startSession = startMotionSession,
  renderOverlay,
  onSample,
  onEvent,
  onPhaseChange,
  onComplete,
  onCancel,
  onFallbackQuiz,
}: AiCameraModuleProps) {
  const { policy, featureFlags } = useGameStore();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sessionRef = useRef<MotionSessionHandle | null>(null);
  const poseRef = useRef<PoseDetector | null>(null);
  const disposedRef = useRef(false);
  const runIdRef = useRef(0);
  const pausedRef = useRef(false);
  const emittedEventsCountRef = useRef(0);
  const completedRef = useRef(false);

  const [phase, setPhase] = useState<CameraRuntimePhase>('IDLE');
  const [reps, setReps] = useState(0);
  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [prompt, setPrompt] = useState<string>('Bấm Bắt đầu để mở camera trước');
  const [countdown, setCountdown] = useState<number | undefined>(undefined);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latestUpdate, setLatestUpdate] = useState<LiveMotionUpdate | null>(null);

  const updatePhase = useCallback(
    (next: CameraRuntimePhase, message?: string | null) => {
      setPhase(next);
      onPhaseChange?.(next, message);
    },
    [onPhaseChange],
  );

  const stopCameraRuntime = useCallback(() => {
    runIdRef.current += 1;
    cleanupCameraRuntimeResources({
      session: sessionRef.current,
      pose: poseRef.current,
      stream: (videoRef.current?.srcObject as MediaStream | null) ?? null,
      video: videoRef.current,
    });
    sessionRef.current = null;
    poseRef.current = null;
  }, []);

  useEffect(() => {
    disposedRef.current = false;
    const onVisibility = () => {
      if (document.hidden) {
        pausedRef.current = false;
        stopCameraRuntime();
        setCountdown(undefined);
        const msg = 'Camera đã tự động đóng khi chuyển tab để bảo vệ quyền riêng tư.';
        setErrorMsg(msg);
        updatePhase('ERROR', msg);
        onCancel?.('BACKGROUNDED');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposedRef.current = true;
      document.removeEventListener('visibilitychange', onVisibility);
      stopCameraRuntime();
    };
  }, [onCancel, stopCameraRuntime, updatePhase]);

  useEffect(() => {
    if (phase !== 'ACTIVE') return;
    const timer = window.setInterval(() => {
      if (pausedRef.current) return;
      setTimeLeft((prev) => {
        if (prev <= 1) {
          if (!completedRef.current) {
            completedRef.current = true;
            stopCameraRuntime();
            updatePhase('COMPLETED');
            onComplete(reps, reps >= targetReps ? 'PASS' : 'FAIL');
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, reps, targetReps, onComplete, stopCameraRuntime, updatePhase]);

  const startCamera = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;

    stopCameraRuntime();
    const runId = ++runIdRef.current;
    pausedRef.current = false;
    completedRef.current = false;
    emittedEventsCountRef.current = 0;
    setReps(0);
    setTimeLeft(durationSec);
    setErrorMsg(null);
    setCountdown(undefined);
    setLatestUpdate(null);
    updatePhase('REQUESTING_PERMISSION', 'Đang xin quyền camera trước...');

    try {
      const assets = resolveProductionPoseAssets();
      const pose = await createPoseDetector(assets);
      if (disposedRef.current || runIdRef.current !== runId || document.hidden) {
        pose.close();
        return;
      }
      poseRef.current = pose;

      const exercise = MOTION_ID_TO_EXERCISE[motionId] ?? 'raise';
      const baseConfig = defaults(exercise, 'front');
      const engineConfig = {
        ...baseConfig,
        ...(targetY !== undefined ? { target: targetY } : {}),
        ...(confidence !== undefined ? { confidence } : {}),
      };

      updatePhase('CALIBRATING', 'Đứng toàn thân vào khung hình (3 giây)...');

      const handle = startSession({
        video,
        config: engineConfig,
        pose,
        facingMode: 'user',
        calibrationMs: 3000,
        onUpdate: (update) => {
          if (disposedRef.current || runIdRef.current !== runId) return;
          if (pausedRef.current) return;

          setLatestUpdate(update);
          onSample?.(update);

          if (update.events.length > emittedEventsCountRef.current) {
            const newEvents = update.events.slice(emittedEventsCountRef.current);
            emittedEventsCountRef.current = update.events.length;
            for (const ev of newEvents) {
              onEvent?.(ev);
            }
          }

          const hitCount = update.events.filter((ev) => ev.outcome === 'HIT').length;
          setReps(hitCount);
          setCountdown(update.countdown);
          setPrompt(update.prompt || 'Giữ toàn thân trong khung hình');

          if (update.status === 'tracking_lost') {
            updatePhase('TRACKING_LOST', update.prompt || 'Mất dấu cơ thể — lùi lại để thấy toàn thân');
          } else if (update.status === 'calibrating') {
            updatePhase(
              update.countdown !== undefined ? 'COUNTDOWN' : 'CALIBRATING',
              update.prompt,
            );
          } else {
            updatePhase('ACTIVE', update.prompt || 'Thực hiện động tác');
          }
        },
      });

      sessionRef.current = handle;
      void handle.finished.catch((err) => {
        if (disposedRef.current || runIdRef.current !== runId) return;
        stopCameraRuntime();
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Không thể mở camera. Em có thể thử lại hoặc chuyển sang Quiz thay thế.';
        setErrorMsg(message);
        updatePhase('ERROR', message);
      });
    } catch (err) {
      if (disposedRef.current || runIdRef.current !== runId) return;
      stopCameraRuntime();
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Không thể khởi tạo nhận diện động tác. Em có thể thử lại hoặc chuyển sang Quiz thay thế.';
      setErrorMsg(message);
      updatePhase('ERROR', message);
    }
  }, [
    confidence,
    createPoseDetector,
    durationSec,
    motionId,
    onEvent,
    onSample,
    startSession,
    stopCameraRuntime,
    targetY,
    updatePhase,
  ]);

  useEffect(() => {
    if (!autoStart) return;
    if (!featureFlags.aiCameraEnabled || !policy.cameraConsentGranted || policy.cameraProfile === 'P0') {
      return;
    }
    void startCamera();
  }, [autoStart, featureFlags.aiCameraEnabled, policy.cameraConsentGranted, policy.cameraProfile, startCamera]);

  const handlePause = () => {
    pausedRef.current = true;
    updatePhase('PAUSED', 'Đã tạm dừng');
  };

  const handleResume = () => {
    pausedRef.current = false;
    updatePhase('ACTIVE', 'Tiếp tục thực hiện động tác');
  };

  const handleCancel = () => {
    pausedRef.current = false;
    stopCameraRuntime();
    setCountdown(undefined);
    updatePhase('IDLE');
    onCancel?.('USER_EXIT');
    onFallbackQuiz();
  };

  if (!featureFlags.aiCameraEnabled || !policy.cameraConsentGranted || policy.cameraProfile === 'P0') {
    return (
      <div className="w-full max-w-full overflow-hidden rounded-2xl border border-amber-500/40 bg-amber-950/30 p-4 text-sm text-amber-100">
        <p className="font-semibold">Camera AI hiện chưa bật</p>
        <p className="mt-1 text-xs text-amber-200/80">
          Tính năng nhận diện động tác qua camera đang được tắt để bảo vệ quyền riêng tư của em. Em có thể làm bài Kiến thức thay thế để nhận đủ điểm &amp; Vàng (G)!
        </p>
        <button
          type="button"
          onClick={onFallbackQuiz}
          className="mt-3 min-h-[44px] w-full rounded-xl bg-amber-500 px-4 py-2 font-bold text-slate-950"
        >
          Chuyển sang Quiz thay thế (Đủ 100% thưởng)
        </button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full space-y-3 overflow-hidden rounded-2xl border border-slate-700 bg-slate-900/90 p-4">
      {!headless && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
          <span className="min-w-0">
            Số lần hợp lệ: <strong className="text-emerald-400">{reps}/{targetReps}</strong>
          </span>
          <span className="min-w-0">
            Còn lại: <strong>{timeLeft}s</strong>
          </span>
        </div>
      )}

      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-slate-950">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="h-full w-full -scale-x-100 object-cover"
        />
        {renderOverlay?.({ videoEl: videoRef.current, update: latestUpdate, phase })}

        {!headless && (phase === 'REQUESTING_PERMISSION' || phase === 'CALIBRATING' || phase === 'COUNTDOWN') && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/65 p-4 text-center">
            {countdown !== undefined && (
              <span className="mb-2 text-5xl font-black text-amber-400">{countdown}</span>
            )}
            <p className="text-sm font-semibold text-cyan-200">{prompt}</p>
          </div>
        )}

        {!headless && phase === 'TRACKING_LOST' && (
          <div className="absolute inset-x-3 bottom-3 rounded-xl border border-amber-400/50 bg-slate-950/85 p-3 text-center text-xs font-semibold text-amber-200">
            {prompt || 'Mất dấu cơ thể — lùi lại để camera thấy toàn thân'}
          </div>
        )}

        {!headless && phase === 'PAUSED' && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/75 p-4 text-center text-base font-bold text-slate-100">
            Đã tạm dừng
          </div>
        )}
      </div>

      {errorMsg && <p className="break-words text-xs text-rose-300">{errorMsg}</p>}

      {!headless && (
        <div className="flex flex-wrap gap-2">
          {(phase === 'IDLE' || phase === 'ERROR') && (
            <button
              type="button"
              onClick={() => void startCamera()}
              className="min-h-[44px] min-w-[120px] flex-1 rounded-xl bg-emerald-500 px-3 font-bold text-slate-950"
            >
              {phase === 'ERROR' ? 'Thử lại Camera' : 'Bắt đầu Camera'}
            </button>
          )}
          {(phase === 'ACTIVE' || phase === 'TRACKING_LOST') && (
            <button
              type="button"
              onClick={handlePause}
              className="min-h-[44px] min-w-[100px] flex-1 rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950"
            >
              Tạm dừng
            </button>
          )}
          {phase === 'PAUSED' && (
            <button
              type="button"
              onClick={handleResume}
              className="min-h-[44px] min-w-[100px] flex-1 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-slate-950"
            >
              Tiếp tục
            </button>
          )}
          <button
            type="button"
            onClick={handleCancel}
            className="min-h-[44px] min-w-[120px] flex-1 rounded-xl border border-slate-600 bg-slate-800 px-3 text-xs font-semibold text-slate-200"
          >
            Dừng / Chuyển Quiz
          </button>
        </div>
      )}
    </div>
  );
}
