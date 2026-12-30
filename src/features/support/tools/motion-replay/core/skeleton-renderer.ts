import {
  HandLandmarker,
  PoseLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';

export type MpConnection = { start: number; end: number };
import {
  HAND_IMAGE_STRIDE,
  HAND_LANDMARK_COUNT,
  HAND_WORLD_STRIDE,
  POSE_IMAGE_STRIDE,
  POSE_LANDMARK_COUNT,
  POSE_WORLD_STRIDE,
  type LandmarkGroup,
  type LayerVisibility,
  type MotionSequence,
  type SelectedLandmark,
  type ViewMode,
} from '../types';
import {
  LEFT_POSE_INDICES,
  POSE_LEFT_WRIST_INDEX,
  POSE_RIGHT_WRIST_INDEX,
  RIGHT_POSE_INDICES,
} from './landmark-names';

// Static official MediaPipe connections — NO landmarker models are instantiated!
export const MEDIAPIPE_POSE_CONNECTIONS: readonly MpConnection[] = PoseLandmarker.POSE_CONNECTIONS;
export const MEDIAPIPE_HAND_CONNECTIONS: readonly MpConnection[] = HandLandmarker.HAND_CONNECTIONS;

export interface Camera2D {
  zoom: number;
  panX: number; // canvas CSS pixels
  panY: number;
}

export interface Camera3D {
  yaw: number; // radians
  pitch: number; // radians
  zoom: number;
  panX: number; // canvas CSS pixels
  panY: number;
}

export const DEFAULT_CAMERA_2D: Camera2D = { zoom: 1, panX: 0, panY: 0 };
export const DEFAULT_CAMERA_3D: Camera3D = { yaw: 0.35, pitch: 0.14, zoom: 1, panX: 0, panY: 0 };

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface ProjectedLandmark {
  group: LandmarkGroup;
  index: number;
  canvasX: number;
  canvasY: number;
  visibility?: number;
}

export interface RenderFrameOptions {
  sequence: MotionSequence;
  frameIdx: number;
  layers: LayerVisibility;
  viewMode: ViewMode;
  camera2D: Camera2D;
  camera3D: Camera3D;
  selectedLandmark?: SelectedLandmark | null;
  hoveredLandmark?: SelectedLandmark | null;
  showGrid?: boolean;
  showIndices?: boolean;
  minVisibility?: number;
}

function isFinitePoint(x: number, y: number): boolean {
  return Number.isFinite(x) && Number.isFinite(y);
}

/**
 * Filters a MediaPipe connection list to only edges where both endpoints exist
 * and pass the optional visibility threshold. Prevents stray lines to (0, 0).
 */
export function filterValidConnections(
  landmarks: readonly (NormalizedLandmark | undefined)[],
  connections: readonly MpConnection[],
  minVisibility = 0,
): MpConnection[] {
  const valid: MpConnection[] = [];
  for (let i = 0; i < connections.length; i++) {
    const conn = connections[i];
    const a = landmarks[conn.start];
    const b = landmarks[conn.end];
    if (!a || !b) continue;
    if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(b.x) || !Number.isFinite(b.y)) {
      continue;
    }
    if (minVisibility > 0) {
      if ((a.visibility ?? 1) < minVisibility || (b.visibility ?? 1) < minVisibility) continue;
    }
    valid.push(conn);
  }
  return valid;
}

/**
 * Rigidly attaches 21 3D hand world landmarks so hand[0] (wrist) aligns with pose wrist (15 or 16).
 * Preserves original bone lengths and relative finger proportions without scaling.
 */
