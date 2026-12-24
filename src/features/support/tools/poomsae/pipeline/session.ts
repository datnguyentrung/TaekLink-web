import { measureLatest } from '../core/live-now';
import type { LiveFrame } from '../core/live';
import { scorePoomsae } from '../core/scoring';
import { DEFAULT_RULES, levelOf } from '../core/rules';
import type { ScoringRules } from '../core/rules';
import type { PoseSample, ScoreReport } from '../core/scoring';
import { FrameQueue } from './frame-queue';
import type { QueueMetrics } from './frame-queue';
import { OrderedProcessor } from './ordered-processor';
import { CameraTracker, boxOf, createGreyReader } from './camera-motion';
import { checkIntegrity } from './integrity';
import type { IntegrityReport } from './integrity';
import { createPoseEngine } from './pose-engine';
import { GpuUnavailableError, probeGpu } from './gpu';
import type { ModelVariant, PoseEngine, PoseEngineInfo, PoseObservation } from './pose-engine';
import { feedVideo, prepareVideo } from './frame-source-video';
import type { PreparedVideo } from './frame-source-video';
import type { PicFrame } from '../core/handflow';
import { startLiveRecorder } from './live-recorder';
import type { LiveRecorder } from './live-recorder';
import { cameraErrorMessage, openCamera, startCameraCapture } from './frame-source-camera';
import type { CameraCapture, CameraCaptureKind, CameraHandle } from './frame-source-camera';

export type SessionMode = 'upload' | 'live';
export type SessionPhase =
  | 'idle'
  | 'loading-model'
  | 'preparing-camera'
  | 'ready'
  | 'analyzing'
  | 'recording'
  | 'draining'
  | 'scoring'
  | 'done'
  | 'error';

export type EndReason = 'completed' | 'user' | 'backlog-cap';

export interface SessionSummary {
  mode: SessionMode;
  endReason: EndReason;
  metrics: QueueMetrics;
  integrity: IntegrityReport;
  /** Frames the model saw no person in (processed, but not usable for scoring). */
  noPoseFrames: number;
  expectedFrames: number | null;
  sourceFps: number | null;
  model: { start: ModelVariant; end: ModelVariant; switchedAtSeq: number | null; delegate: PoseEngineInfo['delegate']; mode: PoseEngineInfo['mode'] };
  capture: { kind: CameraCaptureKind | 'video-seek'; exactDropCount: boolean };
  wallMs: number;
}

/** The GPU cannot be used and the user has to decide. `stage`: when it was found out. */
export interface GpuPrompt {
  stage: 'toggle' | 'start' | 'run';
  reason: string;
  detail?: string;
}

export interface SessionState {
  /** Preference for the next run; kept across resets. */
  useGpu: boolean;
  /** Why the GPU was last found unusable; null = not found so. */
  gpuMissing: string | null;
  gpuPrompt: GpuPrompt | null;
  /** The form being performed; null = free practice (no choreography faults). Kept across resets. */
  formId: string | null;
  phase: SessionPhase;
  mode: SessionMode | null;
  /** 0..1 for upload analysis; null when not applicable. */
  progress: number | null;
  metrics: QueueMetrics | null;
  engine: PoseEngineInfo | null;
  /** Provisional score while a live session runs (same engine, partial data). */
  estimate: ScoreReport | null;
  /** Capture time (s) of the newest frame the estimate covers. */
  estimateAtSec: number;
  report: ScoreReport | null;
  summary: SessionSummary | null;
  error: string | null;
  /** Non-fatal, user-visible remarks (model downgrade, backlog cap, inferred drops). */
  notices: string[];
  /** Recording seconds (live) or video seconds analysed (upload). */
  elapsedSec: number;
  /** Capacity of the lossless backlog, in frames. */
  backlogCap: number;
  camera: { width: number; height: number; frameRate: number; mirrored: boolean; canSwitch: boolean } | null;
  /** Object URL of the analysed video, kept after scoring so it can be replayed with the skeleton. Upload mode only. */
  reviewUrl: string | null;
}

