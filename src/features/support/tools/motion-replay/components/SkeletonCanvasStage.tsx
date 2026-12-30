import { useCallback, useEffect, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import {
  Box,
  Grid3x3,
  Hand,
  Maximize2,
  Minimize2,
  RotateCcw,
  Scan,
  Tag,
  User,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatTimestampMs } from '../core/playback-clock';
import {
  DEFAULT_CAMERA_2D,
  DEFAULT_CAMERA_3D,
  hitTestLandmark,
  renderMotionFrame,
  type Camera2D,
  type Camera3D,
  type ProjectedLandmark,
} from '../core/skeleton-renderer';
import type {
  LayerVisibility,
  MotionSequence,
  SelectedLandmark,
  ViewMode,
} from '../types';
import styles from '../styles/motionReplay.module.scss';

interface SkeletonCanvasStageProps {
  sequence: MotionSequence;
  frameIdx: number;
  mediaTimeMs: number;
  actualFps: number;
  layers: LayerVisibility;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  selectedLandmark: SelectedLandmark | null;
  hoveredLandmark: SelectedLandmark | null;
  onSelectLandmark: (lm: SelectedLandmark | null) => void;
  onHoverLandmark: (lm: SelectedLandmark | null) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  sequenceOptions?: readonly { id: string; label: string; frameCount: number }[];
  activeSequenceId?: string;
  onSelectSequence?: (id: string) => void;
}

const CAMERA_3D_PRESETS: readonly { id: string; label: string; yaw: number; pitch: number }[] = [
  { id: 'front', label: 'Trước', yaw: 0, pitch: 0.05 },
  { id: 'iso', label: 'Chéo', yaw: 0.45, pitch: 0.16 },
  { id: 'side', label: 'Nghiêng', yaw: Math.PI / 2, pitch: 0.05 },
];

export function SkeletonCanvasStage({
  sequence,
  frameIdx,
  mediaTimeMs,
  actualFps,
  layers,
  onToggleLayer,
  viewMode,
  onChangeViewMode,
  selectedLandmark,
  hoveredLandmark,
  onSelectLandmark,
  onHoverLandmark,
  isFullscreen,
  onToggleFullscreen,
  sequenceOptions,
  activeSequenceId,
  onSelectSequence,
}: SkeletonCanvasStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const projectedRef = useRef<ProjectedLandmark[]>([]);
  const dragRef = useRef<{
    pointerId: number;
    mode: 'pan' | 'orbit';
    startX: number;
    startY: number;
    moved: boolean;
    orig2D: Camera2D;
    orig3D: Camera3D;
  } | null>(null);

  const [camera2D, setCamera2D] = useState<Camera2D>(DEFAULT_CAMERA_2D);
  const [camera3D, setCamera3D] = useState<Camera3D>(DEFAULT_CAMERA_3D);
  const [showGrid, setShowGrid] = useState(true);
  const [showIndices, setShowIndices] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ width: 640, height: 420 });

  // Track container size cleanly via ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isFullscreen]);

  // Draw current frame with MediaPipe DrawingUtils
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const { width, height } = canvasSize;
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    projectedRef.current = renderMotionFrame(ctx, width, height, {
      sequence,
      frameIdx,
      layers,
      viewMode,
      camera2D,
      camera3D,
      selectedLandmark,
      hoveredLandmark,
      showGrid,
      showIndices,
    });
  }, [
    sequence,
    frameIdx,
    layers,
    viewMode,
    camera2D,
    camera3D,
    selectedLandmark,
    hoveredLandmark,
    showGrid,
    showIndices,
    canvasSize,
  ]);

  const handleZoom = useCallback(
    (factor: number) => {
      if (viewMode === '3d') {
        setCamera3D((c) => ({ ...c, zoom: Math.max(0.35, Math.min(5, c.zoom * factor)) }));
      } else {
        setCamera2D((c) => ({ ...c, zoom: Math.max(0.4, Math.min(6, c.zoom * factor)) }));
      }
    },
    [viewMode],
  );

  const handleResetView = useCallback(() => {
    if (viewMode === '3d') {
      setCamera3D(DEFAULT_CAMERA_3D);
    } else {
      setCamera2D(DEFAULT_CAMERA_2D);
    }
  }, [viewMode]);

  const handleWheel = (e: WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    handleZoom(factor);
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const mode = viewMode === '3d' && !e.shiftKey && e.button === 0 ? 'orbit' : 'pan';
    dragRef.current = {
      pointerId: e.pointerId,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      orig2D: camera2D,
      orig3D: camera3D,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    const drag = dragRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 3) drag.moved = true;

      if (drag.mode === 'orbit') {
        setCamera3D({
          ...drag.orig3D,
          yaw: drag.orig3D.yaw - dx * 0.009,
          pitch: Math.max(-1.2, Math.min(1.2, drag.orig3D.pitch + dy * 0.007)),
        });
      } else if (viewMode === '3d') {
        setCamera3D({
          ...drag.orig3D,
          panX: drag.orig3D.panX + dx,
          panY: drag.orig3D.panY + dy,
        });
      } else {
        setCamera2D({
          ...drag.orig2D,
          panX: drag.orig2D.panX + dx,
          panY: drag.orig2D.panY + dy,
        });
      }
      return;
    }

    const hit = hitTestLandmark(px, py, projectedRef.current, 14);
    onHoverLandmark(hit);
  };

  const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    dragRef.current = null;

    if (!drag.moved) {
      const rect = e.currentTarget.getBoundingClientRect();
      const hit = hitTestLandmark(e.clientX - rect.left, e.clientY - rect.top, projectedRef.current, 16);
      onSelectLandmark(hit);
    }
  };

  const currentFrame = sequence.frames[frameIdx];
  const relativeTimeMs = Math.max(0, mediaTimeMs - sequence.startTimestampMs);
  const canUse3D = sequence.hasPoseWorld || sequence.hasHandWorld;
  const canUse2D = sequence.hasPoseImage || sequence.hasHandImage;

  return (
    <div className={styles.stageCard}>
      {/* Top compact HUD */}
      <div className={styles.stageTopHud}>
        <div className={styles.hudReadouts}>
          <span className={styles.hudChip} data-testid="hud-timestamp">
            {formatTimestampMs(relativeTimeMs)}
          </span>
          <span className={styles.hudChip} data-testid="hud-frame">
            Frame {frameIdx + 1} / {sequence.frameCount}
          </span>
          <span className={styles.hudChip} data-testid="hud-fps">
            {actualFps || sequence.fps} FPS
          </span>
          {currentFrame && !currentFrame.poseDetected ? (
            <span className={`${styles.hudChip} ${styles.hudChipWarn}`}>Không có Pose</span>
          ) : null}
        </div>

        <div className={styles.hudRight}>
          {sequenceOptions && sequenceOptions.length > 1 && onSelectSequence ? (
            <select
              className={styles.sequenceSelect}
              value={activeSequenceId}
              onChange={(e) => onSelectSequence(e.target.value)}
              aria-label="Chọn chuỗi chuyển động"
              data-testid="sequence-select"
            >
              {sequenceOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} ({opt.frameCount}f)
                </option>
              ))}
            </select>
          ) : null}

          <div className={styles.segmentedToggle} role="group" aria-label="Chế độ góc nhìn">
            <button
              type="button"
              className={`${styles.segBtn} ${viewMode === '2d' ? styles.segBtnActive : ''}`}
              onClick={() => onChangeViewMode('2d')}
              disabled={!canUse2D}
              title="Góc nhìn 2D (tọa độ ảnh)"
              data-testid="view-2d-btn"
            >
              <Scan size={13} />
              <span>2D</span>
            </button>
            <button
              type="button"
              className={`${styles.segBtn} ${viewMode === '3d' ? styles.segBtnActive : ''}`}
              onClick={() => onChangeViewMode('3d')}
              disabled={!canUse3D}
              title="Góc nhìn 3D (tọa độ world, mét)"
              data-testid="view-3d-btn"
            >
              <Box size={13} />
              <span>3D</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main interactive canvas arena */}
      <div ref={containerRef} className={styles.canvasContainer}>
        <canvas
          ref={canvasRef}
          className={styles.skeletonCanvas}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => onHoverLandmark(null)}
          data-testid="skeleton-canvas"
          aria-label="Sân khấu tái hiện khung xương 2D/3D"
        />

        {viewMode === '3d' ? (
          <div className={styles.presetOverlay} role="group" aria-label="Góc quay 3D nhanh">
            {CAMERA_3D_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={styles.presetBtn}
                onClick={() =>
                  setCamera3D((prev) => ({ ...prev, yaw: preset.yaw, pitch: preset.pitch }))
                }
              >
                {preset.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className={styles.canvasHint}>
          {viewMode === '3d'
            ? 'Kéo xoay 3D · Shift+kéo di chuyển · Cuộn để zoom · Click khớp để xem tọa độ'
            : 'Kéo di chuyển · Cuộn để zoom · Click khớp để xem tọa độ'}
        </div>
      </div>

      {/* Bottom layer & camera toolbar */}
      <div className={styles.stageToolbar}>
        <div className={styles.layerToggles} role="group" aria-label="Lớp khung xương">
          <button
            type="button"
            className={`${styles.layerChip} ${layers.pose ? styles.layerChipPose : ''}`}
            onClick={() => onToggleLayer('pose')}
            aria-pressed={layers.pose}
            data-testid="toggle-pose-btn"
          >
            <User size={13} />
            <span>Pose</span>
          </button>
          <button
            type="button"
            className={`${styles.layerChip} ${layers.leftHand ? styles.layerChipLeftHand : ''}`}
            onClick={() => onToggleLayer('leftHand')}
            aria-pressed={layers.leftHand}
            data-testid="toggle-left-hand-btn"
          >
            <Hand size={13} />
            <span>Tay trái ({sequence.leftHandFrameCount})</span>
          </button>
          <button
            type="button"
            className={`${styles.layerChip} ${layers.rightHand ? styles.layerChipRightHand : ''}`}
            onClick={() => onToggleLayer('rightHand')}
            aria-pressed={layers.rightHand}
            data-testid="toggle-right-hand-btn"
          >
            <Hand size={13} />
            <span>Tay phải ({sequence.rightHandFrameCount})</span>
          </button>
        </div>

        <div className={styles.cameraActions}>
          <button
            type="button"
            className={`${styles.toolIconBtn} ${showGrid ? styles.toolIconBtnActive : ''}`}
            onClick={() => setShowGrid((v) => !v)}
            title="Ẩn/hiện lưới tham chiếu"
            aria-label="Ẩn/hiện lưới tham chiếu"
          >
            <Grid3x3 size={15} />
          </button>
          <button
            type="button"
            className={`${styles.toolIconBtn} ${showIndices ? styles.toolIconBtnActive : ''}`}
            onClick={() => setShowIndices((v) => !v)}
            title="Ẩn/hiện số chỉ mục khớp"
            aria-label="Ẩn/hiện số chỉ mục khớp"
          >
            <Tag size={15} />
          </button>
          <button
            type="button"
            className={styles.toolIconBtn}
            onClick={() => handleZoom(1.2)}
            title="Phóng to"
            aria-label="Phóng to"
            data-testid="zoom-in-btn"
          >
            <ZoomIn size={15} />
          </button>
          <button
            type="button"
            className={styles.toolIconBtn}
            onClick={() => handleZoom(1 / 1.2)}
            title="Thu nhỏ"
            aria-label="Thu nhỏ"
            data-testid="zoom-out-btn"
          >
            <ZoomOut size={15} />
          </button>
          <button
            type="button"
            className={styles.toolIconBtn}
            onClick={handleResetView}
            title="Đặt lại góc nhìn"
            aria-label="Đặt lại góc nhìn"
            data-testid="reset-view-btn"
          >
            <RotateCcw size={15} />
          </button>
          <button
            type="button"
            className={`${styles.toolIconBtn} ${isFullscreen ? styles.toolIconBtnActive : ''}`}
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
            aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
            data-testid="fullscreen-btn"
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </div>
    </div>
  );
}