export function attachHandWorldToPoseWrist(
  handWorld: Float32Array,
  frameIdx: number,
  poseWrist: Point3D | null,
): (Point3D | null)[] {
  const base = frameIdx * HAND_LANDMARK_COUNT * HAND_WORLD_STRIDE;
  const h0x = handWorld[base];
  const h0y = handWorld[base + 1];
  const h0z = handWorld[base + 2];
  const hasOrigin = Number.isFinite(h0x) && Number.isFinite(h0y) && Number.isFinite(h0z);

  const dx = poseWrist && hasOrigin ? poseWrist.x - h0x : 0;
  const dy = poseWrist && hasOrigin ? poseWrist.y - h0y : 0;
  const dz = poseWrist && hasOrigin ? poseWrist.z - h0z : 0;

  const out: (Point3D | null)[] = new Array(HAND_LANDMARK_COUNT);
  for (let i = 0; i < HAND_LANDMARK_COUNT; i++) {
    const idx = base + i * HAND_WORLD_STRIDE;
    const x = handWorld[idx];
    const y = handWorld[idx + 1];
    const z = handWorld[idx + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      out[i] = null;
    } else {
      out[i] = {
        x: x + dx,
        y: y + dy,
        z: (Number.isFinite(z) ? z : 0) + dz,
      };
    }
  }
  return out;
}

/**
 * Computes an isotropic meters-to-normalized-image scale from the frame's pose skeleton
 * so world-only hand_landmarks.csv renders at the anatomically consistent size attached to the wrist.
 */
export function estimatePoseWorldToImageScale(
  seq: MotionSequence,
  frameIdx: number,
  aspectRatio: number,
): number | null {
  const pairs: readonly [number, number][] = [
    [13, 15], // left forearm
    [14, 16], // right forearm
    [11, 12], // shoulders
    [11, 23], // left torso
    [12, 24], // right torso
  ];
  const imgBase = frameIdx * POSE_LANDMARK_COUNT * POSE_IMAGE_STRIDE;
  const wrlBase = frameIdx * POSE_LANDMARK_COUNT * POSE_WORLD_STRIDE;

  const ratios: number[] = [];
  for (const [a, b] of pairs) {
    const ax = seq.poseImage[imgBase + a * POSE_IMAGE_STRIDE];
    const ay = seq.poseImage[imgBase + a * POSE_IMAGE_STRIDE + 1];
    const bx = seq.poseImage[imgBase + b * POSE_IMAGE_STRIDE];
    const by = seq.poseImage[imgBase + b * POSE_IMAGE_STRIDE + 1];

    const awx = seq.poseWorld[wrlBase + a * POSE_WORLD_STRIDE];
    const awy = seq.poseWorld[wrlBase + a * POSE_WORLD_STRIDE + 1];
    const awz = seq.poseWorld[wrlBase + a * POSE_WORLD_STRIDE + 2];
    const bwx = seq.poseWorld[wrlBase + b * POSE_WORLD_STRIDE];
    const bwy = seq.poseWorld[wrlBase + b * POSE_WORLD_STRIDE + 1];
    const bwz = seq.poseWorld[wrlBase + b * POSE_WORLD_STRIDE + 2];

    if (!isFinitePoint(ax, ay) || !isFinitePoint(bx, by)) continue;
    if (!isFinitePoint(awx, awy) || !isFinitePoint(bwx, bwy)) continue;

    // Measure image distance in isotropic height units
    const imgDist = Math.hypot((bx - ax) * aspectRatio, by - ay);
    const wrlDist = Math.hypot(bwx - awx, bwy - awy, (bwz || 0) - (awz || 0));
    if (wrlDist > 0.05 && imgDist > 0.005) {
      ratios.push(imgDist / wrlDist);
    }
  }

  if (ratios.length === 0) return null;
  ratios.sort((a, b) => a - b);
  return ratios[Math.floor(ratios.length / 2)];
}

/**
 * Projects a 3D world point (meters, Y down, Z negative toward camera) into normalized canvas coords [0..1].
 */
