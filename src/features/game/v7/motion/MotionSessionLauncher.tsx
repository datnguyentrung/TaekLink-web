import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  createMediaPipePoseAdapter,
  defaults as motionDefaults,
  mapMotionIdToExercise,
  MOTION_ID_TO_EXERCISE,
  startMotionSession,
  type LiveMotionUpdate,
  type MotionSessionHandle,
  type PoseDetector,
} from '../../../motion-core';
import { createIdempotencyKey } from '../api/v7-mission.api';
import type {
  FinishMissionAttemptRequest,
  MissionResult,
  MotionSessionLauncherProps,
} from '../contracts/v7-mission.contracts';
import { MissionIntroView, MOTION_DISPLAY_META } from './MissionIntroView';
import { MissionPlayHud, type PlayQualityStatus } from './MissionPlayHud';
import { MissionPrepView, type PrepFramingStatus } from './MissionPrepView';
import { MissionResultView } from './MissionResultView';
import { MotionOverlayCanvas } from './MotionOverlayCanvas';
import {
  createChallengeEngine,
  type ChallengeEngine,
  type ChallengeSnapshot,
} from './challenge-engine';
import {
  MotionSfxController,
  createMotionPopup,
  getDefaultReducedMotion,
  pruneMotionPopups,
  type MotionFeedbackPopup,
  type TargetVisualState,
} from './motion-vfx-sfx';
import { resolveProductionPoseAssets } from './production-pose-assets';

type LauncherStage = 'INTRO' | 'PREP' | 'PLAY' | 'RESULT';

export interface MotionSessionLauncherExtendedProps extends MotionSessionLauncherProps {
  /** Optional backend-confirmed result passed down after `onComplete` resolves. */
  confirmedResult?: MissionResult | null;
  remainingQuota?: number;
  maxQuota?: number;
  rewardPreview?: { coins?: number; exp?: number };
}

function mapIssueToFramingStatus(
  update: LiveMotionUpdate | null,
  hasCountdown: boolean
): PrepFramingStatus {
  if (hasCountdown) return 'COUNTDOWN';
  if (!update) return 'SEARCHING';
  if (update.status === 'calibrating' && !update.sample.issue) return 'READY';
  const issue = (update.sample.issue || '').toLowerCase();
  if (issue.includes('close') || issue.includes('gần')) return 'TOO_CLOSE';
  if (issue.includes('far') || issue.includes('xa')) return 'TOO_FAR';
  if (issue.includes('front') || issue.includes('xoay') || issue.includes('side')) {
    return 'FACE_FRONT';
  }
  if (issue) return 'UNCLEAR';
  return 'SEARCHING';
}

function mapQualityStatus(update: LiveMotionUpdate | null): PlayQualityStatus {
  if (!update) return 'GOOD';
  if (update.status === 'tracking_lost') return 'LOST';
  if (update.sample.issue) return 'UNSTABLE';
  return 'GOOD';
}

