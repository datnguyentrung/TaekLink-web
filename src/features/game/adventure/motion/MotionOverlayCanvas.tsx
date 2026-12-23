import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefinedPose } from '../../../motion-core/pose-refinement';
import type { ActiveVirtualTarget, NormalizedPoint2D, TargetOutcome } from './virtual-target';

export interface VideoViewportSpec {
  containerWidth: number;
  containerHeight: number;
  videoWidth: number;
  videoHeight: number;
  mirror: boolean;
  fit?: 'cover' | 'contain';
}

export interface VideoViewportTransform {
  containerWidth: number;
  containerHeight: number;
  videoWidth: number;
  videoHeight: number;
  scale: number;
  renderedWidth: number;
  renderedHeight: number;
  offsetX: number;
  offsetY: number;
  mirror: boolean;
  fit: 'cover' | 'contain';
}

export interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
}

const SKELETON_BONES: readonly [number, number][] = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];

const SKELETON_JOINTS = Array.from(new Set(SKELETON_BONES.flat()));

/**
 * Computes the exact CSS `object-fit: cover` (or `contain`) transform from normalized
 * video coordinates [0..1] to rendered container pixel coordinates.
 */
export function computeVideoViewportTransform(spec: VideoViewportSpec): VideoViewportTransform {
  const containerWidth = Math.max(1, spec.containerWidth);
  const containerHeight = Math.max(1, spec.containerHeight);
  const videoWidth = Math.max(1, spec.videoWidth);
  const videoHeight = Math.max(1, spec.videoHeight);
  const fit = spec.fit ?? 'cover';

  const scaleX = containerWidth / videoWidth;
  const scaleY = containerHeight / videoHeight;
  const scale = fit === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);

  const renderedWidth = videoWidth * scale;
  const renderedHeight = videoHeight * scale;
  const offsetX = (containerWidth - renderedWidth) / 2;
  const offsetY = (containerHeight - renderedHeight) / 2;

  return {
    containerWidth,
    containerHeight,
    videoWidth,
    videoHeight,
    scale,
    renderedWidth,
    renderedHeight,
    offsetX,
    offsetY,
    mirror: spec.mirror,
    fit,
  };
}

/**
 * Projects an anatomical normalized landmark (0..1 in raw video frame) into
 * display pixel coordinates matching mirrored + object-cover `<video>`.
 */
export function projectLandmarkToDisplay(
  point: NormalizedPoint2D,
  transform: VideoViewportTransform,
): ProjectedPoint {
  const nx = transform.mirror ? 1 - point.x : point.x;
  const ny = point.y;
  const x = transform.offsetX + nx * transform.renderedWidth;
  const y = transform.offsetY + ny * transform.renderedHeight;
  const visible =
    x >= 0 && x <= transform.containerWidth && y >= 0 && y <= transform.containerHeight;
  return { x, y, visible };
}

/**
 * Inverse projection from display pixel coordinates back to anatomical normalized [0..1] frame coordinates.
 */
export function displayToAnatomical(
  displayPoint: NormalizedPoint2D,
  transform: VideoViewportTransform,
): NormalizedPoint2D {
  const nx = (displayPoint.x - transform.offsetX) / transform.renderedWidth;
  const ny = (displayPoint.y - transform.offsetY) / transform.renderedHeight;
  return {
    x: transform.mirror ? 1 - nx : nx,
    y: ny,
  };
}

/**
 * Projects a normalized vertical radius (fraction of raw video height) into display pixels.
 */
export function projectRadiusToDisplay(
  radiusNormalizedY: number,
  transform: VideoViewportTransform,
): number {
  return Math.max(8, radiusNormalizedY * transform.renderedHeight);
}

export interface MotionOverlayCanvasProps {
  /** Anatomical landmarks in raw normalized [0..1] video coordinates. */
  landmarks?: NormalizedPoint2D[];
  /** Optional refined pose with provenance (observed vs estimated/predicted styling). */
  refinedPose?: RefinedPose;
  /** Intrinsic video width in pixels (e.g., 1280 or 720). */
  videoWidth?: number;
  /** Intrinsic video height in pixels (e.g., 720 or 1280). */
  videoHeight?: number;
  /** Optional explicit container width; otherwise measured via ResizeObserver. */
  containerWidth?: number;
  /** Optional explicit container height; otherwise measured via ResizeObserver. */
  containerHeight?: number;
  /** Mirror display X coordinates for front-facing camera (default true). */
  mirror?: boolean;
  /** Video fit mode (default 'cover'). */
  fit?: 'cover' | 'contain';
  /** Normalized Y coordinate [0..1] for knee/foot height target band. */
  targetY?: number | null;
  /** Whether the active limb has reached the knee-height target band. */
  reached?: boolean;
  /** Active joint index (e.g., 25 left knee, 26 right knee, 15/16 wrist). */
  activeJoint?: number;
  /** Current motion phase (e.g., 'raising', 'peak', 'lowering', 'ready', 'lost'). */
  phase?: string;
  /** Active virtual target from VirtualTargetEngine. */
  activeTarget?: ActiveVirtualTarget | null;
  /** Optional last target outcome for subtle visual feedback. */
  lastTargetOutcome?: TargetOutcome | null;
  /** Whether to draw skeleton lines/joints (default true). */
  showSkeleton?: boolean;
  /** Whether there is a tracking/framing issue (dims skeleton). */
  hasIssue?: boolean;
  /** Reduced-motion preference. */
  reducedMotion?: boolean;
  className?: string;
}

