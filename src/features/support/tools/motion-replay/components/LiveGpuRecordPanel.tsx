import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  FlipHorizontal2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Scissors,
  Square,
  Video,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SegmentListPanel } from '../../photo-lab/components/SegmentListPanel';
import { VideoCutTimeline } from '../../photo-lab/components/VideoCutTimeline';
import { formatTimecode } from '../../photo-lab/core/segments';
import type { CutSegment } from '../../photo-lab/types';
import {
  GPU_FPS_PRESETS,
  GPU_MAX_PEOPLE_OPTIONS,
  GPU_MODEL_OPTIONS,
  GPU_ROI_MODEL_OPTIONS,
  getGpuBatchDownloadUrl,
} from '../../shared/gpu-batch-client';
import {
  useLiveGpuCapture,
  type AnalysisEngineMode,
  type CountdownPreset,
} from '../hooks/useLiveGpuCapture';
import styles from '../styles/motionReplay.module.scss';

const PLAYBACK_RATES = [0.25, 0.5, 1, 1.5, 2] as const;
const COUNTDOWN_OPTIONS: readonly CountdownPreset[] = [0, 3, 5];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

interface LiveGpuRecordPanelProps {
  onLoadFilesToReplay: (files: File[]) => Promise<void>;
}

export function LiveGpuRecordPanel({ onLoadFilesToReplay }: LiveGpuRecordPanelProps) {
  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const reviewVideoRef = useRef<HTMLVideoElement>(null);
  const previewStopAtRef = useRef<number | null>(null);

  const capture = useLiveGpuCapture();

  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);

  // Bind live MediaStream to camera preview <video>
  useEffect(() => {
    const el = liveVideoRef.current;
    if (!el) return;
    el.srcObject = capture.stream;
    if (capture.stream) {
      void el.play().catch(() => {
        // autoplay may be blocked until interaction
      });
    }
  }, [capture.stream]);

  // Reset review playback position whenever a new clip is loaded
  useEffect(() => {
    setCurrentTimeSec(0);
    setIsPlaying(false);
    previewStopAtRef.current = null;
  }, [capture.recordedUrl]);

  const isRunning = capture.uploading || capture.job?.state === 'running' || capture.cpuAnalyzing;
  const isBrowserMode =
    capture.effectiveEngine === 'web-gpu' || capture.effectiveEngine === 'cpu-browser';
  const enabledSegments = useMemo(
    () => capture.segments.filter((s) => s.enabled),
    [capture.segments],
  );
  const currentSegment = useMemo(
    () =>
      capture.segments.find(
        (s) => currentTimeSec >= s.startSec && currentTimeSec <= s.endSec + 0.001,
      ) ?? null,
    [capture.segments, currentTimeSec],
  );

  const seekTo = useCallback(
    (timeSec: number) => {
      const video = reviewVideoRef.current;
      if (!video) return;
      const maxDur = capture.durationSec > 0 ? capture.durationSec : Number.POSITIVE_INFINITY;
      const clamped = Math.max(0, Math.min(maxDur, timeSec));
      video.currentTime = clamped;
      setCurrentTimeSec(clamped);
    },
    [capture.durationSec],
  );

  const togglePlay = useCallback(() => {
    const video = reviewVideoRef.current;
    if (!video) return;
    if (video.paused || video.ended) {
      previewStopAtRef.current = null;
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, []);

  const stepFrame = useCallback(
    (delta: number) => {
      const step = 1 / Math.max(1, capture.targetFps || 30);
      previewStopAtRef.current = null;
      reviewVideoRef.current?.pause();
      seekTo(currentTimeSec + delta * step);
    },
    [capture.targetFps, currentTimeSec, seekTo],
  );

  const handlePlaceMarker = useCallback(() => {
    capture.placeMarker(currentTimeSec);
  }, [capture, currentTimeSec]);

  const handlePreviewSegment = useCallback(
    (seg: CutSegment) => {
      const video = reviewVideoRef.current;
      if (!video) return;
      capture.setActiveSegmentId(seg.id);
      previewStopAtRef.current = seg.endSec;
      video.currentTime = seg.startSec;
      setCurrentTimeSec(seg.startSec);
      void video.play().catch(() => {});
    },
    [capture],
  );

  // Handle WebM Infinity duration fallback when review video loads metadata
  const handleLoadedMetadata = () => {
    const video = reviewVideoRef.current;
    if (!video) return;
    video.playbackRate = playbackRate;
    if (Number.isFinite(video.duration) && video.duration > 0.1) {
      capture.syncDurationFromVideo(video.duration);
    } else if (video.duration === Infinity) {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        if (Number.isFinite(video.duration) && video.duration > 0.1) {
          capture.syncDurationFromVideo(video.duration);
        }
        video.currentTime = 0;
      };
      video.addEventListener('seeked', onSeeked);
      video.currentTime = 1e6;
    }
  };

  const handleTimeUpdate = () => {
    const video = reviewVideoRef.current;
    if (!video) return;
    const t = video.currentTime;
    setCurrentTimeSec(t);
    if (previewStopAtRef.current !== null && t >= previewStopAtRef.current) {
      previewStopAtRef.current = null;
      video.pause();
    }
  };

  // Keyboard shortcuts during review/trim mode
  useEffect(() => {
    if (!capture.recordedUrl) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'm' || event.key === 'M') {
        event.preventDefault();
        handlePlaceMarker();
      } else if (event.key === 'x' || event.key === 'X') {
        if (currentSegment && !isRunning) {
          event.preventDefault();
          capture.toggleSegment(currentSegment.id);
        }
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stepFrame(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        stepFrame(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [capture, currentSegment, handlePlaceMarker, isRunning, stepFrame, togglePlay]);

  const handleAnalyze = () => {
    void capture.submitToGpu(async (files) => {
      await onLoadFilesToReplay(files);
    });
  };

  const overallPercent = capture.job
    ? capture.job.state === 'done'
      ? 100
      : capture.job.currentEstimatedFrames > 1
        ? Math.min(
            99,
            Math.round(
              (((capture.job.completedVideosCount ?? 0) + (capture.job.currentPercent || 0) / 100) /
                Math.max(1, capture.job.totalVideos)) *
                100,
            ),
          )
        : Math.min(
            99,
            Math.round(
              ((capture.job.completedVideosCount ?? 0) / Math.max(1, capture.job.totalVideos)) * 100,
            ),
          )
    : 0;

  const canAnalyze =
    Boolean(capture.recordedBlob) &&
    enabledSegments.length > 0 &&
    !isRunning &&
    (isBrowserMode || Boolean(capture.gpuStatus?.available));

  const triggerFileDownload = (file: File) => {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const renderGpuStatusCard = () => (
    <section
      className={styles.recordCard}
      aria-label="Trạng thái GPU NVIDIA"
      data-testid="gpu-status-card"
    >
      <div className={styles.recordCardHeader}>
        <div className={styles.recordCardTitleRow}>
          <Cpu size={15} aria-hidden="true" />
          <h3 className={styles.recordCardTitle}>GPU Batch Worker (CUDA)</h3>
        </div>
        <button
          type="button"
          className={styles.iconActionBtn}
          onClick={() => void capture.refreshGpuStatus(true)}
          disabled={capture.probingGpu}
          title="Kiểm tra lại GPU"
          aria-label="Kiểm tra lại GPU"
        >
          <RefreshCw size={13} />
        </button>
      </div>

      {capture.probingGpu ? (
        <p className={styles.recordMuted}>Đang kiểm tra NVIDIA CUDA...</p>
      ) : capture.gpuStatus?.available ? (
        <div className={styles.gpuStatusOk}>
          <CheckCircle2 size={15} aria-hidden="true" />
          <div className={styles.gpuStatusMeta}>
            <strong>{capture.gpuStatus.gpuName ?? 'NVIDIA GPU Ready'}</strong>
            <span>
              VRAM {capture.gpuStatus.vramUsedMb}/{capture.gpuStatus.vramTotalMb} MB · CUDA{' '}
              {capture.gpuStatus.cudaVersion ?? 'N/A'} · Torch {capture.gpuStatus.torchVersion ?? 'N/A'}
            </span>
          </div>
        </div>
      ) : (
        <div className={styles.gpuStatusWarn} role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          <div className={styles.gpuStatusMeta}>
            <strong>
              {capture.browserGpuInfo.available
                ? 'Chưa sẵn sàng GPU CUDA — Fallback sang Web GPU → CPU'
                : 'Chưa sẵn sàng GPU CUDA & Web GPU — Fallback sang CPU'}
            </strong>
            <span>
              {capture.probeError ??
                capture.gpuStatus?.reason ??
                'Không tìm thấy card NVIDIA CUDA.'}{' '}
              {capture.browserGpuInfo.available ? (
                <>
                  Ở chế độ <strong>Tự động</strong>, hệ thống sẽ fallback sang{' '}
                  <strong>Web GPU ({capture.browserGpuInfo.renderer})</strong> rồi mới sang{' '}
                  <strong>CPU (MediaPipe)</strong>.
                </>
              ) : (
                <>
                  Ở chế độ <strong>Tự động</strong>, hệ thống sẽ fallback sang{' '}
                  <strong>CPU (Trình duyệt · MediaPipe)</strong>.
                </>
              )}
            </span>
          </div>
        </div>
      )}

      <label className={styles.configField}>
        <span>Bộ máy phân tích</span>
        <select
          className={styles.configSelect}
          value={capture.engineMode}
          onChange={(e) => capture.setEngineMode(e.target.value as AnalysisEngineMode)}
          disabled={isRunning}
          data-testid="analysis-engine-select"
        >
          <option value="auto">Tự động (GPU CUDA → Web GPU → CPU)</option>
          <option value="gpu-batch">Chỉ GPU Batch (NVIDIA CUDA)</option>
          <option value="web-gpu">Web GPU (Trình duyệt WebGL → fallback CPU)</option>
          <option value="cpu-browser">CPU trình duyệt (MediaPipe WASM)</option>
        </select>
      </label>
    </section>
  );

  const renderConfigCard = () => (
    <section className={styles.recordCard} aria-label="Cấu hình phân tích GPU">
      <div className={styles.recordCardHeader}>
        <div className={styles.recordCardTitleRow}>
          <Zap size={15} aria-hidden="true" />
          <h3 className={styles.recordCardTitle}>Cấu hình GPU Batch</h3>
        </div>
      </div>

      <div className={styles.configGrid}>
        <label className={styles.configField}>
          <span>Mã đối tượng (subject_id)</span>
          <Input
            value={capture.subjectId}
            onChange={(e) => capture.setSubjectId(e.target.value)}
            disabled={isRunning}
            placeholder="SUBJ_01"
          />
        </label>

        <label className={styles.configField}>
          <span>FPS xuất (CFR)</span>
          <select
            className={styles.configSelect}
            value={capture.targetFps}
            onChange={(e) => capture.setTargetFps(Number(e.target.value))}
            disabled={isRunning}
          >
            {GPU_FPS_PRESETS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.configField}>
          <span>Model Pose 33 điểm</span>
          <select
            className={styles.configSelect}
            value={capture.poseModel}
            onChange={(e) => capture.setPoseModel(e.target.value)}
            disabled={isRunning}
          >
            {GPU_MODEL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.configField}>
          <span>Model phát hiện người (ROI)</span>
          <select
            className={styles.configSelect}
            value={capture.roiModel}
            onChange={(e) => capture.setRoiModel(e.target.value)}
            disabled={isRunning || isBrowserMode}
          >
            {GPU_ROI_MODEL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.configField}>
          <span>Số người tối đa</span>
          <select
            className={styles.configSelect}
            value={capture.maxPeople}
            onChange={(e) => capture.setMaxPeople(Number(e.target.value))}
            disabled={isRunning || isBrowserMode}
          >
            {GPU_MAX_PEOPLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className={styles.configChecks}>
        <label className={styles.configCheck}>
          <input
            type="checkbox"
            checked={capture.enableSmoothing}
            onChange={(e) => capture.setEnableSmoothing(e.target.checked)}
            disabled={isRunning || isBrowserMode}
          />
          <span>Làm mượt One-Euro (chỉ GPU Batch CUDA)</span>
        </label>
        <label className={styles.configCheck}>
          <input
            type="checkbox"
            checked={capture.includeVideo}
            onChange={(e) => capture.setIncludeVideo(e.target.checked)}
            disabled={isRunning || isBrowserMode}
          />
          <span>Kèm video trong ZIP (tắt mặc định để nạp Replay nhanh)</span>
        </label>
        {isBrowserMode ? (
          <p className={styles.recordMuted}>
            Đang ở chế độ trình duyệt{' '}
            <strong>
              {capture.effectiveEngine === 'web-gpu'
                ? 'Web GPU (WebGL → fallback CPU)'
                : 'CPU (MediaPipe WASM)'}
            </strong>{' '}
            — chỉ dùng Mã đối tượng, FPS và Model Pose (Full/Lite).
          </p>
        ) : null}
      </div>
    </section>
  );

  return (
    <div className={styles.recordWorkspace} data-testid="live-gpu-record-panel">
      <div className={styles.recordMainCol}>
        {!capture.recordedUrl ? (
          /* STEP 1: LIVE CAMERA RECORDING */
          <section className={styles.recordStageCard} aria-label="Quay video trực tiếp từ webcam">
            <div className={styles.recordStageToolbar}>
              <div className={styles.recordToolGroup}>
                <select
                  className={styles.configSelect}
                  value={capture.selectedDeviceId}
                  onChange={(e) => void capture.switchCamera(e.target.value)}
                  disabled={capture.isRecording || capture.countdownRemaining > 0}
                  aria-label="Chọn camera"
                >
                  {capture.devices.length === 0 ? (
                    <option value="">Camera mặc định</option>
                  ) : (
                    capture.devices.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `Camera ${idx + 1}`}
                      </option>
                    ))
                  )}
                </select>

                <button
                  type="button"
                  className={`${styles.compactToggleBtn} ${capture.mirror ? styles.compactToggleBtnActive : ''}`}
                  onClick={() => capture.setMirror(!capture.mirror)}
                  aria-pressed={capture.mirror}
                  title="Lật gương khung hình xem trước"
                >
                  <FlipHorizontal2 size={14} aria-hidden="true" />
                  <span>Lật gương</span>
                </button>
              </div>

              <div className={styles.recordToolGroup} role="group" aria-label="Đếm ngược trước khi quay">
                <span className={styles.recordMuted}>Đếm ngược:</span>
                {COUNTDOWN_OPTIONS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className={`${styles.compactToggleBtn} ${capture.countdownSec === sec ? styles.compactToggleBtnActive : ''}`}
                    onClick={() => capture.setCountdownSec(sec)}
                    disabled={capture.isRecording || capture.countdownRemaining > 0}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.cameraViewport}>
              <video
                ref={liveVideoRef}
                muted
                playsInline
                autoPlay
                className={`${styles.cameraVideo} ${capture.mirror ? styles.cameraVideoMirror : ''}`}
              />

              {!capture.cameraActive ? (
                <div className={styles.cameraEmptyOverlay}>
                  <Camera size={32} aria-hidden="true" />
                  <p>Bật camera để bắt đầu quay trực tiếp</p>
                  <Button
                    variant="primary"
                    size="md"
                    leftIcon={<Camera size={15} />}
                    onClick={() => void capture.startCamera()}
                    data-testid="start-camera-btn"
                  >
                    Bật camera
                  </Button>
                </div>
              ) : null}

              {capture.countdownRemaining > 0 ? (
                <div className={styles.countdownOverlay} aria-live="assertive">
                  <span>{capture.countdownRemaining}</span>
                </div>
              ) : null}

              {capture.isRecording ? (
                <div className={styles.recBadge} aria-live="polite">
                  <span className={styles.recDot} aria-hidden="true" />
                  <span>REC {formatClock(capture.elapsedSec)}</span>
                </div>
              ) : null}
            </div>

            {capture.cameraError ? (
              <p className={styles.errorBanner} role="alert">
                {capture.cameraError}
              </p>
            ) : null}

            <div className={styles.recordActionBar}>
              {capture.cameraActive ? (
                <>
                  {!capture.isRecording ? (
                    <Button
                      variant="primary"
                      size="md"
                      leftIcon={<Video size={16} />}
                      onClick={capture.startRecording}
                      disabled={capture.countdownRemaining > 0}
                      data-testid="start-record-btn"
                    >
                      {capture.countdownRemaining > 0
                        ? `Đang đếm ngược (${capture.countdownRemaining}s)...`
                        : 'Bắt đầu quay'}
                    </Button>
                  ) : (
                    <Button
                      variant="danger"
                      size="md"
                      leftIcon={<Square size={15} />}
                      onClick={capture.stopRecording}
                      data-testid="stop-record-btn"
                    >
                      Dừng quay ({formatClock(capture.elapsedSec)})
                    </Button>
                  )}

                  <Button
                    variant="ghost"
                    size="md"
                    onClick={capture.stopCamera}
                    disabled={capture.isRecording}
                  >
                    Tắt camera
                  </Button>
                </>
              ) : (
                <p className={styles.recordMuted}>
                  Sau khi dừng quay, bạn sẽ chuyển sang bước <strong>cắt &amp; chọn đoạn</strong> trước khi gửi GPU phân tích.
                </p>
              )}
            </div>
          </section>
        ) : (
          /* STEP 2: REVIEW & CUT SEGMENTS (reusing Photo Lab VideoCutTimeline) */
          <section className={styles.recordStageCard} aria-label="Cắt và chọn đoạn video đã quay">
            <div className={styles.cameraViewport}>
              <video
                ref={reviewVideoRef}
                src={capture.recordedUrl}
                muted={isMuted}
                playsInline
                preload="metadata"
                className={styles.cameraVideo}
                onLoadedMetadata={handleLoadedMetadata}
                onTimeUpdate={handleTimeUpdate}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
              />
            </div>

            <div className={styles.videoControlsBar}>
              <div className={styles.recordToolGroup}>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={togglePlay}
                  leftIcon={isPlaying ? <Pause size={14} /> : <Play size={14} />}
                  disabled={isRunning}
                >
                  {isPlaying ? 'Tạm dừng' : 'Phát'}
                </Button>
                <button
                  type="button"
                  className={styles.iconActionBtn}
                  onClick={() => stepFrame(-1)}
                  disabled={isRunning}
                  title="Lùi 1 frame (←)"
                  aria-label="Lùi 1 frame"
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  className={styles.iconActionBtn}
                  onClick={() => stepFrame(1)}
                  disabled={isRunning}
                  title="Tiến 1 frame (→)"
                  aria-label="Tiến 1 frame"
                >
                  <ChevronRight size={15} />
                </button>
                <span className={styles.timecodeBadge}>
                  {formatTimecode(currentTimeSec)} / {formatTimecode(capture.durationSec)}
                </span>
              </div>

              <div className={styles.recordToolGroup}>
                <select
                  className={styles.configSelect}
                  value={playbackRate}
                  onChange={(e) => {
                    const rate = Number(e.target.value);
                    setPlaybackRate(rate);
                    if (reviewVideoRef.current) reviewVideoRef.current.playbackRate = rate;
                  }}
                  aria-label="Tốc độ phát"
                >
                  {PLAYBACK_RATES.map((rate) => (
                    <option key={rate} value={rate}>
                      {rate}×
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={styles.iconActionBtn}
                  onClick={() => setIsMuted((m) => !m)}
                  title={isMuted ? 'Bật tiếng' : 'Tắt tiếng'}
                  aria-label={isMuted ? 'Bật tiếng' : 'Tắt tiếng'}
                >
                  {isMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                </button>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<Scissors size={14} />}
                  onClick={handlePlaceMarker}
                  disabled={isRunning || capture.durationSec <= 0.2}
                  data-testid="place-cut-marker-btn"
                >
                  Đặt dấu cắt (M)
                </Button>
                {currentSegment ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={currentSegment.enabled ? <Ban size={14} /> : <RotateCcw size={14} />}
                    onClick={() => capture.toggleSegment(currentSegment.id)}
                    disabled={isRunning}
                  >
                    {currentSegment.enabled ? 'Bỏ đoạn (X)' : 'Giữ lại (X)'}
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<RotateCcw size={14} />}
                  onClick={capture.resetToCamera}
                  disabled={isRunning}
                >
                  Quay clip mới
                </Button>
              </div>
            </div>

            <div className={styles.timelineWrap}>
              <VideoCutTimeline
                durationSec={capture.durationSec}
                currentTimeSec={currentTimeSec}
                markers={capture.markers}
                segments={capture.segments}
                activeSegmentId={capture.activeSegmentId ?? currentSegment?.id ?? null}
                disabled={isRunning}
                onSeek={(t) => {
                  previewStopAtRef.current = null;
                  seekTo(t);
                }}
                onMoveMarker={capture.moveMarker}
                onRemoveMarker={capture.removeMarker}
                onToggleSegment={capture.toggleSegment}
              />
            </div>
          </section>
        )}
      </div>

      {/* RIGHT COLUMN: Segments (when clip exists) + GPU Status + Config + Progress + Results */}
      <aside className={styles.recordSideCol}>
        {capture.recordedUrl ? (
          <SegmentListPanel
            segments={capture.segments}
            fps={capture.targetFps || 30}
            activeSegmentId={capture.activeSegmentId ?? currentSegment?.id ?? null}
            disabled={isRunning}
            onToggleSegment={capture.toggleSegment}
            onPreviewSegment={handlePreviewSegment}
            onRemoveMarker={capture.removeMarker}
            onClearAllMarkers={capture.clearAllMarkers}
          />
        ) : null}

        {renderGpuStatusCard()}
        {renderConfigCard()}

        {capture.recordedUrl ? (
          <section className={styles.recordCard} aria-label="Gửi phân tích GPU Batch">
            <Button
              variant="primary"
              size="lg"
              leftIcon={<Zap size={16} />}
              onClick={handleAnalyze}
              disabled={!canAnalyze}
              data-testid="run-gpu-analysis-btn"
              style={{ width: '100%' }}
            >
              {isRunning
                ? capture.cpuAnalyzing
                  ? capture.effectiveEngine === 'web-gpu'
                    ? 'Đang phân tích bằng Web GPU...'
                    : 'Đang phân tích bằng CPU...'
                  : 'Đang phân tích trên GPU...'
                : capture.effectiveEngine === 'web-gpu'
                  ? `Phân tích ${enabledSegments.length} đoạn bằng Web GPU (Fallback) & Xem Replay`
                  : capture.effectiveEngine === 'cpu-browser'
                    ? `Phân tích ${enabledSegments.length} đoạn bằng CPU (Fallback) & Xem Replay`
                    : `Phân tích ${enabledSegments.length} đoạn trên GPU & Xem Replay`}
            </Button>

            {capture.runError ? (
              <p className={styles.errorBanner} role="alert" data-testid="gpu-run-error">
                {capture.runError}
              </p>
            ) : null}

            {capture.uploadStatus ? (
              <p className={styles.noticeBanner}>{capture.uploadStatus}</p>
            ) : null}

            {capture.cpuAnalyzing && capture.cpuProgress ? (
              <div className={styles.gpuProgressCard} data-testid="cpu-progress-card">
                <div className={styles.gpuProgressTop}>
                  <strong>{capture.cpuProgress.message}</strong>
                  <span>{capture.cpuProgress.percent}%</span>
                </div>
                <div className={styles.gpuProgressBar}>
                  <div
                    className={styles.gpuProgressFill}
                    style={{ width: `${capture.cpuProgress.percent}%` }}
                  />
                </div>
                <div className={styles.gpuProgressStats}>
                  <span>
                    Frame: {capture.cpuProgress.frameIndex} / {capture.cpuProgress.totalFrames}
                  </span>
                  <span>Phát hiện: {capture.cpuProgress.detectedFrames}</span>
                  <span>
                    Delegate:{' '}
                    {capture.cpuProgress.activeDelegate === 'GPU'
                      ? 'Web GPU (WebGL)'
                      : 'CPU (MediaPipe)'}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void capture.cancelGpuJob()}
                >
                  Hủy
                </Button>
              </div>
            ) : null}

            {capture.job ? (
              <div className={styles.gpuProgressCard} data-testid="gpu-progress-card">
                <div className={styles.gpuProgressTop}>
                  <strong>{capture.job.message}</strong>
                  <span>{overallPercent}%</span>
                </div>
                <div className={styles.gpuProgressBar}>
                  <div
                    className={styles.gpuProgressFill}
                    style={{ width: `${overallPercent}%` }}
                  />
                </div>
                <div className={styles.gpuProgressStats}>
                  <span>
                    Frame: {capture.job.currentProcessedFrames}
                    {capture.job.currentEstimatedFrames > 1
                      ? ` / ${capture.job.currentEstimatedFrames}`
                      : ''}
                  </span>
                  <span>{capture.job.fpsThroughput.toFixed(1)} FPS</span>
                  <span>GPU: {capture.job.gpuUtilPercent}%</span>
                  <span>
                    VRAM: {capture.job.vramUsedMb}/{capture.job.vramTotalMb} MB
                  </span>
                </div>
                {capture.job.state === 'running' ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void capture.cancelGpuJob()}
                  >
                    Hủy job
                  </Button>
                ) : null}
              </div>
            ) : null}

            {capture.completedArtifacts.length > 0 ? (
              <div className={styles.recordResultList} data-testid="gpu-result-list">
                <div className={styles.recordCardHeader}>
                  <h4 className={styles.recordCardTitle}>
                    Kết quả ({capture.completedArtifacts.length} gói ZIP)
                  </h4>
                  {capture.completedArtifacts.length > 1 ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        void onLoadFilesToReplay(capture.completedArtifacts.map((a) => a.file))
                      }
                    >
                      Mở tất cả trong Replay
                    </Button>
                  ) : null}
                </div>
                {capture.completedArtifacts.map((artifact) => (
                  <div key={artifact.meta.zipName} className={styles.recordResultRow}>
                    <div className={styles.recordResultMeta}>
                      <strong title={artifact.meta.zipName}>{artifact.meta.zipName}</strong>
                      <span>
                        {artifact.meta.frameCount}f · {formatBytes(artifact.meta.zipSizeBytes)}
                      </span>
                    </div>
                    <div className={styles.recordToolGroup}>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void onLoadFilesToReplay([artifact.file])}
                      >
                        Mở
                      </Button>
                      {capture.job ? (
                        <a
                          className={styles.iconActionBtn}
                          href={getGpuBatchDownloadUrl(capture.job.jobId, artifact.meta.zipName)}
                          download={artifact.meta.zipName}
                          title="Tải ZIP"
                          aria-label={`Tải ${artifact.meta.zipName}`}
                        >
                          <Download size={14} />
                        </a>
                      ) : (
                        <button
                          type="button"
                          className={styles.iconActionBtn}
                          onClick={() => triggerFileDownload(artifact.file)}
                          title="Tải ZIP"
                          aria-label={`Tải ${artifact.meta.zipName}`}
                        >
                          <Download size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}
      </aside>
    </div>
  );
}
