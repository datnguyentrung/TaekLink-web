import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { probeBrowserGpu, type GpuInfo } from '../../photo-lab/core/gpu-probe';
import { generateSubjectId } from '../../photo-lab/core/id-generator';
import { analyzeVideoSegmentsToZip } from '../../photo-lab/core/pose-video-analyzer';
import {
  addCutMarker,
  buildSegmentsFromMarkers,
  moveCutMarker,
  removeCutMarker,
} from '../../photo-lab/core/segments';
import type { AnalysisProgress, CutSegment } from '../../photo-lab/types';
import {
  cancelGpuBatchJob,
  downloadGpuBatchZipAsFile,
  fetchGpuBatchJob,
  fetchGpuBatchStatus,
  getExtensionForMime,
  pickVideoRecorderMime,
  startGpuBatchJob,
  uploadGpuBatchVideo,
  type CompletedZip,
  type GpuBatchJobState,
  type GpuProbeStatus,
} from '../../shared/gpu-batch-client';

export type CountdownPreset = 0 | 3 | 5;
export type AnalysisEngineMode = 'auto' | 'gpu-batch' | 'web-gpu' | 'cpu-browser';
export type EffectiveAnalysisEngine = 'gpu-batch' | 'web-gpu' | 'cpu-browser';

export interface CompletedSegmentArtifact {
  meta: CompletedZip;
  file: File;
}

export interface UseLiveGpuCaptureResult {
  // Camera & recording
  devices: MediaDeviceInfo[];
  selectedDeviceId: string;
  setSelectedDeviceId: (id: string) => void;
  cameraActive: boolean;
  cameraError: string | null;
  stream: MediaStream | null;
  mirror: boolean;
  setMirror: (val: boolean) => void;
  countdownSec: CountdownPreset;
  setCountdownSec: (val: CountdownPreset) => void;
  countdownRemaining: number;
  isRecording: boolean;
  elapsedSec: number;
  startCamera: (deviceId?: string) => Promise<void>;
  stopCamera: () => void;
  switchCamera: (deviceId: string) => Promise<void>;
  startRecording: () => void;
  stopRecording: () => void;
  resetToCamera: () => void;

  // Recorded clip & cut segments
  recordedBlob: Blob | null;
  recordedUrl: string | null;
  recordedMimeType: string | null;
  durationSec: number;
  markers: number[];
  segments: CutSegment[];
  activeSegmentId: string | null;
  setActiveSegmentId: (id: string | null) => void;
  syncDurationFromVideo: (videoDurationSec: number) => void;
  placeMarker: (timeSec: number) => void;
  moveMarker: (markerIndex: number, newTimeSec: number) => void;
  removeMarker: (markerIndex: number) => void;
  toggleSegment: (segmentId: string) => void;
  clearAllMarkers: () => void;

  // GPU Batch probe & config
  gpuStatus: GpuProbeStatus | null;
  browserGpuInfo: GpuInfo;
  probingGpu: boolean;
  probeError: string | null;
  refreshGpuStatus: (force?: boolean) => Promise<void>;
  engineMode: AnalysisEngineMode;
  setEngineMode: (mode: AnalysisEngineMode) => void;
  effectiveEngine: EffectiveAnalysisEngine;
  subjectId: string;
  setSubjectId: (val: string) => void;
  targetFps: number;
  setTargetFps: (val: number) => void;
  poseModel: string;
  setPoseModel: (val: string) => void;
  roiModel: string;
  setRoiModel: (val: string) => void;
  maxPeople: number;
  setMaxPeople: (val: number) => void;
  enableSmoothing: boolean;
  setEnableSmoothing: (val: boolean) => void;
  includeVideo: boolean;
  setIncludeVideo: (val: boolean) => void;

  // Job state
  uploading: boolean;
  uploadStatus: string;
  job: GpuBatchJobState | null;
  cpuAnalyzing: boolean;
  cpuProgress: AnalysisProgress | null;
  runError: string | null;
  completedArtifacts: CompletedSegmentArtifact[];
  submitToGpu: (
    onZipsReady: (files: File[], job: GpuBatchJobState | null) => Promise<void> | void,
  ) => Promise<void>;
  cancelGpuJob: () => Promise<void>;
}

