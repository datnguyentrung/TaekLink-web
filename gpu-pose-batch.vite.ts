import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
} from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import type { Plugin } from 'vite';

const LOCAL_HOSTS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const JOBS_ROOT = 'logs/gpu-batch-jobs';
const WORKER_SCRIPT = 'scripts/gpu-pose-batch.py';
const SAFE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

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

interface GpuBatchJob {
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
  process: ChildProcessWithoutNullStreams | null;
}

const jobs = new Map<string, GpuBatchJob>();
let cachedProbe: { at: number; data: GpuProbeStatus } | null = null;
let cachedPythonPath: string | null = null;

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: IncomingMessage, maxBytes = 2 * 1024 * 1024): Promise<Record<string, unknown>> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        rejectBody(new Error('Payload quá lớn.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = raw ? (JSON.parse(raw) as unknown) : {};
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          rejectBody(new Error('JSON body không hợp lệ.'));
          return;
        }
        resolveBody(parsed as Record<string, unknown>);
      } catch {
        rejectBody(new Error('Không thể giải mã JSON body.'));
      }
    });

    req.on('error', rejectBody);
  });
}

interface SegmentTrimSpec {
  startSec: number;
  endSec: number;
  label?: string;
}

function sanitizeSegmentLabel(raw: string | undefined, index: number): string {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return cleaned || `doan_${index + 1}`;
}

function runFfmpegTrim(
  sourcePath: string,
  outPath: string,
  startSec: number,
  endSec: number,
): Promise<void> {
  return new Promise((resolveTrim, rejectTrim) => {
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-ss',
      startSec.toFixed(3),
      '-to',
      endSec.toFixed(3),
      '-i',
      sourcePath,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      '-an',
      outPath,
    ];
    const child = spawn('ffmpeg', args, { windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      rejectTrim(new Error(`Không thể chạy ffmpeg để cắt đoạn: ${err.message}`));
    });
    child.on('close', (code) => {
      if (code === 0 && existsSync(outPath)) {
        resolveTrim();
      } else {
        rejectTrim(
          new Error(stderr.trim() || `FFmpeg cắt đoạn thất bại (mã lỗi ${code ?? 'unknown'}).`),
        );
      }
    });
  });
}

async function trimVideoSegmentsWithFfmpeg(
  sourcePath: string,
  segments: SegmentTrimSpec[],
  inputDir: string,
): Promise<string[]> {
  const outPaths: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const safeLabel = sanitizeSegmentLabel(seg.label, i);
    const outName = `seg_${String(i + 1).padStart(2, '0')}_${safeLabel}.mp4`;
    const outPath = join(inputDir, outName);
    await runFfmpegTrim(sourcePath, outPath, seg.startSec, seg.endSec);
    outPaths.push(outPath);
  }
  return outPaths;
}

function sanitizeFilename(raw: string): string {
  const base = basename(raw.replace(/\\/g, '/')).trim();
  const cleaned = base.replace(/[^a-zA-Z0-9._-]+/g, '_');
  return cleaned || `video_${Date.now()}.mp4`;
}

function listCandidatePythons(): string[] {
  const candidates: string[] = [];
  const envPy = process.env.PHOTO_LAB_CUDA_PYTHON?.trim();
  if (envPy) candidates.push(envPy);

  const home = homedir();
  const condaRoots = [
    join(home, 'miniconda3'),
    join(home, 'anaconda3'),
    join(home, 'miniforge3'),
    'C:\\ProgramData\\miniconda3',
    'C:\\ProgramData\\anaconda3',
  ];

  for (const root of condaRoots) {
    const envsDir = join(root, 'envs');
    if (existsSync(envsDir)) {
      try {
        const names = readdirSync(envsDir);
        // Prefer llm_agent first if present (verified CUDA env)
        names.sort((a, b) => (a === 'llm_agent' ? -1 : b === 'llm_agent' ? 1 : a.localeCompare(b)));
        for (const name of names) {
          const pyWin = join(envsDir, name, 'python.exe');
          const pyUnix = join(envsDir, name, 'bin', 'python');
          if (existsSync(pyWin)) candidates.push(pyWin);
          else if (existsSync(pyUnix)) candidates.push(pyUnix);
        }
      } catch {
        // ignore unreadable dir
      }
    }
    const baseWin = join(root, 'python.exe');
    const baseUnix = join(root, 'bin', 'python');
    if (existsSync(baseWin)) candidates.push(baseWin);
    else if (existsSync(baseUnix)) candidates.push(baseUnix);
  }

  candidates.push('python');
  return Array.from(new Set(candidates));
}