/** Per-frame skeleton of an analysed video, in analysis order (ascending `t`, seconds). */
export interface SkeletonTrack {
  t: number[];
  /** x,y,visibility per landmark (33*3 floats), or null where no person was found. */
  frames: (Float32Array | null)[];
}

export interface PreviewFrame {
  bitmap: ImageBitmap;
  observation: PoseObservation;
  seq: number;
  tMs: number;
}

export interface SessionConfig {
  /** Longest edge fed to the model. Upload keeps more detail; live bounds memory. */
  uploadMaxEdge: number;
  liveMaxEdge: number;
  /** Byte budget for the live backlog; cap = floor(budget / (w*h*4)). */
  backlogBudgetBytes: number;
  maxBacklogFramesUpload: number;
  liveCamera: { width: number; height: number; frameRate: number };
  liveStartModel: ModelVariant;
  /** Switch full->lite once when backlog stays above this fraction of the cap for `downgradeHoldMs`. */
  downgradeFraction: number;
  downgradeHoldMs: number;
  estimateEveryMs: number;
  /** Test/diagnostic only: artificial per-frame inference delay (ms) to provoke backlog. 0 in production. */
  debugInferenceDelayMs: number;
  /** Test/diagnostic only: pretend the GPU fails when a run starts, or after 30 frames. */
  debugGpuFailure: 'start' | 'run' | null;
  useGpu: boolean;
  formId: string | null;
  /** The rule set chosen right now. Read once when a run starts, so later edits wait for the next one. */
  readRuleSet: () => { name: string; rules: ScoringRules };
}

export const DEFAULT_SESSION_CONFIG: SessionConfig = {
  uploadMaxEdge: 1280,
  liveMaxEdge: 640,
  backlogBudgetBytes: 384 * 1024 * 1024,
  maxBacklogFramesUpload: 16,
  liveCamera: { width: 1280, height: 720, frameRate: 30 },
  liveStartModel: 'full',
  downgradeFraction: 0.4,
  downgradeHoldMs: 3000,
  estimateEveryMs: 3000,
  debugInferenceDelayMs: 0,
  debugGpuFailure: null,
  useGpu: true,
  formId: null,
  readRuleSet: () => ({ name: 'Mặc định', rules: DEFAULT_RULES }),
};

const INITIAL: SessionState = {
  useGpu: true,
  gpuMissing: null,
  gpuPrompt: null,
  formId: null,
  phase: 'idle',
  mode: null,
  progress: null,
  metrics: null,
  engine: null,
  estimate: null,
  estimateAtSec: 0,
  report: null,
  summary: null,
  error: null,
  notices: [],
  elapsedSec: 0,
  backlogCap: 0,
  camera: null,
  reviewUrl: null,
};

type Listener = (state: SessionState) => void;

/**
 * One scoring run (upload or live). Framework-agnostic; React subscribes through `useSession`.
 * Lifecycle: every resource (model, camera, queue, object URLs, bitmaps) is owned here and freed in `dispose()`.
 * `generation` guards against async continuations from a previous run touching the next one.
 */
async function hasSeveralCameras(): Promise<boolean> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput').length > 1;
  } catch {
    return false;
  }
}