export function MotionSessionLauncher(props: MotionSessionLauncherExtendedProps) {
  const {
    attempt,
    challengeConfig,
    flags,
    onHeartbeat,
    onComplete,
    onRetry,
    onCancel,
    onFallbackQuiz,
    confirmedResult = null,
    remainingQuota,
    maxQuota,
    rewardPreview,
  } = props;

  const meta = MOTION_DISPLAY_META[challengeConfig.motionId];
  const missionTitle = meta?.title ?? 'Vận động';

  const [stage, setStage] = useState<LauncherStage>('INTRO');
  const [cameraBlockedNotice, setCameraBlockedNotice] = useState<string | null>(null);
  const [framingStatus, setFramingStatus] = useState<PrepFramingStatus>('SEARCHING');
  const [guidanceText, setGuidanceText] = useState<string | undefined>(undefined);
  const [countdownValue, setCountdownValue] = useState<number | null>(null);
  const [readyProgress, setReadyProgress] = useState(0);

  const [snapshot, setSnapshot] = useState<ChallengeSnapshot | null>(null);
  const [latestUpdate, setLatestUpdate] = useState<LiveMotionUpdate | null>(null);
  const [targetVisualState, setTargetVisualState] = useState<TargetVisualState>('IDLE');
  const [popups, setPopups] = useState<MotionFeedbackPopup[]>([]);
  const [muted, setMuted] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => getDefaultReducedMotion());

  const [verifying, setVerifying] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  // Keep the same decoder and video frame callbacks when PREP switches to PLAY.
  const mountVideo = useCallback((host: HTMLDivElement | null) => {
    if (!host) return;
    const video = videoRef.current ?? document.createElement('video');
    video.muted = video.autoplay = video.playsInline = true;
    video.className = 'h-full w-full -scale-x-100 object-cover';
    videoRef.current = video;
    host.appendChild(video);
    if (video.srcObject) void video.play().catch(() => {});
  }, []);
  const sessionRef = useRef<MotionSessionHandle | null>(null);
  const poseRef = useRef<PoseDetector | null>(null);
  const engineRef = useRef<ChallengeEngine | null>(null);
  const sfxRef = useRef<MotionSfxController | null>(null);
  const processedEventsRef = useRef(0);
  const sessionStartMsRef = useRef<number>(0);
  const prevCountdownRef = useRef<number | null>(null);

  // Duplicate-finish guard refs
  const finishSubmittedRef = useRef(false);
  const finishInFlightRef = useRef(false);
  const pendingPayloadRef = useRef<FinishMissionAttemptRequest | null>(null);
  const finishIdempotencyKeyRef = useRef<string>(
    createIdempotencyKey(`finish:${attempt.attemptId}`)
  );

  if (!sfxRef.current) {
    sfxRef.current = new MotionSfxController(muted);
  }

  const flashTimer = useRef<number | undefined>(undefined);
  const clearFlashSoon = () => {
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setTargetVisualState('IDLE'), 220);
  };

  const stopCameraRuntime = useCallback(() => {
    window.clearTimeout(flashTimer.current);
    engineRef.current = null;
    try {
      sessionRef.current?.stop();
    } catch {
      // ignore
    }
    sessionRef.current = null;
    try {
      poseRef.current?.close();
    } catch {
      // ignore
    }
    poseRef.current = null;
    const videoEl = videoRef.current;
    if (videoEl?.srcObject) {
      const stream = videoEl.srcObject as MediaStream;
      stream.getTracks().forEach((t) => t.stop());
      videoEl.srcObject = null;
    }
  }, []);

  const submitFinishWithGuard = useCallback(
    async (payload: FinishMissionAttemptRequest) => {
      if (finishSubmittedRef.current || finishInFlightRef.current) {
        return;
      }
      finishInFlightRef.current = true;
      pendingPayloadRef.current = payload;
      setVerifying(true);
      setFinishError(null);
      try {
        await onComplete(payload);
        finishSubmittedRef.current = true;
        sfxRef.current?.play(
          payload.validCount >= challengeConfig.targetCount ? 'VICTORY' : 'FAILURE'
        );
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Không thể gửi kết quả lên máy chủ. Vui lòng thử lại.';
        setFinishError(msg);
      } finally {
        finishInFlightRef.current = false;
        setVerifying(false);
      }
    },
    [challengeConfig.targetCount, onComplete]
  );

  const finalizePlaySession = useCallback(
    (finalSnapshot: ChallengeSnapshot) => {
      stopCameraRuntime();
      const totalElapsed = Math.max(1000, Math.round(finalSnapshot.elapsedMs || 1000));
      setElapsedMs(totalElapsed);
      setStage('RESULT');

      const payload: FinishMissionAttemptRequest = {
        leaseToken: attempt.lease.leaseToken,
        deviceId: attempt.lease.deviceId,
        algorithmVersion: attempt.algorithmVersion,
        validCount: finalSnapshot.validCount,
        missCount: finalSnapshot.missCount,
        maxCombo: finalSnapshot.maxCombo,
        qualityFactor: finalSnapshot.qualityFactor,
        clientElapsedMs: totalElapsed,
        eventsSummary: finalSnapshot.eventsSummary,
        idempotencyKey: finishIdempotencyKeyRef.current,
      };
      void submitFinishWithGuard(payload);
    },
    [attempt, stopCameraRuntime, submitFinishWithGuard]
  );

  // Stop camera immediately if tab becomes hidden
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && (stage === 'PREP' || stage === 'PLAY')) {
        stopCameraRuntime();
        void onCancel({
          leaseToken: attempt.lease.leaseToken,
          deviceId: attempt.lease.deviceId,
          reason: 'BACKGROUNDED',
          clientElapsedMs: Math.max(0, Date.now() - sessionStartMsRef.current),
        }).catch(() => {});
        setStage('INTRO');
        setCameraBlockedNotice('Camera đã tự động dừng khi chuyển tab để bảo vệ quyền riêng tư.');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [attempt.lease.deviceId, attempt.lease.leaseToken, onCancel, stage, stopCameraRuntime]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopCameraRuntime();
      sfxRef.current?.dispose();
    };
  }, [stopCameraRuntime]);

  const heartbeat = useEffectEvent(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    try {
      const response = await onHeartbeat({
        leaseToken: attempt.lease.leaseToken,
        deviceId: attempt.lease.deviceId,
        clientElapsedMs: Date.now() - sessionStartMsRef.current,
      });
      if (response.serverExpired && engineRef.current === engine) {
        stopCameraRuntime();
        setStage('INTRO');
        setCameraBlockedNotice('Lượt tập đã hết hạn. Hãy quay lại danh sách nhiệm vụ.');
      }
    } catch {
      // Keep local scoring alive. Finish must still be verified by the server.
    }
  });

  // Periodic heartbeat during PREP / PLAY
  useEffect(() => {
    if (stage !== 'PREP' && stage !== 'PLAY') return;
    const timer = window.setInterval(() => void heartbeat(), 15_000);
    return () => window.clearInterval(timer);
  }, [stage]);

  // Challenge timer tick during PLAY
  useEffect(() => {
    if (stage !== 'PLAY') return;
    const tickId = window.setInterval(() => {
      const engine = engineRef.current;
      if (!engine) return;
      const now = performance.now();
      const nextSnap = engine.tick(now);
      setSnapshot(nextSnap);
      setElapsedMs(nextSnap.elapsedMs);
      setPopups((prev) => pruneMotionPopups(prev, Date.now()));

      if (nextSnap.status === 'PASSED' || nextSnap.status === 'FAILED') {
        finalizePlaySession(nextSnap);
      }
    }, 100);
    return () => window.clearInterval(tickId);
  }, [finalizePlaySession, stage]);

  const startLiveSession = useCallback(async () => {
    if (engineRef.current || finishInFlightRef.current) return;
    sfxRef.current?.unlock();
    setCameraBlockedNotice(null);
    setFinishError(null);
    finishSubmittedRef.current = false;
    finishInFlightRef.current = false;
    pendingPayloadRef.current = null;
    finishIdempotencyKeyRef.current = createIdempotencyKey(`finish:${attempt.attemptId}`);
    processedEventsRef.current = 0;
    prevCountdownRef.current = null;
    sessionStartMsRef.current = Date.now();

    const engine = createChallengeEngine(challengeConfig, { autoStart: false });
    engineRef.current = engine;
    setSnapshot(engine.getSnapshot());
    setStage('PREP');
    setFramingStatus('SEARCHING');

    try {
      const assetCfg = resolveProductionPoseAssets();
      const pose = await createMediaPipePoseAdapter({
        modelAssetPath: assetCfg.modelAssetPath,
        wasmRoot: assetCfg.wasmRoot,
      });
      if (engineRef.current !== engine) {
        pose.close();
        return;
      }
      poseRef.current = pose;

      const videoEl = videoRef.current;
      if (!videoEl) {
        throw new Error('Không tìm thấy khung hình camera.');
      }

      const exercise = mapMotionIdToExercise(challengeConfig.motionId);
      const motionCfg = motionDefaults(exercise, 'front');
      if (typeof challengeConfig.targetZone === 'number') {
        motionCfg.target = challengeConfig.targetZone;
      }

      let playing = false;
      const handle = startMotionSession({
        video: videoEl,
        config: motionCfg,
        pose,
        facingMode: 'user',
        calibrationMs: 3000,
        onUpdate: (update) => {
          if (engineRef.current !== engine) return;
          setLatestUpdate(update);
          const hasCountdown =
            typeof update.countdown === 'number' && update.countdown > 0;

          if (update.status === 'calibrating' || (!playing && update.status === 'tracking_lost')) {
            const nextFraming = mapIssueToFramingStatus(update, hasCountdown);
            setFramingStatus(nextFraming);
            setGuidanceText(update.prompt || update.sample.feedback || undefined);
            if (hasCountdown && update.countdown !== prevCountdownRef.current) {
              prevCountdownRef.current = update.countdown ?? null;
              setCountdownValue(update.countdown ?? null);
              sfxRef.current?.play('COUNTDOWN_TICK');
            } else if (!hasCountdown) {
              setCountdownValue(null);
              setReadyProgress(nextFraming === 'READY' ? 0.75 : 0.2);
            }
            return;
          }

          if (update.status === 'active') {
            if (!playing) {
              playing = true;
              sfxRef.current?.play('COUNTDOWN_GO');
              engine.start(performance.now());
              setStage('PLAY');
            }

            if (update.events.length > processedEventsRef.current) {
              const fresh = update.events.slice(processedEventsRef.current);
              processedEventsRef.current = update.events.length;
              for (const ev of fresh) {
                const step = engine.pushEvent(ev, performance.now());
                setSnapshot(step.snapshot);
                if (step.feedback === 'HIT') {
                  const isPerfect = ev.qualityScore >= 0.85;
                  const isCombo = step.snapshot.combo >= 3;
                  setTargetVisualState('HIT_BURST');
                  clearFlashSoon();
                  setPopups((p) => [
                    ...p.slice(-3),
                    createMotionPopup(
                      isPerfect ? 'PERFECT' : isCombo ? 'COMBO' : 'PLUS_ONE',
                      step.snapshot.combo
                    ),
                  ]);
                  sfxRef.current?.play(isPerfect ? 'PERFECT' : isCombo ? 'COMBO' : 'HIT');
                } else if (step.feedback === 'MISS' || step.feedback === 'FALSE_START') {
                  setTargetVisualState('MISS_FLASH');
                  clearFlashSoon();
                  setPopups((p) => [...p.slice(-3), createMotionPopup('MISS')]);
                  sfxRef.current?.play('MISS');
                }
                if (step.snapshot.status === 'PASSED' || step.snapshot.status === 'FAILED') {
                  finalizePlaySession(step.snapshot);
                  return;
                }
              }
            }
          }
        },
      });

      sessionRef.current = handle;
      void handle.finished.catch((err) => {
        if (sessionRef.current !== handle) return;
        if (engineRef.current !== engine) return;
        const msg =
          err instanceof Error ? err.message : 'Không thể truy cập camera trước.';
        setCameraBlockedNotice(msg);
        stopCameraRuntime();
        setStage('INTRO');
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Không thể khởi động camera AI.';
      setCameraBlockedNotice(msg);
      stopCameraRuntime();
      setStage('INTRO');
    }
  }, [attempt.attemptId, challengeConfig, finalizePlaySession, stopCameraRuntime]);

  const handleCancelSession = useCallback(async () => {
    stopCameraRuntime();
    try {
      await onCancel({
        leaseToken: attempt.lease.leaseToken,
        deviceId: attempt.lease.deviceId,
        reason: 'USER_EXIT',
        clientElapsedMs: sessionStartMsRef.current ? Date.now() - sessionStartMsRef.current : attempt.accountedElapsedMs,
      });
    } catch {
      // Ignore cancel network errors on exit
    }
  }, [attempt.lease.deviceId, attempt.lease.leaseToken, onCancel, stopCameraRuntime]);

  const handleRetrySession = useCallback(async () => {
    try {
      await onRetry({
        leaseToken: attempt.lease.leaseToken,
        deviceId: attempt.lease.deviceId,
        reason: 'USER_RETRY',
        clientElapsedMs: Date.now() - sessionStartMsRef.current,
      });
      await startLiveSession();
    } catch (err) {
      setCameraBlockedNotice(
        err instanceof Error ? err.message : 'Không thể thử lại lúc này.'
      );
    }
  }, [attempt.lease.deviceId, attempt.lease.leaseToken, elapsedMs, onRetry, startLiveSession]);

  const leaveForQuiz = () => {
    stopCameraRuntime();
    onFallbackQuiz?.();
  };

  const cameraSlotNode = useMemo(
    () => (
      <div className="relative h-full w-full overflow-hidden bg-slate-950">
        <div ref={mountVideo} className="h-full w-full" />
        <MotionOverlayCanvas
          landmarks={latestUpdate?.sample.points ?? latestUpdate?.frame.people[0]}
          videoWidth={videoRef.current?.videoWidth || 720}
          videoHeight={videoRef.current?.videoHeight || 1280}
          mirror={true}
          fit="cover"
          targetY={latestUpdate?.sample.targetY ?? challengeConfig.targetZone ?? null}
          reached={latestUpdate?.sample.reached ?? false}
          activeJoint={latestUpdate?.sample.joint}
          phase={latestUpdate?.sample.phase}
          hasIssue={Boolean(latestUpdate?.sample.issue)}
          reducedMotion={reducedMotion}
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
      </div>
    ),
    [challengeConfig.targetZone, latestUpdate, reducedMotion, mountVideo]
  );

  // Feature-flag gate: render safe fallback quiz notice when AI camera is disabled
  if (!flags.aiCameraEnabled || !MOTION_ID_TO_EXERCISE[challengeConfig.motionId]) {
    return (
      <div
        data-testid="motion-launcher-camera-disabled"
        className="min-w-0 w-full max-w-full space-y-3"
      >
        <p>Camera chưa khả dụng cho nhiệm vụ này.</p>
        <button type="button" className="w-full min-h-12" onClick={leaveForQuiz}>Luyện Quiz</button>
        <button type="button" className="w-full min-h-12" onClick={handleCancelSession}>Quay lại</button>
      </div>
    );
  }

  return (
    <div
      data-testid="motion-session-launcher"
      data-frame-ms={latestUpdate?.frame.t}
      data-inference-ms={latestUpdate?.frame.latency}
      className="min-w-0 w-full max-w-full overflow-x-clip"
    >
      {cameraBlockedNotice && stage === 'INTRO' && (
        <div
          role="alert"
          className="mb-2.5 rounded-xl border border-amber-400/50 bg-amber-950/70 p-2.5 text-xs text-amber-100"
        >
          {cameraBlockedNotice}
          <button type="button" className="block min-h-12" onClick={handleRetrySession}>Thử lại</button>
        </div>
      )}

      {stage === 'INTRO' && (
        <MissionIntroView
          attempt={attempt}
          challengeConfig={challengeConfig}
          missionName={missionTitle}
          rewardPreview={rewardPreview}
          remainingQuota={remainingQuota}
          maxQuota={maxQuota}
          onStart={() => void startLiveSession()}
          onBack={() => void handleCancelSession()}
          onFallbackQuiz={leaveForQuiz}
        />
      )}

      {stage === 'PREP' && (
        <MissionPrepView
          missionTitle={missionTitle}
          framingStatus={framingStatus}
          guidanceText={guidanceText}
          countdownValue={countdownValue}
          readyProgress={readyProgress}
          reducedMotion={reducedMotion}
          cameraSlot={cameraSlotNode}
          onCancel={() => void handleCancelSession()}
          onFallbackQuiz={leaveForQuiz}
        />
      )}

      {stage === 'PLAY' && snapshot && (
        <MissionPlayHud
          missionTitle={missionTitle}
          validCount={snapshot.validCount}
          targetCount={challengeConfig.targetCount}
          timeLeftSec={snapshot.remainingMs / 1000}
          combo={snapshot.combo}
          missCount={snapshot.missCount}
          missLimit={challengeConfig.missLimit}
          activeCueSide={
            snapshot.currentCue?.side === 'LEFT' || snapshot.currentCue?.side === 'RIGHT'
              ? snapshot.currentCue.side
              : null
          }
          qualityStatus={mapQualityStatus(latestUpdate)}
          feedbackText={latestUpdate?.sample.feedback ?? latestUpdate?.prompt ?? null}
          targetVisualState={targetVisualState}
          popups={popups}
          muted={muted}
          reducedMotion={reducedMotion}
          onToggleMute={() => {
            setMuted((m) => {
              const next = !m;
              sfxRef.current?.setMuted(next);
              return next;
            });
          }}
          onToggleReducedMotion={() => setReducedMotion((r) => !r)}
          onCancel={() => void handleCancelSession()}
          cameraSlot={cameraSlotNode}
        />
      )}

      {stage === 'RESULT' && (
        <MissionResultView
          missionTitle={missionTitle}
          validCount={snapshot?.validCount ?? 0}
          targetCount={challengeConfig.targetCount}
          elapsedMs={elapsedMs}
          maxCombo={snapshot?.maxCombo ?? 0}
          qualityFactor={snapshot?.qualityFactor ?? 0}
          verifying={verifying}
          result={confirmedResult}
          remainingQuota={remainingQuota}
          maxQuota={maxQuota}
          errorMsg={finishError}
          allowRetry={!pendingPayloadRef.current && !confirmedResult?.passed && !verifying}
          onRetry={() => void handleRetrySession()}
          onResubmit={
            pendingPayloadRef.current
              ? () => void submitFinishWithGuard(pendingPayloadRef.current!)
              : undefined
          }
          onClose={() => void handleCancelSession()}
          onFallbackQuiz={pendingPayloadRef.current ? undefined : leaveForQuiz}
        />
      )}
    </div>
  );
}