function runProbe(pythonPath: string, workerAbsPath: string): Promise<GpuProbeStatus | null> {
  return new Promise((resolveProbe) => {
    let stdout = '';
    let settled = false;
    const finish = (val: GpuProbeStatus | null) => {
      if (!settled) {
        settled = true;
        resolveProbe(val);
      }
    };

    const child = spawn(pythonPath, [workerAbsPath, '--probe'], {
      windowsHide: true,
    });
    const timer = setTimeout(() => {
      child.kill();
      finish(null);
    }, 15_000);

    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString('utf8');
    });
    child.on('error', () => {
      clearTimeout(timer);
      finish(null);
    });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        const line = stdout
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .pop();
        if (!line) return finish(null);
        const parsed = JSON.parse(line) as GpuProbeStatus;
        finish(parsed);
      } catch {
        finish(null);
      }
    });
  });
}

async function getGpuStatus(force = false): Promise<GpuProbeStatus> {
  const now = Date.now();
  if (!force && cachedProbe && now - cachedProbe.at < 8_000) {
    return cachedProbe.data;
  }

  const workerAbsPath = resolve(WORKER_SCRIPT);
  if (!existsSync(workerAbsPath)) {
    const missing: GpuProbeStatus = {
      available: false,
      pythonPath: null,
      ffmpegAvailable: false,
      cudaAvailable: false,
      gpuName: null,
      vramTotalMb: 0,
      vramUsedMb: 0,
      gpuUtilPercent: 0,
      driverVersion: null,
      torchVersion: null,
      cudaVersion: null,
      engine: 'torchvision-keypointrcnn-fp16',
      reason: `Không tìm thấy worker script ${WORKER_SCRIPT}.`,
    };
    cachedProbe = { at: now, data: missing };
    return missing;
  }

  const candidates = cachedPythonPath
    ? [cachedPythonPath, ...listCandidatePythons().filter((c) => c !== cachedPythonPath)]
    : listCandidatePythons();

  let lastResult: GpuProbeStatus | null = null;
  for (const candidate of candidates) {
    const res = await runProbe(candidate, workerAbsPath);
    if (!res) continue;
    lastResult = res;
    if (res.available) {
      cachedPythonPath = res.pythonPath || candidate;
      cachedProbe = { at: now, data: res };
      return res;
    }
  }

  const fallback: GpuProbeStatus = lastResult ?? {
    available: false,
    pythonPath: null,
    ffmpegAvailable: false,
    cudaAvailable: false,
    gpuName: null,
    vramTotalMb: 0,
    vramUsedMb: 0,
    gpuUtilPercent: 0,
    driverVersion: null,
    torchVersion: null,
    cudaVersion: null,
    engine: 'torchvision-keypointrcnn-fp16',
    reason:
      'Tính năng GPU Batch yêu cầu card NVIDIA hỗ trợ CUDA và môi trường Python có PyTorch CUDA + FFmpeg.',
  };
  cachedProbe = { at: now, data: fallback };
  return fallback;
}

