import type { Point } from '@/features/motion-core';
import type { BurstFrameCandidate, CaptureTarget } from '../../types';
import { measureAngle2D, pointConfidence } from '../analysis/measurement-engine';
import type { BufferedFrame } from './frame-ring-buffer';

/**
 * Estimate image sharpness using variance of the discrete Laplacian on a small grayscale canvas.
 * Higher variance -> sharper image (less motion blur).
 */
export async function estimateBlobSharpness(blob: Blob): Promise<number> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return 0.5;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(blob, { resizeWidth: 160, resizeQuality: 'low' });
    const w = bitmap.width;
    const h = bitmap.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 0.5;
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, w, h).data;
    const gray = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      gray[i] = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
    }
    let sum = 0;
    let sumSq = 0;
    let count = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const lap = -4 * gray[idx] + gray[idx - 1] + gray[idx + 1] + gray[idx - w] + gray[idx + w];
        sum += lap;
        sumSq += lap * lap;
        count++;
      }
    }
    if (count === 0) return 0.5;
    const mean = sum / count;
    const variance = Math.max(0, sumSq / count - mean * mean);
    // Normalize typical webcam Laplacian variance (50..800) into 0..1.
    return Math.max(0, Math.min(1, variance / 650));
  } catch {
    return 0.5;
  } finally {
    bitmap?.close();
  }
}

function scoreCompleteness(landmarks: readonly Point[]): number {
  const key = [0, 11, 12, 23, 24, 25, 26, 27, 28];
  let inside = 0;
  for (const idx of key) {
    const p = landmarks[idx];
    if (p && p.x >= 0.03 && p.x <= 0.97 && p.y >= 0.03 && p.y <= 0.97) {
      inside++;
    }
  }
  return inside / key.length;
}

function scoreConfidence(landmarks: readonly Point[]): number {
  const key = [11, 12, 23, 24, 25, 26, 27, 28];
  let sum = 0;
  for (const idx of key) {
    sum += pointConfidence(landmarks[idx]);
  }
  return sum / key.length;
}

export async function rankBurstFrames(
  frames: readonly BufferedFrame<Blob>[],
  options: {
    mode: 'kick' | 'hand-strike' | 'general';
    side?: 'left' | 'right';
    targets?: readonly CaptureTarget[];
  },
): Promise<{ candidates: BurstFrameCandidate[]; bestIndex: number }> {
  const scored: BurstFrameCandidate[] = [];

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const sharpnessScore = await estimateBlobSharpness(f.blob);
    let extensionScore = 0.5;
    let heightScore = 0.5;
    let confidenceScore = 0.5;
    let completenessScore = 0.5;
    let proximityScore = 0.5;

    if (f.landmarks && f.landmarks.length >= 33) {
      confidenceScore = scoreConfidence(f.landmarks);
      completenessScore = scoreCompleteness(f.landmarks);

      if (options.mode === 'kick') {
        const isLeft = options.side === 'left' || (!options.side && (f.landmarks[27]?.y ?? 1) < (f.landmarks[28]?.y ?? 1));
        const hip = isLeft ? 23 : 24;
        const knee = isLeft ? 25 : 26;
        const ankle = isLeft ? 27 : 28;
        const toe = isLeft ? 31 : 32;
        const kneeDeg = measureAngle2D(f.landmarks, hip, knee, ankle, f.aspect)?.deg ?? 90;
        extensionScore = Math.max(0, Math.min(1, kneeDeg / 180));
        const footY = f.landmarks[toe]?.y ?? f.landmarks[ankle]?.y ?? 1;
        heightScore = Math.max(0, Math.min(1, 1 - footY));

        if (options.targets && options.targets.length > 0) {
          const foot = f.landmarks[toe] ?? f.landmarks[ankle];
          const minDist = Math.min(
            ...options.targets.map((t) => Math.hypot((foot.x - t.x) * f.aspect, foot.y - t.y)),
          );
          proximityScore = Math.max(0, Math.min(1, 1 - minDist / 0.5));
        }
      } else if (options.mode === 'hand-strike') {
        const isLeft = options.side === 'left';
        const sh = isLeft ? 11 : 12;
        const el = isLeft ? 13 : 14;
        const wr = isLeft ? 15 : 16;
        const elbowDeg = measureAngle2D(f.landmarks, sh, el, wr, f.aspect)?.deg ?? 90;
        extensionScore = Math.max(0, Math.min(1, elbowDeg / 180));
        heightScore = Math.max(0, Math.min(1, 1 - (f.landmarks[wr]?.y ?? 0.5)));
      }
    }

    const score =
      options.mode === 'general'
        ? 0.35 * sharpnessScore + 0.35 * confidenceScore + 0.3 * completenessScore
        : 0.24 * sharpnessScore +
          0.26 * extensionScore +
          0.16 * heightScore +
          0.14 * confidenceScore +
          0.1 * completenessScore +
          0.1 * proximityScore;

    scored.push({
      id: `cand-${f.tMs.toFixed(0)}-${i}`,
      tMs: f.tMs,
      score,
      sharpnessScore,
      extensionScore,
      heightScore,
      confidenceScore,
      completenessScore,
      proximityScore,
      blob: f.blob,
      width: f.width,
      height: f.height,
      landmarks: f.landmarks,
      worldLandmarks: f.worldLandmarks,
    });
  }

  let bestIndex = 0;
  for (let i = 1; i < scored.length; i++) {
    if (scored[i].score > scored[bestIndex].score) {
      bestIndex = i;
    }
  }

  return { candidates: scored, bestIndex };
}
