import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ban, FileArchive, Play, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { VideoDropzone } from '../VideoDropzone';
import { PoseVideoStage } from '../shared/PoseVideoStage';
import { ResizableSplitLayout } from '../shared/ResizableSplitLayout';
import { recomputeSmoothedTimeline } from '../../inference/client-temporal-smoother';
import { exportDatasetZipFromInference } from '../../inference/export-dataset-frames';
import { fetchInferenceModels } from '../../inference/model-ws-client';
import { MultiModelOrchestrator } from '../../inference/multi-model-orchestrator';
import {
  createDefaultSmoothingConfig,
  type ModelMetadata,
  type ModelRunState,
  type PredictionResultPayload,
  type PredictionViewMode,
  type SmoothingConfig,
  type StreamLandmarkFrame,
} from '../../inference/types';
import type { PoseDelegate, PoseModelVariant } from '../../types';
import { AdvancedSmoothingDrawer } from './AdvancedSmoothingDrawer';
import { ModelPredictionSidebar } from './ModelPredictionSidebar';
import { ModelPredictionTimeline } from './ModelPredictionTimeline';
import { ModelUnderlineTabs } from './ModelUnderlineTabs';
import styles from '../../styles/photoLab.module.scss';

interface MultiModelInferenceWorkspaceProps {
  fps: number;
  modelVariant: PoseModelVariant;
  delegate: PoseDelegate;
}

const SAMPLING_FPS_OPTIONS = [15, 24, 30] as const;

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
    avgE2eMs: 0,
    latestLatencyMs: 0,
  };
}

