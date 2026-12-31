import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  FileArchive,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Scissors,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ROUTES } from '@/constants/route.constants';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { AutoLabWorkspace } from '../components/AutoLabWorkspace';
import { GpuBatchWorkspace } from '../components/GpuBatchWorkspace';
import { MultiModelInferenceWorkspace } from '../components/inference-lab/MultiModelInferenceWorkspace';
import { SegmentListPanel } from '../components/SegmentListPanel';
import type { CollectorMode } from '../auto/types';
import { VideoCutTimeline } from '../components/VideoCutTimeline';
import { VideoDropzone } from '../components/VideoDropzone';
import { probeBrowserGpu } from '../core/gpu-probe';
import { generateSubjectId } from '../core/id-generator';
import { analyzeVideoSegmentsToZip } from '../core/pose-video-analyzer';
import {
  addCutMarker,
  buildSegmentsFromMarkers,
  formatTimecode,
  moveCutMarker,
  removeCutMarker,
} from '../core/segments';
import type { AnalysisProgress, AnalysisResult, CutSegment, PoseDelegate, PoseModelVariant } from '../types';
import styles from '../styles/photoLab.module.scss';

const FPS_OPTIONS = [15, 24, 30, 60] as const;
const PLAYBACK_RATES = [0.25, 0.5, 1, 1.5, 2] as const;

function triggerZipDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function PhotoLabPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const previewStopAtRef = useRef<number | null>(null);

  const [mode, setMode] = useState<CollectorMode>('manual');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [playbackRate, setPlaybackRate] = useState<number>(1);

  const [markers, setMarkers] = useState<number[]>([]);
  const [undoMarkers, setUndoMarkers] = useState<number[] | null>(null);
  const [segments, setSegments] = useState<CutSegment[]>([]);
  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(null);

  const [subjectId, setSubjectId] = useState(() => generateSubjectId());
  const [fps, setFps] = useState<number>(30);
  const [modelVariant, setModelVariant] = useState<PoseModelVariant>('full');
  const [delegate, setDelegate] = useState<PoseDelegate>('GPU');
  const gpuInfo = useMemo(() => probeBrowserGpu(), []);

  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  // Revoke object URL on change or unmount
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  // Abort ongoing analysis on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const syncSegments = useCallback((nextMarkers: number[], totalDuration: number) => {
    setMarkers(nextMarkers);
    setSegments((prev) => buildSegmentsFromMarkers(nextMarkers, totalDuration, prev));
  }, []);

  const handleSelectVideoFile = (file: File) => {
    abortControllerRef.current?.abort();
    const nextUrl = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoUrl(nextUrl);
    setVideoError(null);
    setDurationSec(0);
    setCurrentTimeSec(0);
    setIsPlaying(false);
    setMarkers([]);
    setUndoMarkers(null);
    setSegments([]);
    setActiveSegmentId(null);
    setAnalysisResult(null);
    setAnalysisError(null);
    setProgress(null);
    setStatusMessage(`Đã tải video ${file.name}`);
  };

  const handleChangeVideo = () => {
    if (markers.length > 0 && !window.confirm('Đổi video mới sẽ xóa các dấu cắt hiện tại. Tiếp tục?')) {
      return;
    }
    abortControllerRef.current?.abort();
    setVideoFile(null);
    setVideoUrl(null);
    setDurationSec(0);
    setCurrentTimeSec(0);
    setIsPlaying(false);
    setMarkers([]);
    setUndoMarkers(null);
    setSegments([]);
    setActiveSegmentId(null);
    setAnalysisResult(null);
    setAnalysisError(null);
    setProgress(null);
  };

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) {
      setVideoError('Không đọc được thời lượng video.');
      return;
    }
    const dur = video.duration;
    setDurationSec(dur);
    setSegments(buildSegmentsFromMarkers([], dur));
    video.playbackRate = playbackRate;
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    const now = video.currentTime;
    setCurrentTimeSec(now);

    if (previewStopAtRef.current !== null && now >= previewStopAtRef.current) {
      video.pause();
      previewStopAtRef.current = null;
      setIsPlaying(false);
      setActiveSegmentId(null);
    }
  };

  const seekTo = useCallback(
    (sec: number) => {
      const video = videoRef.current;
      if (!video) return;
      const clamped = Math.min(durationSec, Math.max(0, sec));
      previewStopAtRef.current = null;
      video.currentTime = clamped;
      setCurrentTimeSec(clamped);
    },
    [durationSec],
  );

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    previewStopAtRef.current = null;
    if (video.paused) {
      video.play().then(() => setIsPlaying(true)).catch(() => undefined);
    } else {
      video.pause();
      setIsPlaying(false);
    }
  }, []);

  const stepFrame = useCallback(
    (direction: -1 | 1) => {
      const video = videoRef.current;
      if (!video) return;
      video.pause();
      setIsPlaying(false);
      seekTo(video.currentTime + direction * (1 / fps));
    },
    [fps, seekTo],
  );

  const handlePlaceMarker = useCallback(() => {
    if (durationSec <= 0 || analyzing) return;
    const next = addCutMarker(markers, currentTimeSec, durationSec);
    if (next.length === markers.length) {
      setStatusMessage('Vị trí dấu cắt quá gần đầu, cuối hoặc dấu cắt khác.');
      return;
    }
    setUndoMarkers(null);
    syncSegments(next, durationSec);
    setStatusMessage(`Đã đặt dấu cắt tại ${formatTimecode(currentTimeSec)}. Tổng cộng ${next.length + 1} đoạn.`);
  }, [analyzing, currentTimeSec, durationSec, markers, syncSegments]);

  const handleMoveMarker = useCallback(
    (markerIndex: number, newTimeSec: number) => {
      const next = moveCutMarker(markers, markerIndex, newTimeSec, durationSec);
      syncSegments(next, durationSec);
    },
    [durationSec, markers, syncSegments],
  );

  const handleRemoveMarker = useCallback(
    (markerIndex: number) => {
      const next = removeCutMarker(markers, markerIndex);
      syncSegments(next, durationSec);
      setStatusMessage(`Đã xóa dấu cắt. Còn ${next.length + 1} đoạn.`);
    },
    [durationSec, markers, syncSegments],
  );

  const handleClearAllMarkers = () => {
    setUndoMarkers(markers);
    syncSegments([], durationSec);
    setStatusMessage('Đã xóa tất cả dấu cắt.');
  };

  const handleUndoClearMarkers = () => {
    if (!undoMarkers) return;
    syncSegments(undoMarkers, durationSec);
    setUndoMarkers(null);
    setStatusMessage('Đã khôi phục các dấu cắt.');
  };

  const handleToggleSegment = useCallback((segmentId: string) => {
    setSegments((prev) => {
      const target = prev.find((s) => s.id === segmentId);
      if (target) {
        setStatusMessage(
          target.enabled
            ? `Đã đánh dấu bỏ Đoạn ${target.index + 1}.`
            : `Đã giữ lại Đoạn ${target.index + 1}.`,
        );
      }
      return prev.map((s) => (s.id === segmentId ? { ...s, enabled: !s.enabled } : s));
    });
  }, []);

  const currentSegment = useMemo(() => {
    if (segments.length === 0) return null;
    const found = segments.find((s) => currentTimeSec >= s.startSec && currentTimeSec < s.endSec);
    return found ?? segments[segments.length - 1];
  }, [currentTimeSec, segments]);

  const isCurrentSegmentDiscarded = Boolean(currentSegment && !currentSegment.enabled);

  const handlePreviewSegment = (segment: CutSegment) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = segment.startSec;
    setCurrentTimeSec(segment.startSec);
    setActiveSegmentId(segment.id);
    previewStopAtRef.current = segment.endSec;
    video.play().then(() => setIsPlaying(true)).catch(() => undefined);
  };

  const handleAnalyze = async () => {
    if (!videoUrl || analyzing) return;
    const cleanSubjectId = subjectId.trim() || generateSubjectId();
    if (!subjectId.trim()) setSubjectId(cleanSubjectId);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setAnalyzing(true);
    setAnalysisError(null);
    setAnalysisResult(null);
    setProgress({
      phase: 'loading-model',
      segmentIndex: 0,
      totalSegments: segments.filter((s) => s.enabled).length,
      frameIndex: 0,
      totalFrames: 0,
      detectedFrames: 0,
      percent: 1,
      message: 'Đang chuẩn bị phân tích...',
      activeDelegate: delegate === 'GPU' && gpuInfo.available ? 'GPU' : 'CPU',
      gpuRenderer: delegate === 'GPU' && gpuInfo.available ? gpuInfo.renderer : null,
    });

    try {
      const result = await analyzeVideoSegmentsToZip({
        videoUrl,
        videoFile: videoFile ?? undefined,
        segments,
        config: {
          subjectId: cleanSubjectId,
          fps,
          modelVariant,
          delegate,
        },
        signal: controller.signal,
        onProgress: setProgress,
      });
      setAnalysisResult(result);
      setStatusMessage(
        `Hoàn tất: ${result.frameCount} khung hình, ${result.landmarkRowCount} dòng landmark. Đang tải ${result.zipFilename}.`,
      );
      triggerZipDownload(result.zipBlob, result.zipFilename);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusMessage('Đã hủy quá trình phân tích.');
      } else {
        const msg = err instanceof Error ? err.message : 'Có lỗi xảy ra khi phân tích video.';
        setAnalysisError(msg);
      }
    } finally {
      setAnalyzing(false);
      abortControllerRef.current = null;
    }
  };

  const handleCancelAnalysis = () => {
    abortControllerRef.current?.abort();
  };

  // Keyboard shortcuts: Space (play/pause), M (place marker), ArrowLeft/Right (step 1 frame)
  useEffect(() => {
    if (!videoUrl) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'm' || event.key === 'M') {
        event.preventDefault();
        handlePlaceMarker();
      } else if (event.key === 'x' || event.key === 'X') {
        if (currentSegment && !analyzing) {
          event.preventDefault();
          handleToggleSegment(currentSegment.id);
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
  }, [analyzing, currentSegment, handlePlaceMarker, handleToggleSegment, stepFrame, togglePlay, videoUrl]);

  const enabledCount = useMemo(() => segments.filter((s) => s.enabled).length, [segments]);

  const isInferenceLab = mode === 'inference-lab';

  return (
    <div
      className={`${styles.page} ${isInferenceLab ? styles.pageViewportFit : ''}`}
      data-testid="photo-lab-page"
    >
      <header className={`${styles.topBar} ${isInferenceLab ? styles.topBarCompact : ''}`}>
        <div className={styles.topBarLeft}>
          <Link to={ROUTES.SUPPORT} className={styles.backLink} aria-label="Quay lại Công cụ hỗ trợ">
            <ArrowLeft size={15} aria-hidden="true" />
            {!isInferenceLab ? <span>Quay lại</span> : null}
          </Link>
          {!isInferenceLab ? (
            <div className={styles.titleBlock}>
              <h1 className={styles.pageTitle}>Cắt video &amp; Xuất Pose Dataset</h1>
              {videoFile ? (
                <p className={styles.fileMeta}>
                  {videoFile.name} · {formatBytes(videoFile.size)} · {formatTimecode(durationSec)}
                </p>
              ) : null}
            </div>
          ) : (
            <h1 className={styles.srOnly}>Inference Lab — Video Pose Dataset</h1>
          )}
        </div>

        <div className={styles.topBarActions}>
          {!isInferenceLab ? (
            <div
              className={`${styles.gpuBadge} ${
                delegate === 'GPU' && gpuInfo.available ? styles.gpuBadgeOk : styles.gpuBadgeWarn
              }`}
              data-testid="gpu-status-badge"
              title={gpuInfo.vendor ? `${gpuInfo.vendor} — ${gpuInfo.renderer}` : gpuInfo.renderer}
            >
              <Cpu size={14} aria-hidden="true" />
              <span>
                {delegate === 'CPU'
                  ? 'Đang chọn: CPU'
                  : gpuInfo.available
                    ? `GPU: ${gpuInfo.renderer}`
                    : `CPU (${gpuInfo.renderer})`}
              </span>
            </div>
          ) : (
            <div
              className={`${styles.gpuBadge} ${styles.gpuBadgeCompact} ${
                delegate === 'GPU' && gpuInfo.available ? styles.gpuBadgeOk : styles.gpuBadgeWarn
              }`}
              data-testid="gpu-status-badge"
              title={gpuInfo.vendor ? `${gpuInfo.vendor} — ${gpuInfo.renderer}` : gpuInfo.renderer}
            >
              <Cpu size={13} aria-hidden="true" />
              <span>{delegate === 'CPU' ? 'CPU' : gpuInfo.available ? 'GPU' : 'CPU'}</span>
            </div>
          )}

          <div className={styles.modeSwitch} role="tablist" aria-label="Chế độ thu thập dataset">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'manual'}
              className={`${styles.modeTab} ${mode === 'manual' ? styles.modeTabActive : ''}`}
              onClick={() => setMode('manual')}
              data-testid="mode-manual-tab"
            >
              Manual
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'auto'}
              className={`${styles.modeTab} ${mode === 'auto' ? styles.modeTabActive : ''}`}
              onClick={() => setMode('auto')}
              data-testid="mode-auto-tab"
            >
              Auto
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'gpu-batch'}
              className={`${styles.modeTab} ${mode === 'gpu-batch' ? styles.modeTabActive : ''}`}
              onClick={() => setMode('gpu-batch')}
              data-testid="mode-gpu-batch-tab"
            >
              GPU Batch
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'inference-lab'}
              className={`${styles.modeTab} ${mode === 'inference-lab' ? styles.modeTabActive : ''}`}
              onClick={() => setMode('inference-lab')}
              data-testid="mode-inference-lab-tab"
            >
              Inference Lab
            </button>
          </div>

          {mode === 'manual' && videoUrl ? (
            <>
              <Button variant="secondary" size="sm" onClick={handleChangeVideo} disabled={analyzing}>
                Đổi video
              </Button>
              <Button
                variant="primary"
                size="md"
                leftIcon={<FileArchive size={16} aria-hidden="true" />}
                onClick={handleAnalyze}
                disabled={analyzing || enabledCount === 0 || durationSec <= 0}
                data-testid="analyze-export-btn"
              >
                {analyzing ? 'Đang phân tích...' : 'Phân tích & Xuất ZIP'}
              </Button>
            </>
          ) : null}
        </div>
      </header>

      <div className={styles.srOnly} aria-live="polite" role="status">
        {statusMessage}
      </div>

      {mode === 'gpu-batch' ? (
        <GpuBatchWorkspace />
      ) : mode === 'inference-lab' ? (
        <MultiModelInferenceWorkspace
          modelVariant={modelVariant}
          delegate={delegate}
        />
      ) : mode === 'auto' ? (
        <AutoLabWorkspace fps={fps} modelVariant={modelVariant} delegate={delegate} />
      ) : !videoUrl ? (
        <VideoDropzone onSelectFile={handleSelectVideoFile} errorMessage={videoError} />
      ) : (
        <div className={styles.workspaceGrid}>
          <div className={styles.leftColumn}>
            <section className={styles.playerCard} aria-label="Trình phát và cắt video">
              <div className={styles.videoFrame}>
                <video
                  ref={videoRef}
                  src={videoUrl}
                  className={`${styles.videoElement} ${
                    isCurrentSegmentDiscarded ? styles.videoElementDiscarded : ''
                  }`}
                  muted={isMuted}
                  playsInline
                  onLoadedMetadata={handleLoadedMetadata}
                  onTimeUpdate={handleTimeUpdate}
                  onEnded={() => {
                    setIsPlaying(false);
                    previewStopAtRef.current = null;
                    setActiveSegmentId(null);
                  }}
                  onError={() => setVideoError('Trình duyệt không thể phát tệp video này.')}
                />
                {isCurrentSegmentDiscarded && currentSegment ? (
                  <div className={styles.videoDiscardedOverlay} role="status">
                    <span>Đoạn {currentSegment.index + 1} đang bị bỏ (không xuất CSV)</span>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<RotateCcw size={13} aria-hidden="true" />}
                      onClick={() => handleToggleSegment(currentSegment.id)}
                      disabled={analyzing}
                    >
                      Giữ lại
                    </Button>
                  </div>
                ) : null}
              </div>

              <div className={styles.transportBar}>
                <div className={styles.transportGroup}>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={togglePlay}
                    leftIcon={isPlaying ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
                    aria-label={isPlaying ? 'Tạm dừng' : 'Phát video'}
                  >
                    {isPlaying ? 'Dừng' : 'Phát'}
                  </Button>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => stepFrame(-1)}
                    aria-label="Lùi 1 khung hình"
                    leftIcon={<ChevronLeft size={15} aria-hidden="true" />}
                  >
                    -1f
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => stepFrame(1)}
                    aria-label="Tiến 1 khung hình"
                    rightIcon={<ChevronRight size={15} aria-hidden="true" />}
                  >
                    +1f
                  </Button>

                  <span className={styles.timeReadout}>
                    {formatTimecode(currentTimeSec)} / {formatTimecode(durationSec)}
                  </span>
                </div>

                <div className={styles.transportGroup}>
                  <label className={styles.inlineSelectLabel}>
                    <span>Tốc độ</span>
                    <select
                      className={styles.selectControl}
                      value={playbackRate}
                      onChange={(e) => {
                        const rate = Number(e.target.value);
                        setPlaybackRate(rate);
                        if (videoRef.current) videoRef.current.playbackRate = rate;
                      }}
                    >
                      {PLAYBACK_RATES.map((rate) => (
                        <option key={rate} value={rate}>
                          {rate}x
                        </option>
                      ))}
                    </select>
                  </label>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsMuted((m) => !m)}
                    aria-label={isMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
                    leftIcon={isMuted ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
                  >
                    {isMuted ? 'Tắt tiếng' : 'Có tiếng'}
                  </Button>

                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<Scissors size={15} aria-hidden="true" />}
                    onClick={handlePlaceMarker}
                    disabled={analyzing || durationSec <= 0}
                    data-testid="place-marker-btn"
                  >
                    Đặt dấu cắt (M)
                  </Button>

                  <Button
                    variant={isCurrentSegmentDiscarded ? 'secondary' : 'ghost'}
                    size="sm"
                    leftIcon={
                      isCurrentSegmentDiscarded ? (
                        <RotateCcw size={15} aria-hidden="true" />
                      ) : (
                        <Ban size={15} aria-hidden="true" />
                      )
                    }
                    onClick={() => currentSegment && handleToggleSegment(currentSegment.id)}
                    disabled={analyzing || !currentSegment}
                    data-testid="toggle-discard-segment-btn"
                  >
                    {isCurrentSegmentDiscarded ? 'Giữ đoạn này (X)' : 'Bỏ đoạn này (X)'}
                  </Button>
                </div>
              </div>

              <VideoCutTimeline
                durationSec={durationSec}
                currentTimeSec={currentTimeSec}
                markers={markers}
                segments={segments}
                activeSegmentId={activeSegmentId}
                disabled={analyzing}
                onSeek={seekTo}
                onMoveMarker={handleMoveMarker}
                onRemoveMarker={handleRemoveMarker}
                onToggleSegment={handleToggleSegment}
              />

              {undoMarkers ? (
                <div className={styles.undoBar} role="status">
                  <span>Đã xóa {undoMarkers.length} dấu cắt.</span>
                  <Button variant="ghost" size="sm" onClick={handleUndoClearMarkers}>
                    Hoàn tác
                  </Button>
                </div>
              ) : null}
            </section>
          </div>

          <div className={styles.rightColumn}>
            <section className={styles.panelCard} aria-label="Cấu hình xuất dữ liệu">
              <h2 className={styles.panelTitle}>Cấu hình xuất dataset</h2>

              <div className={styles.configGrid}>
                <div className={styles.fieldGroup}>
                  <label htmlFor="subject-id-input" className={styles.fieldLabel}>
                    subject_id (mã học viên)
                  </label>
                  <div className={styles.subjectRow}>
                    <Input
                      id="subject-id-input"
                      value={subjectId}
                      onChange={(e) => setSubjectId(e.target.value)}
                      disabled={analyzing}
                      placeholder="P..."
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<RefreshCw size={14} aria-hidden="true" />}
                      onClick={() => setSubjectId(generateSubjectId())}
                      disabled={analyzing}
                      aria-label="Tạo mã subject_id mới"
                    >
                      Tạo mới
                    </Button>
                  </div>
                </div>

                <div className={styles.fieldRowTwo}>
                  <div className={styles.fieldGroup}>
                    <label htmlFor="fps-select" className={styles.fieldLabel}>
                      Tần suất lấy mẫu (FPS)
                    </label>
                    <select
                      id="fps-select"
                      className={styles.selectControl}
                      value={fps}
                      onChange={(e) => setFps(Number(e.target.value))}
                      disabled={analyzing}
                    >
                      {FPS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt} fps
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={styles.fieldGroup}>
                    <label htmlFor="pose-model-select" className={styles.fieldLabel}>
                      Mô hình Pose
                    </label>
                    <select
                      id="pose-model-select"
                      className={styles.selectControl}
                      value={modelVariant}
                      onChange={(e) => setModelVariant(e.target.value as PoseModelVariant)}
                      disabled={analyzing}
                    >
                      <option value="full">Pose Full (Chính xác cao)</option>
                      <option value="lite">Pose Lite (Nhanh)</option>
                    </select>
                  </div>
                </div>

                <div className={styles.fieldGroup}>
                  <label htmlFor="pose-delegate-select" className={styles.fieldLabel}>
                    Bộ xử lý (Delegate)
                  </label>
                  <select
                    id="pose-delegate-select"
                    className={styles.selectControl}
                    value={delegate}
                    onChange={(e) => setDelegate(e.target.value as PoseDelegate)}
                    disabled={analyzing}
                  >
                    <option value="GPU">GPU (Mặc định · Tăng tốc phần cứng)</option>
                    <option value="CPU">CPU (Tương thích cao)</option>
                  </select>
                  <p className={styles.gpuInfoNote}>
                    {gpuInfo.available
                      ? `GPU phát hiện: ${gpuInfo.renderer}`
                      : `Không có GPU phần cứng (${gpuInfo.renderer}). ${gpuInfo.reason ?? ''}`}
                  </p>
                </div>
              </div>
            </section>

            <SegmentListPanel
              segments={segments}
              fps={fps}
              activeSegmentId={activeSegmentId}
              disabled={analyzing}
              onToggleSegment={handleToggleSegment}
              onPreviewSegment={handlePreviewSegment}
              onRemoveMarker={handleRemoveMarker}
              onClearAllMarkers={handleClearAllMarkers}
            />

            {analyzing && progress ? (
              <section className={styles.panelCard} aria-label="Tiến trình phân tích" aria-busy="true">
                <div className={styles.progressHeader}>
                  <strong>{progress.message}</strong>
                  <span className={styles.progressPercent}>{progress.percent}%</span>
                </div>
                <div className={styles.progressTrack} role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}>
                  <div className={styles.progressFill} style={{ width: `${progress.percent}%` }} />
                </div>
                <div className={styles.progressFooter}>
                  <span>
                    {progress.activeDelegate === 'GPU' && progress.gpuRenderer
                      ? `GPU: ${progress.gpuRenderer}`
                      : 'Đang chạy trên CPU'}
                    {' · '}
                    Đã nhận diện: {progress.detectedFrames} khung hình
                  </span>
                  <Button variant="danger" size="sm" onClick={handleCancelAnalysis}>
                    Hủy
                  </Button>
                </div>
                {progress.fallbackReason ? (
                  <p className={styles.gpuInfoNote}>{progress.fallbackReason}</p>
                ) : null}
              </section>
            ) : null}

            {analysisError ? (
              <section className={styles.errorCard} role="alert">
                <p>{analysisError}</p>
                <Button variant="secondary" size="sm" onClick={handleAnalyze}>
                  Thử lại
                </Button>
              </section>
            ) : null}

            {analysisResult ? (
              <section className={styles.resultCard} aria-label="Kết quả xuất ZIP">
                <div className={styles.resultHeader}>
                  <div>
                    <h2 className={styles.resultTitle}>Đã xuất gói dữ liệu thành công</h2>
                    <p className={styles.resultSubtitle}>
                      {analysisResult.zipFilename} ({formatBytes(analysisResult.byteLength)})
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<Download size={15} aria-hidden="true" />}
                    onClick={() => triggerZipDownload(analysisResult.zipBlob, analysisResult.zipFilename)}
                  >
                    Tải lại ZIP
                  </Button>
                </div>

                <dl className={styles.resultStats}>
                  <div>
                    <dt>Số đoạn đã xuất</dt>
                    <dd>{analysisResult.segmentCount}</dd>
                  </div>
                  <div>
                    <dt>Tổng khung hình</dt>
                    <dd>{analysisResult.frameCount.toLocaleString('vi-VN')}</dd>
                  </div>
                  <div>
                    <dt>Phát hiện Pose</dt>
                    <dd>{analysisResult.detectedFrameCount.toLocaleString('vi-VN')}</dd>
                  </div>
                  <div>
                    <dt>Dòng Landmark</dt>
                    <dd>{analysisResult.landmarkRowCount.toLocaleString('vi-VN')}</dd>
                  </div>
                  <div className={styles.resultStatFull}>
                    <dt>Bộ xử lý đã dùng</dt>
                    <dd>
                      {analysisResult.activeDelegate === 'GPU' && analysisResult.gpuRenderer
                        ? `GPU · ${analysisResult.gpuRenderer}`
                        : 'CPU'}
                    </dd>
                  </div>
                </dl>
                {analysisResult.fallbackReason ? (
                  <p className={styles.gpuInfoNote}>{analysisResult.fallbackReason}</p>
                ) : null}
              </section>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
