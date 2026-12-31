import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ban, FileArchive, Info, Play, RefreshCw, RotateCcw, Video, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { VideoDropzone } from '../VideoDropzone';
import { PoseVideoStage } from '../shared/PoseVideoStage';
import { ResizableSplitLayout } from '../shared/ResizableSplitLayout';
import { exportDatasetZipFromInference } from '../../inference/export-dataset-frames';
import { fetchInferenceModels } from '../../inference/model-ws-client';
import { MultiModelOrchestrator } from '../../inference/multi-model-orchestrator';
import { upsertEvent } from '../../inference/timeline-reconciler';
import {
  INFERENCE_SAMPLING_FPS,
  type FramePrediction,
  type ModelMetadata,
  type ModelRunState,
  type StreamLandmarkFrame,
} from '../../inference/types';
import type { PoseDelegate, PoseModelVariant } from '../../types';
import { ModelPredictionSidebar } from './ModelPredictionSidebar';
import { ModelPredictionTimeline } from './ModelPredictionTimeline';
import { ModelSelectorDropdown } from './ModelSelectorDropdown';
import styles from '../../styles/photoLab.module.scss';

interface MultiModelInferenceWorkspaceProps {
  modelVariant: PoseModelVariant;
  delegate: PoseDelegate;
}

function createInitialModelState(meta: ModelMetadata): ModelRunState {
  return {
    modelId: meta.model_id,
    enabled: meta.ready,
    metadata: meta,
    wsStatus: 'idle',
    backpressure: 'ok',
    queuedBatches: 0,
    inFlightBatches: 0,
    progress: null,
    summary: null,
    error: meta.error,
    predictions: [],
    events: [],
    avgE2eMs: 0,
    latestLatencyMs: 0,
  };
}

