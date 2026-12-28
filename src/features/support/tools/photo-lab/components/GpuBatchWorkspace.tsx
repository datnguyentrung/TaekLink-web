import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FileArchive,
  Play,
  RefreshCw,
  Square,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { generateSubjectId } from '../core/id-generator';
import styles from '../styles/photoLab.module.scss';

interface GpuProbeStatus {
  available: boolean;
  pythonPath: string | null;
  ffmpegAvailable: boolean;
  cudaAvailable: boolean;
  gpuName: string | null;
  vramTotalMb: number;
  vramUsedMb: number;
  gpuUtilPercent: number;
  driverVersion: string | null;
  torchVersion: string | null;
  cudaVersion: string | null;
  engine: string;
  reason?: string | null;
}

interface CompletedZip {
  fileName: string;
  zipName: string;
  zipSizeBytes: number;
  frameCount: number;
  detectedFrameCount: number;
  elapsedSec: number;
  avgFps: number;
  decoderMode: string;
  personLabel?: string;
}

interface GpuBatchJobState {
  jobId: string;
  state: 'uploading' | 'running' | 'done' | 'error' | 'cancelled';
  message: string;
  gpuName: string | null;
  gpuUtilPercent: number;
  vramUsedMb: number;
  vramTotalMb: number;
  decoderMode: string | null;
  currentVideoIndex: number;
  totalVideos: number;
  completedVideosCount: number;
  currentFileName: string | null;
  currentPercent: number;
  currentProcessedFrames: number;
  currentEstimatedFrames: number;
  currentDetectedFrames: number;
  fpsThroughput: number;
  completedZips: CompletedZip[];
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

interface QueuedBatchFile {
  id: string;
  file: File;
}

const FPS_PRESETS = [
  { value: 0, label: 'Giữ nguyên FPS gốc' },
  { value: 60, label: '60 fps' },
  { value: 30, label: '30 fps' },
  { value: 24, label: '24 fps' },
  { value: 15, label: '15 fps' },
] as const;

const BATCH_SIZE_OPTIONS = [16, 32, 48, 64] as const;

const MODEL_OPTIONS = [
  { value: 'blazepose-full-cuda', label: 'BlazePose Full 33 điểm 3D (Chính xác cao nhất · FP16 CUDA)' },
  { value: 'blazepose-lite-cuda', label: 'BlazePose Lite 33 điểm 3D (Nhanh hơn · FP16 CUDA)' },
] as const;

const ROI_MODEL_OPTIONS = [
  { value: 'yolo11l-pose.pt', label: 'YOLO11-L (Chính xác nhất khi che khuất)' },
  { value: 'yolo11m-pose.pt', label: 'YOLO11-M (Cân bằng · Nhanh hơn ~1.6×)' },
  { value: 'yolo11s-pose.pt', label: 'YOLO11-S (Siêu nhanh · Nhanh hơn ~2.5×)' },
] as const;

const MAX_PEOPLE_OPTIONS = [
  { value: 1, label: '1 người (Mặc định · Nhanh nhất)' },
  { value: 2, label: 'Tối đa 2 người (Xuất 2 ZIP / video)' },
  { value: 3, label: 'Tối đa 3 người (Xuất 3 ZIP / video)' },
  { value: 4, label: 'Tối đa 4 người (Xuất 4 ZIP / video)' },
  { value: 6, label: 'Tối đa 6 người (Xuất 6 ZIP / video)' },
] as const;

const MIN_PRESENCE_OPTIONS = [
  { value: 0.1, label: '≥ 10% thời lượng' },
  { value: 0.15, label: '≥ 15% (Khuyên dùng)' },
  { value: 0.25, label: '≥ 25% (Lọc chặt)' },
] as const;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function triggerUrlDownload(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function GpuBatchWorkspace() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pollTimerRef = useRef<number | null>(null);
  const autoDownloadedRef = useRef<Set<string>>(new Set());

  const [gpuStatus, setGpuStatus] = useState<GpuProbeStatus | null>(null);
  const [probing, setProbing] = useState(true);
  const [probeError, setProbeError] = useState<string | null>(null);

  const [queue, setQueue] = useState<QueuedBatchFile[]>([]);
  const [dragging, setDragging] = useState(false);

  const [subjectId, setSubjectId] = useState(() => generateSubjectId());
  const [targetFps, setTargetFps] = useState<number>(0);
  const [batchSize, setBatchSize] = useState<number>(32);
  const [poseModel, setPoseModel] = useState<string>('blazepose-full-cuda');
  const [roiModel, setRoiModel] = useState<string>('yolo11l-pose.pt');
  const [maxPeople, setMaxPeople] = useState<number>(1);
  const [minPresence, setMinPresence] = useState<number>(0.15);
  const [cropPersonVideo, setCropPersonVideo] = useState(true);
  const [enableSmoothing, setEnableSmoothing] = useState(true);
  const [includeVideo, setIncludeVideo] = useState(true);
  const [autoDownload, setAutoDownload] = useState(true);

  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [job, setJob] = useState<GpuBatchJobState | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const fetchGpuStatus = useCallback(async (force = false) => {
    setProbing(true);
    setProbeError(null);
    try {
      const res = await fetch(`/__gpu-pose-batch/status${force ? '?force=1' : ''}`);
      if (!res.ok) {
        throw new Error(`Endpoint local GPU Batch chưa khả dụng (HTTP ${res.status}). Hãy chạy dev server local (npm run dev).`);
      }
      const data = (await res.json()) as GpuProbeStatus;
      setGpuStatus(data);
    } catch (err) {
      setGpuStatus(null);
      setProbeError(
        err instanceof Error
          ? err.message
          : 'Không thể kết nối GPU Batch worker local. Chỉ hỗ trợ khi chạy trên máy local có card NVIDIA.',
      );
    } finally {
      setProbing(false);
    }
  }, []);

  useEffect(() => {
    void fetchGpuStatus(false);
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
    };
  }, [fetchGpuStatus]);