export function MotionOverlayCanvas({
  landmarks,
  refinedPose,
  videoWidth = 720,
  videoHeight = 1280,
  containerWidth,
  containerHeight,
  mirror = true,
  fit = 'cover',
  targetY,
  reached = false,
  activeJoint,
  phase,
  activeTarget,
  lastTargetOutcome,
  showSkeleton = true,
  hasIssue = false,
  reducedMotion = false,
  className = '',
}: MotionOverlayCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [measured, setMeasured] = useState<{ w: number; h: number }>({
    w: containerWidth ?? 375,
    h: containerHeight ?? 500,
  });

  useEffect(() => {
    if (containerWidth !== undefined && containerHeight !== undefined) {
      setMeasured({ w: containerWidth, h: containerHeight });
      return;
    }
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setMeasured({ w: rect.width, h: rect.height });
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerWidth, containerHeight]);

  const width = containerWidth ?? measured.w;
  const height = containerHeight ?? measured.h;

  const transform = useMemo(
    () =>
      computeVideoViewportTransform({
        containerWidth: width,
        containerHeight: height,
        videoWidth,
        videoHeight,
        mirror,
        fit,
      }),
    [width, height, videoWidth, videoHeight, mirror, fit],
  );

  const projectedPoints = useMemo(() => {
    const refined = refinedPose?.landmarks;
    const sourcePoints = refined && refined.length > 0 ? refined : landmarks;
    if (!sourcePoints || sourcePoints.length === 0) return new Map<number, ProjectedPoint>();
    const map = new Map<number, ProjectedPoint>();
    for (const idx of SKELETON_JOINTS) {
      if (refined && refined.length > 0 && !refined[idx]?.renderable) continue;
      const pt = sourcePoints[idx];
      if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
        map.set(idx, projectLandmarkToDisplay(pt, transform));
      }
    }
    return map;
  }, [landmarks, refinedPose, transform]);

  const isPredictedJoint = (idx: number): boolean => {
    const lm = refinedPose?.landmarks[idx];
    return !!lm && (lm.source === 'MODEL_ESTIMATED' || lm.source === 'TEMPORAL_PREDICTED');
  };

  const projectedTargetBandY = useMemo(() => {
    if (targetY === undefined || targetY === null || !Number.isFinite(targetY) || targetY <= 0) {
      return null;
    }
    return projectLandmarkToDisplay({ x: 0.5, y: targetY }, transform).y;
  }, [targetY, transform]);

  const projectedVirtualTarget = useMemo(() => {
    if (!activeTarget) return null;
    const center = projectLandmarkToDisplay(activeTarget.framePosition, transform);
    const radius = projectRadiusToDisplay(activeTarget.radiusNormalizedY, transform);
    return {
      center,
      radius,
      circumference: 2 * Math.PI * radius,
      dashOffset: 2 * Math.PI * radius * (1 - activeTarget.progress),
      limbLabel:
        activeTarget.limb === 'LEFT_HAND'
          ? 'TAY TRÁI'
          : activeTarget.limb === 'RIGHT_HAND'
            ? 'TAY PHẢI'
            : activeTarget.limb === 'LEFT_FOOT'
              ? 'CHÂN TRÁI'
              : 'CHÂN PHẢI',
      urgent: activeTarget.progress < 0.3,
    };
  }, [activeTarget, transform]);

  const bandColor = reached ? '#34d399' : '#fbbf24';
  const activeJointPt = activeJoint !== undefined ? projectedPoints.get(activeJoint) : undefined;

  return (
    <div
      ref={hostRef}
      className={`pointer-events-none absolute inset-0 h-full w-full overflow-hidden ${className}`}
      style={{ minWidth: 0, maxWidth: '100%' }}
      aria-hidden="true"
    >
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${transform.containerWidth} ${transform.containerHeight}`}
        preserveAspectRatio="none"
        className="block h-full w-full"
      >
        {/* Knee/foot height target band */}
        {projectedTargetBandY !== null && !hasIssue && (
          <g data-testid="knee-target-band" data-reached={reached ? 'true' : 'false'}>
            <rect
              x={12}
              y={projectedTargetBandY - 10}
              width={Math.max(0, transform.containerWidth - 24)}
              height={20}
              rx={8}
              fill={bandColor}
              fillOpacity={reached ? 0.28 : 0.16}
            />
            <line
              x1={12}
              x2={Math.max(12, transform.containerWidth - 12)}
              y1={projectedTargetBandY}
              y2={projectedTargetBandY}
              stroke={bandColor}
              strokeWidth={3}
              strokeDasharray="10 6"
            />
          </g>
        )}

        {/* Skeleton overlay */}
        {showSkeleton && projectedPoints.size > 0 && (
          <g opacity={hasIssue ? 0.5 : 0.9} strokeLinecap="round">
            {SKELETON_BONES.map(([a, b]) => {
              const pa = projectedPoints.get(a);
              const pb = projectedPoints.get(b);
              if (!pa || !pb) return null;
              const predicted = isPredictedJoint(a) || isPredictedJoint(b);
              return (
                <line
                  key={`${a}-${b}`}
                  x1={pa.x}
                  y1={pa.y}
                  x2={pb.x}
                  y2={pb.y}
                  stroke={predicted ? '#fbbf24' : a % 2 === 1 ? '#38bdf8' : '#e2e8f0'}
                  strokeWidth={3}
                  strokeDasharray={predicted ? '6 4' : undefined}
                  strokeOpacity={predicted ? 0.72 : 1}
                />
              );
            })}
            {Array.from(projectedPoints.entries()).map(([idx, pt]) => {
              const predicted = isPredictedJoint(idx);
              return (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r={predicted ? 4 : 4.5}
                  fill={predicted ? '#fbbf24' : '#ffffff'}
                  fillOpacity={predicted ? 0.8 : 1}
                  stroke={predicted ? '#78350f' : '#0f172a'}
                  strokeWidth={1.5}
                />
              );
            })}
          </g>
        )}

        {/* Active joint highlight + upward cue */}
        {activeJointPt && !hasIssue && (
          <g>
            <circle
              cx={activeJointPt.x}
              cy={activeJointPt.y}
              r={reached ? 18 : 13}
              fill={bandColor}
              fillOpacity={0.22}
              stroke={bandColor}
              strokeWidth={3}
            />
            {phase === 'raising' &&
              !reached &&
              projectedTargetBandY !== null &&
              activeJointPt.y > projectedTargetBandY + 28 && (
                <path
                  transform={`translate(${activeJointPt.x} ${activeJointPt.y - 20})`}
                  d="M0 0V-18 M-8 -10L0 -18L8 -10"
                  fill="none"
                  stroke={bandColor}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
          </g>
        )}

        {/* Virtual target ring with TTL countdown ring */}
        {projectedVirtualTarget && (
          <g
            data-testid="virtual-target-ring"
            transform={`translate(${projectedVirtualTarget.center.x} ${projectedVirtualTarget.center.y})`}
          >
            {/* Outer pulse / glow */}
            <circle
              r={projectedVirtualTarget.radius + 5}
              fill={projectedVirtualTarget.urgent ? '#f43f5e' : '#06b6d4'}
              fillOpacity={reducedMotion ? 0.14 : 0.2}
            />
            {/* Background track */}
            <circle
              r={projectedVirtualTarget.radius}
              fill="#0f172a"
              fillOpacity={0.35}
              stroke="#334155"
              strokeWidth={4}
            />
            {/* TTL countdown ring */}
            <circle
              r={projectedVirtualTarget.radius}
              fill="none"
              stroke={projectedVirtualTarget.urgent ? '#fb7185' : '#22d3ee'}
              strokeWidth={5}
              strokeLinecap="round"
              strokeDasharray={projectedVirtualTarget.circumference}
              strokeDashoffset={projectedVirtualTarget.dashOffset}
              transform="rotate(-90)"
            />
            {/* Center bullseye */}
            <circle
              r={Math.max(6, projectedVirtualTarget.radius * 0.28)}
              fill={projectedVirtualTarget.urgent ? '#fda4af' : '#67e8f9'}
              fillOpacity={0.85}
            />
            {/* Readable un-mirrored limb label */}
            <text
              y={projectedVirtualTarget.radius + 16}
              textAnchor="middle"
              fill="#f8fafc"
              fontSize={12}
              fontWeight={700}
              style={{ paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: 3 }}
            >
              {projectedVirtualTarget.limbLabel}
            </text>
          </g>
        )}

        {/* Subtle hit indicator */}
        {lastTargetOutcome === 'HIT' && !reducedMotion && (
          <rect
            x={2}
            y={2}
            width={Math.max(0, transform.containerWidth - 4)}
            height={Math.max(0, transform.containerHeight - 4)}
            rx={12}
            fill="none"
            stroke="#34d399"
            strokeWidth={4}
            strokeOpacity={0.55}
          />
        )}
      </svg>
    </div>
  );
}
