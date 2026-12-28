import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Download,
  FileArchive,
  Pause,
  Play,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Scissors,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { buildAutoDatasetZip } from '../auto/auto-export';
import { runAutoAnalysisForVideo, type AutoPipelineProgress } from '../auto/auto-pipeline';
import { computeDatasetCoverageStats } from '../auto/coverage-stats';
import { loadPoomsaeTemplates } from '../auto/template-loader';
import {
  DEFAULT_ADAPTIVE_CUT_CONFIG,
  type AdaptiveCutConfig,
  type AutoVideoSession,
  type DatasetExportMode,
  type TemplateValidationReport,
} from '../auto/types';
import { generateSubjectId } from '../core/id-generator';
import {
  addCutMarker,
  buildSegmentsFromMarkers,
  formatTimecode,
  moveCutMarker,
  removeCutMarker,
} from '../core/segments';
import type { CutSegment, PoseDelegate, PoseModelVariant } from '../types';
import { AnnotationReviewView } from './AnnotationReviewView';
import { CoverageDashboard } from './CoverageDashboard';
import { SegmentListPanel } from './SegmentListPanel';
import { VideoCutTimeline } from './VideoCutTimeline';
import styles from '../styles/photoLab.module.scss';

interface QueuedVideo {
  id: string;
  file: File;
  url: string;
  durationSec: number;
  markers: number[];
  segments: CutSegment[];
}

interface AutoLabWorkspaceProps {
  fps: number;
  modelVariant: PoseModelVariant;
  delegate: PoseDelegate;
}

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

