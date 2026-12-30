import { strToU8, zipSync } from 'fflate';
import type { Camera3D, Point3D } from './skeleton-renderer';
import { projectWorldPoint } from './skeleton-renderer';
import {
  HAND_LANDMARK_COUNT,
  HAND_WORLD_STRIDE,
  POSE_LANDMARK_COUNT,
  POSE_WORLD_STRIDE,
  type LandmarkGroup,
  type MotionSequence,
  type SelectedLandmark,
} from '../types';

export type EditScope = 'single' | 'smooth5' | 'smooth10' | 'smooth20' | 'all';

export interface WorldLandmarkEdit {
  frameId: string;
  group: LandmarkGroup;
  index: number;
  before: Point3D;
  after: Point3D;
}

export interface AffectedFrameWeight {
  frameIdx: number;
  weight: number;
}

/**
 * Returns the frames and cosine-falloff weights affected by dragging a landmark
 * on `anchorFrameIdx` with the chosen `EditScope`.
 */
export function resolveAffectedFrameWeights(
  anchorFrameIdx: number,
  frameCount: number,
  scope: EditScope,
): AffectedFrameWeight[] {
  if (frameCount <= 0 || anchorFrameIdx < 0 || anchorFrameIdx >= frameCount) {
    return [];
  }
  if (scope === 'single') {
    return [{ frameIdx: anchorFrameIdx, weight: 1 }];
  }
  if (scope === 'all') {
    const out: AffectedFrameWeight[] = [];
    for (let f = 0; f < frameCount; f++) {
      out.push({ frameIdx: f, weight: 1 });
    }
    return out;
  }
  const radius = scope === 'smooth5' ? 5 : scope === 'smooth10' ? 10 : 20;
  const start = Math.max(0, anchorFrameIdx - radius);
  const end = Math.min(frameCount - 1, anchorFrameIdx + radius);
  const out: AffectedFrameWeight[] = [];
  for (let f = start; f <= end; f++) {
    const dist = Math.abs(f - anchorFrameIdx);
    const weight = 0.5 * (1 + Math.cos((Math.PI * dist) / (radius + 1)));
    out.push({ frameIdx: f, weight });
  }
  return out;
}

export interface SavedEditEntry {
  frameId: string;
  group: LandmarkGroup;
  index: number;
  x: number;
  y: number;
  z: number;
}

export function editKey(frameId: string, group: LandmarkGroup, index: number): string {
  return `${frameId}\0${group}\0${index}`;
}

/**
 * Converts a 2D canvas drag delta (CSS px) into a 3D world-space delta
 * lying in the camera-parallel plane passing through `depth`.
 * Exact inverse of `projectWorldPoint`'s rotation & perspective scaling.
 */
export function unprojectWorldDelta(
  dxPx: number,
  dyPx: number,
  depth: number,
  width: number,
  height: number,
  camera: Camera3D,
): Point3D {
  const fovScale = Math.min(width, height) * 1.15 * camera.zoom;
  if (fovScale <= 0 || !Number.isFinite(depth)) {
    return { x: 0, y: 0, z: 0 };
  }

  // Delta in rotated camera space (rz = 0 on the view-parallel plane)
  const drx = (dxPx / fovScale) * depth;
  const dry = (dyPx / fovScale) * depth;

  const cosP = Math.cos(camera.pitch);
  const sinP = Math.sin(camera.pitch);
  const cosY = Math.cos(camera.yaw);
  const sinY = Math.sin(camera.yaw);

  // Inverse pitch rotation (around X)
  const y = dry * cosP;
  const rz1 = -dry * sinP;

  // Inverse yaw rotation (around Y)
  const x = drx * cosY - rz1 * sinY;
  const z = drx * sinY + rz1 * cosY;

  return { x, y, z };
}