export class PoomsaeSession {
  private state: SessionState = INITIAL;
  private readonly listeners = new Set<Listener>();
  private readonly config: SessionConfig;
  private generation = 0;
  private gpuAnswer: ((useCpu: boolean) => void) | null = null;
  private abort: AbortController | null = null;
  private engine: PoseEngine | null = null;
  private queue: FrameQueue<ImageBitmap> | null = null;
  private processor: OrderedProcessor<ImageBitmap, PoseObservation> | null = null;
  private camera: CameraHandle | null = null;
  private capture: CameraCapture | null = null;
  private video: PreparedVideo | null = null;
  private samples: PoseSample[] = [];
  /** Follows the camera's own movement; only for the rule that needs it. */
  private follow: { read: ReturnType<typeof createGreyReader>; tracker: CameraTracker } | null = null;
  private resultSeqs: number[] = [];
  private noPose = 0;
  private startModel: ModelVariant = 'full';
  private switchedAtSeq: number | null = null;
  private wantLite = false;
  private lastNotify = 0;
  private notifyTimer: ReturnType<typeof setTimeout> | null = null;
  private monitor: ReturnType<typeof setInterval> | null = null;
  private overloadSince: number | null = null;
  private estimating = false;
  private lastEstimateAt = 0;
  private lastEstimateCost = 0;
  private recordStartedAt = 0;
  private startedAt = 0;
  private endReason: EndReason = 'completed';
  private previewListener: ((frame: PreviewFrame) => void) | null = null;
  /** Which camera to open; kept across runs so a chosen rear camera stays chosen. */
  private facing: 'user' | 'environment' = 'user';
  private lastPreviewAt = 0;
  private liveFinishing = false;
  private reviewUrl: string | null = null;
  private recorder: LiveRecorder | null = null;
  private recording: { blob: Blob; mime: string } | null = null;
  private track: SkeletonTrack = { t: [], frames: [] };
  private picture: PicFrame[] = [];

  private scoring: { ruleSet?: string; rules?: ScoringRules } = {};
  constructor(config: Partial<SessionConfig> = {}) {
    this.config = { ...DEFAULT_SESSION_CONFIG, ...config };
    this.state = { ...INITIAL, useGpu: this.config.useGpu, formId: this.config.formId };
  }

  // ---- observation -------------------------------------------------------------------------------------------

  getState = (): SessionState => this.state;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Receives processed frames synchronously (rate limited), while the bitmap is still valid. Draw, do not retain. */
  setPreviewListener(listener: ((frame: PreviewFrame) => void) | null): void {
    this.previewListener = listener;
  }

  /** Frames analysed so far in on-screen orientation (mirrored in live mode). Grows while a run is in progress. */
  getPicture(): PicFrame[] {
    return this.picture;
  }

  /** The live performance as recorded from the camera (live mode, after scoring). */
  getRecording(): { blob: Blob; mime: string } | null {
    return this.recording;
  }

  /** Angles and stance of the newest analysed frame, for drawing while the run is in progress. */
  latestMeasure(): LiveFrame | null {
    return measureLatest(this.samples, this.state.estimate?.detail?.stanceStanding);
  }

  /** Skeleton per analysed frame. Valid until the next run starts. */
  getSkeletonTrack(): SkeletonTrack {
    return this.track;
  }

  getCameraStream(): MediaStream | null {
    return this.camera?.stream ?? null;
  }

  private patch(partial: Partial<SessionState>, immediate = true): void {
    this.state = { ...this.state, ...partial };
    if (immediate) this.flush();
    else this.scheduleFlush();
  }

  private scheduleFlush(): void {
    if (this.notifyTimer) return;
    const wait = Math.max(0, 120 - (performance.now() - this.lastNotify));
    this.notifyTimer = setTimeout(() => {
      this.notifyTimer = null;
      this.flush();
    }, wait);
  }

  private flush(): void {
    this.lastNotify = performance.now();
    for (const l of this.listeners) l(this.state);
  }

  /** For the UI layer to surface a message in the same place as pipeline notices. */
  notifyUser(text: string): void {
    this.notice(text);
  }

  private notice(text: string): void {
    if (!this.state.notices.includes(text)) this.patch({ notices: [...this.state.notices, text] });
  }

  private refreshMetrics(): void {
    if (!this.queue) return;
    const elapsed =
      this.state.mode === 'live' && this.recordStartedAt ? (performance.now() - this.recordStartedAt) / 1000 : this.state.elapsedSec;
    this.patch({ metrics: this.queue.metrics(), engine: this.engine?.info ?? this.state.engine, elapsedSec: elapsed }, false);
  }

  // ---- processor choice ----------------------------------------------------------------------------------------

  /** Switching GPU on checks it right away, so a machine without one is told at once. */
  setUseGpu(useGpu: boolean): void {
    const probe = useGpu ? probeGpu() : null;
    const gpuPrompt: GpuPrompt | null = probe && !probe.ok ? { stage: 'toggle', reason: probe.reason, detail: probe.detail } : null;
    this.patch({ useGpu, gpuPrompt, gpuMissing: gpuPrompt?.reason ?? null });
  }