  // Poll running job status
  useEffect(() => {
    if (!job || job.state !== 'running') {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }

    const activeJobId = job.jobId;
    const poll = async () => {
      try {
        const res = await fetch(`/__gpu-pose-batch/jobs/${encodeURIComponent(activeJobId)}`);
        if (!res.ok) return;
        const next = (await res.json()) as GpuBatchJobState;
        setJob(next);

        if (autoDownload) {
          for (const item of next.completedZips) {
            const key = `${activeJobId}/${item.zipName}`;
            if (!autoDownloadedRef.current.has(key)) {
              autoDownloadedRef.current.add(key);
              triggerUrlDownload(
                `/__gpu-pose-batch/jobs/${encodeURIComponent(activeJobId)}/download/${encodeURIComponent(item.zipName)}`,
                item.zipName,
              );
            }
          }
        }
      } catch {
        // ignore transient poll error
      }
    };

    void poll();
    pollTimerRef.current = window.setInterval(poll, 700);
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [autoDownload, job?.jobId, job?.state]);

  const addFiles = (files: FileList | File[]) => {
    const valid = Array.from(files).filter((f) => f.type.startsWith('video/') || /\.(mp4|mov|mkv|avi|webm|m4v)$/i.test(f.name));
    if (valid.length === 0) return;
    setQueue((prev) => [
      ...prev,
      ...valid.map((file) => ({
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`,
        file,
      })),
    ]);
    setRunError(null);
  };

  const removeQueueItem = (id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const isRunning = uploading || job?.state === 'running';
  const canStart = Boolean(gpuStatus?.available) && queue.length > 0 && !isRunning;

  const handleStart = async () => {
    if (!canStart) return;
    const cleanSubject = subjectId.trim() || generateSubjectId();
    if (!subjectId.trim()) setSubjectId(cleanSubject);

    const jobId = `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    autoDownloadedRef.current.clear();
    setRunError(null);
    setJob(null);
    setUploading(true);

    try {
      const savedNames: string[] = [];
      for (let i = 0; i < queue.length; i++) {
        const entry = queue[i].file;
        setUploadStatus(`Đang truyền video ${i + 1}/${queue.length}: ${entry.name} (${formatBytes(entry.size)})...`);
        const res = await fetch(
          `/__gpu-pose-batch/upload?jobId=${encodeURIComponent(jobId)}&filename=${encodeURIComponent(entry.name)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: entry,
          },
        );
        const payload = (await res.json()) as { savedName?: string; error?: string };
        if (!res.ok || !payload.savedName) {
          throw new Error(payload.error || `Không thể tải lên video ${entry.name}.`);
        }
        savedNames.push(payload.savedName);
      }

      setUploadStatus('Đang khởi chạy NVIDIA CUDA worker...');
      const startRes = await fetch('/__gpu-pose-batch/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId,
          files: savedNames,
          subjectId: cleanSubject,
          fps: targetFps,
          batchSize,
          model: poseModel,
          roiModel,
          maxPeople,
          minPresence,
          cropPersonVideo,
          enableSmoothing,
          includeVideo,
        }),
      });
      const startPayload = (await startRes.json()) as GpuBatchJobState & { error?: string };
      if (!startRes.ok) {
        throw new Error(startPayload.error || 'Không thể khởi chạy GPU Batch worker.');
      }
      setJob(startPayload);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Có lỗi khi chạy GPU Batch.');
    } finally {
      setUploading(false);
      setUploadStatus('');
    }
  };

  const handleCancel = async () => {
    if (!job) return;
    try {
      const res = await fetch(`/__gpu-pose-batch/jobs/${encodeURIComponent(job.jobId)}/cancel`, {
        method: 'POST',
      });
      if (res.ok) {
        const next = (await res.json()) as GpuBatchJobState;
        setJob(next);
      }
    } catch {
      // ignore
    }
  };

  const handleDownloadAll = () => {
    if (!job) return;
    job.completedZips.forEach((item, idx) => {
      window.setTimeout(() => {
        triggerUrlDownload(
          `/__gpu-pose-batch/jobs/${encodeURIComponent(job.jobId)}/download/${encodeURIComponent(item.zipName)}`,
          item.zipName,
        );
      }, idx * 250);
    });
  };

  const overallPercent = job
    ? job.state === 'done'
      ? 100
      : Math.min(
          99,
          Math.round(
            (((job.completedVideosCount ?? 0) + (job.currentPercent || 0) / 100) / Math.max(1, job.totalVideos)) * 100,
          ),
        )
    : 0;

  return (
    <div className={styles.workspaceGrid} data-testid="gpu-batch-workspace">
      <div className={styles.leftColumn}>
        {/* Hardware gate card */}
        <section className={styles.panelCard} aria-label="Trạng thái card đồ họa NVIDIA">
          <div className={styles.resultHeader}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <span
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  display: 'grid',
                  placeItems: 'center',
                  background: gpuStatus?.available ? '#F0FDFA' : '#FEF3C7',
                  color: gpuStatus?.available ? '#0F766E' : '#92400E',
                  flexShrink: 0,
                }}
              >
                {gpuStatus?.available ? <Zap size={18} aria-hidden="true" /> : <AlertTriangle size={18} aria-hidden="true" />}
              </span>
              <div style={{ minWidth: 0 }}>
                <h2 className={styles.panelTitle} style={{ margin: 0 }}>
                  {probing
                    ? 'Đang kiểm tra card đồ họa NVIDIA CUDA...'
                    : gpuStatus?.available
                      ? `Sẵn sàng GPU: ${gpuStatus.gpuName}`
                      : 'Yêu cầu card NVIDIA hỗ trợ CUDA'}
                </h2>
                <p className={styles.gpuInfoNote}>
                  {gpuStatus?.available
                    ? `VRAM ${(gpuStatus.vramTotalMb / 1024).toFixed(1)} GB · 33/33 Landmarks 3D (x,y,z,world_*,vis) · PyTorch ${gpuStatus.torchVersion} + ONNX-CUDA · FFmpeg NVDEC`
                    : probeError || gpuStatus?.reason || 'Chưa phát hiện thiết bị GPU CUDA khả dụng.'}
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw size={14} aria-hidden="true" />}
              onClick={() => void fetchGpuStatus(true)}
              disabled={probing || isRunning}
            >
              Kiểm tra lại
            </Button>
          </div>
        </section>

        {/* Multi-video dropzone & queue */}
        <section className={styles.panelCard} aria-label="Hàng đợi video GPU Batch">
          <div className={styles.resultHeader}>
            <h2 className={styles.panelTitle} style={{ margin: 0 }}>
              Danh sách video đầu vào ({queue.length})
            </h2>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*,.mp4,.mov,.mkv,.avi,.webm,.m4v"
                multiple
                className={styles.srOnlyInput}
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Upload size={14} aria-hidden="true" />}
                onClick={() => fileInputRef.current?.click()}
                disabled={isRunning}
              >
                Thêm video (5–N file)
              </Button>
              {queue.length > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setQueue([])}
                  disabled={isRunning}
                >
                  Xóa hết
                </Button>
              ) : null}
            </div>
          </div>

          <div
            className={`${styles.dropzoneCard} ${dragging ? styles.dropzoneDragging : ''}`}
            style={{ maxWidth: '100%', padding: '24px 16px', marginTop: 12 }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!isRunning) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!isRunning) addFiles(e.dataTransfer.files);
            }}
          >
            <Upload size={24} aria-hidden="true" />
            <p style={{ margin: 0, fontWeight: 600 }}>
              Kéo thả nhiều video (5–N video) vào đây để chạy CUDA Batch trong 1 tab
            </p>
            <p className={styles.gpuInfoNote} style={{ margin: 0 }}>
              Mỗi video sẽ xuất ra 1 file <strong>.zip riêng</strong> gồm dataset_frames.csv (19 cột), pose_landmarks.csv (33 điểm chuẩn) và video gốc giữ nguyên chất lượng (level 0).
            </p>
          </div>

          {queue.length > 0 ? (
            <ul style={{ listStyle: 'none', padding: 0, margin: '12px 0 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {queue.map((item, idx) => {
                const doneZip = job?.completedZips.find(
                  (z) => z.fileName.replace(/[^a-zA-Z0-9._-]+/g, '_') === item.file.name.replace(/[^a-zA-Z0-9._-]+/g, '_'),
                );
                return (
                  <li
                    key={item.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 12px',
                      border: '1px solid var(--pl-border)',
                      borderRadius: 10,
                      background: 'var(--pl-surface-soft)',
                      minWidth: 0,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13, overflowWrap: 'anywhere' }}>
                        {idx + 1}. {item.file.name}
                      </div>
                      <div className={styles.gpuInfoNote} style={{ margin: 0 }}>
                        {formatBytes(item.file.size)}
                        {doneZip ? ` · Xong ${doneZip.frameCount} frame (${doneZip.avgFps} fps)` : ''}
                      </div>
                    </div>
                    {doneZip ? (
                      <CheckCircle2 size={18} color="#0F766E" aria-label="Đã hoàn tất" />
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Xóa ${item.file.name}`}
                        onClick={() => removeQueueItem(item.id)}
                        disabled={isRunning}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>

        {/* Live progress */}
        {(uploading || job) ? (
          <section className={styles.panelCard} aria-label="Tiến trình GPU Batch" aria-busy={isRunning}>
            <div className={styles.progressHeader}>
              <strong>{uploading ? uploadStatus : job?.message}</strong>
              <span className={styles.progressPercent}>{uploading ? '...' : `${overallPercent}%`}</span>
            </div>
            <div className={styles.progressTrack} role="progressbar" aria-valuenow={overallPercent} aria-valuemin={0} aria-valuemax={100}>
              <div className={styles.progressFill} style={{ width: `${uploading ? 5 : overallPercent}%` }} />
            </div>

            {job ? (
              <div className={styles.progressFooter} style={{ flexWrap: 'wrap', gap: 8 }}>
                <span>
                  <Cpu size={13} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} aria-hidden="true" />
                  <strong>GPU: {job.gpuUtilPercent}%</strong>
                  {job.vramTotalMb > 0 ? ` · VRAM ${job.vramUsedMb}/${job.vramTotalMb} MB` : ''}
                  {job.fpsThroughput > 0 ? ` · ${job.fpsThroughput} fps` : ''}
                  {job.decoderMode ? ` · ${job.decoderMode}` : ''}
                </span>
                {job.state === 'running' ? (
                  <Button
                    variant="danger"
                    size="sm"
                    leftIcon={<Square size={13} aria-hidden="true" />}
                    onClick={() => void handleCancel()}
                  >
                    Hủy
                  </Button>
                ) : null}
              </div>
            ) : null}
            {job && job.state === 'running' && job.currentFileName ? (
              <p className={styles.gpuInfoNote}>
                Video {job.currentVideoIndex}/{job.totalVideos}: {job.currentFileName} · Frame {job.currentProcessedFrames}/{job.currentEstimatedFrames} · Phát hiện Pose: {job.currentDetectedFrames}
              </p>
            ) : null}
          </section>
        ) : null}

        {runError ? (
          <section className={styles.errorCard} role="alert">
            <p>{runError}</p>
          </section>
        ) : null}
      </div>

      <div className={styles.rightColumn}>
        <section className={styles.panelCard} aria-label="Cấu hình GPU Batch">
          <h2 className={styles.panelTitle}>Cấu hình CUDA Batch</h2>
          <div className={styles.configGrid}>
            <div className={styles.fieldGroup}>
              <label htmlFor="gpu-subject-id" className={styles.fieldLabel}>
                subject_id (mã học viên)
              </label>
              <div className={styles.subjectRow}>
                <Input
                  id="gpu-subject-id"
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  disabled={isRunning}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSubjectId(generateSubjectId())}
                  disabled={isRunning}
                >
                  Tạo mới
                </Button>
              </div>
            </div>

            <div className={styles.fieldGroup}>
              <label htmlFor="gpu-model-select" className={styles.fieldLabel}>
                Mô hình CUDA Pose (FP16)
              </label>
              <select
                id="gpu-model-select"
                className={styles.selectControl}
                value={poseModel}
                onChange={(e) => setPoseModel(e.target.value)}
                disabled={isRunning}
              >
                {MODEL_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.fieldGroup}>
              <label htmlFor="gpu-roi-model-select" className={styles.fieldLabel}>
                Detector cắt khung ROI (Stage 1)
              </label>
              <select
                id="gpu-roi-model-select"
                className={styles.selectControl}
                value={roiModel}
                onChange={(e) => setRoiModel(e.target.value)}
                disabled={isRunning}
              >
                {ROI_MODEL_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.fieldGroup}>
              <label htmlFor="gpu-max-people-select" className={styles.fieldLabel}>
                Số người trong mỗi video
              </label>
              <select
                id="gpu-max-people-select"
                className={styles.selectControl}
                value={maxPeople}
                onChange={(e) => setMaxPeople(Number(e.target.value))}
                disabled={isRunning}
              >
                {MAX_PEOPLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {maxPeople > 1 ? (
              <div className={styles.fieldGroup}>
                <label htmlFor="gpu-min-presence-select" className={styles.fieldLabel}>
                  Lọc nhiễu nền (xuất hiện tối thiểu)
                </label>
                <select
                  id="gpu-min-presence-select"
                  className={styles.selectControl}
                  value={minPresence}
                  onChange={(e) => setMinPresence(Number(e.target.value))}
                  disabled={isRunning}
                >
                  {MIN_PRESENCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className={styles.fieldRowTwo}>
              <div className={styles.fieldGroup}>
                <label htmlFor="gpu-fps-select" className={styles.fieldLabel}>
                  Tần suất lấy mẫu (FPS)
                </label>
                <select
                  id="gpu-fps-select"
                  className={styles.selectControl}
                  value={targetFps}
                  onChange={(e) => setTargetFps(Number(e.target.value))}
                  disabled={isRunning}
                >
                  {FPS_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.fieldGroup}>
                <label htmlFor="gpu-batch-size" className={styles.fieldLabel}>
                  GPU Batch Size (FP16)
                </label>
                <select
                  id="gpu-batch-size"
                  className={styles.selectControl}
                  value={batchSize}
                  onChange={(e) => setBatchSize(Number(e.target.value))}
                  disabled={isRunning}
                >
                  {BATCH_SIZE_OPTIONS.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz} frames / batch
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={enableSmoothing}
                onChange={(e) => setEnableSmoothing(e.target.checked)}
                disabled={isRunning}
              />
              <span>Lọc mượt One-Euro theo thời gian (giống chế độ VIDEO của MediaPipe)</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={includeVideo}
                onChange={(e) => setIncludeVideo(e.target.checked)}
                disabled={isRunning}
              />
              <span>Đóng gói kèm video trong ZIP (giữ chất lượng cao)</span>
            </label>

            {maxPeople > 1 && includeVideo ? (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={cropPersonVideo}
                  onChange={(e) => setCropPersonVideo(e.target.checked)}
                  disabled={isRunning}
                />
                <span>Tự cắt khung video bám mượt theo từng người (NVENC · P1..P{maxPeople} Trái→Phải)</span>
              </label>
            ) : null}

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={autoDownload}
                onChange={(e) => setAutoDownload(e.target.checked)}
              />
              <span>Tự động tải từng file ZIP ngay khi xong mỗi video</span>
            </label>

            <Button
              variant="primary"
              size="md"
              leftIcon={<Play size={16} aria-hidden="true" />}
              onClick={() => void handleStart()}
              disabled={!canStart}
              data-testid="gpu-batch-start-btn"
            >
              {isRunning
                ? 'Đang chạy trên GPU...'
                : !gpuStatus?.available
                  ? 'Cần card NVIDIA CUDA'
                  : `Chạy GPU Batch (${queue.length} video)`}
            </Button>
          </div>
        </section>

        {/* Output ZIPs */}
        {job && job.completedZips.length > 0 ? (
          <section className={styles.resultCard} aria-label="Danh sách file ZIP đã xuất">
            <div className={styles.resultHeader}>
              <div>
                <h2 className={styles.resultTitle}>
                  Đã xuất {job.completedZips.length} file ZIP
                </h2>
                <p className={styles.resultSubtitle}>
                  {job.completedVideosCount}/{job.totalVideos} video đã xử lý · Chạy bằng {job.gpuName ?? 'NVIDIA CUDA'}
                </p>
              </div>
              {job.completedZips.length > 1 ? (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Download size={14} aria-hidden="true" />}
                  onClick={handleDownloadAll}
                >
                  Tải tất cả ({job.completedZips.length})
                </Button>
              ) : null}
            </div>

            <ul style={{ listStyle: 'none', padding: 0, margin: '12px 0 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {job.completedZips.map((item) => (
                <li
                  key={item.zipName}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: '1px solid var(--pl-border)',
                    background: 'var(--pl-surface)',
                    minWidth: 0,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13, overflowWrap: 'anywhere' }}>
                      <FileArchive size={13} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} aria-hidden="true" />
                      {item.zipName}
                    </div>
                    <div className={styles.gpuInfoNote} style={{ margin: 0 }}>
                      {formatBytes(item.zipSizeBytes)} · {item.frameCount} frame · {item.detectedFrameCount} pose · {item.elapsedSec}s ({item.avgFps} fps)
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Download size={13} aria-hidden="true" />}
                    onClick={() =>
                      triggerUrlDownload(
                        `/__gpu-pose-batch/jobs/${encodeURIComponent(job.jobId)}/download/${encodeURIComponent(item.zipName)}`,
                        item.zipName,
                      )
                    }
                  >
                    Tải ZIP
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