export function getWorldArrayAndBase(
  sequence: MotionSequence,
  frameIdx: number,
  target: SelectedLandmark,
): { arr: Float32Array; base: number } | null {
  if (frameIdx < 0 || frameIdx >= sequence.frameCount) return null;
  if (target.group === 'pose') {
    if (!sequence.hasPoseWorld || target.index < 0 || target.index >= POSE_LANDMARK_COUNT) {
      return null;
    }
    return {
      arr: sequence.poseWorld,
      base: (frameIdx * POSE_LANDMARK_COUNT + target.index) * POSE_WORLD_STRIDE,
    };
  }
  if (!sequence.hasHandWorld || target.index < 0 || target.index >= HAND_LANDMARK_COUNT) {
    return null;
  }
  const arr = target.group === 'leftHand' ? sequence.leftHandWorld : sequence.rightHandWorld;
  return {
    arr,
    base: (frameIdx * HAND_LANDMARK_COUNT + target.index) * HAND_WORLD_STRIDE,
  };
}

export function getLandmarkWorldPoint(
  sequence: MotionSequence,
  frameIdx: number,
  target: SelectedLandmark,
): Point3D | null {
  const ref = getWorldArrayAndBase(sequence, frameIdx, target);
  if (!ref) return null;
  const x = ref.arr[ref.base];
  const y = ref.arr[ref.base + 1];
  const z = ref.arr[ref.base + 2];
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y, z: Number.isFinite(z) ? z : 0 };
}

export function setLandmarkWorldPoint(
  sequence: MotionSequence,
  frameIdx: number,
  target: SelectedLandmark,
  pt: Point3D,
): boolean {
  const ref = getWorldArrayAndBase(sequence, frameIdx, target);
  if (!ref) return false;
  ref.arr[ref.base] = pt.x;
  ref.arr[ref.base + 1] = pt.y;
  ref.arr[ref.base + 2] = pt.z;
  return true;
}

export function getLandmarkDepthInCamera(
  sequence: MotionSequence,
  frameIdx: number,
  target: SelectedLandmark,
  width: number,
  height: number,
  camera: Camera3D,
): number {
  const pt = getLandmarkWorldPoint(sequence, frameIdx, target);
  if (!pt) return 3.2;
  return projectWorldPoint(pt, width, height, camera).depth;
}

export function buildDraftStorageKey(sequences: readonly MotionSequence[]): string | null {
  if (sequences.length === 0) return null;
  const first = sequences[0];
  const last = sequences[sequences.length - 1];
  const firstId = first.frames[0]?.frameId ?? first.id;
  const lastId = last.frames[last.frameCount - 1]?.frameId ?? last.id;
  const totalFrames = sequences.reduce((acc, s) => acc + s.frameCount, 0);
  return `taeklink:motion-replay:draft:${firstId}:${lastId}:${totalFrames}`;
}

export function saveDraftToTemp(key: string, entries: readonly SavedEditEntry[]): boolean {
  try {
    if (entries.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify({ version: 1, savedAt: Date.now(), entries }));
    }
    return true;
  } catch {
    return false;
  }
}

export function loadDraftFromTemp(key: string): SavedEditEntry[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { entries?: SavedEditEntry[] };
    return Array.isArray(parsed.entries) ? parsed.entries : [];
  } catch {
    return [];
  }
}

