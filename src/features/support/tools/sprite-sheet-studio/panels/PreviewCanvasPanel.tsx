import { useEffect, useRef, useState } from 'react';
import {
  Gamepad2,
  Grid2x2,
  Maximize2,
  Minimize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useSpriteStudioStore } from '../state/useSpriteStudioStore';
import type { CutRegion, StudioPreviewBg } from '../types/studio.types';
import { ViewCanvasStage } from './ViewCanvasStage';
import styles from '../styles/studio.module.scss';

export function PreviewCanvasPanel() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [dragState, setDragState] = useState<
    | { type: 'PAN'; startX: number; startY: number; origPanX: number; origPanY: number }
    | { type: 'CUT_LINE'; axis: 'VERTICAL' | 'HORIZONTAL'; index: number }
    | { type: 'DRAW_MANUAL'; startImgX: number; startImgY: number; currImgX: number; currImgY: number }
    | null
  >(null);

  const sourceImage = useSpriteStudioStore((s) => s.sourceImage);
  const sliceMode = useSpriteStudioStore((s) => s.sliceMode);
  const gridConfig = useSpriteStudioStore((s) => s.gridConfig);
  const verticalLines = useSpriteStudioStore((s) => s.verticalLines);
  const horizontalLines = useSpriteStudioStore((s) => s.horizontalLines);
  const suggestedVerticalLines = useSpriteStudioStore((s) => s.suggestedVerticalLines);
  const suggestedHorizontalLines = useSpriteStudioStore((s) => s.suggestedHorizontalLines);
  const cutCollisions = useSpriteStudioStore((s) => s.cutCollisions);
  const selectedRegionId = useSpriteStudioStore((s) => s.selectedRegionId);
  const previewSettings = useSpriteStudioStore((s) => s.previewSettings);
  const canvasMode = useSpriteStudioStore((s) => s.canvasMode);

  const getActiveCutRegions = useSpriteStudioStore((s) => s.getActiveCutRegions);
  const updatePreviewSettings = useSpriteStudioStore((s) => s.updatePreviewSettings);
  const setCanvasMode = useSpriteStudioStore((s) => s.setCanvasMode);
  const setCutLinePosition = useSpriteStudioStore((s) => s.setCutLinePosition);
  const addManualRegion = useSpriteStudioStore((s) => s.addManualRegion);
  const setSelectedRegionId = useSpriteStudioStore((s) => s.setSelectedRegionId);

  const fitToScreen = () => {
    if (!sourceImage || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const pad = 32;
    const zx = (rect.width - pad) / sourceImage.width;
    const zy = (rect.height - pad) / sourceImage.height;
    const zoom = Math.max(0.05, Math.min(4, Math.min(zx, zy)));
    updatePreviewSettings({ zoom, panX: 0, panY: 0 });
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (document.fullscreenElement === containerRef.current) {
      void document.exitFullscreen();
    } else {
      void containerRef.current.requestFullscreen();
    }
  };

  // Screen <-> Image coordinate helpers
  const screenToImage = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas || !sourceImage) return null;
    const rect = canvas.getBoundingClientRect();
    const cx = clientX - rect.left;
    const cy = clientY - rect.top;
    const imgOriginX = rect.width / 2 + previewSettings.panX - (sourceImage.width * previewSettings.zoom) / 2;
    const imgOriginY = rect.height / 2 + previewSettings.panY - (sourceImage.height * previewSettings.zoom) / 2;
    return {
      x: (cx - imgOriginX) / previewSettings.zoom,
      y: (cy - imgOriginY) / previewSettings.zoom,
    };
  };

  // Render preview canvas
  useEffect(() => {
    if (canvasMode !== 'SLICING') return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (cw === 0 || ch === 0) return;

      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      canvas.style.width = `${cw}px`;
      canvas.style.height = `${ch}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      if (!sourceImage) return;

      const z = previewSettings.zoom;
      const ox = cw / 2 + previewSettings.panX - (sourceImage.width * z) / 2;
      const oy = ch / 2 + previewSettings.panY - (sourceImage.height * z) / 2;

      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(z, z);

      // Image or Alpha Mask visualization
      if (previewSettings.showAlphaMask) {
        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = sourceImage.width;
        maskCanvas.height = sourceImage.height;
        const mctx = maskCanvas.getContext('2d');
        if (mctx) {
          const out = new Uint8ClampedArray(sourceImage.rgba.length);
          for (let i = 0; i < sourceImage.rgba.length; i += 4) {
            const a = sourceImage.rgba[i + 3];
            out[i] = a;
            out[i + 1] = a;
            out[i + 2] = a;
            out[i + 3] = 255;
          }
          mctx.putImageData(new ImageData(out, sourceImage.width, sourceImage.height), 0, 0);
          ctx.imageSmoothingEnabled = z < 1;
          ctx.drawImage(maskCanvas, 0, 0);
        }
      } else if (sourceImage.bitmap) {
        ctx.imageSmoothingEnabled = z < 1;
        ctx.drawImage(sourceImage.bitmap, 0, 0);
      }

      // Visible bounds overlay
      if (previewSettings.showBoundingBox && sourceImage.visibleBounds) {
        const vb = sourceImage.visibleBounds;
        ctx.strokeStyle = '#3B82F6';
        ctx.lineWidth = 1.5 / z;
        ctx.strokeRect(vb.x, vb.y, vb.width, vb.height);
      }

      // Regions overlay
      const regions = getActiveCutRegions();
      if (previewSettings.showGrid && gridConfig.gridVisible) {
        for (const reg of regions) {
          const isSelected = reg.id === selectedRegionId;
          if (sliceMode !== 'GRID') {
            ctx.strokeStyle = isSelected ? '#D71113' : gridConfig.gridColor;
            ctx.lineWidth = (isSelected ? 2 : 1) / z;
            ctx.strokeRect(reg.x, reg.y, reg.width, reg.height);
          }

          if (previewSettings.showSafeArea && gridConfig.transparentPadding > 0) {
            const p = gridConfig.transparentPadding;
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
            ctx.lineWidth = 1 / z;
            ctx.setLineDash([4 / z, 4 / z]);
            ctx.strokeRect(reg.x + p, reg.y + p, Math.max(0, reg.width - p * 2), Math.max(0, reg.height - p * 2));
            ctx.setLineDash([]);
          }

          if (previewSettings.showCenterAxis) {
            ctx.strokeStyle = 'rgba(59, 130, 246, 0.55)';
            ctx.lineWidth = 1 / z;
            ctx.beginPath();
            ctx.moveTo(reg.x + reg.width / 2, reg.y);
            ctx.lineTo(reg.x + reg.width / 2, reg.y + reg.height);
            ctx.stroke();
          }

          if (previewSettings.showGroundBaseline) {
            ctx.strokeStyle = 'rgba(22, 163, 74, 0.65)';
            ctx.lineWidth = 1 / z;
            ctx.beginPath();
            ctx.moveTo(reg.x, reg.y + reg.height - Math.max(2, gridConfig.transparentPadding));
            ctx.lineTo(reg.x + reg.width, reg.y + reg.height - Math.max(2, gridConfig.transparentPadding));
            ctx.stroke();
          }

          if (previewSettings.showCellIds || previewSettings.showRowColIndex) {
            const label = previewSettings.showRowColIndex
              ? `${reg.row},${reg.column}`
              : `#${reg.sourceIndex}`;
            ctx.font = `bold ${Math.max(9, Math.round(11 / z))}px monospace`;
            ctx.fillStyle = 'rgba(17, 19, 24, 0.72)';
            ctx.fillRect(reg.x + 2 / z, reg.y + 2 / z, 28 / z, 15 / z);
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(label, reg.x + 5 / z, reg.y + 13 / z);
          }
        }
      }

      // Grid cut lines (color-coded by collision severity)
      if (sliceMode === 'GRID' && previewSettings.showGrid && gridConfig.gridVisible) {
        const colMap = new Map(
          cutCollisions.map((c) => [`${c.axis}_${c.lineIndex}`, c.severity]),
        );

        for (let i = 0; i < verticalLines.length; i++) {
          const x = verticalLines[i];
          const sev = colMap.get(`VERTICAL_${i}`);
          ctx.strokeStyle =
            sev === 'ERROR'
              ? '#EF4444'
              : sev === 'WARNING'
                ? '#F59E0B'
                : gridConfig.gridColor;
          ctx.lineWidth = (sev === 'ERROR' ? 2 : 1) / z;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, sourceImage.height);
          ctx.stroke();
        }

        for (let i = 0; i < horizontalLines.length; i++) {
          const y = horizontalLines[i];
          const sev = colMap.get(`HORIZONTAL_${i}`);
          ctx.strokeStyle =
            sev === 'ERROR'
              ? '#EF4444'
              : sev === 'WARNING'
                ? '#F59E0B'
                : gridConfig.gridColor;
          ctx.lineWidth = (sev === 'ERROR' ? 2 : 1) / z;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(sourceImage.width, y);
          ctx.stroke();
        }

        // Suggested cut lines preview (dashed cyan)
        if (suggestedVerticalLines && suggestedHorizontalLines) {
          ctx.strokeStyle = '#06B6D4';
          ctx.lineWidth = 1.5 / z;
          ctx.setLineDash([6 / z, 4 / z]);
          for (let i = 1; i < suggestedVerticalLines.length - 1; i++) {
            const x = suggestedVerticalLines[i];
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, sourceImage.height);
            ctx.stroke();
          }
          for (let i = 1; i < suggestedHorizontalLines.length - 1; i++) {
            const y = suggestedHorizontalLines[i];
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(sourceImage.width, y);
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }
      }

      // Active manual draw box
      if (dragState?.type === 'DRAW_MANUAL') {
        const rx = Math.min(dragState.startImgX, dragState.currImgX);
        const ry = Math.min(dragState.startImgY, dragState.currImgY);
        const rw = Math.abs(dragState.currImgX - dragState.startImgX);
        const rh = Math.abs(dragState.currImgY - dragState.startImgY);
        ctx.strokeStyle = '#D71113';
        ctx.lineWidth = 1.5 / z;
        ctx.setLineDash([4 / z, 4 / z]);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.setLineDash([]);
      }

      ctx.restore();
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(container);
    return () => observer.disconnect();
  }, [
    sourceImage,
    sliceMode,
    gridConfig,
    verticalLines,
    horizontalLines,
    suggestedVerticalLines,
    suggestedHorizontalLines,
    cutCollisions,
    selectedRegionId,
    previewSettings,
    dragState,
    getActiveCutRegions,
    canvasMode,
  ]);

  // Touch points on the canvas; two of them pinch to zoom.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const pointerDistance = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!sourceImage) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      pinch.current = { distance: pointerDistance(), zoom: previewSettings.zoom };
      setDragState(null);
      return;
    }
    if (pointers.current.size > 2) return;
    const pt = screenToImage(e.clientX, e.clientY);
    if (!pt) return;

    // Middle click or Alt+Drag -> Pan
    if (e.button === 1 || e.altKey) {
      setDragState({
        type: 'PAN',
        startX: e.clientX,
        startY: e.clientY,
        origPanX: previewSettings.panX,
        origPanY: previewSettings.panY,
      });
      return;
    }

    if (sliceMode === 'GRID') {
      // A fingertip is far less precise than a cursor.
      const hitThreshold = (e.pointerType === 'touch' ? 16 : 6) / previewSettings.zoom;
      for (let i = 1; i < verticalLines.length - 1; i++) {
        if (Math.abs(pt.x - verticalLines[i]) <= hitThreshold) {
          setDragState({ type: 'CUT_LINE', axis: 'VERTICAL', index: i });
          return;
        }
      }
      for (let i = 1; i < horizontalLines.length - 1; i++) {
        if (Math.abs(pt.y - horizontalLines[i]) <= hitThreshold) {
          setDragState({ type: 'CUT_LINE', axis: 'HORIZONTAL', index: i });
          return;
        }
      }
    }

    if (sliceMode === 'MANUAL' && e.button === 0) {
      const regions = getActiveCutRegions();
      const hit = regions.find(
        (r) => pt.x >= r.x && pt.x <= r.x + r.width && pt.y >= r.y && pt.y <= r.y + r.height,
      );
      if (hit) {
        setSelectedRegionId(hit.id);
      } else {
        setDragState({
          type: 'DRAW_MANUAL',
          startImgX: pt.x,
          startImgY: pt.y,
          currImgX: pt.x,
          currImgY: pt.y,
        });
        return;
      }
    }

    // Default left drag -> Pan
    setDragState({
      type: 'PAN',
      startX: e.clientX,
      startY: e.clientY,
      origPanX: previewSettings.panX,
      origPanY: previewSettings.panY,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointers.current.has(e.pointerId)) {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pinch.current && pointers.current.size === 2) {
      const scale = pointerDistance() / pinch.current.distance;
      updatePreviewSettings({ zoom: Math.max(0.05, Math.min(10, pinch.current.zoom * scale)) });
      return;
    }
    if (!dragState) return;
    if (dragState.type === 'PAN') {
      updatePreviewSettings({
        panX: dragState.origPanX + (e.clientX - dragState.startX),
        panY: dragState.origPanY + (e.clientY - dragState.startY),
      });
      return;
    }
    const pt = screenToImage(e.clientX, e.clientY);
    if (!pt) return;
    if (dragState.type === 'CUT_LINE') {
      setCutLinePosition(
        dragState.axis,
        dragState.index,
        dragState.axis === 'VERTICAL' ? pt.x : pt.y,
      );
      return;
    }
    if (dragState.type === 'DRAW_MANUAL') {
      setDragState({ ...dragState, currImgX: pt.x, currImgY: pt.y });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (dragState?.type === 'DRAW_MANUAL' && sourceImage) {
      const x = Math.max(0, Math.round(Math.min(dragState.startImgX, dragState.currImgX)));
      const y = Math.max(0, Math.round(Math.min(dragState.startImgY, dragState.currImgY)));
      const w = Math.round(Math.abs(dragState.currImgX - dragState.startImgX));
      const h = Math.round(Math.abs(dragState.currImgY - dragState.startImgY));
      if (w >= 4 && h >= 4) {
        const reg: CutRegion = {
          id: `manual_${Date.now().toString(36)}`,
          sourceIndex: 0,
          row: 0,
          column: 0,
          x,
          y,
          width: Math.min(w, sourceImage.width - x),
          height: Math.min(h, sourceImage.height - y),
        };
        addManualRegion(reg);
      }
    }
    setDragState(null);
  };

  const bgStyle: React.CSSProperties =
    previewSettings.background === 'WHITE'
      ? { backgroundColor: '#FFFFFF' }
      : previewSettings.background === 'BLACK'
        ? { backgroundColor: '#0B0C0E' }
        : previewSettings.background === 'CUSTOM'
          ? { backgroundColor: previewSettings.customBgColor }
          : {};

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div className={styles.previewToolbar}>
        <div className={styles.toolbarCluster}>
          <div className={styles.modeToggleGroup} role="tablist" aria-label="Chế độ Canvas">
            <button
              type="button"
              role="tab"
              aria-selected={canvasMode === 'SLICING'}
              className={`${styles.modeToggleBtn} ${canvasMode === 'SLICING' ? styles.active : ''}`}
              onClick={() => setCanvasMode('SLICING')}
              data-testid="canvas-mode-slicing-btn"
            >
              <Grid2x2 size={12} />
              Cắt ảnh
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={canvasMode === 'VIEW'}
              className={`${styles.modeToggleBtn} ${canvasMode === 'VIEW' ? styles.active : ''}`}
              onClick={() => setCanvasMode('VIEW')}
              data-testid="canvas-mode-view-btn"
            >
              <Gamepad2 size={12} />
              Chế độ View
            </button>
          </div>

          {canvasMode === 'SLICING' ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => updatePreviewSettings({ zoom: Math.max(0.1, previewSettings.zoom - 0.2) })}
                aria-label="Zoom out"
              >
                <ZoomOut size={14} />
              </Button>
              <span style={{ fontSize: 11.5, fontFamily: 'var(--font-mono)', minWidth: 42, textAlign: 'center' }}>
                {Math.round(previewSettings.zoom * 100)}%
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => updatePreviewSettings({ zoom: Math.min(8, previewSettings.zoom + 0.2) })}
                aria-label="Zoom in"
              >
                <ZoomIn size={14} />
              </Button>
              <Button variant="ghost" size="sm" onClick={fitToScreen}>
                Vừa khung
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => updatePreviewSettings({ zoom: 1, panX: 0, panY: 0 })}
                aria-label="Reset zoom"
              >
                <RotateCcw size={13} />
              </Button>
            </div>
          ) : null}
        </div>

        <div className={styles.toolbarCluster}>
          {canvasMode === 'SLICING' ? (
            <>
              <select
                className={styles.selectSm}
                style={{ width: 94 }}
                value={previewSettings.background}
                onChange={(e) =>
                  updatePreviewSettings({ background: e.target.value as StudioPreviewBg })
                }
                aria-label="Preview background"
              >
                <option value="CHECKERBOARD">Caro</option>
                <option value="WHITE">Trắng</option>
                <option value="BLACK">Đen</option>
                <option value="CUSTOM">Tùy chọn</option>
              </select>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11 }}>
                <input
                  type="checkbox"
                  checked={previewSettings.showGrid}
                  onChange={(e) => updatePreviewSettings({ showGrid: e.target.checked })}
                />
                Lưới
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5 }}>
                <input
                  type="checkbox"
                  checked={previewSettings.showCellIds}
                  onChange={(e) => updatePreviewSettings({ showCellIds: e.target.checked })}
                />
                IDs
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5 }}>
                <input
                  type="checkbox"
                  checked={previewSettings.showBoundingBox}
                  onChange={(e) => updatePreviewSettings({ showBoundingBox: e.target.checked })}
                />
                BBox
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5 }}>
                <input
                  type="checkbox"
                  checked={previewSettings.showAlphaMask}
                  onChange={(e) => updatePreviewSettings({ showAlphaMask: e.target.checked })}
                />
                Alpha
              </label>
            </>
          ) : null}

          <Button
            variant="ghost"
            size="sm"
            onClick={toggleFullscreen}
            aria-label="Toggle preview fullscreen"
            title={isFullscreen ? 'Thoát toàn màn hình (Esc)' : 'Mở toàn màn hình'}
            leftIcon={isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            data-testid="preview-fullscreen-btn"
          >
            {isFullscreen ? 'Thu nhỏ' : 'Toàn màn hình'}
          </Button>
        </div>
      </div>

      <div
        ref={containerRef}
        className={`${styles.canvasViewport} ${
          canvasMode === 'SLICING' && previewSettings.background === 'CHECKERBOARD'
            ? styles.checkerboard
            : ''
        }`}
        style={canvasMode === 'SLICING' ? bgStyle : undefined}
        onWheel={(e) => {
          if (canvasMode !== 'SLICING' || !sourceImage) return;
          const factor = e.deltaY < 0 ? 1.1 : 0.9;
          updatePreviewSettings({
            zoom: Math.max(0.05, Math.min(10, previewSettings.zoom * factor)),
          });
        }}
      >
        {canvasMode === 'VIEW' ? (
          <ViewCanvasStage
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
          />
        ) : !sourceImage ? (
          <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-secondary)' }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
              Nhập ảnh spritesheet để bắt đầu
            </div>
            <div className={styles.emptyHintDesktop}>
              Kéo thả file PNG, WebP hoặc JPG vào bảng bên trái hoặc nhấn Ctrl/Cmd + V.
            </div>
            <div className={styles.emptyHintMobile}>Mở tab Cấu hình để chọn ảnh PNG, WebP hoặc JPG.</div>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            style={{ width: '100%', height: '100%', display: 'block', cursor: 'crosshair', touchAction: 'none' }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
        )}
      </div>
    </div>
  );
}