export function projectWorldPoint(
  p: Point3D,
  width: number,
  height: number,
  camera: Camera3D,
): { x: number; y: number; depth: number; normX: number; normY: number } {
  const cosY = Math.cos(camera.yaw);
  const sinY = Math.sin(camera.yaw);
  const cosP = Math.cos(camera.pitch);
  const sinP = Math.sin(camera.pitch);

  // Rotate around Y axis (yaw)
  const rx = p.x * cosY + p.z * sinY;
  const rz1 = -p.x * sinY + p.z * cosY;

  // Rotate around X axis (pitch)
  const ry = p.y * cosP - rz1 * sinP;
  const rz = p.y * sinP + rz1 * cosP;

  const camDist = 3.2;
  const depth = Math.max(0.4, camDist + rz);
  const fovScale = Math.min(width, height) * 1.15 * camera.zoom;
  const sx = width * 0.5 + camera.panX + (rx / depth) * fovScale;
  const sy = height * 0.48 + camera.panY + (ry / depth) * fovScale;

  return {
    x: sx,
    y: sy,
    depth,
    normX: sx / width,
    normY: sy / height,
  };
}

/** Finds the closest visible projected landmark within radiusPx of pointer (canvas CSS coords). */
export function hitTestLandmark(
  pointerX: number,
  pointerY: number,
  projected: readonly ProjectedLandmark[],
  radiusPx = 14,
): SelectedLandmark | null {
  let best: SelectedLandmark | null = null;
  let bestDistSq = radiusPx * radiusPx;
  for (let i = 0; i < projected.length; i++) {
    const p = projected[i];
    const dx = p.canvasX - pointerX;
    const dy = p.canvasY - pointerY;
    const distSq = dx * dx + dy * dy;
    if (distSq <= bestDistSq) {
      bestDistSq = distSq;
      best = { group: p.group, index: p.index };
    }
  }
  return best;
}

function getPoseEdgeColor(a: number, b: number): string {
  const left = LEFT_POSE_INDICES.has(a) && LEFT_POSE_INDICES.has(b);
  const right = RIGHT_POSE_INDICES.has(a) && RIGHT_POSE_INDICES.has(b);
  if (left) return '#38bdf8'; // sky blue (subject left)
  if (right) return '#fbbf24'; // amber (subject right)
  return '#e2e8f0'; // neutral torso/face
}

function makeDummyLandmark(): NormalizedLandmark {
  return { x: Number.NaN, y: Number.NaN, z: Number.NaN, visibility: 0 };
}

function draw2DGrid(ctx: CanvasRenderingContext2D, x0: number, y0: number, boxW: number, boxH: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
  ctx.lineWidth = 1;
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const gx = x0 + (boxW * i) / steps;
    const gy = y0 + (boxH * i) / steps;
    ctx.beginPath();
    ctx.moveTo(gx, y0);
    ctx.lineTo(gx, y0 + boxH);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x0, gy);
    ctx.lineTo(x0 + boxW, gy);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.strokeRect(x0, y0, boxW, boxH);
  ctx.restore();
}

function draw3DFloorAndAxes(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: Camera3D,
  floorY: number,
): void {
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  const extent = 1.2;
  const step = 0.3;
  for (let v = -extent; v <= extent + 0.001; v += step) {
    const a = projectWorldPoint({ x: v, y: floorY, z: -extent }, width, height, camera);
    const b = projectWorldPoint({ x: v, y: floorY, z: extent }, width, height, camera);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    const c = projectWorldPoint({ x: -extent, y: floorY, z: v }, width, height, camera);
    const d = projectWorldPoint({ x: extent, y: floorY, z: v }, width, height, camera);
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.stroke();
  }

  // Axis triad at world origin
  const origin = projectWorldPoint({ x: 0, y: 0, z: 0 }, width, height, camera);
  const axes: { pt: Point3D; color: string; label: string }[] = [
    { pt: { x: 0.25, y: 0, z: 0 }, color: '#f87171', label: 'X' },
    { pt: { x: 0, y: -0.25, z: 0 }, color: '#4ade80', label: '-Y' },
    { pt: { x: 0, y: 0, z: -0.25 }, color: '#60a5fa', label: '-Z' },
  ];
  ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace';
  for (const axis of axes) {
    const end = projectWorldPoint(axis.pt, width, height, camera);
    ctx.strokeStyle = axis.color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    ctx.fillStyle = axis.color;
    ctx.fillText(axis.label, end.x + 4, end.y + 3);
  }
  ctx.restore();
}

function drawHighlightRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  radius: number,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.fill();
  ctx.restore();
}

/**
 * Renders a single frame of Pose + Left/Right Hands onto a 2D Canvas using
 * MediaPipe's DrawingUtils, PoseLandmarker.POSE_CONNECTIONS, and HandLandmarker.HAND_CONNECTIONS.
 *
 * Returns projected landmark coordinates in CSS pixels for hover/click hit-testing.
 */
export function renderMotionFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: RenderFrameOptions,
): ProjectedLandmark[] {
  const {
    sequence,
    frameIdx,
    layers,
    viewMode,
    camera2D,
    camera3D,
    selectedLandmark,
    hoveredLandmark,
    showGrid = true,
    showIndices = false,
    minVisibility = 0,
  } = options;

  ctx.clearRect(0, 0, width, height);
  if (width <= 0 || height <= 0 || frameIdx < 0 || frameIdx >= sequence.frameCount) {
    return [];
  }

  const projected: ProjectedLandmark[] = [];
  const effectiveMode: ViewMode =
    viewMode === '3d' && (sequence.hasPoseWorld || sequence.hasHandWorld)
      ? '3d'
      : sequence.hasPoseImage || sequence.hasHandImage
        ? '2d'
        : '3d';

  const drawGroup = (
    group: LandmarkGroup,
    landmarks: NormalizedLandmark[],
    connections: readonly MpConnection[],
    edgeColor: string | ((conn: MpConnection) => string),
    pointColor: string | ((index: number) => string),
    lineWidth: number,
    radius: number,
    edgeVisFilter: number,
  ) => {
    const validConns = filterValidConnections(landmarks, connections, edgeVisFilter);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = lineWidth;
    if (typeof edgeColor === 'string') {
      if (validConns.length > 0) {
        ctx.strokeStyle = edgeColor;
        ctx.beginPath();
        for (let i = 0; i < validConns.length; i++) {
          const c = validConns[i];
          const a = landmarks[c.start];
          const b = landmarks[c.end];
          ctx.moveTo(a.x * width, a.y * height);
          ctx.lineTo(b.x * width, b.y * height);
        }
        ctx.stroke();
      }
    } else {
      for (let i = 0; i < validConns.length; i++) {
        const c = validConns[i];
        const a = landmarks[c.start];
        const b = landmarks[c.end];
        ctx.strokeStyle = edgeColor(c);
        ctx.beginPath();
        ctx.moveTo(a.x * width, a.y * height);
        ctx.lineTo(b.x * width, b.y * height);
        ctx.stroke();
      }
    }
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      if (!Number.isFinite(lm.x) || !Number.isFinite(lm.y)) continue;
      if (edgeVisFilter > 0 && (lm.visibility ?? 1) < edgeVisFilter) continue;

      const cx = lm.x * width;
      const cy = lm.y * height;
      projected.push({
        group,
        index: i,
        canvasX: cx,
        canvasY: cy,
        visibility: lm.visibility,
      });

      ctx.fillStyle = typeof pointColor === 'function' ? pointColor(i) : pointColor;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (showIndices && (group === 'pose' || radius >= 2.5)) {
        ctx.font = '600 9px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
        ctx.fillText(String(i), cx + radius + 3, cy - radius);
      }
    }
    ctx.restore();
  };

  if (effectiveMode === '3d') {
    const wrlPoseBase = frameIdx * POSE_LANDMARK_COUNT * POSE_WORLD_STRIDE;
    const imgPoseBase = frameIdx * POSE_LANDMARK_COUNT * POSE_IMAGE_STRIDE;

    // Snap display-only floor plane to the lowest detected foot landmark (no 0.92m gap)
    let lowestFootY = Number.NEGATIVE_INFINITY;
    for (const footIdx of [29, 30, 31, 32]) {
      const wy = sequence.poseWorld[wrlPoseBase + footIdx * POSE_WORLD_STRIDE + 1];
      if (Number.isFinite(wy)) {
        lowestFootY = Math.max(lowestFootY, wy);
      }
    }
    if (!Number.isFinite(lowestFootY)) {
      for (const ankleIdx of [27, 28]) {
        const wy = sequence.poseWorld[wrlPoseBase + ankleIdx * POSE_WORLD_STRIDE + 1];
        if (Number.isFinite(wy)) {
          lowestFootY = Math.max(lowestFootY, wy);
        }
      }
    }
    const floorY = Number.isFinite(lowestFootY) ? lowestFootY : 0.92;

    if (showGrid) {
      draw3DFloorAndAxes(ctx, width, height, camera3D, floorY);
    }

    const poseWorldPts: (Point3D | null)[] = new Array(POSE_LANDMARK_COUNT);
    const poseNorm: NormalizedLandmark[] = new Array(POSE_LANDMARK_COUNT);

    for (let i = 0; i < POSE_LANDMARK_COUNT; i++) {
      const wx = sequence.poseWorld[wrlPoseBase + i * POSE_WORLD_STRIDE];
      const wy = sequence.poseWorld[wrlPoseBase + i * POSE_WORLD_STRIDE + 1];
      const wz = sequence.poseWorld[wrlPoseBase + i * POSE_WORLD_STRIDE + 2];
      const vis = sequence.poseImage[imgPoseBase + i * POSE_IMAGE_STRIDE + 3];
      if (Number.isFinite(wx) && Number.isFinite(wy)) {
        const pt: Point3D = { x: wx, y: wy, z: Number.isFinite(wz) ? wz : 0 };
        poseWorldPts[i] = pt;
        const proj = projectWorldPoint(pt, width, height, camera3D);
        poseNorm[i] = {
          x: proj.normX,
          y: proj.normY,
          z: proj.depth,
          visibility: Number.isFinite(vis) ? vis : 1,
        };
      } else {
        poseWorldPts[i] = null;
        poseNorm[i] = makeDummyLandmark();
      }
    }

    if (showGrid && layers.pose && sequence.hasPoseWorld) {
      ctx.save();
      for (const footIdx of [29, 30, 31, 32]) {
        const pt = poseWorldPts[footIdx];
        if (!pt) continue;
        const ground = projectWorldPoint({ x: pt.x, y: floorY, z: pt.z }, width, height, camera3D);
        const gap = Math.max(0, floorY - pt.y);
        if (gap > 0.03) {
          const footProj = projectWorldPoint(pt, width, height, camera3D);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 2]);
          ctx.beginPath();
          ctx.moveTo(footProj.x, footProj.y);
          ctx.lineTo(ground.x, ground.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.fillStyle = gap <= 0.03 ? 'rgba(56, 189, 248, 0.35)' : 'rgba(148, 163, 184, 0.22)';
        ctx.beginPath();
        ctx.ellipse(ground.x, ground.y, 4.5, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (layers.pose && sequence.hasPoseWorld) {
      drawGroup(
        'pose',
        poseNorm,
        MEDIAPIPE_POSE_CONNECTIONS,
        (c) => getPoseEdgeColor(c.start, c.end),
        (i) => (LEFT_POSE_INDICES.has(i) ? '#38bdf8' : RIGHT_POSE_INDICES.has(i) ? '#fbbf24' : '#f8fafc'),
        Math.max(2, 2.8 * Math.min(1.4, camera3D.zoom)),
        Math.max(3, 4.2 * Math.min(1.3, camera3D.zoom)),
        minVisibility,
      );
    }

    const renderHand3D = (side: 'leftHand' | 'rightHand') => {
      const isLeft = side === 'leftHand';
      const hasFlag = isLeft ? sequence.hasLeftHand[frameIdx] : sequence.hasRightHand[frameIdx];
      if (!hasFlag || !sequence.hasHandWorld) return;
      const handBuf = isLeft ? sequence.leftHandWorld : sequence.rightHandWorld;
      const wristPt = poseWorldPts[isLeft ? POSE_LEFT_WRIST_INDEX : POSE_RIGHT_WRIST_INDEX];
      const attached = attachHandWorldToPoseWrist(handBuf, frameIdx, wristPt);
      const handNorm: NormalizedLandmark[] = attached.map((pt) => {
        if (!pt) return makeDummyLandmark();
        const proj = projectWorldPoint(pt, width, height, camera3D);
        return { x: proj.normX, y: proj.normY, z: proj.depth, visibility: 1 };
      });
      drawGroup(
        side,
        handNorm,
        MEDIAPIPE_HAND_CONNECTIONS,
        isLeft ? '#22d3ee' : '#f59e0b',
        isLeft ? '#67e8f9' : '#fcd34d',
        Math.max(1.5, 2 * Math.min(1.4, camera3D.zoom)),
        Math.max(2, 2.8 * Math.min(1.3, camera3D.zoom)),
        0,
      );
    };

    if (layers.leftHand) renderHand3D('leftHand');
    if (layers.rightHand) renderHand3D('rightHand');
  } else {
    // 2D mode: aspect-preserving box inside canvas + zoom/pan
    const defaultAspect = 16 / 9;
    let baseW = width - 24;
    let baseH = baseW / defaultAspect;
    if (baseH > height - 24) {
      baseH = height - 24;
      baseW = baseH * defaultAspect;
    }
    const drawW = baseW * camera2D.zoom;
    const drawH = baseH * camera2D.zoom;
    const x0 = (width - drawW) * 0.5 + camera2D.panX;
    const y0 = (height - drawH) * 0.5 + camera2D.panY;

    if (showGrid) {
      draw2DGrid(ctx, x0, y0, drawW, drawH);
    }

    const toCanvasNorm = (ix: number, iy: number, iz: number, vis: number): NormalizedLandmark => ({
      x: (x0 + ix * drawW) / width,
      y: (y0 + iy * drawH) / height,
      z: iz,
      visibility: vis,
    });

    const imgPoseBase = frameIdx * POSE_LANDMARK_COUNT * POSE_IMAGE_STRIDE;
    const poseNorm: NormalizedLandmark[] = new Array(POSE_LANDMARK_COUNT);
    const poseRawXY: ({ x: number; y: number } | null)[] = new Array(POSE_LANDMARK_COUNT);

    for (let i = 0; i < POSE_LANDMARK_COUNT; i++) {
      const idx = imgPoseBase + i * POSE_IMAGE_STRIDE;
      const x = sequence.poseImage[idx];
      const y = sequence.poseImage[idx + 1];
      const z = sequence.poseImage[idx + 2];
      const vis = sequence.poseImage[idx + 3];
      if (isFinitePoint(x, y)) {
        poseRawXY[i] = { x, y };
        poseNorm[i] = toCanvasNorm(x, y, Number.isFinite(z) ? z : 0, Number.isFinite(vis) ? vis : 1);
      } else {
        poseRawXY[i] = null;
        poseNorm[i] = makeDummyLandmark();
      }
    }

    if (layers.pose && sequence.hasPoseImage) {
      drawGroup(
        'pose',
        poseNorm,
        MEDIAPIPE_POSE_CONNECTIONS,
        (c) => getPoseEdgeColor(c.start, c.end),
        (i) => (LEFT_POSE_INDICES.has(i) ? '#38bdf8' : RIGHT_POSE_INDICES.has(i) ? '#fbbf24' : '#f8fafc'),
        Math.max(2, 2.8 * Math.min(1.4, camera2D.zoom)),
        Math.max(3, 4.2 * Math.min(1.3, camera2D.zoom)),
        minVisibility,
      );
    }

    const scaleH = sequence.hasHandWorld
      ? estimatePoseWorldToImageScale(sequence, frameIdx, drawW / Math.max(1, drawH))
      : null;

    const renderHand2D = (side: 'leftHand' | 'rightHand') => {
      const isLeft = side === 'leftHand';
      const hasFlag = isLeft ? sequence.hasLeftHand[frameIdx] : sequence.hasRightHand[frameIdx];
      if (!hasFlag) return;

      const wristImg = poseRawXY[isLeft ? POSE_LEFT_WRIST_INDEX : POSE_RIGHT_WRIST_INDEX];
      const handNorm: NormalizedLandmark[] = new Array(HAND_LANDMARK_COUNT);

      if (sequence.hasHandImage) {
        const imgBuf = isLeft ? sequence.leftHandImage : sequence.rightHandImage;
        const base = frameIdx * HAND_LANDMARK_COUNT * HAND_IMAGE_STRIDE;
        const h0x = imgBuf[base];
        const h0y = imgBuf[base + 1];
        const dx = wristImg && isFinitePoint(h0x, h0y) ? wristImg.x - h0x : 0;
        const dy = wristImg && isFinitePoint(h0x, h0y) ? wristImg.y - h0y : 0;

        for (let i = 0; i < HAND_LANDMARK_COUNT; i++) {
          const idx = base + i * HAND_IMAGE_STRIDE;
          const hx = imgBuf[idx];
          const hy = imgBuf[idx + 1];
          const hz = imgBuf[idx + 2];
          const hv = imgBuf[idx + 3];
          if (isFinitePoint(hx, hy)) {
            handNorm[i] = toCanvasNorm(hx + dx, hy + dy, Number.isFinite(hz) ? hz : 0, Number.isFinite(hv) ? hv : 1);
          } else {
            handNorm[i] = makeDummyLandmark();
          }
        }
      } else if (sequence.hasHandWorld && wristImg) {
        // Real repo schema: hand_landmarks.csv has world_x, world_y, world_z only.
        // Attach rigidly to the pose wrist using isotropic height-unit scale.
        const handBuf = isLeft ? sequence.leftHandWorld : sequence.rightHandWorld;
        const base = frameIdx * HAND_LANDMARK_COUNT * HAND_WORLD_STRIDE;
        const h0x = handBuf[base];
        const h0y = handBuf[base + 1];
        const isoScale = scaleH ?? 0.52;
        const aspect = drawW / Math.max(1, drawH);

        for (let i = 0; i < HAND_LANDMARK_COUNT; i++) {
          const idx = base + i * HAND_WORLD_STRIDE;
          const wx = handBuf[idx];
          const wy = handBuf[idx + 1];
          const wz = handBuf[idx + 2];
          if (isFinitePoint(wx, wy) && isFinitePoint(h0x, h0y)) {
            const relX = (wx - h0x) * isoScale;
            const relY = (wy - h0y) * isoScale;
            const ix = wristImg.x + relX / aspect;
            const iy = wristImg.y + relY;
            handNorm[i] = toCanvasNorm(ix, iy, Number.isFinite(wz) ? wz : 0, 1);
          } else {
            handNorm[i] = makeDummyLandmark();
          }
        }
      } else {
        return;
      }

      drawGroup(
        side,
        handNorm,
        MEDIAPIPE_HAND_CONNECTIONS,
        isLeft ? '#22d3ee' : '#f59e0b',
        isLeft ? '#67e8f9' : '#fcd34d',
        Math.max(1.5, 2 * Math.min(1.4, camera2D.zoom)),
        Math.max(2, 2.8 * Math.min(1.3, camera2D.zoom)),
        0,
      );
    };

    if (layers.leftHand) renderHand2D('leftHand');
    if (layers.rightHand) renderHand2D('rightHand');
  }

  // Highlight hovered and selected landmarks on top
  const highlight = (target: SelectedLandmark | null | undefined, color: string, radius: number) => {
    if (!target) return;
    const hit = projected.find((p) => p.group === target.group && p.index === target.index);
    if (hit) drawHighlightRing(ctx, hit.canvasX, hit.canvasY, color, radius);
  };

  highlight(hoveredLandmark, 'rgba(248, 250, 252, 0.9)', 9);
  highlight(selectedLandmark, '#ef4444', 11);

  return projected;
}