function serializeJob(job: GpuBatchJob) {
  return {
    jobId: job.jobId,
    state: job.state,
    message: job.message,
    gpuName: job.gpuName,
    gpuUtilPercent: job.gpuUtilPercent,
    vramUsedMb: job.vramUsedMb,
    vramTotalMb: job.vramTotalMb,
    decoderMode: job.decoderMode,
    currentVideoIndex: job.currentVideoIndex,
    totalVideos: job.totalVideos,
    completedVideosCount: job.completedVideosCount,
    currentFileName: job.currentFileName,
    currentPercent: job.currentPercent,
    currentProcessedFrames: job.currentProcessedFrames,
    currentEstimatedFrames: job.currentEstimatedFrames,
    currentDetectedFrames: job.currentDetectedFrames,
    fpsThroughput: job.fpsThroughput,
    completedZips: job.completedZips,
    error: job.error,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
  };
}

export function gpuPoseBatchPlugin(): Plugin {
  return {
    name: 'local-gpu-pose-batch',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url ?? '';
        const [pathname, queryStr] = rawUrl.split('?');
        if (!pathname.startsWith('/__gpu-pose-batch/')) {
          return next();
        }

        const remote = req.socket.remoteAddress ?? '';
        if (!LOCAL_HOSTS.has(remote)) {
          return sendJson(res, 403, { error: 'Chỉ cho phép truy cập GPU Batch từ localhost.' });
        }

        const params = new URLSearchParams(queryStr ?? '');

        try {
          // 1) Status / hardware probe
          if (pathname === '/__gpu-pose-batch/status' && req.method === 'GET') {
            const force = params.get('force') === '1';
            const status = await getGpuStatus(force);
            return sendJson(res, 200, status);
          }

          // 2) Stream-upload a single video file for a job (handles large files cleanly)
          if (pathname === '/__gpu-pose-batch/upload' && req.method === 'POST') {
            const jobId = params.get('jobId') ?? '';
            const rawName = params.get('filename') ?? '';
            if (!SAFE_ID_RE.test(jobId)) {
              return sendJson(res, 400, { error: 'jobId không hợp lệ.' });
            }
            const safeName = sanitizeFilename(rawName);
            const inputDir = resolve(JOBS_ROOT, jobId, 'input');
            mkdirSync(inputDir, { recursive: true });
            const targetPath = join(inputDir, safeName);

            await new Promise<void>((resolveWrite, rejectWrite) => {
              const ws = createWriteStream(targetPath);
              req.pipe(ws);
              ws.on('finish', () => resolveWrite());
              ws.on('error', rejectWrite);
              req.on('error', rejectWrite);
            });

            const st = statSync(targetPath);
            return sendJson(res, 200, { ok: true, savedName: safeName, sizeBytes: st.size });
          }

          // 3) Start batch GPU job
          if (pathname === '/__gpu-pose-batch/start' && req.method === 'POST') {
            const status = await getGpuStatus(false);
            if (!status.available || !status.pythonPath) {
              return sendJson(res, 400, {
                error: status.reason ?? 'Không phát hiện card NVIDIA hỗ trợ CUDA.',
              });
            }

            const body = await readJsonBody(req);
            const jobId = typeof body.jobId === 'string' ? body.jobId : '';
            if (!SAFE_ID_RE.test(jobId)) {
              return sendJson(res, 400, { error: 'jobId không hợp lệ.' });
            }

            const inputDir = resolve(JOBS_ROOT, jobId, 'input');
            const outputDir = resolve(JOBS_ROOT, jobId, 'output');
            if (!existsSync(inputDir)) {
              return sendJson(res, 400, { error: 'Chưa có video nào được tải lên cho job này.' });
            }
            mkdirSync(outputDir, { recursive: true });

            const requestedFiles = Array.isArray(body.files)
              ? body.files.filter((f): f is string => typeof f === 'string').map(sanitizeFilename)
              : readdirSync(inputDir);

            let inputPaths = requestedFiles
              .map((f) => join(inputDir, f))
              .filter((p) => existsSync(p));

            if (inputPaths.length === 0) {
              return sendJson(res, 400, { error: 'Không tìm thấy tệp video đầu vào.' });
            }

            // Optional segment trimming when a single source video is uploaded
            if (Array.isArray(body.segments) && body.segments.length > 0 && inputPaths.length === 1) {
              const validSegments: SegmentTrimSpec[] = [];
              for (const rawSeg of body.segments.slice(0, 30)) {
                if (!rawSeg || typeof rawSeg !== 'object') continue;
                const rec = rawSeg as Record<string, unknown>;
                const startSec = Number(rec.startSec);
                const endSec = Number(rec.endSec);
                if (
                  Number.isFinite(startSec) &&
                  Number.isFinite(endSec) &&
                  startSec >= 0 &&
                  endSec > startSec + 0.05
                ) {
                  validSegments.push({
                    startSec,
                    endSec,
                    label: typeof rec.label === 'string' ? rec.label : undefined,
                  });
                }
              }
              if (validSegments.length > 0) {
                inputPaths = await trimVideoSegmentsWithFfmpeg(inputPaths[0], validSegments, inputDir);
              }
            }

            const subjectId =
              typeof body.subjectId === 'string' && body.subjectId.trim()
                ? body.subjectId.trim().slice(0, 64)
                : 'GPU_BATCH';
            const fps = typeof body.fps === 'number' && body.fps > 0 ? body.fps : 0;
            const batchSize =
              typeof body.batchSize === 'number' && body.batchSize >= 1
                ? Math.min(64, Math.round(body.batchSize))
                : 32;
            const model =
              body.model === 'blazepose-lite-cuda' ? 'blazepose-lite-cuda' : 'blazepose-full-cuda';
            const roiModel =
              body.roiModel === 'yolo11m-pose.pt' || body.roiModel === 'yolo11s-pose.pt'
                ? body.roiModel
                : 'yolo11l-pose.pt';
            const maxPeople =
              typeof body.maxPeople === 'number' && body.maxPeople >= 1
                ? Math.min(8, Math.round(body.maxPeople))
                : 1;
            const minPresence =
              typeof body.minPresence === 'number' && body.minPresence >= 0.05 && body.minPresence <= 0.8
                ? body.minPresence
                : 0.15;
            const cropPersonVideo = body.cropPersonVideo !== false;
            const includeVideo = body.includeVideo !== false;
            const enableSmoothing = body.enableSmoothing !== false;

            const workerAbsPath = resolve(WORKER_SCRIPT);
            const args = [
              workerAbsPath,
              '--inputs',
              ...inputPaths,
              '--output-dir',
              outputDir,
              '--subject-id',
              subjectId,
              '--fps',
              String(fps),
              '--batch-size',
              String(batchSize),
              '--model',
              model,
              '--roi-model',
              roiModel,
              '--max-people',
              String(maxPeople),
              '--min-presence',
              String(minPresence),
            ];
            if (!includeVideo) {
              args.push('--no-include-video');
            }
            if (!cropPersonVideo) {
              args.push('--no-crop-person-video');
            }
            if (!enableSmoothing) {
              args.push('--no-smooth');
            }

            const child = spawn(status.pythonPath, args, {
              windowsHide: true,
              env: { ...process.env, PYTHONUNBUFFERED: '1' },
            });

            const job: GpuBatchJob = {
              jobId,
              state: 'running',
              message: `Đang khởi động CUDA worker trên ${status.gpuName ?? 'GPU'}...`,
              gpuName: status.gpuName,
              gpuUtilPercent: status.gpuUtilPercent,
              vramUsedMb: status.vramUsedMb,
              vramTotalMb: status.vramTotalMb,
              decoderMode: null,
              currentVideoIndex: 0,
              totalVideos: inputPaths.length,
              completedVideosCount: 0,
              currentFileName: null,
              currentPercent: 0,
              currentProcessedFrames: 0,
              currentEstimatedFrames: 0,
              currentDetectedFrames: 0,
              fpsThroughput: 0,
              completedZips: [],
              error: null,
              startedAt: new Date().toISOString(),
              finishedAt: null,
              process: child,
            };
            jobs.set(jobId, job);

            let stdoutBuf = '';
            child.stdout.on('data', (chunk: Buffer) => {
              stdoutBuf += chunk.toString('utf8');
              const lines = stdoutBuf.split(/\r?\n/);
              stdoutBuf = lines.pop() ?? '';

              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed) continue;
                try {
                  const ev = JSON.parse(trimmed) as Record<string, unknown>;
                  const type = String(ev.type ?? '');
                  if (type === 'status') {
                    job.message = String(ev.message ?? job.message);
                    if (ev.gpuName) job.gpuName = String(ev.gpuName);
                    if (typeof ev.vramTotalMb === 'number') job.vramTotalMb = ev.vramTotalMb;
                  } else if (type === 'video_start') {
                    job.currentVideoIndex = Number(ev.videoIndex ?? 1);
                    job.totalVideos = Number(ev.totalVideos ?? inputPaths.length);
                    job.currentFileName = String(ev.fileName ?? '');
                    job.currentEstimatedFrames = Number(ev.estimatedFrames ?? 0);
                    job.currentProcessedFrames = 0;
                    job.currentDetectedFrames = 0;
                    job.currentPercent = 0;
                    job.message = `Đang xử lý ${job.currentVideoIndex}/${job.totalVideos}: ${job.currentFileName}`;
                  } else if (type === 'progress') {
                    job.currentProcessedFrames = Number(ev.processedFrames ?? 0);
                    job.currentEstimatedFrames = Number(ev.estimatedFrames ?? 0);
                    job.currentDetectedFrames = Number(ev.detectedFrames ?? 0);
                    job.currentPercent = Number(ev.percent ?? 0);
                    job.fpsThroughput = Number(ev.fpsThroughput ?? 0);
                    if (ev.decoderMode) job.decoderMode = String(ev.decoderMode);
                    if (typeof ev.gpuUtilPercent === 'number') job.gpuUtilPercent = ev.gpuUtilPercent;
                    if (typeof ev.vramUsedMb === 'number') job.vramUsedMb = ev.vramUsedMb;
                    if (typeof ev.vramTotalMb === 'number') job.vramTotalMb = ev.vramTotalMb;
                  } else if (type === 'video_done') {
                    job.completedVideosCount += 1;
                    const zipsList = Array.isArray(ev.zips) ? (ev.zips as Record<string, unknown>[]) : null;
                    if (zipsList && zipsList.length > 0) {
                      for (const z of zipsList) {
                        job.completedZips.push({
                          fileName: String(z.fileName ?? ev.fileName ?? ''),
                          zipName: String(z.zipName ?? ''),
                          zipSizeBytes: Number(z.zipSizeBytes ?? 0),
                          frameCount: Number(z.frameCount ?? 0),
                          detectedFrameCount: Number(z.detectedFrameCount ?? 0),
                          elapsedSec: Number(z.elapsedSec ?? 0),
                          avgFps: Number(z.avgFps ?? 0),
                          decoderMode: String(z.decoderMode ?? ev.decoderMode ?? ''),
                          personLabel: typeof z.personLabel === 'string' ? z.personLabel : undefined,
                        });
                      }
                    } else {
                      job.completedZips.push({
                        fileName: String(ev.fileName ?? ''),
                        zipName: String(ev.zipName ?? ''),
                        zipSizeBytes: Number(ev.zipSizeBytes ?? 0),
                        frameCount: Number(ev.frameCount ?? 0),
                        detectedFrameCount: Number(ev.detectedFrameCount ?? 0),
                        elapsedSec: Number(ev.elapsedSec ?? 0),
                        avgFps: Number(ev.avgFps ?? 0),
                        decoderMode: String(ev.decoderMode ?? ''),
                      });
                    }
                    job.currentPercent = 100;
                    if (typeof ev.gpuUtilPercent === 'number') job.gpuUtilPercent = ev.gpuUtilPercent;
                    if (typeof ev.vramUsedMb === 'number') job.vramUsedMb = ev.vramUsedMb;
                  } else if (type === 'done') {
                    job.state = 'done';
                    job.message = `Hoàn tất ${job.completedVideosCount}/${job.totalVideos} video (${job.completedZips.length} file ZIP) trên ${job.gpuName ?? 'GPU'}.`;
                    job.finishedAt = new Date().toISOString();
                    job.process = null;
                  } else if (type === 'error') {
                    job.state = 'error';
                    job.error = String(ev.message ?? 'Lỗi không xác định từ GPU worker.');
                    job.message = job.error;
                    job.finishedAt = new Date().toISOString();
                    job.process = null;
                  }
                } catch {
                  // Ignore non-JSON log lines (e.g. torchvision download progress)
                }
              }
            });

            let stderrTail = '';
            child.stderr.on('data', (chunk: Buffer) => {
              const cleaned = chunk
                .toString('utf8')
                .split(/\r?\n|\r/)
                .map((s) => s.trim())
                .filter((s) => s && !s.includes('it/s]') && !s.includes('B/s]'))
                .join('\n');
              if (cleaned) {
                stderrTail = (stderrTail + '\n' + cleaned).slice(-800);
              }
            });

            child.on('close', (code) => {
              job.process = null;
              if (job.state === 'running') {
                if (code === 0) {
                  job.state = 'done';
                  job.message = `Hoàn tất ${job.completedZips.length}/${job.totalVideos} video.`;
                } else {
                  job.state = 'error';
                  job.error = stderrTail.trim() || `GPU worker thoát với mã lỗi ${code}.`;
                  job.message = job.error;
                }
                job.finishedAt = new Date().toISOString();
              }
            });

            return sendJson(res, 200, serializeJob(job));
          }

          // 4) Cancel job
          const cancelMatch = pathname.match(/^\/__gpu-pose-batch\/jobs\/([^/]+)\/cancel$/);
          if (cancelMatch && req.method === 'POST') {
            const jobId = cancelMatch[1];
            const job = jobs.get(jobId);
            if (!job) return sendJson(res, 404, { error: 'Không tìm thấy job.' });
            if (job.process && job.state === 'running') {
              job.state = 'cancelled';
              job.message = 'Đã hủy job GPU Batch.';
              job.finishedAt = new Date().toISOString();
              job.process.kill();
              job.process = null;
            }
            return sendJson(res, 200, serializeJob(job));
          }

          // 5) Download generated per-video ZIP
          const dlMatch = pathname.match(/^\/__gpu-pose-batch\/jobs\/([^/]+)\/download\/([^/]+)$/);
          if (dlMatch && req.method === 'GET') {
            const jobId = dlMatch[1];
            const zipName = sanitizeFilename(decodeURIComponent(dlMatch[2]));
            if (!SAFE_ID_RE.test(jobId) || !zipName.endsWith('.zip')) {
              return sendJson(res, 400, { error: 'Đường dẫn tải ZIP không hợp lệ.' });
            }
            const zipAbsPath = resolve(JOBS_ROOT, jobId, 'output', zipName);
            if (!existsSync(zipAbsPath)) {
              return sendJson(res, 404, { error: 'Không tìm thấy file ZIP.' });
            }
            const st = statSync(zipAbsPath);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/zip');
            res.setHeader('Content-Length', String(st.size));
            res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);
            res.setHeader('Cache-Control', 'no-store');
            createReadStream(zipAbsPath).pipe(res);
            return;
          }

          // 6) Poll job status
          const jobMatch = pathname.match(/^\/__gpu-pose-batch\/jobs\/([^/]+)$/);
          if (jobMatch && req.method === 'GET') {
            const jobId = jobMatch[1];
            const job = jobs.get(jobId);
            if (!job) return sendJson(res, 404, { error: 'Không tìm thấy job.' });
            return sendJson(res, 200, serializeJob(job));
          }

          return sendJson(res, 404, { error: 'Endpoint không tồn tại.' });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Lỗi xử lý GPU Batch trên server local.';
          return sendJson(res, 500, { error: msg });
        }
      });
    },
  };
}