export function MultiModelInferenceWorkspace({
  modelVariant,
  delegate,
}: MultiModelInferenceWorkspaceProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const orchestratorRef = useRef<MultiModelOrchestrator | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const framesRef = useRef<StreamLandmarkFrame[]>([]);
  const pendingPredsRef = useRef<Record<string, FramePrediction[]>>({});
  const e2eSumsRef = useRef<Record<string, { sum: number; count: number }>>({});

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);

  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelsLoadError, setModelsLoadError] = useState<string | null>(null);
  const [modelStates, setModelStates] = useState<ModelRunState[]>([]);
  const [activeModelId, setActiveModelId] = useState<string>('');

  const [running, setRunning] = useState(false);
  const [extractedCount, setExtractedCount] = useState(0);
  const [estimatedFrames, setEstimatedFrames] = useState(0);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  const loadModels = useCallback(async () => {
    setModelsLoading(true);
    setModelsLoadError(null);
    try {
      const list = await fetchInferenceModels();
      setModelStates(list.map(createInitialModelState));
      if (list.length > 0) {
        setActiveModelId((prev) =>
          list.some((m) => m.model_id === prev) ? prev : list[0].model_id,
        );
      }
    } catch (err) {
      setModelsLoadError(
        err instanceof Error ? err.message : 'Không kết nối được Backend Python inference.',
      );
    } finally {
      setModelsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadModels();
    return () => {
      abortRef.current?.abort();
      orchestratorRef.current?.closeAll();
    };
  }, [loadModels]);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  // Flush batched prediction updates every 120ms while extraction or any WS is active
  const anyModelStreaming = useMemo(
    () =>
      modelStates.some(
        (m) => m.wsStatus === 'streaming' || m.wsStatus === 'ready' || m.wsStatus === 'connecting',
      ),
    [modelStates],
  );

  useEffect(() => {
    if (!running && !anyModelStreaming) return;
    const timer = setInterval(() => {
      const pending = pendingPredsRef.current;
      const keys = Object.keys(pending);
      if (keys.length === 0) return;

      const snapshot: Record<string, FramePrediction[]> = {};
      for (const k of keys) {
        if (pending[k].length > 0) {
          snapshot[k] = pending[k].splice(0);
        }
      }
      if (Object.keys(snapshot).length === 0) return;

      setModelStates((prev) =>
        prev.map((m) => {
          const incoming = snapshot[m.modelId];
          if (!incoming || incoming.length === 0) return m;
          const e2e = e2eSumsRef.current[m.modelId];
          return {
            ...m,
            predictions: [...m.predictions, ...incoming],
            avgE2eMs: e2e && e2e.count > 0 ? e2e.sum / e2e.count : m.avgE2eMs,
          };
        }),
      );
      setExtractedCount(framesRef.current.length);
    }, 120);

    return () => clearInterval(timer);
  }, [anyModelStreaming, running]);

  const handleSelectVideo = (file: File) => {
    abortRef.current?.abort();
    orchestratorRef.current?.closeAll();
    framesRef.current = [];
    pendingPredsRef.current = {};
    e2eSumsRef.current = {};
    setVideoFile(file);
    setVideoUrl(URL.createObjectURL(file));
    setDurationSec(0);
    setCurrentTimeSec(0);
    setIsPlaying(false);
    setExtractedCount(0);
    setEstimatedFrames(0);
    setGlobalError(null);
    setModelStates((prev) =>
      prev.map((m) => ({
        ...createInitialModelState(m.metadata),
        enabled: m.enabled,
      })),
    );
  };

  const handleReset = () => {
    abortRef.current?.abort();
    orchestratorRef.current?.closeAll();
    framesRef.current = [];
    pendingPredsRef.current = {};
    e2eSumsRef.current = {};
    setRunning(false);
    setExtractedCount(0);
    setGlobalError(null);
    setModelStates((prev) =>
      prev.map((m) => ({
        ...createInitialModelState(m.metadata),
        enabled: m.enabled,
      })),
    );
  };

  const handleStart = async () => {
    if (!videoUrl || running) return;
    const enabledIds = modelStates.filter((m) => m.enabled).map((m) => m.modelId);
    if (enabledIds.length === 0) {
      setGlobalError('Hãy bật ít nhất một model trước khi chạy inference.');
      return;
    }

    handleReset();
    const controller = new AbortController();
    abortRef.current = controller;
    const orchestrator = new MultiModelOrchestrator();
    orchestratorRef.current = orchestrator;
    const sessionId = `lab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    setRunning(true);
    setGlobalError(null);

    const estimatedTotal =
      durationSec > 0 ? Math.max(1, Math.floor(durationSec * INFERENCE_SAMPLING_FPS) + 1) : 0;

    try {
      const result = await orchestrator.run({
        sessionId,
        videoUrl,
        videoId: videoFile?.name ?? 'video',
        samplingFps: INFERENCE_SAMPLING_FPS,
        totalEstimatedFrames: estimatedTotal,
        modelVariant,
        delegate,
        enabledModelIds: enabledIds,
        signal: controller.signal,
        onExtractorMeta: (info) => {
          setEstimatedFrames(info.estimatedFrames);
          setDurationSec((d) => d || info.durationSec);
        },
        onFrameExtracted: (frame) => {
          framesRef.current.push(frame);
        },
        modelCallbacks: {
          onStatusChange: (modelId, wsStatus) => {
            setModelStates((prev) =>
              prev.map((m) => (m.modelId === modelId ? { ...m, wsStatus } : m)),
            );
          },
          onMetadata: (modelId, metadata) => {
            setModelStates((prev) =>
              prev.map((m) => (m.modelId === modelId ? { ...m, metadata } : m)),
            );
          },
          onPrediction: (modelId, pred) => {
            (pendingPredsRef.current[modelId] ??= []).push(...pred.frames);
            if (pred.latency.e2e_ms !== undefined) {
              const bucket = e2eSumsRef.current[modelId] ?? { sum: 0, count: 0 };
              bucket.sum += pred.latency.e2e_ms;
              bucket.count += 1;
              e2eSumsRef.current[modelId] = bucket;
            }
            setModelStates((prev) =>
              prev.map((m) =>
                m.modelId === modelId
                  ? { ...m, latestLatencyMs: pred.latency.inference_ms }
                  : m,
              ),
            );
          },
          onEvent: (modelId, event) => {
            setModelStates((prev) =>
              prev.map((m) =>
                m.modelId === modelId ? { ...m, events: upsertEvent(m.events, event) } : m,
              ),
            );
          },
          onProgress: (modelId, progress) => {
            setModelStates((prev) =>
              prev.map((m) => (m.modelId === modelId ? { ...m, progress } : m)),
            );
          },
          onBackpressure: (modelId, info) => {
            setModelStates((prev) =>
              prev.map((m) => (m.modelId === modelId ? { ...m, ...info } : m)),
            );
          },
          onCompleted: (modelId, summary) => {
            const flushed = pendingPredsRef.current[modelId]?.splice(0) ?? [];
            const e2e = e2eSumsRef.current[modelId];
            setModelStates((prev) =>
              prev.map((m) =>
                m.modelId === modelId
                  ? {
                      ...m,
                      summary,
                      predictions:
                        flushed.length > 0 ? [...m.predictions, ...flushed] : m.predictions,
                      avgE2eMs: e2e && e2e.count > 0 ? e2e.sum / e2e.count : m.avgE2eMs,
                    }
                  : m,
              ),
            );
          },
          onError: (modelId, message) => {
            setModelStates((prev) =>
              prev.map((m) => (m.modelId === modelId ? { ...m, error: message } : m)),
            );
          },
        },
      });
      setExtractedCount(result.totalFrames);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setGlobalError(err instanceof Error ? err.message : 'Có lỗi khi chạy inference.');
      }
    } finally {
      setRunning(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    orchestratorRef.current?.cancelAll();
    setRunning(false);
  };

  const activeModel = useMemo(
    () => modelStates.find((m) => m.modelId === activeModelId) ?? modelStates[0] ?? null,
    [activeModelId, modelStates],
  );

  const maxFrameIndex = useMemo(() => {
    if (framesRef.current.length > 0) return framesRef.current.length - 1;
    if (estimatedFrames > 0) return estimatedFrames - 1;
    return Math.max(0, Math.floor(durationSec * INFERENCE_SAMPLING_FPS));
  }, [durationSec, estimatedFrames, extractedCount]);

  const currentFrameIndex = useMemo(() => {
    const idx = Math.round(currentTimeSec * INFERENCE_SAMPLING_FPS);
    return Math.max(0, Math.min(maxFrameIndex, idx));
  }, [currentTimeSec, maxFrameIndex]);

  const currentPoseFrame = framesRef.current[currentFrameIndex] ?? null;

  const seekToFrame = useCallback(
    (frameIdx: number) => {
      const clamped = Math.max(0, Math.min(maxFrameIndex, frameIdx));
      const sec = clamped / Math.max(1, INFERENCE_SAMPLING_FPS);
      if (videoRef.current) videoRef.current.currentTime = sec;
      setCurrentTimeSec(sec);
    },
    [maxFrameIndex],
  );

  const handlePlaybackRateChange = useCallback((rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setIsPlaying(true)).catch(() => undefined);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  }, []);

  // Keyboard shortcuts: ArrowLeft/Right step video playhead ONLY (prevent horizontal chart scrolling), Space toggles play
  useEffect(() => {
    if (!videoUrl) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (tag === 'INPUT') {
          const inputType = (target as HTMLInputElement).type;
          if (inputType !== 'checkbox' && inputType !== 'button') return;
        }
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        if (videoRef.current && !videoRef.current.paused) {
          videoRef.current.pause();
          setIsPlaying(false);
        }
        const delta = (event.shiftKey ? 5 : 1) * (event.key === 'ArrowRight' ? 1 : -1);
        seekToFrame(currentFrameIndex + delta);
      } else if (event.code === 'Space') {
        event.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentFrameIndex, seekToFrame, togglePlay, videoUrl]);

  const canExportZip = Boolean(
    activeModel &&
      framesRef.current.length > 0 &&
      activeModel.predictions.length > 0,
  );

  const handleExportDatasetZip = () => {
    if (!activeModel || !canExportZip) return;
    exportDatasetZipFromInference({
      model: activeModel,
      frames: framesRef.current,
      videoFileName: videoFile?.name,
    });
  };

  useEffect(() => {
    if (!infoOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInfoOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [infoOpen]);

  const activeProgressPct = useMemo(() => {
    if (!activeModel) return 0;
    if (activeModel.wsStatus === 'completed') return 100;
    if (activeModel.progress && activeModel.progress.percent > 0) {
      return Math.min(100, Math.round(activeModel.progress.percent));
    }
    const processed = activeModel.progress?.processed_frames ?? 0;
    const total = Math.max(1, maxFrameIndex + 1);
    return processed > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0;
  }, [activeModel, maxFrameIndex]);

  const activeP95Ms =
    activeModel?.summary?.p95_infer_ms ?? activeModel?.progress?.p95_infer_ms ?? 0;
  const activeThroughputFps =
    activeModel?.summary?.avg_throughput_fps ?? activeModel?.progress?.throughput_fps ?? 0;

  if (modelsLoading) {
    return (
      <div className={styles.inferStatusBox}>
        Đang tải metadata model từ Backend Python...
      </div>
    );
  }

  if (modelsLoadError) {
    return (
      <div className={styles.inferStatusBox}>
        <p className={styles.inferErrorText}>{modelsLoadError}</p>
        <Button variant="secondary" size="sm" onClick={() => void loadModels()}>
          <RefreshCw size={14} /> Thử kết nối lại
        </Button>
      </div>
    );
  }

  return (
    <div className={styles.inferLabRoot} data-testid="multi-model-inference-lab">
      {!videoUrl ? (
        <VideoDropzone onSelectFile={handleSelectVideo} />
      ) : (
        <>
          <div className={styles.inferControlBarCompact}>
            <div className={styles.inferControlGroup}>
              <ModelSelectorDropdown
                models={modelStates}
                activeModelId={activeModelId}
                totalFrames={maxFrameIndex + 1}
                running={running}
                onSelectModel={setActiveModelId}
                onToggleModelEnabled={(modelId, enabled) =>
                  setModelStates((prev) =>
                    prev.map((item) =>
                      item.modelId === modelId ? { ...item, enabled } : item,
                    ),
                  )
                }
              />
            </div>

            <div className={styles.inferControlGroup}>
              {running ? (
                <Button variant="secondary" size="sm" onClick={handleCancel}>
                  <Ban size={14} aria-hidden="true" /> Hủy
                </Button>
              ) : (
                <Button variant="primary" size="sm" onClick={() => void handleStart()}>
                  <Play size={14} aria-hidden="true" /> Chạy
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={handleExportDatasetZip}
                disabled={running || !canExportZip}
                title="Xuất ZIP gồm dataset_frames.csv (19 cột), pose_landmarks.csv (9 cột) và inference_metadata.json"
                data-testid="export-dataset-zip-btn"
              >
                <FileArchive size={14} aria-hidden="true" /> ZIP
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleReset}
                disabled={running}
                aria-label="Reset kết quả inference"
                title="Reset"
              >
                <RotateCcw size={14} aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={running}
                onClick={() => {
                  handleReset();
                  setVideoUrl(null);
                  setVideoFile(null);
                }}
                aria-label="Đổi video khác"
                title="Đổi video"
              >
                <Video size={14} aria-hidden="true" />
              </Button>
              <Button
                variant={infoOpen ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setInfoOpen((v) => !v)}
                aria-label="Xem thông số chi tiết"
                aria-expanded={infoOpen}
                title="Thông số chi tiết & phím tắt"
                data-testid="inference-telemetry-toggle"
              >
                <Info size={14} aria-hidden="true" />
              </Button>
            </div>
          </div>

          {globalError ? (
            <div className={styles.inferErrorBanner} role="alert">
              <span>{globalError}</span>
            </div>
          ) : null}

          {activeModel ? (
            <ResizableSplitLayout
              testId="inference-lab-split-layout"
              initialSplitPercent={46}
              viewportFit
              left={
                <PoseVideoStage
                  videoRef={videoRef}
                  videoUrl={videoUrl}
                  currentTimeSec={currentTimeSec}
                  currentFrameIndex={currentFrameIndex}
                  maxFrameIndex={maxFrameIndex}
                  isPlaying={isPlaying}
                  imageLandmarks={currentPoseFrame?.imageLandmarks ?? null}
                  poseDetected={Boolean(currentPoseFrame?.poseDetected)}
                  fillHeight
                  onLoadedMetadata={() => {
                    if (videoRef.current) {
                      videoRef.current.playbackRate = playbackRate;
                      if (Number.isFinite(videoRef.current.duration)) {
                        setDurationSec(videoRef.current.duration);
                      }
                    }
                  }}
                  onTimeUpdate={setCurrentTimeSec}
                  onEnded={() => setIsPlaying(false)}
                  onTogglePlay={togglePlay}
                  onStepFrame={(dir) => seekToFrame(currentFrameIndex + dir)}
                  playbackRate={playbackRate}
                  onPlaybackRateChange={handlePlaybackRateChange}
                  overlayTopRight={
                    activeModel.wsStatus !== 'idle' ? (
                      <button
                        type="button"
                        className={styles.videoMetricsPill}
                        onClick={() => setInfoOpen(true)}
                        title="Bấm để xem đầy đủ thông số inference"
                        data-testid="video-metrics-pill"
                      >
                        <span
                          className={`${styles.videoMetricsDot} ${
                            activeModel.wsStatus === 'completed'
                              ? styles.videoMetricsDotOk
                              : activeModel.wsStatus === 'error'
                                ? styles.videoMetricsDotErr
                                : styles.videoMetricsDotLive
                          }`}
                          aria-hidden="true"
                        />
                        {activeModel.wsStatus === 'streaming' ||
                        activeModel.wsStatus === 'connecting' ? (
                          <span>{activeProgressPct}%</span>
                        ) : null}
                        {activeP95Ms > 0 ? <span>{activeP95Ms.toFixed(1)}ms</span> : null}
                        {activeThroughputFps > 0 ? (
                          <span>{activeThroughputFps.toFixed(1)}fps</span>
                        ) : null}
                        {activeModel.events.length > 0 ? (
                          <span>{activeModel.events.length}</span>
                        ) : null}
                      </button>
                    ) : null
                  }
                  extraRight={
                    extractedCount > 0 ? (
                      <span
                        className={styles.inferCompactValue}
                        title={`${extractedCount} frames đã trích xuất`}
                      >
                        {extractedCount}f
                      </span>
                    ) : null
                  }
                />
              }
              rightTop={
                <ModelPredictionSidebar
                  model={activeModel}
                  currentFrameIndex={currentFrameIndex}
                />
              }
              rightBottom={
                <ModelPredictionTimeline
                  model={activeModel}
                  currentFrameIndex={currentFrameIndex}
                  maxFrameIndex={maxFrameIndex}
                  onSeekFrame={seekToFrame}
                />
              }
            />
          ) : null}

          {infoOpen && activeModel ? (
            <div
              className={styles.inferModalBackdrop}
              role="dialog"
              aria-modal="true"
              aria-label="Thông số inference chi tiết"
              onClick={() => setInfoOpen(false)}
              data-testid="model-telemetry"
            >
              <div
                className={styles.inferModalCard}
                onClick={(e) => e.stopPropagation()}
              >
                <div className={styles.inferModalHeader}>
                  <strong>{activeModel.metadata.display_name}</strong>
                  <button
                    type="button"
                    className={styles.inferMiniIconBtn}
                    onClick={() => setInfoOpen(false)}
                    aria-label="Đóng thông số"
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                </div>

                <div className={styles.inferTelemetryGrid}>
                  <div className={styles.inferTelemetryItem}>
                    <span className={styles.inferMiniLabel}>WS</span>
                    <strong>{activeModel.wsStatus.toUpperCase()}</strong>
                  </div>
                  <div className={styles.inferTelemetryItem}>
                    <span className={styles.inferMiniLabel}>Tiến độ</span>
                    <strong>{activeProgressPct}%</strong>
                  </div>
                  <div className={styles.inferTelemetryItem}>
                    <span className={styles.inferMiniLabel}>Infer p95</span>
                    <strong>{activeP95Ms.toFixed(2)} ms</strong>
                  </div>
                  <div className={styles.inferTelemetryItem}>
                    <span className={styles.inferMiniLabel}>E2E TB</span>
                    <strong>{activeModel.avgE2eMs.toFixed(1)} ms</strong>
                  </div>
                  <div className={styles.inferTelemetryItem}>
                    <span className={styles.inferMiniLabel}>Throughput</span>
                    <strong>{activeThroughputFps.toFixed(1)} FPS</strong>
                  </div>
                  <div className={styles.inferTelemetryItem}>
                    <span className={styles.inferMiniLabel}>Động tác</span>
                    <strong>{activeModel.events.length}</strong>
                  </div>
                </div>

                <div className={styles.inferModalMeta}>
                  <span>Frames trích xuất: {extractedCount}</span>
                  <span>FPS mẫu: {activeModel.metadata.fps}</span>
                  <span>Độ trễ: {activeModel.metadata.delay_frames}f</span>
                </div>

                <div className={styles.inferModalShortcuts}>
                  <span><kbd>Space</kbd> Phát/Dừng</span>
                  <span><kbd>←</kbd>/<kbd>→</kbd> ±1 frame</span>
                  <span><kbd>Shift</kbd>+<kbd>←</kbd>/<kbd>→</kbd> ±5 frames</span>
                </div>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