export function AutoLabWorkspace({ fps, modelVariant, delegate }: AutoLabWorkspaceProps) {
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const previewStopAtRef = useRef<number | null>(null);

  const [templateReport, setTemplateReport] = useState<TemplateValidationReport | null>(null);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [poomsaeId, setPoomsaeId] = useState('TAEGEUK_1');
  const [subjectId, setSubjectId] = useState(() => generateSubjectId());
  const [exportMode, setExportMode] = useState<DatasetExportMode>('draft');
  const [cutConfig, setCutConfig] = useState<AdaptiveCutConfig>(DEFAULT_ADAPTIVE_CUT_CONFIG);

  const [queue, setQueue] = useState<QueuedVideo[]>([]);
  const [selectedQueueId, setSelectedQueueId] = useState<string | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeCutSegmentId, setActiveCutSegmentId] = useState<string | null>(null);

  const [sessions, setSessions] = useState<AutoVideoSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<AutoPipelineProgress | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    let alive = true;
    loadPoomsaeTemplates()
      .then((report) => {
        if (!alive) return;
        setTemplateReport(report);
        if (report.poomsaeIds.length > 0 && !report.templatesById[poomsaeId]) {
          setPoomsaeId(report.poomsaeIds[0]);
        }
      })
      .catch((err) => {
        if (!alive) return;
        setTemplateError(err instanceof Error ? err.message : 'Không tải được poomsae_templates.csv.');
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const selectedQueueVideo = useMemo(
    () => queue.find((q) => q.id === selectedQueueId) ?? queue[0] ?? null,
    [queue, selectedQueueId],
  );

  const updateQueueItem = useCallback((id: string, updater: (item: QueuedVideo) => QueuedVideo) => {
    setQueue((prev) => prev.map((q) => (q.id === id ? updater(q) : q)));
  }, []);

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const next: QueuedVideo[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('video/')) continue;
      next.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        url: URL.createObjectURL(file),
        durationSec: 0,
        markers: [],
        segments: [],
      });
    }
    setQueue((prev) => [...prev, ...next]);
    if (next.length > 0) {
      setSelectedQueueId((prev) => prev ?? next[0].id);
      setCurrentTimeSec(0);
      setIsPlaying(false);
    }
    setStatusMessage(`Đã thêm ${next.length} video. Bạn có thể cắt/bỏ đoạn thừa trước khi chạy Auto.`);
  };

  const handleRemoveQueuedVideo = (id: string) => {
    const target = queue.find((q) => q.id === id);
    if (target) URL.revokeObjectURL(target.url);
    setQueue((prev) => {
      const next = prev.filter((q) => q.id !== id);
      if (selectedQueueId === id) {
        setSelectedQueueId(next[0]?.id ?? null);
        setCurrentTimeSec(0);
        setIsPlaying(false);
      }
      return next;
    });
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (activeSessionId === id) setActiveSessionId(null);
  };

  const handlePreTrimLoadedMetadata = () => {
    const v = previewVideoRef.current;
    if (!v || !selectedQueueVideo || !Number.isFinite(v.duration) || v.duration <= 0) return;
    const dur = v.duration;
    if (selectedQueueVideo.durationSec === dur && selectedQueueVideo.segments.length > 0) return;
    updateQueueItem(selectedQueueVideo.id, (item) => ({
      ...item,
      durationSec: dur,
      segments: buildSegmentsFromMarkers(item.markers, dur, item.segments),
    }));
  };

  const seekPreTrim = useCallback(
    (sec: number) => {
      if (!selectedQueueVideo) return;
      const clamped = Math.max(0, Math.min(selectedQueueVideo.durationSec || sec, sec));
      previewStopAtRef.current = null;
      if (previewVideoRef.current) previewVideoRef.current.currentTime = clamped;
      setCurrentTimeSec(clamped);
    },
    [selectedQueueVideo],
  );

  const togglePreTrimPlay = () => {
    const v = previewVideoRef.current;
    if (!v) return;
    previewStopAtRef.current = null;
    if (v.paused) {
      v.play().then(() => setIsPlaying(true)).catch(() => undefined);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const handlePlacePreTrimMarker = useCallback(() => {
    if (!selectedQueueVideo || selectedQueueVideo.durationSec <= 0 || running) return;
    const nextMarkers = addCutMarker(selectedQueueVideo.markers, currentTimeSec, selectedQueueVideo.durationSec);
    if (nextMarkers.length === selectedQueueVideo.markers.length) {
      setStatusMessage('Vị trí dấu cắt quá gần đầu, cuối hoặc dấu cắt khác.');
      return;
    }
    updateQueueItem(selectedQueueVideo.id, (item) => ({
      ...item,
      markers: nextMarkers,
      segments: buildSegmentsFromMarkers(nextMarkers, item.durationSec, item.segments),
    }));
    setStatusMessage(`Đã đặt dấu cắt tại ${formatTimecode(currentTimeSec)} (${nextMarkers.length + 1} đoạn).`);
  }, [currentTimeSec, running, selectedQueueVideo, updateQueueItem]);

  const handleMovePreTrimMarker = (markerIndex: number, newTimeSec: number) => {
    if (!selectedQueueVideo) return;
    updateQueueItem(selectedQueueVideo.id, (item) => {
      const nextMarkers = moveCutMarker(item.markers, markerIndex, newTimeSec, item.durationSec);
      return {
        ...item,
        markers: nextMarkers,
        segments: buildSegmentsFromMarkers(nextMarkers, item.durationSec, item.segments),
      };
    });
  };

  const handleRemovePreTrimMarker = (markerIndex: number) => {
    if (!selectedQueueVideo) return;
    updateQueueItem(selectedQueueVideo.id, (item) => {
      const nextMarkers = removeCutMarker(item.markers, markerIndex);
      return {
        ...item,
        markers: nextMarkers,
        segments: buildSegmentsFromMarkers(nextMarkers, item.durationSec, item.segments),
      };
    });
  };

  const handleClearPreTrimMarkers = () => {
    if (!selectedQueueVideo) return;
    updateQueueItem(selectedQueueVideo.id, (item) => ({
      ...item,
      markers: [],
      segments: buildSegmentsFromMarkers([], item.durationSec),
    }));
    setStatusMessage('Đã xóa toàn bộ dấu cắt của video này.');
  };

  const handleTogglePreTrimSegment = (segmentId: string) => {
    if (!selectedQueueVideo) return;
    updateQueueItem(selectedQueueVideo.id, (item) => ({
      ...item,
      segments: item.segments.map((s) => (s.id === segmentId ? { ...s, enabled: !s.enabled } : s)),
    }));
  };

  const handlePreviewPreTrimSegment = (segment: CutSegment) => {
    const v = previewVideoRef.current;
    if (!v) return;
    v.currentTime = segment.startSec;
    setCurrentTimeSec(segment.startSec);
    setActiveCutSegmentId(segment.id);
    previewStopAtRef.current = segment.endSec;
    v.play().then(() => setIsPlaying(true)).catch(() => undefined);
  };

  const currentCutSegment = useMemo(() => {
    if (!selectedQueueVideo || selectedQueueVideo.segments.length === 0) return null;
    return (
      selectedQueueVideo.segments.find((s) => currentTimeSec >= s.startSec && currentTimeSec < s.endSec) ??
      selectedQueueVideo.segments[selectedQueueVideo.segments.length - 1]
    );
  }, [currentTimeSec, selectedQueueVideo]);

  const handleRunAuto = async () => {
    if (queue.length === 0 || running) return;
    const steps = templateReport?.templatesById[poomsaeId] ?? [];
    const cleanSubjectId = subjectId.trim() || generateSubjectId();
    if (!subjectId.trim()) setSubjectId(cleanSubjectId);

    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setStatusMessage('');

    const completed: AutoVideoSession[] = [...sessions];
    try {
      for (let i = 0; i < queue.length; i++) {
        const item = queue[i];
        // Re-run cleanly if user changed pre-trim cuts, or skip only if already analyzed & untouched
        const existingIdx = completed.findIndex((s) => s.id === item.id);
        const includedRanges =
          item.segments.length > 0
            ? item.segments
                .filter((s) => s.enabled)
                .map((s) => ({ startSec: s.startSec, endSec: s.endSec }))
            : undefined;

        const session = await runAutoAnalysisForVideo({
          id: item.id,
          fileName: item.file.name,
          videoUrl: item.url,
          subjectId: cleanSubjectId,
          poomsaeId,
          templateSteps: steps,
          fps,
          modelVariant,
          delegate,
          cutConfig,
          includedRanges,
          signal: controller.signal,
          onProgress: setProgress,
        });

        if (existingIdx >= 0) completed[existingIdx] = session;
        else completed.push(session);

        setSessions([...completed]);
        setActiveSessionId(session.id);
      }
      setStatusMessage(`Hoàn tất phân tích tự động ${completed.length} video.`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusMessage('Đã hủy phân tích Mode Auto.');
      } else {
        setStatusMessage(err instanceof Error ? err.message : 'Có lỗi khi chạy Mode Auto.');
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const handleExportBatch = (mode: DatasetExportMode) => {
    if (sessions.length === 0) return;
    const bundle = buildAutoDatasetZip({ sessions, mode });
    triggerZipDownload(bundle.blob, bundle.filename);
    setStatusMessage(
      `Đã xuất ${mode === 'verified' ? 'Verified' : 'Draft'} Dataset: ${bundle.frameRows.length} frame, ${bundle.landmarkRows.length} dòng landmark.`,
    );
  };

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null,
    [activeSessionId, sessions],
  );

  const coverageStats = useMemo(() => computeDatasetCoverageStats(sessions), [sessions]);

  const handleUpdateSession = (next: AutoVideoSession) => {
    setSessions((prev) => prev.map((s) => (s.id === next.id ? next : s)));
  };

  return (
    <div className={styles.autoWorkspace} data-testid="auto-lab-workspace">
      <div className={styles.autoConfigCard}>
        <div className={styles.autoConfigGrid}>
          <label className={styles.fieldLabel}>
            <span>Bài quyền (từ poomsae_templates.csv)</span>
            <select
              className={styles.selectInput}
              value={poomsaeId}
              onChange={(e) => setPoomsaeId(e.target.value)}
            >
              {(templateReport?.poomsaeIds ?? ['TAEGEUK_1']).map((id) => (
                <option key={id} value={id}>
                  {id} ({templateReport?.templatesById[id]?.length ?? 0} bước)
                </option>
              ))}
            </select>
          </label>

          <label className={styles.fieldLabel}>
            <span>Subject ID</span>
            <div className={styles.subjectInputRow}>
              <Input
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                placeholder="P..."
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSubjectId(generateSubjectId())}
                title="Tạo Subject ID mới"
              >
                <RefreshCw size={14} />
              </Button>
            </div>
          </label>

          <label className={styles.fieldLabel}>
            <span>Thời lượng mục tiêu (ms)</span>
            <Input
              type="number"
              min={3000}
              max={30000}
              step={1000}
              value={cutConfig.targetDurationMs}
              onChange={(e) =>
                setCutConfig((c) => ({ ...c, targetDurationMs: Number(e.target.value) || 10000 }))
              }
            />
          </label>

          <label className={styles.fieldLabel}>
            <span>Số tổ hợp / mẫu (min–max)</span>
            <div className={styles.subjectInputRow}>
              <Input
                type="number"
                min={1}
                max={10}
                value={cutConfig.minCombinations}
                onChange={(e) =>
                  setCutConfig((c) => ({ ...c, minCombinations: Math.max(1, Number(e.target.value) || 3) }))
                }
              />
              <Input
                type="number"
                min={1}
                max={12}
                value={cutConfig.maxCombinations}
                onChange={(e) =>
                  setCutConfig((c) => ({
                    ...c,
                    maxCombinations: Math.max(c.minCombinations, Number(e.target.value) || 5),
                  }))
                }
              />
            </div>
          </label>
        </div>

        {templateError ? <div className={styles.warnBanner}>{templateError}</div> : null}
        {templateReport && templateReport.issues.length > 0 ? (
          <div className={styles.infoBanner}>
            Kiểm tra CSV template: {templateReport.issues.length} cảnh báo/lỗi (đã giữ nguyên nhãn gốc, không tự sửa).
          </div>
        ) : null}

        <div className={styles.autoActionBar}>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            multiple
            className={styles.hiddenInput}
            onChange={(e) => handleFilesSelected(e.target.files)}
          />
          <Button variant="secondary" onClick={() => fileInputRef.current?.click()} disabled={running}>
            <Upload size={15} />
            <span>Thêm video ({queue.length})</span>
          </Button>

          <Button variant="primary" onClick={handleRunAuto} disabled={running || queue.length === 0}>
            <PlayCircle size={15} />
            <span>{running ? 'Đang phân tích...' : 'Chạy Auto trên các đoạn đã giữ'}</span>
          </Button>

          {running ? (
            <Button variant="ghost" onClick={() => abortRef.current?.abort()}>
              Hủy
            </Button>
          ) : null}

          <div className={styles.exportGroup}>
            <select
              className={styles.selectInput}
              value={exportMode}
              onChange={(e) => setExportMode(e.target.value as DatasetExportMode)}
            >
              <option value="draft">Draft Dataset (kiểm duyệt)</option>
              <option value="verified">Verified Dataset (Ground Truth)</option>
            </select>
            <Button
              variant="secondary"
              disabled={sessions.length === 0}
              onClick={() => handleExportBatch('draft')}
            >
              <Download size={14} /> Xuất Draft ZIP
            </Button>
            <Button
              variant="primary"
              disabled={sessions.length === 0}
              onClick={() => handleExportBatch('verified')}
            >
              <FileArchive size={14} /> Xuất Verified ZIP
            </Button>
          </div>
        </div>

        {progress ? (
          <div className={styles.progressBox}>
            <div className={styles.progressText}>
              <span>{progress.message}</span>
              <strong>{progress.percent}%</strong>
            </div>
            <div className={styles.progressBarTrack}>
              <div className={styles.progressBarFill} style={{ width: `${progress.percent}%` }} />
            </div>
          </div>
        ) : null}

        {statusMessage ? <p className={styles.fileMeta}>{statusMessage}</p> : null}
      </div>

      {/* Queue selector & Pre-trim Cut / Discard Panel (reuses VideoCutTimeline + SegmentListPanel) */}
      {queue.length > 0 ? (
        <section className={styles.autoConfigCard} aria-label="Cắt và chọn phần video trước khi Auto cắt">
          <div className={styles.sectionHeader}>
            <h3 className={styles.sectionTitle}>Bước 1 — Cắt &amp; bỏ đoạn thừa trước khi chạy Auto</h3>
            <div className={styles.sessionTabs}>
              {queue.map((q) => {
                const kept = q.segments.filter((s) => s.enabled).length;
                const total = q.segments.length || 1;
                return (
                  <div key={q.id} className={styles.subjectInputRow}>
                    <button
                      type="button"
                      className={`${styles.sessionTab} ${q.id === selectedQueueVideo?.id ? styles.sessionTabActive : ''}`}
                      onClick={() => {
                        setSelectedQueueId(q.id);
                        setCurrentTimeSec(0);
                        setIsPlaying(false);
                      }}
                    >
                      {q.file.name} {q.segments.length > 0 ? `(${kept}/${total} đoạn)` : ''}
                    </button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveQueuedVideo(q.id)}
                      disabled={running}
                      aria-label={`Xóa video ${q.file.name}`}
                      title="Xóa video khỏi hàng đợi"
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>

          {selectedQueueVideo ? (
            <div className={styles.workspaceGrid}>
              <div className={styles.leftColumn}>
                <div className={styles.playerCard}>
                  <div className={styles.videoFrame}>
                    <video
                      ref={previewVideoRef}
                      src={selectedQueueVideo.url}
                      className={`${styles.videoElement} ${
                        currentCutSegment && !currentCutSegment.enabled ? styles.videoElementDiscarded : ''
                      }`}
                      muted
                      playsInline
                      onLoadedMetadata={handlePreTrimLoadedMetadata}
                      onTimeUpdate={() => {
                        const v = previewVideoRef.current;
                        if (!v) return;
                        setCurrentTimeSec(v.currentTime);
                        if (previewStopAtRef.current !== null && v.currentTime >= previewStopAtRef.current) {
                          v.pause();
                          previewStopAtRef.current = null;
                          setIsPlaying(false);
                          setActiveCutSegmentId(null);
                        }
                      }}
                      onEnded={() => {
                        setIsPlaying(false);
                        previewStopAtRef.current = null;
                        setActiveCutSegmentId(null);
                      }}
                    />
                    {currentCutSegment && !currentCutSegment.enabled ? (
                      <div className={styles.videoDiscardedOverlay} role="status">
                        <span>Đoạn {currentCutSegment.index + 1} đã bỏ (sẽ không chạy Auto)</span>
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={<RotateCcw size={13} />}
                          onClick={() => handleTogglePreTrimSegment(currentCutSegment.id)}
                          disabled={running}
                        >
                          Giữ lại
                        </Button>
                      </div>
                    ) : null}
                  </div>

                  <div className={styles.transportBar}>
                    <div className={styles.transportGroup}>
                      <Button variant="secondary" size="sm" onClick={togglePreTrimPlay} disabled={running}>
                        {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                        <span>{isPlaying ? 'Tạm dừng' : 'Phát'}</span>
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<Scissors size={14} />}
                        onClick={handlePlacePreTrimMarker}
                        disabled={running || selectedQueueVideo.durationSec <= 0}
                      >
                        Đặt dấu cắt
                      </Button>
                      {currentCutSegment ? (
                        <Button
                          variant={currentCutSegment.enabled ? 'ghost' : 'secondary'}
                          size="sm"
                          leftIcon={currentCutSegment.enabled ? <Ban size={14} /> : <RotateCcw size={14} />}
                          onClick={() => handleTogglePreTrimSegment(currentCutSegment.id)}
                          disabled={running}
                        >
                          {currentCutSegment.enabled ? 'Bỏ đoạn này' : 'Giữ lại đoạn này'}
                        </Button>
                      ) : null}
                    </div>
                    <span className={styles.timeReadout}>
                      {formatTimecode(currentTimeSec)} / {formatTimecode(selectedQueueVideo.durationSec)}
                    </span>
                  </div>

                  {selectedQueueVideo.durationSec > 0 ? (
                    <VideoCutTimeline
                      durationSec={selectedQueueVideo.durationSec}
                      currentTimeSec={currentTimeSec}
                      markers={selectedQueueVideo.markers}
                      segments={selectedQueueVideo.segments}
                      activeSegmentId={activeCutSegmentId}
                      disabled={running}
                      onSeek={seekPreTrim}
                      onMoveMarker={handleMovePreTrimMarker}
                      onRemoveMarker={handleRemovePreTrimMarker}
                      onToggleSegment={handleTogglePreTrimSegment}
                    />
                  ) : null}
                </div>
              </div>

              <div className={styles.rightColumn}>
                <SegmentListPanel
                  segments={selectedQueueVideo.segments}
                  fps={fps}
                  activeSegmentId={activeCutSegmentId}
                  disabled={running}
                  onToggleSegment={handleTogglePreTrimSegment}
                  onPreviewSegment={handlePreviewPreTrimSegment}
                  onRemoveMarker={handleRemovePreTrimMarker}
                  onClearAllMarkers={handleClearPreTrimMarkers}
                />
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {sessions.length > 0 ? (
        <>
          <div className={styles.sessionTabs}>
            {sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`${styles.sessionTab} ${s.id === activeSession?.id ? styles.sessionTabActive : ''}`}
                onClick={() => setActiveSessionId(s.id)}
              >
                {s.fileName} ({s.events.length} events · {s.segments.length} mẫu)
              </button>
            ))}
          </div>

          <CoverageDashboard stats={coverageStats} />

          {activeSession ? (
            <AnnotationReviewView
              session={activeSession}
              onUpdateSession={handleUpdateSession}
              exportMode={exportMode}
            />
          ) : null}
        </>
      ) : queue.length === 0 ? (
        <div className={styles.emptyAutoCard}>
          <p>
            Chọn <strong>một hoặc nhiều video bài quyền</strong> (Taegeuk 1–8). Bạn có thể{' '}
            <strong>cắt &amp; bỏ các đoạn thừa</strong> (mở đầu, đi lại, nghỉ, lỗi), sau đó bấm{' '}
            <strong>Chạy Auto trên các đoạn đã giữ</strong> để trích xuất 33 Pose Landmark, đối chiếu{' '}
            <code>poomsae_templates.csv</code> và tự động cắt mẫu adaptive.
          </p>
        </div>
      ) : null}
    </div>
  );
}