  /** Looks for the GPU when the page opens, so the switch never claims one that is not there. Asks nothing yet. */
  checkGpu(): void {
    if (!this.state.useGpu) return;
    const probe = probeGpu();
    this.patch({ gpuMissing: probe.ok ? null : probe.reason });
  }

  private snapshotRules(): void {
    const { name, rules } = this.config.readRuleSet();
    this.scoring = { ruleSet: name, rules };
  }

  setForm(formId: string | null): void {
    this.patch({ formId });
  }

  /** The user's answer to `state.gpuPrompt`. */
  resolveGpuPrompt(useCpu: boolean): void {
    const answer = this.gpuAnswer;
    this.gpuAnswer = null;
    this.patch({ gpuPrompt: null, useGpu: useCpu ? false : this.state.useGpu });
    answer?.(useCpu);
  }

  private askForCpu(stage: GpuPrompt['stage'], reason: string, detail?: string): Promise<boolean> {
    return new Promise((resolve) => {
      this.gpuAnswer = resolve;
      this.patch({ gpuPrompt: { stage, reason, detail }, gpuMissing: reason });
    });
  }

  /** The model's reading of a frame, with the camera's movement when a rule needs it. */
  private async observe(gen: number, payload: ImageBitmap, seq: number, tMs: number): Promise<PoseObservation> {
    if (levelOf(this.scoring.rules ?? DEFAULT_RULES, 'heelTurn') === 0) return this.detect(gen, payload, seq, tMs);
    this.follow ??= { read: createGreyReader(), tracker: new CameraTracker() };
    const { read, tracker } = this.follow, grey = read(payload);
    const seen = await this.detect(gen, payload, seq, tMs);
    return grey ? { ...seen, camera: tracker.next(grey, boxOf(seen.image)) } : seen;
  }

  /** One frame through the model. A GPU failure pauses the run (frames stay queued) until the user decides. */
  private async detect(gen: number, payload: ImageBitmap, seq: number, tMs: number): Promise<PoseObservation> {
    const engine = this.engine;
    if (!engine) throw new Error('Engine unavailable');
    try {
      if (this.wantLite && engine.info.variant !== 'lite') {
        this.wantLite = false;
        await engine.switchVariant('lite');
        this.switchedAtSeq = seq;
        this.notice('Thiết bị xử lý chậm: đã chuyển sang mô hình nhẹ hơn. Không có khung hình nào bị bỏ.');
      }
      if (this.config.debugInferenceDelayMs > 0) await new Promise((r) => setTimeout(r, this.config.debugInferenceDelayMs));
      if (this.config.debugGpuFailure === 'run' && engine.info.delegate === 'GPU' && this.resultSeqs.length >= 30) throw new Error('Giả lập: mất ngữ cảnh WebGL.');
      return await engine.detect(payload, tMs);
    } catch (error) {
      if (engine.info.delegate !== 'GPU' || !this.alive(gen)) throw error;
      const useCpu = await this.askForCpu('run', 'GPU ngừng hoạt động giữa chừng khi đang phân tích.', error instanceof Error ? error.message : String(error));
      if (!this.alive(gen)) throw error;
      if (!useCpu) {
        this.reset();
        throw error;
      }
      await engine.switchDelegate('CPU');
      this.notice('Đã chuyển sang CPU theo lựa chọn của bạn.');
      return engine.detect(payload, tMs);
    }
  }

  // ---- shared plumbing -----------------------------------------------------------------------------------------

  private resetRun(mode: SessionMode): number {
    this.teardown();
    this.generation += 1;
    this.abort = new AbortController();
    this.follow = null;
    this.samples = [];
    this.resultSeqs = [];
    this.noPose = 0;
    this.switchedAtSeq = null;
    this.wantLite = false;
    this.overloadSince = null;
    this.estimating = false;
    this.lastEstimateAt = 0;
    this.endReason = 'completed';
    this.liveFinishing = false;
    this.track = { t: [], frames: [] };
    this.picture = [];
    this.startedAt = performance.now();
    this.snapshotRules();
    this.state = { ...INITIAL, useGpu: this.state.useGpu, gpuMissing: this.state.gpuMissing, formId: this.state.formId, mode, phase: 'loading-model' };
    this.flush();
    return this.generation;
  }

