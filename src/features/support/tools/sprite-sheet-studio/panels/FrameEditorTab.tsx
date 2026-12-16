import { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Pipette, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { OUTPUT_SIZE_PRESETS } from '../constants/studio.constants';
import { renderProcessedFrame } from '../core/normalization/frame-pipeline';
import { useSpriteStudioStore } from '../state/useSpriteStudioStore';
import type { AlignmentMode, OutputSizePreset } from '../types/studio.types';
import styles from '../styles/studio.module.scss';

export function FrameEditorTab() {
  const editorCanvasRef = useRef<HTMLCanvasElement>(null);
  const [compareMode, setCompareMode] = useState<'PROCESSED' | 'ORIGINAL' | 'SIDE_BY_SIDE' | 'OVERLAY'>('PROCESSED');
  const [onionSkin, setOnionSkin] = useState(true);
  const [overlayOpacity, setOverlayOpacity] = useState(0.4);
  const [eyedropperActive, setEyedropperActive] = useState(false);

  const sourceImage = useSpriteStudioStore((s) => s.sourceImage);
  const frames = useSpriteStudioStore((s) => s.frames);
  const activeFrameId = useSpriteStudioStore((s) => s.activeFrameId);
  const selectedFrameIds = useSpriteStudioStore((s) => s.selectedFrameIds);
  const referenceFrameId = useSpriteStudioStore((s) => s.referenceFrameId);
  const alphaConfig = useSpriteStudioStore((s) => s.alphaConfig);
  const bgRemovalConfig = useSpriteStudioStore((s) => s.bgRemovalConfig);
  const alignmentConfig = useSpriteStudioStore((s) => s.alignmentConfig);
  const outputConfig = useSpriteStudioStore((s) => s.outputConfig);

  const setReferenceFrameId = useSpriteStudioStore((s) => s.setReferenceFrameId);
  const updateFrameTransform = useSpriteStudioStore((s) => s.updateFrameTransform);
  const applyTransformToSelected = useSpriteStudioStore((s) => s.applyTransformToSelected);
  const resetFrameTransform = useSpriteStudioStore((s) => s.resetFrameTransform);
  const renameFrame = useSpriteStudioStore((s) => s.renameFrame);
  const updateAlphaConfig = useSpriteStudioStore((s) => s.updateAlphaConfig);
  const updateBgRemovalConfig = useSpriteStudioStore((s) => s.updateBgRemovalConfig);
  const updateAlignmentConfig = useSpriteStudioStore((s) => s.updateAlignmentConfig);
  const updateOutputConfig = useSpriteStudioStore((s) => s.updateOutputConfig);
  const refreshThumbnailsAndQuality = useSpriteStudioStore((s) => s.refreshThumbnailsAndQuality);

  const activeFrame = frames.find((f) => f.id === activeFrameId) ?? frames[0] ?? null;
  const referenceFrame = frames.find((f) => f.id === referenceFrameId) ?? null;

  const refAnchor = useMemo(
    () =>
      referenceFrame?.visibleBounds
        ? {
            x: referenceFrame.visibleBounds.x + referenceFrame.visibleBounds.width / 2,
            y: referenceFrame.visibleBounds.y + referenceFrame.visibleBounds.height,
          }
        : null,
    [referenceFrame],
  );

  // Render live Frame Editor preview
  useEffect(() => {
    const canvas = editorCanvasRef.current;
    if (!canvas || !sourceImage || !activeFrame) return;

    const processed = renderProcessedFrame(
      sourceImage.rgba,
      sourceImage.width,
      sourceImage.height,
      activeFrame.sourceRect,
      {
        mode: 'PROCESSED',
        alphaConfig,
        bgRemovalConfig,
        alignmentConfig,
        outputConfig,
        transform: activeFrame.transform,
        referenceAnchor: refAnchor,
      },
    );

    const original = renderProcessedFrame(
      sourceImage.rgba,
      sourceImage.width,
      sourceImage.height,
      activeFrame.sourceRect,
      {
        mode: 'ORIGINAL',
        alphaConfig,
        bgRemovalConfig,
        alignmentConfig,
        outputConfig,
        transform: activeFrame.transform,
      },
    );

    const w = compareMode === 'SIDE_BY_SIDE' ? processed.width * 2 + 8 : processed.width;
    const h = Math.max(processed.height, original.height);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    const putRgba = (rgba: Uint8ClampedArray, rw: number, rh: number, dx: number, dy: number, alpha = 1) => {
      const tmp = document.createElement('canvas');
      tmp.width = rw;
      tmp.height = rh;
      const tctx = tmp.getContext('2d');
      if (!tctx) return;
      tctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), rw, rh), 0, 0);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(tmp, dx, dy);
      ctx.restore();
    };

    if (compareMode === 'ORIGINAL') {
      putRgba(original.rgba, original.width, original.height, 0, 0);
    } else if (compareMode === 'SIDE_BY_SIDE') {
      putRgba(original.rgba, original.width, original.height, 0, 0);
      putRgba(processed.rgba, processed.width, processed.height, original.width + 8, 0);
    } else if (compareMode === 'OVERLAY') {
      putRgba(original.rgba, original.width, original.height, 0, 0, overlayOpacity);
      putRgba(processed.rgba, processed.width, processed.height, 0, 0, 1);
    } else {
      if (onionSkin && referenceFrame && referenceFrame.id !== activeFrame.id) {
        const refRendered = renderProcessedFrame(
          sourceImage.rgba,
          sourceImage.width,
          sourceImage.height,
          referenceFrame.sourceRect,
          {
            mode: 'PROCESSED',
            alphaConfig,
            bgRemovalConfig,
            alignmentConfig,
            outputConfig,
            transform: referenceFrame.transform,
            referenceAnchor: refAnchor,
          },
        );
        putRgba(refRendered.rgba, refRendered.width, refRendered.height, 0, 0, overlayOpacity);
      }
      putRgba(processed.rgba, processed.width, processed.height, 0, 0, 1);
    }

    // Draw anchor crosshair & center axis
    const ax = processed.outputAnchor.x;
    const ay = processed.outputAnchor.y;
    ctx.strokeStyle = '#10A37F';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ax - 8, ay);
    ctx.lineTo(ax + 8, ay);
    ctx.moveTo(ax, ay - 8);
    ctx.lineTo(ax, ay + 8);
    ctx.stroke();
  }, [
    sourceImage,
    activeFrame,
    referenceFrame,
    refAnchor,
    alphaConfig,
    bgRemovalConfig,
    alignmentConfig,
    outputConfig,
    compareMode,
    onionSkin,
    overlayOpacity,
  ]);

  if (!activeFrame || !sourceImage) {
    return (
      <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>
        Select a generated frame to edit transforms, alignment, and cleanup.
      </div>
    );
  }

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!eyedropperActive || !editorCanvasRef.current) return;
    const canvas = editorCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * canvas.width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * canvas.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const px = ctx.getImageData(x, y, 1, 1).data;
    updateBgRemovalConfig({
      enabled: true,
      targetColor: { r: px[0], g: px[1], b: px[2] },
    });
    setEyedropperActive(false);
    toast.success(`Picked background color rgb(${px[0]}, ${px[1]}, ${px[2]})`);
  };

  return (
    <>
      {/* Live Comparison Preview */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>
          <span>{activeFrame.displayName} (#{activeFrame.sourceIndex})</span>
          <Button
            variant={referenceFrameId === activeFrame.id ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => {
              setReferenceFrameId(activeFrame.id);
              toast.success(`Set ${activeFrame.displayName} as Reference Frame.`);
            }}
            leftIcon={<Crosshair size={12} />}
          >
            {referenceFrameId === activeFrame.id ? 'Reference' : 'Set Ref'}
          </Button>
        </div>

        <div
          className={styles.checkerboard}
          style={{
            borderRadius: 'var(--radius-xs)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 8,
            minHeight: 160,
          }}
        >
          <canvas
            ref={editorCanvasRef}
            onClick={handleCanvasClick}
            style={{
              maxWidth: '100%',
              maxHeight: 210,
              objectFit: 'contain',
              imageRendering: 'pixelated',
              cursor: eyedropperActive ? 'crosshair' : 'default',
            }}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <select
            className={styles.selectSm}
            style={{ width: 120 }}
            value={compareMode}
            onChange={(e) => setCompareMode(e.target.value as typeof compareMode)}
          >
            <option value="PROCESSED">Đã xử lý</option>
            <option value="ORIGINAL">Ảnh gốc</option>
            <option value="SIDE_BY_SIDE">Song song</option>
            <option value="OVERLAY">Chồng lớp</option>
          </select>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5 }}>
            <input
              type="checkbox"
              checked={onionSkin}
              onChange={(e) => setOnionSkin(e.target.checked)}
            />
            Onion Skin
          </label>
          <input
            type="range"
            min={0.1}
            max={0.9}
            step={0.05}
            value={overlayOpacity}
            onChange={(e) => setOverlayOpacity(Number(e.target.value))}
            style={{ width: 70 }}
          />
        </div>
      </section>

      {/* Frame Identity & Transform */}
      <section className={styles.sectionCard}>
        <h4 className={styles.sectionTitle}>Biến đổi & Đặt tên (Không phá hủy gốc)</h4>
        <div className={styles.fieldRow}>
          <label className={styles.field}>
            Tên hiển thị
            <input
              type="text"
              className={styles.inputSm}
              value={activeFrame.displayName}
              onChange={(e) =>
                renameFrame(activeFrame.id, e.target.value, `${e.target.value || 'frame'}.png`)
              }
            />
          </label>
          <label className={styles.field}>
            Tỷ lệ đồng nhất
            <input
              type="number"
              step={0.05}
              min={0.1}
              max={4}
              className={styles.inputSm}
              value={activeFrame.transform.scale}
              onChange={(e) =>
                updateFrameTransform(activeFrame.id, {
                  scale: Math.max(0.1, Number(e.target.value) || 1),
                })
              }
            />
          </label>
          <label className={styles.field}>
            Offset X (px)
            <input
              type="number"
              className={styles.inputSm}
              value={activeFrame.transform.offsetX}
              onChange={(e) =>
                updateFrameTransform(activeFrame.id, { offsetX: Number(e.target.value) || 0 })
              }
            />
          </label>
          <label className={styles.field}>
            Offset Y (px)
            <input
              type="number"
              className={styles.inputSm}
              value={activeFrame.transform.offsetY}
              onChange={(e) =>
                updateFrameTransform(activeFrame.id, { offsetY: Number(e.target.value) || 0 })
              }
            />
          </label>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <Button
            variant="secondary"
            size="sm"
            disabled={selectedFrameIds.length < 2}
            onClick={() => {
              applyTransformToSelected(activeFrame.transform);
              toast.success(`Applied transform to ${selectedFrameIds.length} selected frame(s).`);
            }}
          >
            Áp dụng cho đã chọn ({selectedFrameIds.length})
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => resetFrameTransform(activeFrame.id)}
            leftIcon={<RotateCcw size={12} />}
          >
            Đặt lại
          </Button>
        </div>
      </section>

      {/* Anchor Alignment & Output Canvas */}
      <section className={styles.sectionCard}>
        <h4 className={styles.sectionTitle}>Căn chỉnh Anchor & Kích thước xuất</h4>
        <div className={styles.fieldRow}>
          <label className={styles.field}>
            Chế độ căn chỉnh
            <select
              className={styles.selectSm}
              value={alignmentConfig.mode}
              onChange={(e) => updateAlignmentConfig({ mode: e.target.value as AlignmentMode })}
            >
              <option value="ORIGINAL">Vị trí gốc</option>
              <option value="CANVAS_CENTER">Tâm Canvas</option>
              <option value="BBOX_CENTER">Tâm vùng nhân vật</option>
              <option value="BOTTOM_CENTER">Giữa cạnh dưới</option>
              <option value="GROUND_ANCHOR">Điểm neo mặt đất</option>
              <option value="REFERENCE_ANCHOR">Theo Frame tham chiếu</option>
              <option value="CUSTOM">Tùy chỉnh</option>
            </select>
          </label>
          <label className={styles.field}>
            Kích thước xuất
            <select
              className={styles.selectSm}
              value={outputConfig.preset}
              onChange={(e) => {
                const preset = e.target.value as OutputSizePreset;
                if (preset === 'ORIGINAL' || preset === 'CUSTOM') {
                  updateOutputConfig({ preset });
                } else {
                  const dim = Number(preset);
                  updateOutputConfig({ preset, width: dim, height: dim });
                }
              }}
            >
              {OUTPUT_SIZE_PRESETS.map((p) => (
                <option key={p} value={p}>
                  {p === 'ORIGINAL' ? 'Original Cell' : p === 'CUSTOM' ? 'Custom' : `${p}×${p}`}
                </option>
              ))}
            </select>
          </label>
        </div>

        {outputConfig.preset === 'CUSTOM' ? (
          <div className={styles.fieldRow}>
            <label className={styles.field}>
              Width
              <input
                type="number"
                min={1}
                className={styles.inputSm}
                value={outputConfig.width}
                onChange={(e) =>
                  updateOutputConfig({ width: Math.max(1, Number(e.target.value) || 128) })
                }
              />
            </label>
            <label className={styles.field}>
              Height
              <input
                type="number"
                min={1}
                className={styles.inputSm}
                value={outputConfig.height}
                onChange={(e) =>
                  updateOutputConfig({ height: Math.max(1, Number(e.target.value) || 128) })
                }
              />
            </label>
          </div>
        ) : null}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 11.5 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <input
              type="checkbox"
              checked={alignmentConfig.preserveVerticalMotion}
              onChange={(e) =>
                updateAlignmentConfig({ preserveVerticalMotion: e.target.checked })
              }
            />
            Giữ chuyển động dọc (Nhảy/Trên không)
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <input
              type="checkbox"
              checked={outputConfig.fitMode === 'CONTAIN'}
              onChange={(e) =>
                updateOutputConfig({ fitMode: e.target.checked ? 'CONTAIN' : 'KEEP_SIZE' })
              }
            />
            Fit / Contain
          </label>
        </div>
      </section>

      {/* Alpha Cleanup & Edge-Connected BG Removal */}
      <section className={styles.sectionCard}>
        <h4 className={styles.sectionTitle}>Làm sạch Alpha & Xóa nền</h4>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          <input
            type="checkbox"
            checked={alphaConfig.enabled}
            onChange={(e) => updateAlphaConfig({ enabled: e.target.checked })}
          />
          Bật làm sạch Alpha (xóa điểm nhiễu)
        </label>
        {alphaConfig.enabled ? (
          <div className={styles.fieldRow}>
            <label className={styles.field}>
              Min Component Area
              <input
                type="number"
                min={1}
                className={styles.inputSm}
                value={alphaConfig.minComponentArea}
                onChange={(e) =>
                  updateAlphaConfig({ minComponentArea: Math.max(1, Number(e.target.value) || 1) })
                }
              />
            </label>
            <label className={styles.field}>
              Threshold
              <input
                type="number"
                min={1}
                max={254}
                className={styles.inputSm}
                value={alphaConfig.alphaThreshold}
                onChange={(e) =>
                  updateAlphaConfig({ alphaThreshold: Math.max(1, Number(e.target.value) || 1) })
                }
              />
            </label>
          </div>
        ) : null}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <input
              type="checkbox"
              checked={bgRemovalConfig.enabled}
              onChange={(e) => updateBgRemovalConfig({ enabled: e.target.checked })}
            />
            Xóa màu nền (Nối từ viền)
          </label>
          <Button
            variant={eyedropperActive ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setEyedropperActive((v) => !v)}
            leftIcon={<Pipette size={12} />}
          >
            Hút màu
          </Button>
        </div>

        {bgRemovalConfig.enabled ? (
          <div className={styles.fieldRow}>
            <label className={styles.field}>
              Tolerance ({bgRemovalConfig.colorTolerance})
              <input
                type="range"
                min={1}
                max={120}
                value={bgRemovalConfig.colorTolerance}
                onChange={(e) =>
                  updateBgRemovalConfig({ colorTolerance: Number(e.target.value) })
                }
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}>
              <input
                type="checkbox"
                checked={bgRemovalConfig.edgeConnectedOnly}
                onChange={(e) =>
                  updateBgRemovalConfig({ edgeConnectedOnly: e.target.checked })
                }
              />
              Edge-connected only
            </label>
          </div>
        ) : null}

        <Button variant="secondary" size="sm" onClick={refreshThumbnailsAndQuality}>
          Kiểm tra vùng xuất
        </Button>
      </section>
    </>
  );
}