export function MultiModelInferenceWorkspace({
  fps: initialFps,
  modelVariant,
  delegate,
}: MultiModelInferenceWorkspaceProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const orchestratorRef = useRef<MultiModelOrchestrator | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const framesRef = useRef<StreamLandmarkFrame[]>([]);
  const pendingPredsRef = useRef<Record<string, PredictionResultPayload[]>>({});
  const e2eSumsRef = useRef<Record<string, { sum: number; count: number }>>({});

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelsLoadError, setModelsLoadError] = useState<string | null>(null);
  const [modelStates, setModelStates] = useState<ModelRunState[]>([]);
  const [activeModelId, setActiveModelId] = useState<string>('');

  const [samplingFps, setSamplingFps] = useState<number>(
    SAMPLING_FPS_OPTIONS.includes(initialFps as 15 | 24 | 30) ? initialFps : 30,
  );
  const [stride, setStride] = useState<4 | 8>(4);
  const [viewMode, setViewMode] = useState<PredictionViewMode>('smoothed');
  const [compensateDelay, setCompensateDelay] = useState<boolean>(true);
  const [showSmoothing, setShowSmoothing] = useState(false);
  const [smoothingConfig, setSmoothingConfig] = useState<SmoothingConfig>(() =>
    createDefaultSmoothingConfig(),
  );

  const [running, setRunning] = useState(false);
  const [extractedCount, setExtractedCount] = useState(0);
  const [estimatedFrames, setEstimatedFrames] = useState(0);
  const [globalError, setGlobalError] = useState<string | null>(null);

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

      const snapshot: Record<string, PredictionResultPayload[]> = {};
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
          const last = incoming[incoming.length - 1];
          const e2e = e2eSumsRef.current[m.modelId];
          return {
            ...m,
            predictions: [...m.predictions, ...incoming],
            latestLatencyMs: last.latency.inference_ms,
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
      durationSec > 0 ? Math.max(1, Math.floor(durationSec * samplingFps) + 1) : 0;

    try {
      const result = await orchestrator.run({
        sessionId,
        videoUrl,
        videoId: videoFile?.name ?? 'video',
        samplingFps,
        totalEstimatedFrames: estimatedTotal,
        stride,
        modelVariant,
        delegate,
        enabledModelIds: enabledIds,
        smoothingConfig,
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
            if (!pendingPredsRef.current[modelId]) pendingPredsRef.current[modelId] = [];
            pendingPredsRef.current[modelId].push(pred);
            if (pred.status === 'ok' && pred.latency.e2e_ms !== undefined) {
              const bucket = e2eSumsRef.current[modelId] ?? { sum: 0, count: 0 };
              bucket.sum += pred.latency.e2e_ms;
              bucket.count += 1;
              e2eSumsRef.current[modelId] = bucket;
            }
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

  // Recompute smoothed timeline instantly client-side when user adjusts Advanced Smoothing Settings
  const handleSmoothingChange = (nextCfg: SmoothingConfig) => {
    setSmoothingConfig(nextCfg);
    setModelStates((prev) =>
      prev.map((m) => ({
        ...m,
        predictions: recomputeSmoothedTimeline(m.predictions, m.metadata.heads, nextCfg),
      })),
    );
  };

  const activeModel = useMemo(
    () => modelStates.find((m) => m.modelId === activeModelId) ?? modelStates[0] ?? null,
    [activeModelId, modelStates],
  );

  const maxFrameIndex = useMemo(() => {
    if (framesRef.current.length > 0) return framesRef.current.length - 1;
    if (estimatedFrames > 0) return estimatedFrames - 1;
    return Math.max(0, Math.floor(durationSec * samplingFps));
  }, [durationSec, estimatedFrames, extractedCount, samplingFps]);

  const currentFrameIndex = useMemo(() => {
    const idx = Math.round(currentTimeSec * samplingFps);
    return Math.max(0, Math.min(maxFrameIndex, idx));
  }, [currentTimeSec, maxFrameIndex, samplingFps]);

  const currentPoseFrame = framesRef.current[currentFrameIndex] ?? null;

  const seekToFrame = useCallback(
    (frameIdx: number) => {
      const clamped = Math.max(0, Math.min(maxFrameIndex, frameIdx));
      const sec = clamped / Math.max(1, samplingFps);
      if (videoRef.current) videoRef.current.currentTime = sec;
      setCurrentTimeSec(sec);
    },
    [maxFrameIndex, samplingFps],
  );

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
      activeModel.predictions.some((p) => p.status === 'ok'),
  );

  const handleExportDatasetZip = () => {
    if (!activeModel || !canExportZip) return;
    exportDatasetZipFromInference({
      model: activeModel,
      frames: framesRef.current,
      videoFileName: videoFile?.name,
      viewMode,
      compensateDelay,
      stride,
      smoothingConfig,
    });
  };

  if (modelsLoading) {
    return (
      <div className={styles.inferStatusBox}>
        Đang tải metadata 3 model từ Backend Python...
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
          <div className={styles.inferControlBar}>
            <div className={styles.inferControlGroup}>
              <label className={styles.inferInlineField}>
                <span>FPS</span>
                <select
                  className={styles.selectInput}
                  value={samplingFps}
                  disabled={running}
                  onChange={(e) => setSamplingFps(Number(e.target.value))}
                >
                  {SAMPLING_FPS_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.inferInlineField}>
                <span>Stride</span>
                <select
                  className={styles.selectInput}
                  value={stride}
                  disabled={running}
                  onChange={(e) => setStride(Number(e.target.value) as 4 | 8)}
                >
                  <option value={4}>4 (Mịn)</option>
                  <option value={8}>8 (Nhanh)</option>
                </select>
              </label>

              <div className={styles.inferViewToggle} role="group" aria-label="Chế độ hiển thị dự đoán">
                {(['raw', 'smoothed', 'compare'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`${styles.inferViewBtn} ${viewMode === mode ? styles.inferViewBtnActive : ''}`}
                    onClick={() => setViewMode(mode)}
                  >
                    {mode === 'raw' ? 'Raw' : mode === 'smoothed' ? 'Smoothed' : 'Compare'}
                  </button>
                ))}
              </div>

              <label
                className={styles.checkboxRow}
                title="Dịch mốc hiển thị về tâm cửa sổ 64-frame (+ bù trễ smoothing) để nhãn khớp chính xác với hình ảnh video"
              >
                <input
                  type="checkbox"
                  checked={compensateDelay}
                  onChange={(e) => setCompensateDelay(e.target.checked)}
                />
                <span>Bù trễ đồng bộ hình</span>
              </label>
            </div>

            <div className={styles.inferControlGroup}>
              {modelStates.map((m) => (
                <label key={m.modelId} className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={m.enabled}
                    disabled={running}
                    onChange={(e) =>
                      setModelStates((prev) =>
                        prev.map((item) =>
                          item.modelId === m.modelId
                            ? { ...item, enabled: e.target.checked }
                            : item,
                        ),
                      )
                    }
                  />
                  <span>{m.modelId}</span>
                </label>
              ))}
            </div>

            <div className={styles.inferControlGroup}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowSmoothing((v) => !v)}
                data-testid="toggle-smoothing-settings-btn"
              >
                <SlidersHorizontal size={14} /> Smoothing
              </Button>
              {running ? (
                <Button variant="secondary" size="sm" onClick={handleCancel}>
                  <Ban size={14} /> Hủy
                </Button>
              ) : (
                <Button variant="primary" size="sm" onClick={() => void handleStart()}>
                  <Play size={14} /> Chạy 3 model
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
                <FileArchive size={14} /> Xuất ZIP
              </Button>
              <Button variant="secondary" size="sm" onClick={handleReset} disabled={running}>
                Reset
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
              >
                Đổi video
              </Button>
            </div>
          </div>

          {globalError ? (
            <div className={styles.inferErrorBanner} role="alert">
              <span>{globalError}</span>
            </div>
          ) : null}

          {showSmoothing ? (
            <AdvancedSmoothingDrawer
              config={smoothingConfig}
              onChange={handleSmoothingChange}
            />
          ) : null}

          <ModelUnderlineTabs
            models={modelStates}
            activeModelId={activeModelId}
            totalFrames={maxFrameIndex + 1}
            onSelectModel={setActiveModelId}
          />

          {activeModel ? (
            <ResizableSplitLayout
              testId="inference-lab-split-layout"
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
                  onLoadedMetadata={() => {
                    if (videoRef.current && Number.isFinite(videoRef.current.duration)) {
                      setDurationSec(videoRef.current.duration);
                    }
                  }}
                  onTimeUpdate={setCurrentTimeSec}
                  onEnded={() => setIsPlaying(false)}
                  onTogglePlay={togglePlay}
                  onStepFrame={(dir) => seekToFrame(currentFrameIndex + dir)}
                  extraRight={
                    <span className={styles.pillMuted}>
                      {extractedCount} frames đã trích xuất
                    </span>
                  }
                />
              }
              rightTop={
                <ModelPredictionSidebar
                  model={activeModel}
                  currentTimeSec={currentTimeSec}
                  currentFrameIndex={currentFrameIndex}
                  maxFrameIndex={maxFrameIndex}
                  viewMode={viewMode}
                  compensateDelay={compensateDelay}
                  stride={stride}
                  smoothingConfig={smoothingConfig}
                />
              }
              rightBottom={
                <ModelPredictionTimeline
                  model={activeModel}
                  currentFrameIndex={currentFrameIndex}
                  maxFrameIndex={maxFrameIndex}
                  viewMode={viewMode}
                  compensateDelay={compensateDelay}
                  stride={stride}
                  smoothingConfig={smoothingConfig}
                  onSeekFrame={seekToFrame}
                />
              }
            />
          ) : null}
        </>
      )}
    </div>
  );
}