export function clearDraftFromTemp(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

export function applySavedEntriesToSequences(
  sequences: readonly MotionSequence[],
  entries: readonly SavedEditEntry[],
): number {
  if (entries.length === 0) return 0;
  const frameLookup = new Map<string, { sequence: MotionSequence; frameIdx: number }>();
  for (const sequence of sequences) {
    for (let i = 0; i < sequence.frames.length; i++) {
      frameLookup.set(sequence.frames[i].frameId, { sequence, frameIdx: i });
    }
  }
  let applied = 0;
  for (const entry of entries) {
    const loc = frameLookup.get(entry.frameId);
    if (!loc) continue;
    if (
      setLandmarkWorldPoint(
        loc.sequence,
        loc.frameIdx,
        { group: entry.group, index: entry.index },
        { x: entry.x, y: entry.y, z: entry.z },
      )
    ) {
      applied++;
    }
  }
  return applied;
}

/**
 * Updates only `world_x, world_y, world_z` cells for edited (frame_id, landmark_index)
 * rows inside pose_landmarks.csv, preserving header, row order, and all other columns.
 */
export function buildEditedPoseCsv(
  originalCsv: string,
  editsMap: ReadonlyMap<string, SavedEditEntry>,
): string {
  if (editsMap.size === 0) return originalCsv;

  const lineBreak = originalCsv.includes('\r\n') ? '\r\n' : '\n';
  const lines = originalCsv.split(/\r?\n/);
  if (lines.length === 0) return originalCsv;

  const header = lines[0].replace(/^\uFEFF/, '').split(',').map((c) => c.trim().toLowerCase());
  const iFrame = header.indexOf('frame_id');
  const iIdx = header.indexOf('landmark_index');
  const iWx = header.indexOf('world_x');
  const iWy = header.indexOf('world_y');
  const iWz = header.indexOf('world_z');
  if (iFrame < 0 || iIdx < 0 || iWx < 0 || iWy < 0 || iWz < 0) {
    return originalCsv;
  }

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = line.split(',');
    const frameId = cols[iFrame]?.trim();
    const lmIndex = Number(cols[iIdx]);
    if (!frameId || !Number.isInteger(lmIndex)) continue;
    const edit = editsMap.get(editKey(frameId, 'pose', lmIndex));
    if (!edit) continue;
    cols[iWx] = edit.x.toFixed(6);
    cols[iWy] = edit.y.toFixed(6);
    cols[iWz] = edit.z.toFixed(6);
    lines[i] = cols.join(',');
  }

  return lines.join(lineBreak);
}

/**
 * Updates `world_x, world_y, world_z` cells for edited hand landmarks if hand_landmarks.csv exists.
 */
export function buildEditedHandCsv(
  originalCsv: string,
  editsMap: ReadonlyMap<string, SavedEditEntry>,
): string {
  if (editsMap.size === 0) return originalCsv;

  const lineBreak = originalCsv.includes('\r\n') ? '\r\n' : '\n';
  const lines = originalCsv.split(/\r?\n/);
  if (lines.length === 0) return originalCsv;

  const header = lines[0].replace(/^\uFEFF/, '').split(',').map((c) => c.trim().toLowerCase());
  const iFrame = header.indexOf('frame_id');
  const iHand = header.indexOf('hand');
  const iIdx = header.indexOf('landmark_index');
  const iWx = header.indexOf('world_x');
  const iWy = header.indexOf('world_y');
  const iWz = header.indexOf('world_z');
  if (iFrame < 0 || iHand < 0 || iIdx < 0 || iWx < 0 || iWy < 0 || iWz < 0) {
    return originalCsv;
  }

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = line.split(',');
    const frameId = cols[iFrame]?.trim();
    const handRaw = cols[iHand]?.trim().toUpperCase();
    const group: LandmarkGroup | null =
      handRaw === 'LEFT' || handRaw === 'L' || handRaw === '0'
        ? 'leftHand'
        : handRaw === 'RIGHT' || handRaw === 'R' || handRaw === '1'
          ? 'rightHand'
          : null;
    const lmIndex = Number(cols[iIdx]);
    if (!frameId || !group || !Number.isInteger(lmIndex)) continue;
    const edit = editsMap.get(editKey(frameId, group, lmIndex));
    if (!edit) continue;
    cols[iWx] = edit.x.toFixed(6);
    cols[iWy] = edit.y.toFixed(6);
    cols[iWz] = edit.z.toFixed(6);
    lines[i] = cols.join(',');
  }

  return lines.join(lineBreak);
}

export function exportEditedDatasetZip(params: {
  framesCsv: string;
  poseCsv: string;
  handCsv?: string | null;
  edits: ReadonlyMap<string, SavedEditEntry>;
  fileName: string;
}): void {
  const editedPose = buildEditedPoseCsv(params.poseCsv, params.edits);
  const files: Record<string, Uint8Array> = {
    'dataset_frames.csv': strToU8(params.framesCsv),
    'pose_landmarks.csv': strToU8(editedPose),
  };
  if (params.handCsv) {
    files['hand_landmarks.csv'] = strToU8(buildEditedHandCsv(params.handCsv, params.edits));
  }

  const zipBytes = zipSync(files, { level: 6 });
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  const blob = new Blob([copy], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.fileName.endsWith('.zip') ? params.fileName : `${params.fileName}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