  private alive(gen: number): boolean {
    return gen === this.generation && !this.abort?.signal.aborted;
  }

  private buildPipeline(gen: number, maxBacklog: number): void {
    this.queue = new FrameQueue<ImageBitmap>({
      maxBacklog,
      release: (bmp) => bmp.close(),
      onSaturated: () => {
        if (!this.alive(gen) || this.state.mode !== 'live') return;
        this.endReason = 'backlog-cap';
        this.notice('Bộ đệm xử lý đã đầy nên hệ thống dừng ghi để không mất khung hình. Phần đã ghi vẫn được xử lý và chấm điểm.');
        void this.finishLive(gen);
      },
    });
    this.processor = new OrderedProcessor<ImageBitmap, PoseObservation>({
      queue: this.queue,
      process: (item) => this.observe(gen, item.payload, item.seq, item.tMs),
      onResult: (item, obs) => {
        if (!this.alive(gen)) return;
        this.resultSeqs.push(item.seq);
        if (obs.world) {
          const image = obs.image && obs.image.length >= 33 ? obs.image.slice(0, 33).flatMap((p) => [p.x, p.y, p.visibility ?? 1]) : undefined;
          this.samples.push({ seq: item.seq, t: item.tMs / 1000, world: obs.world, ...(image ? { image, aspect: obs.aspect } : {}), ...(obs.camera ? { camera: [obs.camera.x, obs.camera.y, obs.camera.part] } : {}) });
        } else this.noPose += 1;
        this.recordSkeleton(item.tMs / 1000, obs);
        const now = performance.now();
        if (this.previewListener && now - this.lastPreviewAt > 60) {
          this.lastPreviewAt = now;
          this.previewListener({ bitmap: item.payload, observation: obs, seq: item.seq, tMs: item.tMs });
        }
        this.refreshMetrics();
        this.maybeEstimate();
      },
      onError: (_item, error) => {
        if (!this.alive(gen)) return;
        this.notice(`Một khung hình xử lý lỗi và được ghi nhận là mất: ${error instanceof Error ? error.message : String(error)}`);
      },
    });
  }

  private recordSkeleton(t: number, obs: PoseObservation): void {
    let frame: Float32Array | null = null;
    if (obs.image && obs.image.length >= 33) {
      frame = new Float32Array(33 * 3);
      for (let i = 0; i < 33; i++) {
        const p = obs.image[i];
        frame[i * 3] = p.x;
        frame[i * 3 + 1] = p.y;
        frame[i * 3 + 2] = p.visibility ?? 1;
      }
    }
    this.track.t.push(t);
    this.track.frames.push(frame);
    if (frame) {
      // The live preview is shown mirrored (selfie view), so the on-screen overlay must be mirrored too.
      let p = frame;
      if (this.state.camera?.mirrored) {
        p = new Float32Array(frame);
        for (let i = 0; i < 33; i++) p[i * 3] = 1 - p[i * 3];
      }
      this.picture.push({ t, p });
    }
  }

  private isEstimating(): boolean {
    const { mode, phase } = this.state;
    return (mode === 'live' && phase === 'recording') || (mode === 'upload' && phase === 'analyzing');
  }

  private maybeEstimate(): void {
    if (this.estimating || !this.isEstimating()) return;
    const now = performance.now();
    if (now - this.lastEstimateAt < Math.max(this.config.estimateEveryMs, this.lastEstimateCost * 10)) return;
    if (this.samples.length < 60) return;
    this.estimating = true;
    this.lastEstimateAt = now;
    // Same engine as the final score, over the frames processed so far. Deferred so it never blocks a result callback.
    setTimeout(() => {
      const t0 = performance.now();
      try {
        if (this.isEstimating()) {
          const last = this.samples[this.samples.length - 1];
          this.patch({ estimate: scorePoomsae(this.samples, { live: true, running: true, ...this.scoring }), estimateAtSec: last ? last.t : 0 }, false);
        }
      } finally {
        this.lastEstimateCost = performance.now() - t0;
        this.estimating = false;
      }
    }, 0);
  }

