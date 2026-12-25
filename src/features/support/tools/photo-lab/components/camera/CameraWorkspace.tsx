import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  FlipHorizontal,
  Grid,
  Maximize2,
  Minimize2,
  RefreshCw,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  createMediaPipePoseAdapter,
  createPoseRefinementEngine,
  createWorkerPoseAdapter,
  type AsyncPoseDetector,
  type Frame,
  type Point,
  type PoseDetector,
} from '@/features/motion-core';
import { useAutoHide } from '@/features/motion-assessment/ui/useAutoHide';
import type { CameraHandle } from '@/features/support/tools/poomsae/pipeline/frame-source-camera';
import { probeGpu } from '@/features/support/tools/poomsae/pipeline/gpu';
import { photoLabAudio } from '../../core/audio/photo-lab-audio';
import { rankBurstFrames } from '../../core/burst/best-frame-selector';
import { FrameRingBuffer } from '../../core/burst/frame-ring-buffer';
import {
  applyHardwareZoom,
  captureVideoFrameBlob,
  checkFraming,
  estimateVideoLuminance,
  getTrackZoomCapability,
  listCameraDevices,
  startPhotoLabCamera,
  snapshotVideoFrame,
  type CameraDeviceInfo,
} from '../../core/camera/camera-controller';
import { HandStrikeDetector, KickDetector, PoseHoldDetector } from '../../core/detection/kick-detector';
import { buildTargets } from '../../core/detection/swept-collision';
import { PunchShutter } from '../../core/detection/punch-shutter';
import { photoRepository } from '../../core/storage/photo-repository';
import { usePhotoLabStore } from '../../store/usePhotoLabStore';
import {
  CAPTURE_MODE_LABELS,
  TECHNIQUE_GROUP_LABELS,
  type BurstFrameCandidate,
  type CaptureModeId,
  type CaptureTarget,
} from '../../types';
import { CameraOverlayCanvas } from './CameraOverlayCanvas';
import { CameraSettingsDrawer } from './CameraSettingsDrawer';
import styles from '../../styles/photoLab.module.scss';

const POSE_MODEL_PATH = '/game/adventure/motion/v1/pose.task';
const WASM_ROOT = '/game/adventure/motion/v1/wasm';

const CAPTURE_MODES: CaptureModeId[] = ['manual', 'gesture', 'kick', 'hand-strike', 'pose-hold'];

