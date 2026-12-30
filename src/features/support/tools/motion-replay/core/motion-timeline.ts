import {
  POSE_IMAGE_STRIDE,
  POSE_LANDMARK_COUNT,
  POSE_WORLD_STRIDE,
  type FrameMeta,
  type MotionSequence,
  type ReplayTechniqueSpan,
  type TechniqueAgent,
} from '../types';

const UPPER_JOINTS = [11, 12, 13, 14, 15, 16] as const;
const LOWER_JOINTS = [23, 24, 25, 26, 27, 28, 29, 30, 31, 32] as const;
const KICK_JOINTS = [25, 26, 27, 28, 31, 32] as const;

export interface MotionEnergyPoint {
  frameIdx: number;
  upper: number; // ARM
  lower: number; // STANCE
  root: number; // KICK / foot lift velocity
}

function smoothSeries(values: Float32Array, radius = 2): Float32Array {
  const len = values.length;
  if (len === 0 || radius <= 0) return values;
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    let sum = 0;
    let count = 0;
    const start = Math.max(0, i - radius);
    const end = Math.min(len - 1, i + radius);
    for (let k = start; k <= end; k++) {
      const v = values[k];
      if (Number.isFinite(v)) {
        sum += v;
        count++;
      }
    }
    out[i] = count > 0 ? sum / count : 0;
  }
  return out;
}

function meanJointSpeed(
  buf: Float32Array,
  stride: number,
  frameIdx: number,
  joints: readonly number[],
  dtSec: number,
): number {
  const currBase = frameIdx * POSE_LANDMARK_COUNT * stride;
  const prevBase = (frameIdx - 1) * POSE_LANDMARK_COUNT * stride;
  let sum = 0;
  let count = 0;

  for (let i = 0; i < joints.length; i++) {
    const j = joints[i];
    const c = currBase + j * stride;
    const p = prevBase + j * stride;
    const cx = buf[c];
    const cy = buf[c + 1];
    const cz = stride >= 3 && Number.isFinite(buf[c + 2]) ? buf[c + 2] : 0;
    const px = buf[p];
    const py = buf[p + 1];
    const pz = stride >= 3 && Number.isFinite(buf[p + 2]) ? buf[p + 2] : 0;
    if (
      !Number.isFinite(cx) ||
      !Number.isFinite(cy) ||
      !Number.isFinite(px) ||
      !Number.isFinite(py)
    ) {
      continue;
    }
    sum += Math.hypot(cx - px, cy - py, cz - pz) / dtSec;
    count++;
  }
  return count > 0 ? sum / count : 0;
}

/**
 * Computes smoothed per-frame motion energy for ARM (upper), STANCE (lower), and KICK (root/foot)
 * using poseWorld (meters/s) when available, falling back to poseImage.
 * Downsamples to at most `maxSamples` points for snappy SVG rendering on large datasets.
 */
export function computeMotionEnergy(
  sequence: MotionSequence,
  maxSamples = 800,
): { points: MotionEnergyPoint[]; maxValue: number } {
  const n = sequence.frameCount;
  if (n < 2) {
    return { points: [], maxValue: 1 };
  }

  const useWorld = sequence.hasPoseWorld;
  const buf = useWorld ? sequence.poseWorld : sequence.poseImage;
  const stride = useWorld ? POSE_WORLD_STRIDE : POSE_IMAGE_STRIDE;

  const upperRaw = new Float32Array(n);
  const lowerRaw = new Float32Array(n);
  const rootRaw = new Float32Array(n);

  for (let f = 1; f < n; f++) {
    const rawDt = (sequence.timestampsMs[f] - sequence.timestampsMs[f - 1]) / 1000;
    const dtSec = rawDt > 0.002 && rawDt < 1 ? rawDt : 1 / Math.max(1, sequence.fps || 30);
    upperRaw[f] = meanJointSpeed(buf, stride, f, UPPER_JOINTS, dtSec);
    lowerRaw[f] = meanJointSpeed(buf, stride, f, LOWER_JOINTS, dtSec);
    rootRaw[f] = meanJointSpeed(buf, stride, f, KICK_JOINTS, dtSec);
  }

  const upper = smoothSeries(upperRaw, 2);
  const lower = smoothSeries(lowerRaw, 2);
  const root = smoothSeries(rootRaw, 2);

  let maxValue = 0.001;
  for (let i = 0; i < n; i++) {
    if (upper[i] > maxValue) maxValue = upper[i];
    if (lower[i] > maxValue) maxValue = lower[i];
    if (root[i] > maxValue) maxValue = root[i];
  }

  const step = n <= maxSamples ? 1 : Math.ceil(n / maxSamples);
  const points: MotionEnergyPoint[] = [];
  for (let i = 0; i < n; i += step) {
    const end = Math.min(n, i + step);
    let u = 0;
    let l = 0;
    let r = 0;
    for (let k = i; k < end; k++) {
      if (upper[k] > u) u = upper[k];
      if (lower[k] > l) l = lower[k];
      if (root[k] > r) r = root[k];
    }
    points.push({ frameIdx: i, upper: u, lower: l, root: r });
  }
  if (points.length > 0 && points[points.length - 1].frameIdx !== n - 1) {
    points.push({
      frameIdx: n - 1,
      upper: upper[n - 1],
      lower: lower[n - 1],
      root: root[n - 1],
    });
  }

  return { points, maxValue };
}

function getAgentFields(frame: FrameMeta, agent: TechniqueAgent) {
  if (agent === 'STANCE') {
    return {
      label: frame.stanceLabel,
      side: frame.stanceSide,
      phase: frame.stancePhase,
      eventId: frame.stanceEventId,
    };
  }
  if (agent === 'ARM') {
    return {
      label: frame.armLabel,
      side: frame.armSide,
      phase: frame.armPhase,
      eventId: frame.armEventId,
    };
  }
  return {
    label: frame.kickLabel,
    side: frame.kickSide,
    phase: frame.kickPhase,
    eventId: frame.kickEventId,
  };
}

/**
 * Extracts contiguous technique spans for STANCE, ARM, and KICK lanes
 * from frame-level CSV labels. Consecutive frames with the same (eventId, label, side)
 * are merged into one chip.
 */
export function extractTechniqueSpans(
  frames: readonly FrameMeta[],
): Record<TechniqueAgent, ReplayTechniqueSpan[]> {
  const result: Record<TechniqueAgent, ReplayTechniqueSpan[]> = {
    STANCE: [],
    ARM: [],
    KICK: [],
  };

  const agents: readonly TechniqueAgent[] = ['STANCE', 'ARM', 'KICK'];
  for (const agent of agents) {
    let active: ReplayTechniqueSpan | null = null;
    let activeKey = '';

    for (let i = 0; i < frames.length; i++) {
      const f = getAgentFields(frames[i], agent);
      if (!f.label || f.label.toUpperCase() === 'NONE') {
        active = null;
        activeKey = '';
        continue;
      }

      const key = `${f.eventId ?? ''}::${f.label}::${f.side ?? ''}`;
      if (active && key === activeKey) {
        active.endFrame = i;
      } else {
        active = {
          id: `${agent}-${f.eventId ?? 'evt'}-${i}`,
          agent,
          label: f.label,
          side: f.side,
          eventId: f.eventId,
          startFrame: i,
          endFrame: i,
        };
        activeKey = key;
        result[agent].push(active);
      }
    }
  }

  return result;
}