  private startMonitor(gen: number): void {
    this.stopMonitor();
    this.monitor = setInterval(() => {
      if (!this.alive(gen) || !this.queue || !this.engine) return;
      this.refreshMetrics();
      const over = !this.state.gpuPrompt && this.queue.size > this.state.backlogCap * this.config.downgradeFraction;
      if (over && this.engine.info.variant === 'full') {
        this.overloadSince ??= performance.now();
        if (performance.now() - this.overloadSince > this.config.downgradeHoldMs) this.wantLite = true;
      } else if (!over) {
        this.overloadSince = null;
      }
    }, 500);
  }

  private stopMonitor(): void {
    if (this.monitor) clearInterval(this.monitor);
    this.monitor = null;
  }

  private async openEngine(gen: number, variant: ModelVariant): Promise<boolean> {
    this.startModel = variant;
    let engine: PoseEngine;
    try {
      if (this.config.debugGpuFailure === 'start' && this.state.useGpu) throw new GpuUnavailableError('Không tìm thấy GPU dùng được (giả lập để kiểm thử).');
      engine = await createPoseEngine(variant, this.state.useGpu ? 'GPU' : 'CPU');
    } catch (error) {
      if (!(error instanceof GpuUnavailableError) || !this.alive(gen)) throw error;
      const useCpu = await this.askForCpu('start', error.message, error.detail);
      if (!this.alive(gen)) return false;
      if (!useCpu) {
        this.reset();
        return false;
      }
      engine = await createPoseEngine(variant, 'CPU');
    }
    if (!this.alive(gen)) {
      engine.close();
      return false;
    }
    this.engine = engine;
    this.patch({ engine: engine.info, ...(engine.info.delegate === 'GPU' && { gpuMissing: null }) });
    return true;
  }

  private fail(gen: number, error: unknown, message?: string): void {
    if (gen !== this.generation) return;
    if (error instanceof DOMException && error.name === 'AbortError') return;
    const text = message ?? (error instanceof Error ? error.message : String(error));
    this.stopMonitor();
    this.abort?.abort();
    this.releaseRunResources();
    this.patch({ phase: 'error', error: text, gpuPrompt: null });
  }

  // ---- upload ------------------------------------------------------------------------------------------------------

  async startUpload(file: File): Promise<void> {
    const gen = this.resetRun('upload');
    try {
      if (!(await this.openEngine(gen, 'full'))) return;
      const video = await prepareVideo(file, this.abort!.signal);
      if (!this.alive(gen)) {
        video.dispose();
        return;
      }
      this.video = video;
      this.reviewUrl = URL.createObjectURL(file);
      if (video.fpsSource === 'estimated') {
        this.notice(`Không đọc được số khung hình chính xác từ tệp này; tốc độ khung hình được ước lượng (${video.fps} fps) nên không thể đối chiếu số khung đã phân tích.`);
      }
      this.buildPipeline(gen, this.config.maxBacklogFramesUpload * 4);
      this.patch({ phase: 'analyzing', progress: 0, backlogCap: this.config.maxBacklogFramesUpload * 4 });
      this.startMonitor(gen);
      const outcome = await feedVideo(video, {
        queue: this.queue!,
        kick: () => this.processor!.kick(),
        signal: this.abort!.signal,
        maxEdge: this.config.uploadMaxEdge,
        window: this.config.maxBacklogFramesUpload,
        onProgress: (fraction) => {
          if (this.alive(gen)) this.patch({ progress: fraction, elapsedSec: fraction * video.durationSec }, false);
        },
      });
      if (!this.alive(gen)) return;
      void outcome;
      await this.finalize(gen, video.expectedFrames);
    } catch (error) {
      this.fail(gen, error);
    }
  }

  // ---- live --------------------------------------------------------------------------------------------------------