export function CameraWorkspace() {
  const sessionId = usePhotoLabStore((s) => s.sessionId);
  const captureMode = usePhotoLabStore((s) => s.captureMode);
  const techniqueGroup = usePhotoLabStore((s) => s.techniqueGroup);
  const albums = usePhotoLabStore((s) => s.albums);
  const activeAlbumId = usePhotoLabStore((s) => s.activeAlbumId);
  const cameraSettings = usePhotoLabStore((s) => s.cameraSettings);
  const targetConfig = usePhotoLabStore((s) => s.targetConfig);
  const settingsOpen = usePhotoLabStore((s) => s.settingsOpen);
  const setCaptureMode = usePhotoLabStore((s) => s.setCaptureMode);
  const setActiveAlbumId = usePhotoLabStore((s) => s.setActiveAlbumId);
  const updateCameraSettings = usePhotoLabStore((s) => s.updateCameraSettings);
  const prependPhoto = usePhotoLabStore((s) => s.prependPhoto);
  const setSettingsOpen = usePhotoLabStore((s) => s.setSettingsOpen);
  const setLatestSequence = usePhotoLabStore((s) => s.setLatestSequence);

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const handleRef = useRef<CameraHandle | null>(null);
  const poseRef = useRef<
    | { kind: 'worker'; det: AsyncPoseDetector }
    | { kind: 'main'; det: PoseDetector }
    | null
  >(null);
  const refinerRef = useRef(createPoseRefinementEngine());
  const punchShutterRef = useRef(new PunchShutter());
  const captureEpochRef = useRef(0);
  const burstRunningRef = useRef(false);
  const manualTimerRef = useRef<number | null>(null);
  const kickDetectorRef = useRef(new KickDetector());
  const handStrikeRef = useRef(new HandStrikeDetector());
  const poseHoldRef = useRef(new PoseHoldDetector());
  const ringBufferRef = useRef(
    new FrameRingBuffer<Blob>({ maxFrames: 18, maxBytes: 40 * 1024 * 1024 }),
  );
  const latestLandmarksRef = useRef<Point[] | null>(null);
  const latestWorldRef = useRef<Point[] | null>(null);
  const latestSourceTimeRef = useRef(0);
  const latestTargetsRef = useRef<CaptureTarget[]>([]);

  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [devices, setDevices] = useState<CameraDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [immersive, setImmersive] = useState(false);
  const [delegateLabel, setDelegateLabel] = useState<'GPU' | 'CPU' | '—'>('—');
  const [lowLight, setLowLight] = useState(false);
  const [framingWarning, setFramingWarning] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [shutterProgress, setShutterProgress] = useState(0);
  const [flashKey, setFlashKey] = useState(0);
  const [kickArmed, setKickArmed] = useState(false);
  const [triggeredTargetId, setTriggeredTargetId] = useState<'left' | 'right' | null>(null);
  const [poseHoldProgress, setPoseHoldProgress] = useState(0);
  const [landmarks, setLandmarks] = useState<Point[] | null>(null);
  const [targets, setTargets] = useState<CaptureTarget[]>([]);
  const [candidates, setCandidates] = useState<{ list: BurstFrameCandidate[]; urls: string[] } | null>(null);
  const [zoomInfo, setZoomInfo] = useState({ supported: false, min: 1, max: 3, step: 0.1 });

  const {
    ref: controlsRef,
    visible: controlsVisible,
    toggle: toggleControls,
    touch: touchControls,
  } = useAutoHide(immersive && running, settingsOpen);

  const cancelPendingCapture = useCallback(() => {
    captureEpochRef.current++;
    if (manualTimerRef.current !== null) window.clearInterval(manualTimerRef.current);
    manualTimerRef.current = null;
    setCountdown(null);
  }, []);

  const stopCamera = useCallback(() => {
    cancelPendingCapture();
    punchShutterRef.current.reset();
    setShutterProgress(0);
    handleRef.current?.stop();
    handleRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    poseRef.current?.det.close();
    poseRef.current = null;
    ringBufferRef.current.clear();
    latestLandmarksRef.current = null;
    latestWorldRef.current = null;
    setRunning(false);
    setLandmarks(null);
    setFramingWarning(null);
    setLowLight(false);
    setKickArmed(false);
    setPoseHoldProgress(0);
    setDelegateLabel('—');
  }, [cancelPendingCapture]);

  const saveCapturedBlob = useCallback(
    async (
      blob: Blob,
      width: number,
      height: number,
      options: {
        mode: CaptureModeId;
        side?: 'left' | 'right' | 'both' | 'unknown';
        landmarks?: Point[] | null;
        world?: Point[] | null;
        hands?: Point[][] | null;
        burstId?: string;
        burstIndex?: number;
        isBestShot?: boolean;
        bestShotScore?: number;
      },
    ) => {
      const now = Date.now();
      const id = `photo-${now}-${Math.random().toString(36).slice(2, 7)}`;
      const lms = options.landmarks ?? latestLandmarksRef.current;
      const world = options.world ?? latestWorldRef.current;
      const hands = options.hands ?? null;
      const meta = {
        id,
        sessionId,
        title: `${TECHNIQUE_GROUP_LABELS[techniqueGroup]} ${new Date(now).toLocaleTimeString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })}`,
        createdAt: now,
        captureMode: options.mode,
        techniqueGroup,
        side: options.side ?? 'unknown',
        width,
        height,
        mirrored: cameraSettings.mirror,
        favorite: false,
        tags: [],
        note: '',
        albumId: activeAlbumId,
        analysisStatus: lms && lms.length >= 33 ? ('analyzed' as const) : ('no-pose' as const),
        hasWorldLandmarks: !!(world && world.length >= 33),
        burstId: options.burstId,
        burstIndex: options.burstIndex,
        isBestShot: options.isBestShot,
        bestShotScore: options.bestShotScore,
        softDeletedAt: null,
        sourceTimeMs: latestSourceTimeRef.current || performance.now(),
      };
      const analysis = {
        photoId: id,
        landmarks: lms ? lms.map((p) => ({ ...p })) : null,
        worldLandmarks: world ? world.map((p) => ({ ...p })) : null,
        handLandmarks: hands ? hands.map((h) => h.map((p) => ({ ...p }))) : null,
        targets: [...latestTargetsRef.current],
        customAngles: [],
        customDistances: [],
        annotations: [],
        aspect: height > 0 ? width / height : 1,
      };
      const { thumbnailBlob, albumId } = await photoRepository.savePhoto(meta, blob, analysis);
      const thumbnailUrl = URL.createObjectURL(thumbnailBlob);
      prependPhoto({ ...meta, albumId, thumbnailUrl });
    },
    [activeAlbumId, cameraSettings.mirror, prependPhoto, sessionId, techniqueGroup],
  );

  const captureSingleNow = useCallback(
    async (mode: CaptureModeId = captureMode, side: 'left' | 'right' | 'unknown' = 'unknown') => {
      const video = videoRef.current;
      if (!video || !running || !handleRef.current) return;
      const epoch = captureEpochRef.current;
      if (cameraSettings.flash) setFlashKey((k) => k + 1);
      if (cameraSettings.shutterAudio) photoLabAudio.shutter();
      const cap = await captureVideoFrameBlob(video);
      if (!cap || epoch !== captureEpochRef.current) return;
      await saveCapturedBlob(cap.blob, cap.width, cap.height, { mode, side });
      toast.success('Đã lưu ảnh cục bộ');
    },
    [cameraSettings.flash, cameraSettings.shutterAudio, captureMode, running, saveCapturedBlob],
  );

  const runBurst = useCallback(async (mode: 'manual' | 'gesture', count: number) => {
    if (burstRunningRef.current) return;
    burstRunningRef.current = true;
    const epoch = captureEpochRef.current;
    try {
      for (let i = 0; i < count && epoch === captureEpochRef.current; i++) {
        await captureSingleNow(mode);
        if (i + 1 < count && epoch === captureEpochRef.current) {
          await new Promise((resolve) => setTimeout(resolve, cameraSettings.burstIntervalMs));
        }
      }
    } finally {
      burstRunningRef.current = false;
    }
  }, [cameraSettings.burstIntervalMs, captureSingleNow]);

  const runCaptureCountdown = useCallback((seconds: number, takePhoto: () => Promise<void>) => {
    if (manualTimerRef.current !== null || burstRunningRef.current) return;
    const shoot = () => void takePhoto().catch(() => toast.error('Không lưu được ảnh.'));
    if (seconds <= 0) {
      shoot();
      return;
    }
    let left = seconds;
    setCountdown(left);
    if (cameraSettings.guideAudio) photoLabAudio.countdownTick(left === 1);
    const timer = window.setInterval(() => {
      left--;
      if (left === 0) {
        window.clearInterval(timer);
        manualTimerRef.current = null;
        setCountdown(null);
        shoot();
      } else {
        setCountdown(left);
        if (cameraSettings.guideAudio) photoLabAudio.countdownTick(left === 1);
      }
    }, 1000);
    manualTimerRef.current = timer;
  }, [cameraSettings.guideAudio]);

  const handleManualShutter = useCallback(() => {
    if (!running || manualTimerRef.current !== null || burstRunningRef.current) return;
    photoLabAudio.unlock();
    runCaptureCountdown(cameraSettings.countdownSec, () => runBurst('manual', Math.max(1, cameraSettings.burstCount)));
  }, [cameraSettings.burstCount, cameraSettings.countdownSec, runBurst, runCaptureCountdown, running]);

  const startCamera = useCallback(
    async (nextFacing: 'user' | 'environment' = facing, deviceId = selectedDeviceId) => {
      setError(null);
      setStarting(true);
      stopCamera();
      photoLabAudio.unlock();
      const res = await startPhotoLabCamera({
        deviceId: deviceId || undefined,
        facingMode: nextFacing,
      });
      if (!res.ok) {
        setError(res.message);
        setStarting(false);
        return;
      }
      handleRef.current = res.handle;
      if (videoRef.current) {
        videoRef.current.srcObject = res.handle.stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setZoomInfo(getTrackZoomCapability(res.handle));
      setFacing(nextFacing);
      setRunning(true);
      setStarting(false);
      listCameraDevices().then(setDevices).catch(() => undefined);

      // Initialize Pose detector (reuse motion-core, enforce poseWorkers: 1).
      // Vite's dev server blocks import() of /public files inside a module Worker, so dev uses main-thread adapter.
      try {
        const gpu = probeGpu();
        const delegate = gpu.ok ? 'GPU' : 'CPU';
        const baseOpts = {
          modelAssetPath: POSE_MODEL_PATH,
          wasmRoot: WASM_ROOT,
          numPoses: 1,
          delegate,
        } as const;
        if (import.meta.env.DEV) {
          const det = await createMediaPipePoseAdapter(baseOpts);
          poseRef.current = { kind: 'main', det };
          setDelegateLabel(delegate);
        } else {
          try {
            const det = await createWorkerPoseAdapter({ ...baseOpts, useModuleLoader: true });
            poseRef.current = { kind: 'worker', det };
            setDelegateLabel(det.delegate);
          } catch {
            const det = await createMediaPipePoseAdapter(baseOpts);
            poseRef.current = { kind: 'main', det };
            setDelegateLabel(delegate);
          }
        }
      } catch {
        setDelegateLabel('CPU');
        toast.warning('Không khởi động được nhận diện Pose — camera vẫn hoạt động thủ công.');
      }
    },
    [facing, selectedDeviceId, stopCamera],
  );

  // Hardware zoom sync
  useEffect(() => {
    if (running && zoomInfo.supported) {
      void applyHardwareZoom(handleRef.current, cameraSettings.zoom);
    }
  }, [cameraSettings.zoom, running, zoomInfo.supported]);

  // Main inference + strategy loop
  useEffect(() => {
    if (!running) return;
    let cancelled = false;
    let busy = false;
    let lastLuminanceMs = 0;
    let lastBufferMs = 0;
    const kickMode = captureMode === 'kick' || kickArmed;
    const kickFrame = kickMode ? document.createElement('canvas') : null;
    let rafId = 0;
    let lastTs = -1;

    const tick = async () => {
      if (cancelled) return;
      rafId = requestAnimationFrame(() => void tick());
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth) return;

      const nowMs = performance.now();
      if (nowMs - lastLuminanceMs > 600) {
        lastLuminanceMs = nowMs;
        const lum = estimateVideoLuminance(video);
        setLowLight(lum !== null && lum < 45);
      }

      if (busy || !poseRef.current || nowMs <= lastTs) return;
      busy = true;
      lastTs = nowMs;

      try {
        const backend = poseRef.current;
        if (kickFrame && !snapshotVideoFrame(video, kickFrame)) return;
        const source = kickFrame ?? video;
        const frame: Frame =
          backend.kind === 'worker'
            ? await backend.det.detectAsync(source, nowMs, nowMs)
            : backend.det.detect(source, nowMs);
        if (cancelled) return;
        const refined = refinerRef.current.refine(frame);
        const lms = refined.landmarks.map((p) => ({
          x: p.x,
          y: p.y,
          z: p.z,
          visibility: p.rawVisibility,
          presence: p.rawPresence,
        }));
        const hasPose = lms.length >= 33;
        latestLandmarksRef.current = hasPose ? lms : null;
        latestWorldRef.current = frame.world?.[0] ?? null;
        latestSourceTimeRef.current = nowMs;
        setLandmarks(hasPose ? lms : null);

        if (captureMode === 'gesture') {
          if (manualTimerRef.current !== null || burstRunningRef.current) {
            punchShutterRef.current.reset();
            setShutterProgress(0);
          } else {
            const shutter = punchShutterRef.current.step(frame.people[0] ?? [], nowMs, video.videoWidth / video.videoHeight);
            setShutterProgress(shutter.progress);
            if (shutter.action === 'photo') runCaptureCountdown(3, () => runBurst('gesture', 1));
            if (shutter.action === 'kick') {
              setShutterProgress(0);
              kickDetectorRef.current.reset();
              ringBufferRef.current.clear();
              setKickArmed(true);
              setCaptureMode('kick');
              if (cameraSettings.guideAudio) photoLabAudio.kickModeArmed();
              toast.success('Đã bật chụp đòn chân');
              return;
            }
          }
        }

        const nextTargets =
          captureMode === 'kick' || captureMode === 'hand-strike' || kickArmed
            ? buildTargets(hasPose ? lms : null, targetConfig)
            : [];
        latestTargetsRef.current = nextTargets;
        setTargets(nextTargets);

        const framing = checkFraming(
          hasPose ? lms : null,
          captureMode === 'kick' || kickArmed || techniqueGroup === 'kick',
        );
        setFramingWarning(framing.message);

        if (kickFrame) {
          // Use the raw pose and freeze the exact inference frame before inspecting the next one.
          const rawPose = frame.people[0] ?? null;
          const hit = kickDetectorRef.current.evaluate(rawPose, nextTargets, targetConfig, nowMs, frame.aspect);
          if (hit) {
            const epoch = captureEpochRef.current;
            setTriggeredTargetId(hit.targetId ?? null);
            setTimeout(() => setTriggeredTargetId(null), 500);
            if (cameraSettings.flash) setFlashKey((k) => k + 1);
            if (cameraSettings.shutterAudio) photoLabAudio.shutter();
            const cap = await captureVideoFrameBlob(kickFrame);
            if (!cap || cancelled || epoch !== captureEpochRef.current) return;

            const frames = [
              ...ringBufferRef.current.sliceWindow(nowMs - 450, nowMs),
              { tMs: nowMs, blob: cap.blob, width: cap.width, height: cap.height,
                landmarks: rawPose, worldLandmarks: frame.world?.[0] ?? null, aspect: frame.aspect },
            ];
            const side = hit.side === 'both' ? 'unknown' : hit.side;
            // The gallery always gets the contact frame. Earlier frames remain available for review.
            void (async () => {
              await saveCapturedBlob(cap.blob, cap.width, cap.height, {
                mode: 'kick', side, landmarks: rawPose, world: frame.world?.[0] ?? null,
              });
              toast.success('Đã lưu ảnh lúc chạm mục tiêu');
              if (cancelled || epoch !== captureEpochRef.current) return;
              const ranked = await rankBurstFrames(frames, { mode: 'kick', side: side === 'unknown' ? undefined : side, targets: nextTargets });
              if (cancelled || epoch !== captureEpochRef.current) return;
              setCandidates((prev) => {
                prev?.urls.forEach((url) => URL.revokeObjectURL(url));
                return { list: ranked.candidates, urls: ranked.candidates.map((candidate) => URL.createObjectURL(candidate.blob)) };
              });
              setLatestSequence({
                id: `seq-${Date.now()}`,
                createdAt: Date.now(),
                label: `Chuỗi đòn chân ${new Date().toLocaleTimeString('vi-VN')}`,
                techniqueGroup: 'kick',
                frames: ranked.candidates,
                bestFrameIndex: ranked.candidates.findIndex((candidate) => candidate.tMs === nowMs),
              });
            })().catch(() => toast.error('Không xử lý được ảnh đòn chân.'));
          } else if (nowMs - lastBufferMs > 110) {
            lastBufferMs = nowMs;
            const cap = await captureVideoFrameBlob(kickFrame, { quality: 0.88 });
            if (cap && !cancelled) ringBufferRef.current.push({
              ...cap, tMs: nowMs, landmarks: rawPose, worldLandmarks: frame.world?.[0] ?? null, aspect: frame.aspect,
            });
          }
        }

        // Hand strike trigger
        if (captureMode === 'hand-strike' && hasPose) {
          const hit = handStrikeRef.current.evaluate(lms, nextTargets, targetConfig, nowMs, frame.aspect);
          if (hit) {
            setTriggeredTargetId(hit.targetId ?? null);
            setTimeout(() => setTriggeredTargetId(null), 500);
            await captureSingleNow('hand-strike', hit.side === 'both' ? 'unknown' : hit.side);
          }
        }

        // Pose Hold trigger
        if (captureMode === 'pose-hold' && hasPose) {
          const hold = poseHoldRef.current.evaluate(lms, cameraSettings.poseHoldSec, nowMs, frame.aspect);
          setPoseHoldProgress(hold.progress);
          if (hold.triggered) {
            await captureSingleNow('pose-hold');
          }
        } else {
          setPoseHoldProgress(0);
        }
      } catch {
        // Ignore single dropped inference tick.
      } finally {
        busy = false;
      }
    };

    rafId = requestAnimationFrame(() => void tick());
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [
    cameraSettings.flash,
    cameraSettings.guideAudio,
    cameraSettings.poseHoldSec,
    cameraSettings.shutterAudio,
    captureMode,
    captureSingleNow,
    runBurst,
    runCaptureCountdown,
    kickArmed,
    running,
    saveCapturedBlob,
    setCaptureMode,
    setLatestSequence,
    targetConfig,
    techniqueGroup,
  ]);

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space' && running) {
        e.preventDefault();
        void handleManualShutter();
      } else if (e.key.toLowerCase() === 'm') {
        updateCameraSettings({ mirror: !cameraSettings.mirror });
      } else if (e.key.toLowerCase() === 'g') {
        updateCameraSettings({ showGrid: !cameraSettings.showGrid });
      } else if (e.key.toLowerCase() === 's') {
        updateCameraSettings({ showSkeleton: !cameraSettings.showSkeleton });
      } else if (e.key.toLowerCase() === 'f') {
        setImmersive((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cameraSettings.mirror, cameraSettings.showGrid, cameraSettings.showSkeleton, handleManualShutter, running, updateCameraSettings]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Sync immersive state when user presses Esc to exit native browser fullscreen
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setImmersive(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && immersive && !settingsOpen) {
        setImmersive(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onEsc);
    };
  }, [immersive, settingsOpen]);

  const exitFullscreen = useCallback(async () => {
    setImmersive(false);
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if already exited.
    }
  }, []);

  const toggleFullscreen = async () => {
    const next = !immersive;
    setImmersive(next);
    try {
      if (next && stageRef.current?.requestFullscreen) {
        await stageRef.current.requestFullscreen();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // iOS Safari falls back to CSS immersive mode automatically.
    }
  };

  const aspectStyle =
    cameraSettings.aspectRatio === 'auto'
      ? undefined
      : { aspectRatio: cameraSettings.aspectRatio.replace(':', ' / ') };

  const videoTransform = `scale(${zoomInfo.supported ? 1 : cameraSettings.zoom}) ${
    cameraSettings.mirror ? 'scaleX(-1)' : ''
  }`;


  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <div
        ref={stageRef}
        className={`${styles.stageShell} ${immersive ? styles.stageImmersive : ''}`}
        onClick={() => immersive && toggleControls()}
      >
        <div className={styles.videoFrame} style={aspectStyle}>
          <video
            ref={videoRef}
            className={styles.videoEl}
            playsInline
            muted
            autoPlay
            style={{
              display: running ? 'block' : 'none',
              transform: videoTransform,
            }}
          />

          {running && (
            <CameraOverlayCanvas
              videoRef={videoRef}
              landmarks={landmarks}
              handLandmarks={null}
              shutterProgress={captureMode === 'gesture' ? shutterProgress : null}
              targets={targets}
              settings={cameraSettings}
              armed={kickArmed || captureMode === 'kick'}
              triggeredTargetId={triggeredTargetId}
            />
          )}

          {!running && (
            <div className={styles.emptyCamera}>
              <Camera size={36} color="#9aa4b2" />
              <h2>TaekLink Photo Lab</h2>
              <p>
                Bật camera để chụp thủ công, đấm vào nút tròn trên video, bắt đòn chân tự động hoặc phân tích
                33 điểm mốc ngay trên thiết bị của bạn. Ảnh không tự động tải lên máy chủ.
              </p>
              {error && (
                <p style={{ color: '#fda4af', fontWeight: 600 }} role="alert">
                  {error}
                </p>
              )}
              <button type="button" className={styles.primaryBtn} disabled={starting} onClick={() => void startCamera()}>
                <Camera size={16} />
                {starting ? 'Đang mở camera...' : 'Bật camera'}
              </button>
            </div>
          )}

          {running && (
            <div
              className={`${styles.hudTopLeft} ${
                immersive && !controlsVisible ? styles.autoHideHidden : styles.autoHideVisible
              }`}
            >
              <span className={`${styles.statusPill} ${delegateLabel === 'GPU' ? styles.statusOk : ''}`}>
                Pose: {delegateLabel}
              </span>
              {kickArmed && <span className={`${styles.statusPill} ${styles.statusArmed}`}>Kick Mode sẵn sàng</span>}
              {lowLight && <span className={`${styles.statusPill} ${styles.statusWarn}`}>Ánh sáng yếu</span>}
              {framingWarning && <span className={`${styles.statusPill} ${styles.statusWarn}`}>{framingWarning}</span>}
            </div>
          )}

          {immersive && (
            <button
              type="button"
              className={styles.exitFullscreenBtn}
              onClick={(e) => {
                e.stopPropagation();
                void exitFullscreen();
              }}
              aria-label="Thu nhỏ"
              title="Thu nhỏ (Esc / F)"
            >
              <Minimize2 size={16} />
              <span>Thu nhỏ</span>
            </button>
          )}

          {countdown !== null && countdown > 0 && (
            <div className={styles.countdownBig} aria-live="assertive">
              {countdown}
            </div>
          )}

          {running && captureMode === 'gesture' && countdown === null && (
            <div className={styles.shutterHint}>
              {shutterProgress > 0
                ? `Giữ để bật chụp chân · ${Math.ceil((1 - shutterProgress) * 3)} giây`
                : 'Đấm rồi rút tay để đếm 3–2–1 · Giữ 3 giây để bật chụp chân'}
            </div>
          )}

          {captureMode === 'pose-hold' && poseHoldProgress > 0 && (
            <div className={styles.gestureBarWrap}>
              <div className={styles.gestureBarLabel}>
                <span>Giữ ổn định tư thế...</span>
                <span>{Math.round(poseHoldProgress * 100)}%</span>
              </div>
              <div className={styles.gestureTrack}>
                <div className={styles.gestureFillPhase1} style={{ width: `${poseHoldProgress * 100}%` }} />
              </div>
            </div>
          )}

          {flashKey > 0 && <div key={flashKey} className={styles.flashLayer} aria-hidden="true" />}
        </div>
      </div>

      {/* Control dock */}
      <div className={styles.controlDock} ref={controlsRef} onPointerDown={touchControls}>
        <div className={styles.modeRow}>
          <div className={styles.chipGroup} aria-label="Chế độ chụp">
            {CAPTURE_MODES.map((m) => (
              <button
                key={m}
                type="button"
                className={`${styles.chip} ${captureMode === m ? styles.chipActive : ''}`}
                onClick={() => {
                  cancelPendingCapture();
                  punchShutterRef.current.reset();
                  setShutterProgress(0);
                  setCaptureMode(m);
                  if (m !== 'kick') setKickArmed(false);
                }}
              >
                {CAPTURE_MODE_LABELS[m]}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <select
              className={styles.select}
              style={{ width: 'auto', minWidth: 145 }}
              aria-label="Folder lưu ảnh"
              value={activeAlbumId ?? ''}
              onChange={(e) => setActiveAlbumId(e.target.value || null)}
            >
              <option value="">Folder: Mặc định</option>
              <optgroup label="10 tấn (Stances)">
                {albums
                  .filter((a) => a.category === 'stance')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Đòn chân (Kicks)">
                {albums
                  .filter((a) => a.category === 'kick')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </optgroup>
              {albums.some((a) => !a.category || a.category === 'custom') && (
                <optgroup label="Tùy chỉnh">
                  {albums
                    .filter((a) => !a.category || a.category === 'custom')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>

        <div className={styles.shutterRow}>
          <div className={styles.chipGroup}>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => (running ? stopCamera() : void startCamera())}
              title={running ? 'Tắt camera' : 'Bật camera'}
            >
              {running ? <CameraOff size={16} /> : <Camera size={16} />}
            </button>
            <button
              type="button"
              className={styles.iconBtn}
              disabled={!running}
              onClick={() => void startCamera(facing === 'user' ? 'environment' : 'user', '')}
              title="Đổi camera trước/sau"
            >
              <RefreshCw size={16} />
            </button>
            <button
              type="button"
              className={`${styles.iconBtn} ${cameraSettings.mirror ? styles.iconBtnActive : ''}`}
              onClick={() => updateCameraSettings({ mirror: !cameraSettings.mirror })}
              title="Phản chiếu (M)"
            >
              <FlipHorizontal size={16} />
            </button>
            <button
              type="button"
              className={`${styles.iconBtn} ${cameraSettings.showGrid ? styles.iconBtnActive : ''}`}
              onClick={() => updateCameraSettings({ showGrid: !cameraSettings.showGrid })}
              title="Lưới căn chỉnh (G)"
            >
              <Grid size={16} />
            </button>
            <button
              type="button"
              className={`${styles.iconBtn} ${cameraSettings.guideAudio ? styles.iconBtnActive : ''}`}
              onClick={() => updateCameraSettings({ guideAudio: !cameraSettings.guideAudio })}
              title="Âm thanh hướng dẫn"
            >
              {cameraSettings.guideAudio ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
          </div>

          <button
            type="button"
            className={styles.shutterBtn}
            disabled={!running || countdown !== null}
            onClick={() => void handleManualShutter()}
            aria-label="Chụp ảnh"
            title="Chụp ảnh (Space)"
          >
            <Camera size={24} />
          </button>

          <div className={styles.chipGroup}>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => setSettingsOpen(true)}
              title="Thiết lập nâng cao"
            >
              <Settings size={16} />
              <span>Cài đặt</span>
            </button>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => void toggleFullscreen()}
              title="Toàn màn hình (F)"
            >
              {immersive ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
          </div>
        </div>
      </div>

      {/* Best Shot Candidate Strip */}
      {candidates && candidates.list.length > 0 && (
        <div className={styles.candidateStrip}>
          <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 13 }}>Ảnh ứng viên Best Shot ({candidates.list.length} frame)</strong>
            <button
              type="button"
              className={styles.miniBtn}
              onClick={() => {
                candidates.urls.forEach((u) => URL.revokeObjectURL(u));
                setCandidates(null);
              }}
            >
              Đóng
            </button>
          </div>
          {candidates.list.map((c, idx) => (
            <button
              key={c.id}
              type="button"
              className={styles.photoCard}
              style={{ width: 92, cursor: 'pointer', padding: 0 }}
              onClick={async () => {
                await saveCapturedBlob(c.blob, c.width, c.height, {
                  mode: 'kick',
                  landmarks: c.landmarks,
                  world: c.worldLandmarks,
                  isBestShot: true,
                  bestShotScore: Math.round(c.score * 100),
                });
                toast.success(`Đã lưu ứng viên #${idx + 1} (${Math.round(c.score * 100)}đ)`);
              }}
            >
              <img src={candidates.urls[idx]} alt={`Ứng viên ${idx + 1}`} style={{ width: '100%', height: 64, objectFit: 'cover' }} />
              <span style={{ fontSize: 11, padding: '2px 4px' }}>#{idx + 1} · {Math.round(c.score * 100)}</span>
            </button>
          ))}
        </div>
      )}

      <CameraSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        devices={devices}
        selectedDeviceId={selectedDeviceId}
        onSelectDevice={(id) => {
          setSelectedDeviceId(id);
          if (running) void startCamera(facing, id);
        }}
        zoomSupported={zoomInfo.supported}
        zoomRange={{ min: zoomInfo.min, max: zoomInfo.max, step: zoomInfo.step }}
      />
    </div>
  );
}