function stopMediaStream(stream: MediaStream | null) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // ignore track stop error
    }
  }
}

export function useLiveGpuCapture(): UseLiveGpuCaptureResult {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [mirror, setMirror] = useState(true);
  const [countdownSec, setCountdownSec] = useState<CountdownPreset>(3);
  const [countdownRemaining, setCountdownRemaining] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedMimeType, setRecordedMimeType] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [markers, setMarkers] = useState<number[]>([]);
  const [segments, setSegments] = useState<CutSegment[]>([]);
  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(null);

  const [gpuStatus, setGpuStatus] = useState<GpuProbeStatus | null>(null);
  const [probingGpu, setProbingGpu] = useState(true);
  const [probeError, setProbeError] = useState<string | null>(null);

  const [engineMode, setEngineMode] = useState<AnalysisEngineMode>('auto');
  const [subjectId, setSubjectId] = useState(() => generateSubjectId());
  const [targetFps, setTargetFps] = useState<number>(30);
  const [poseModel, setPoseModel] = useState<string>('blazepose-full-cuda');
  const [roiModel, setRoiModel] = useState<string>('yolo11l-pose.pt');
  const [maxPeople, setMaxPeople] = useState<number>(1);
  const [enableSmoothing, setEnableSmoothing] = useState(true);
  const [includeVideo, setIncludeVideo] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [job, setJob] = useState<GpuBatchJobState | null>(null);
  const [cpuAnalyzing, setCpuAnalyzing] = useState(false);
  const [cpuProgress, setCpuProgress] = useState<AnalysisProgress | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [completedArtifacts, setCompletedArtifacts] = useState<CompletedSegmentArtifact[]>([]);

  const browserGpuInfo = useMemo(() => probeBrowserGpu(), []);

  const effectiveEngine: EffectiveAnalysisEngine =
    engineMode === 'cpu-browser'
      ? 'cpu-browser'
      : engineMode === 'web-gpu'
        ? 'web-gpu'
        : engineMode === 'gpu-batch'
          ? 'gpu-batch'
          : gpuStatus?.available
            ? 'gpu-batch'
            : browserGpuInfo.available
              ? 'web-gpu'
              : 'cpu-browser';

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordStartPerfRef = useRef<number>(0);
  const recordedUrlRef = useRef<string | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const elapsedTimerRef = useRef<number | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const cpuAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const onZipsReadyRef = useRef<
    ((files: File[], job: GpuBatchJobState | null) => Promise<void> | void) | null
  >(null);
  const downloadedJobIdRef = useRef<string | null>(null);

  const clearCountdownTimer = () => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  };

  const clearElapsedTimer = () => {
    if (elapsedTimerRef.current !== null) {
      window.clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  };

  const clearPollTimer = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const revokeRecordedUrl = useCallback(() => {
    if (recordedUrlRef.current) {
      URL.revokeObjectURL(recordedUrlRef.current);
      recordedUrlRef.current = null;
    }
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = list.filter((d) => d.kind === 'videoinput');
      if (mountedRef.current) {
        setDevices(videoInputs);
      }
    } catch {
      // ignore enumerate error
    }
  }, []);

  const refreshGpuStatus = useCallback(async (force = false) => {
    setProbingGpu(true);
    setProbeError(null);
    try {
      const status = await fetchGpuBatchStatus(force);
      if (mountedRef.current) {
        setGpuStatus(status);
      }
    } catch (err) {
      if (mountedRef.current) {
        setGpuStatus(null);
        setProbeError(
          err instanceof Error
            ? err.message
            : 'Không thể kết nối GPU Batch worker local. Chỉ hỗ trợ khi chạy trên máy local có card NVIDIA.',
        );
      }
    } finally {
      if (mountedRef.current) {
        setProbingGpu(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void refreshGpuStatus(false);
    void refreshDevices();

    return () => {
      mountedRef.current = false;
      clearCountdownTimer();
      clearElapsedTimer();
      clearPollTimer();
      cpuAbortRef.current?.abort();
      cpuAbortRef.current = null;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      recorderRef.current = null;
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      revokeRecordedUrl();
    };
  }, [refreshDevices, refreshGpuStatus, revokeRecordedUrl]);

  const stopCamera = useCallback(() => {
    clearCountdownTimer();
    clearElapsedTimer();
    setCountdownRemaining(0);
    setIsRecording(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
  }, []);

  const startCamera = useCallback(
    async (deviceIdOverride?: string) => {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Trình duyệt không hỗ trợ truy cập camera (getUserMedia).');
        return;
      }

      stopMediaStream(streamRef.current);
      streamRef.current = null;

      const targetDevice = deviceIdOverride ?? selectedDeviceId;
      const videoConstraint: MediaTrackConstraints = targetDevice
        ? { deviceId: { exact: targetDevice }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } };

      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraint,
          audio: false,
        });
        if (!mountedRef.current) {
          stopMediaStream(mediaStream);
          return;
        }
        streamRef.current = mediaStream;
        setStream(mediaStream);
        const trackSettings = mediaStream.getVideoTracks()[0]?.getSettings();
        if (trackSettings?.deviceId) {
          setSelectedDeviceId(trackSettings.deviceId);
        }
        await refreshDevices();
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Không thể mở camera. Vui lòng kiểm tra quyền truy cập.';
        if (mountedRef.current) {
          setCameraError(`Không thể mở camera: ${msg}`);
          setStream(null);
        }
      }
    },
    [refreshDevices, selectedDeviceId],
  );

  const switchCamera = useCallback(
    async (deviceId: string) => {
      setSelectedDeviceId(deviceId);
      if (streamRef.current) {
        await startCamera(deviceId);
      }
    },
    [startCamera],
  );

  const beginMediaRecording = useCallback(() => {
    const activeStream = streamRef.current;
    if (!activeStream) {
      setCameraError('Camera chưa được bật.');
      return;
    }

    const mimeType = pickVideoRecorderMime();
    if (!mimeType) {
      setCameraError('Trình duyệt không hỗ trợ MediaRecorder để quay video.');
      return;
    }

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(activeStream, {
        mimeType,
        videoBitsPerSecond: 4_000_000,
      });
    } catch (err) {
      setCameraError(
        err instanceof Error ? `Không thể khởi tạo bộ quay: ${err.message}` : 'Không thể khởi tạo bộ quay.',
      );
      return;
    }

    recordedChunksRef.current = [];
    recordStartPerfRef.current = performance.now();
    setElapsedSec(0);
    setCameraError(null);
    setRunError(null);

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        recordedChunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = () => {
      clearElapsedTimer();
      const measuredDuration = Math.max(0.2, (performance.now() - recordStartPerfRef.current) / 1000);
      const chunks = recordedChunksRef.current;
      recordedChunksRef.current = [];
      recorderRef.current = null;

      // Turn off camera right after recording finishes
      stopMediaStream(streamRef.current);
      streamRef.current = null;

      if (!mountedRef.current) return;
      setStream(null);
      setIsRecording(false);

      if (chunks.length === 0) {
        setCameraError('Không thu được dữ liệu video. Vui lòng thử quay lại.');
        return;
      }

      const blob = new Blob(chunks, { type: mimeType });
      revokeRecordedUrl();
      const url = URL.createObjectURL(blob);
      recordedUrlRef.current = url;

      setRecordedBlob(blob);
      setRecordedUrl(url);
      setRecordedMimeType(mimeType);
      setDurationSec(measuredDuration);
      setMarkers([]);
      const initialSegments = buildSegmentsFromMarkers([], measuredDuration);
      setSegments(initialSegments);
      setActiveSegmentId(initialSegments[0]?.id ?? null);
      setJob(null);
      setCompletedArtifacts([]);
      downloadedJobIdRef.current = null;
    };

    recorder.onerror = () => {
      clearElapsedTimer();
      if (mountedRef.current) {
        setIsRecording(false);
        setCameraError('Đã xảy ra lỗi khi quay video.');
      }
    };

    recorderRef.current = recorder;
    recorder.start(500);
    setIsRecording(true);

    clearElapsedTimer();
    elapsedTimerRef.current = window.setInterval(() => {
      if (mountedRef.current) {
        setElapsedSec((performance.now() - recordStartPerfRef.current) / 1000);
      }
    }, 200);
  }, [revokeRecordedUrl]);

  const startRecording = useCallback(() => {
    if (!streamRef.current || isRecording || countdownRemaining > 0) return;
    if (countdownSec === 0) {
      beginMediaRecording();
      return;
    }

    let left: number = countdownSec;
    setCountdownRemaining(left);
    clearCountdownTimer();
    countdownTimerRef.current = window.setInterval(() => {
      left -= 1;
      if (!mountedRef.current) {
        clearCountdownTimer();
        return;
      }
      if (left <= 0) {
        clearCountdownTimer();
        setCountdownRemaining(0);
        beginMediaRecording();
      } else {
        setCountdownRemaining(left);
      }
    }, 1000);
  }, [beginMediaRecording, countdownRemaining, countdownSec, isRecording]);

  const stopRecording = useCallback(() => {
    clearCountdownTimer();
    setCountdownRemaining(0);
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        clearElapsedTimer();
        setIsRecording(false);
      }
    }
  }, []);

  const resetToCamera = useCallback(() => {
    clearPollTimer();
    cpuAbortRef.current?.abort();
    cpuAbortRef.current = null;
    setCpuAnalyzing(false);
    setCpuProgress(null);
    revokeRecordedUrl();
    setRecordedBlob(null);
    setRecordedUrl(null);
    setRecordedMimeType(null);
    setDurationSec(0);
    setMarkers([]);
    setSegments([]);
    setActiveSegmentId(null);
    setJob(null);
    setRunError(null);
    setCompletedArtifacts([]);
    downloadedJobIdRef.current = null;
    void startCamera();
  }, [revokeRecordedUrl, startCamera]);

  const syncDurationFromVideo = useCallback((videoDurationSec: number) => {
    if (!Number.isFinite(videoDurationSec) || videoDurationSec <= 0.1) return;
    setDurationSec((prev) => {
      if (prev > 0 && Math.abs(prev - videoDurationSec) < 0.25) return prev;
      setSegments((prevSegs) =>
        buildSegmentsFromMarkers(
          prevSegs.length > 1
            ? prevSegs.slice(0, -1).map((s) => s.endSec).filter((m) => m < videoDurationSec - 0.1)
            : [],
          videoDurationSec,
          prevSegs,
        ),
      );
      return videoDurationSec;
    });
  }, []);

  const placeMarker = useCallback(
    (timeSec: number) => {
      if (durationSec <= 0) return;
      setMarkers((prevMarkers) => {
        const nextMarkers = addCutMarker(prevMarkers, timeSec, durationSec);
        if (nextMarkers !== prevMarkers) {
          setSegments((prevSegs) => buildSegmentsFromMarkers(nextMarkers, durationSec, prevSegs));
        }
        return nextMarkers;
      });
    },
    [durationSec],
  );

  const moveMarker = useCallback(
    (markerIndex: number, newTimeSec: number) => {
      if (durationSec <= 0) return;
      setMarkers((prevMarkers) => {
        const nextMarkers = moveCutMarker(prevMarkers, markerIndex, newTimeSec, durationSec);
        setSegments((prevSegs) => buildSegmentsFromMarkers(nextMarkers, durationSec, prevSegs));
        return nextMarkers;
      });
    },
    [durationSec],
  );

  const removeMarker = useCallback(
    (markerIndex: number) => {
      if (durationSec <= 0) return;
      setMarkers((prevMarkers) => {
        const nextMarkers = removeCutMarker(prevMarkers, markerIndex);
        setSegments((prevSegs) => buildSegmentsFromMarkers(nextMarkers, durationSec, prevSegs));
        return nextMarkers;
      });
    },
    [durationSec],
  );

  const toggleSegment = useCallback((segmentId: string) => {
    setSegments((prev) =>
      prev.map((seg) => (seg.id === segmentId ? { ...seg, enabled: !seg.enabled } : seg)),
    );
  }, []);

  const clearAllMarkers = useCallback(() => {
    setMarkers([]);
    if (durationSec > 0) {
      setSegments(buildSegmentsFromMarkers([], durationSec));
    }
  }, [durationSec]);

  // Poll active GPU Batch job
  useEffect(() => {
    if (!job || job.state !== 'running') {
      clearPollTimer();
      return;
    }

    const activeJobId = job.jobId;
    const poll = async () => {
      try {
        const next = await fetchGpuBatchJob(activeJobId);
        if (!mountedRef.current) return;
        setJob(next);

        if (
          next.state === 'done' &&
          next.completedZips.length > 0 &&
          downloadedJobIdRef.current !== activeJobId
        ) {
          downloadedJobIdRef.current = activeJobId;
          clearPollTimer();
          setUploadStatus(`Đang tải ${next.completedZips.length} gói dữ liệu kết quả...`);
          try {
            const artifacts: CompletedSegmentArtifact[] = [];
            for (const item of next.completedZips) {
              const file = await downloadGpuBatchZipAsFile(activeJobId, item.zipName);
              artifacts.push({ meta: item, file });
            }
            if (!mountedRef.current) return;
            setCompletedArtifacts(artifacts);
            setUploadStatus('');
            await onZipsReadyRef.current?.(
              artifacts.map((a) => a.file),
              next,
            );
          } catch (err) {
            if (!mountedRef.current) return;
            setUploadStatus('');
            setRunError(
              err instanceof Error ? err.message : 'Không thể tải file ZIP kết quả từ GPU worker.',
            );
          }
        }
      } catch {
        // ignore transient poll error
      }
    };

    void poll();
    pollTimerRef.current = window.setInterval(poll, 700);
    return () => {
      clearPollTimer();
    };
  }, [job?.jobId, job?.state]);

  const submitToGpu = useCallback(
    async (onZipsReady: (files: File[], job: GpuBatchJobState | null) => Promise<void> | void) => {
      if (!recordedBlob) {
        setRunError('Chưa có video đã quay để phân tích.');
        return;
      }
      const enabledSegments = segments.filter((s) => s.enabled);
      if (enabledSegments.length === 0) {
        setRunError('Hãy giữ lại ít nhất 1 đoạn video trước khi phân tích.');
        return;
      }

      onZipsReadyRef.current = onZipsReady;
      downloadedJobIdRef.current = null;
      setCompletedArtifacts([]);
      setRunError(null);
      setJob(null);

      const cleanSubject = subjectId.trim() || generateSubjectId();
      if (!subjectId.trim()) setSubjectId(cleanSubject);

      // Browser fallback via existing MediaPipe analyzer (Web GPU -> CPU WASM)
      if (effectiveEngine === 'web-gpu' || effectiveEngine === 'cpu-browser') {
        if (!recordedUrl) {
          setRunError('Không tìm thấy URL video để phân tích trên trình duyệt.');
          return;
        }
        cpuAbortRef.current?.abort();
        const controller = new AbortController();
        cpuAbortRef.current = controller;
        setCpuAnalyzing(true);
        setCpuProgress(null);

        try {
          const fpsForBrowser = targetFps > 0 ? targetFps : 30;
          const result = await analyzeVideoSegmentsToZip({
            videoUrl: recordedUrl,
            segments,
            config: {
              subjectId: cleanSubject,
              fps: fpsForBrowser,
              modelVariant: poseModel === 'blazepose-lite-cuda' ? 'lite' : 'full',
              delegate: effectiveEngine === 'web-gpu' ? 'GPU' : 'CPU',
            },
            signal: controller.signal,
            onProgress: (p) => {
              if (mountedRef.current) setCpuProgress(p);
            },
          });
          if (!mountedRef.current) return;
          const zipFile = new File([result.zipBlob], result.zipFilename, {
            type: 'application/zip',
          });
          const artifact: CompletedSegmentArtifact = {
            meta: {
              fileName: result.zipFilename,
              zipName: result.zipFilename,
              zipSizeBytes: result.byteLength,
              frameCount: result.frameCount,
              detectedFrameCount: result.detectedFrameCount,
              elapsedSec: 0,
              avgFps: fpsForBrowser,
              decoderMode:
                result.activeDelegate === 'GPU'
                  ? 'Web GPU (MediaPipe WebGL)'
                  : 'Browser CPU (MediaPipe)',
            },
            file: zipFile,
          };
          setCompletedArtifacts([artifact]);
          await onZipsReady([zipFile], null);
        } catch (err) {
          if (!mountedRef.current) return;
          if (err instanceof DOMException && err.name === 'AbortError') {
            setRunError(null);
          } else {
            setRunError(
              err instanceof Error
                ? err.message
                : 'Có lỗi khi phân tích video trên trình duyệt.',
            );
          }
        } finally {
          if (mountedRef.current) {
            setCpuAnalyzing(false);
          }
          cpuAbortRef.current = null;
        }
        return;
      }

      setUploading(true);
      const jobId = `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const ext = getExtensionForMime(recordedMimeType);
      const filename = `live_capture_${cleanSubject}.${ext}`;

      try {
        setUploadStatus(`Đang tải video lên GPU worker local (${filename})...`);
        const uploaded = await uploadGpuBatchVideo(jobId, recordedBlob, filename);

        setUploadStatus(
          `Đang cắt ${enabledSegments.length} đoạn bằng FFmpeg & khởi chạy NVIDIA CUDA worker...`,
        );
        const startedJob = await startGpuBatchJob({
          jobId,
          files: [uploaded.savedName],
          subjectId: cleanSubject,
          fps: targetFps,
          batchSize: 32,
          model: poseModel,
          roiModel,
          maxPeople,
          minPresence: 0.15,
          cropPersonVideo: true,
          enableSmoothing,
          includeVideo,
          segments: enabledSegments.map((seg) => ({
            startSec: seg.startSec,
            endSec: seg.endSec,
            label: `doan_${seg.index + 1}`,
          })),
        });
        if (!mountedRef.current) return;
        setJob(startedJob);
      } catch (err) {
        if (mountedRef.current) {
          setRunError(err instanceof Error ? err.message : 'Có lỗi khi chạy GPU Batch.');
        }
      } finally {
        if (mountedRef.current) {
          setUploading(false);
          setUploadStatus('');
        }
      }
    },
    [
      effectiveEngine,
      enableSmoothing,
      includeVideo,
      maxPeople,
      poseModel,
      recordedBlob,
      recordedMimeType,
      recordedUrl,
      roiModel,
      segments,
      subjectId,
      targetFps,
    ],
  );

  const cancelGpuJob = useCallback(async () => {
    if (cpuAbortRef.current) {
      cpuAbortRef.current.abort();
      cpuAbortRef.current = null;
      return;
    }
    if (!job) return;
    try {
      const next = await cancelGpuBatchJob(job.jobId);
      if (mountedRef.current) {
        setJob(next);
      }
    } catch {
      // ignore cancel error
    }
  }, [job]);

  return {
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    cameraActive: Boolean(stream),
    cameraError,
    stream,
    mirror,
    setMirror,
    countdownSec,
    setCountdownSec,
    countdownRemaining,
    isRecording,
    elapsedSec,
    startCamera,
    stopCamera,
    switchCamera,
    startRecording,
    stopRecording,
    resetToCamera,

    recordedBlob,
    recordedUrl,
    recordedMimeType,
    durationSec,
    markers,
    segments,
    activeSegmentId,
    setActiveSegmentId,
    syncDurationFromVideo,
    placeMarker,
    moveMarker,
    removeMarker,
    toggleSegment,
    clearAllMarkers,

    gpuStatus,
    browserGpuInfo,
    probingGpu,
    probeError,
    refreshGpuStatus,
    engineMode,
    setEngineMode,
    effectiveEngine,
    subjectId,
    setSubjectId,
    targetFps,
    setTargetFps,
    poseModel,
    setPoseModel,
    roiModel,
    setRoiModel,
    maxPeople,
    setMaxPeople,
    enableSmoothing,
    setEnableSmoothing,
    includeVideo,
    setIncludeVideo,

    uploading,
    uploadStatus,
    job,
    cpuAnalyzing,
    cpuProgress,
    runError,
    completedArtifacts,
    submitToGpu,
    cancelGpuJob,
  };
}