  /** Opens model + camera. The caller attaches `getCameraStream()` to a <video> for preview. */
  async prepareLive(deviceId?: string): Promise<void> {
    const gen = this.resetRun('live');
    try {
      const cam = this.config.liveCamera;
      this.patch({ phase: 'preparing-camera' });
      const [engineOk, camera] = await Promise.all([
        this.openEngine(gen, this.config.liveStartModel),
        openCamera({ ...cam, deviceId, facingMode: this.facing }).catch((e) => {
          throw new Error(cameraErrorMessage(e));
        }),
      ]);
      if (!this.alive(gen) || !engineOk) {
        camera.stop();
        return;
      }
      this.camera = camera;
      const frameBytes = Math.round(
        Math.min(1, this.config.liveMaxEdge / Math.max(camera.width, camera.height)) * camera.width *
          Math.min(1, this.config.liveMaxEdge / Math.max(camera.width, camera.height)) * camera.height * 4,
      );
      const cap = Math.max(60, Math.floor(this.config.backlogBudgetBytes / Math.max(1, frameBytes)));
      this.buildPipeline(gen, cap);
      const canSwitch = await hasSeveralCameras();
      if (!this.alive(gen)) return;
      this.patch({ phase: 'ready', backlogCap: cap, camera: this.describeCamera(camera, canSwitch) });
    } catch (error) {
      this.fail(gen, error);
    }
  }

  /** Front ↔ rear, only while waiting to start: a recording cannot change its source. */
  async switchCamera(): Promise<void> {
    const gen = this.generation;
    if (this.state.phase !== 'ready' || !this.camera) return;
    const previous = this.facing;
    const open = () =>
      openCamera({ ...this.config.liveCamera, facingMode: this.facing }).catch((e) => {
        throw new Error(cameraErrorMessage(e));
      });
    this.patch({ phase: 'preparing-camera' });
    // Phones allow one open camera at a time, so release the current one first.
    this.camera.stop();
    this.camera = null;
    this.facing = previous === 'user' ? 'environment' : 'user';
    try {
      let camera: Awaited<ReturnType<typeof openCamera>>;
      try {
        camera = await open();
      } catch (error) {
        if (!this.alive(gen)) return;
        this.notice(`Không đổi được camera: ${(error as Error).message}`);
        this.facing = previous;
        camera = await open();
      }
      if (!this.alive(gen)) {
        camera.stop();
        return;
      }
      this.camera = camera;
      this.patch({ phase: 'ready', camera: this.describeCamera(camera, true) });
    } catch (error) {
      this.fail(gen, error);
    }
  }

  private describeCamera(camera: { width: number; height: number; frameRate: number }, canSwitch: boolean) {
    // Only the selfie view is mirrored; the rear camera shows the scene as it is.
    return { width: camera.width, height: camera.height, frameRate: camera.frameRate, mirrored: this.facing === 'user', canSwitch };
  }

  startLive(): void {
    this.snapshotRules();
    const gen = this.generation;
    if (this.state.phase !== 'ready' || !this.camera || !this.queue || !this.processor) return;
    try {
      this.capture = startCameraCapture({
        handle: this.camera,
        queue: this.queue,
        kick: () => this.processor!.kick(),
        maxEdge: this.config.liveMaxEdge,
        onError: (e) => this.fail(gen, e, 'Luồng camera bị gián đoạn.'),
      });
      this.recorder = this.camera.stream ? startLiveRecorder(this.camera.stream) : null;
      if (!this.recorder) this.notice('Trình duyệt không ghi được video; vẫn chấm điểm nhưng sẽ không có phần xem lại.');
      this.recordStartedAt = performance.now();
      this.patch({ phase: 'recording', elapsedSec: 0 });
      this.startMonitor(gen);
      if (this.capture.kind === 'video-callback') {
        this.notice('Trình duyệt không hỗ trợ đọc khung hình trực tiếp; đang dùng chế độ dự phòng và khung hình có thể bị bỏ ở phía camera.');
      }
    } catch (error) {
      this.fail(gen, error);
    }
  }

  /** User pressed "Kết thúc": stop capture, drain every queued frame, then score. */
  finishLive(gen = this.generation): Promise<void> {
    if (gen !== this.generation || this.liveFinishing || this.state.phase !== 'recording') return Promise.resolve();
    this.liveFinishing = true;
    if (this.endReason === 'completed') this.endReason = 'user';
    return (async () => {
      try {
        await this.capture?.stop();
        const blob = (await this.recorder?.stop()) ?? null;
        if (blob && this.recorder) {
          this.recording = { blob, mime: this.recorder.mimeType };
          this.reviewUrl = URL.createObjectURL(blob);
        }
        this.recorder = null;
        if (!this.alive(gen)) return;
        await this.finalize(gen, null);
      } catch (error) {
        this.fail(gen, error);
      }
    })();
  }

  // ---- finish ------------------------------------------------------------------------------------------------------

  private async finalize(gen: number, expectedFrames: number | null): Promise<void> {
    const queue = this.queue!;
    queue.close();
    this.patch({ phase: 'draining', progress: this.state.mode === 'upload' ? 1 : null });
    await this.processor!.drain();
    if (!this.alive(gen)) return;
    this.stopMonitor();
    this.refreshMetrics();
    this.patch({ phase: 'scoring' });
    // Yield so the "scoring" state can paint before the synchronous engine runs.
    await new Promise((r) => setTimeout(r, 30));
    if (!this.alive(gen)) return;
    const metrics = queue.metrics();
    const integrity = checkIntegrity(metrics, this.resultSeqs, expectedFrames !== null ? { expectedFrames } : {});
    const report = scorePoomsae(this.samples, { live: true, form: this.state.formId, ...this.scoring });
    const info = this.engine!.info;
    const summary: SessionSummary = {
      mode: this.state.mode!,
      endReason: this.endReason,
      metrics,
      integrity,
      noPoseFrames: this.noPose,
      expectedFrames,
      sourceFps: this.video?.fps ?? this.camera?.frameRate ?? null,
      model: { start: this.startModel, end: info.variant, switchedAtSeq: this.switchedAtSeq, delegate: info.delegate, mode: info.mode },
      capture: { kind: this.capture?.kind ?? 'video-seek', exactDropCount: this.capture?.exactDropCount ?? true },
      wallMs: performance.now() - this.startedAt,
    };
    const failure = report.failure;
    this.releaseRunResources();
    this.patch({ phase: failure && !report.detail ? 'error' : 'done', reviewUrl: failure && !report.detail ? null : this.reviewUrl, report, summary, estimate: null, estimateAtSec: 0, error: failure && !report.detail ? failure : null, metrics });
  }

  // ---- teardown ----------------------------------------------------------------------------------------------------

  /** Free everything tied to the current run (idempotent). The score/summary stay in state. */
  private releaseRunResources(): void {
    this.stopMonitor();
    this.gpuAnswer?.(false);
    this.gpuAnswer = null;
    if (this.notifyTimer) clearTimeout(this.notifyTimer);
    this.notifyTimer = null;
    void this.capture?.stop();
    this.capture = null;
    this.recorder?.discard();
    this.recorder = null;
    this.processor?.stop();
    this.processor = null;
    this.queue = null;
    this.engine?.close();
    this.engine = null;
    this.camera?.stop();
    this.camera = null;
    this.video?.dispose();
    this.video = null;
  }

  private teardown(): void {
    this.abort?.abort();
    this.releaseRunResources();
    if (this.reviewUrl) URL.revokeObjectURL(this.reviewUrl);
    this.reviewUrl = null;
    this.recording = null;
  }

  /** Back to idle (keeps listeners). */
  reset(): void {
    this.generation += 1;
    this.teardown();
    this.samples = [];
    this.resultSeqs = [];
    this.state = { ...INITIAL, useGpu: this.state.useGpu, gpuMissing: this.state.gpuMissing, formId: this.state.formId };
    this.flush();
  }

  dispose(): void {
    this.generation += 1;
    this.teardown();
    this.previewListener = null;
  }
}
