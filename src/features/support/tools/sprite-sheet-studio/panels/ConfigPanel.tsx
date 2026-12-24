import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clipboard,
  Play,
  RotateCcw,
  Sparkles,
  Upload,
  Wand2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { GRID_PRESETS } from '../constants/studio.constants';
import { validateManualRegions } from '../core/slicing/grid-slicer';
import { extractRegionRgba } from '../core/normalization/frame-pipeline';
import { useImageImport } from '../hooks/useImageImport';
import {
  renderRgbaToThumbnailUrl,
  useSpriteStudioStore,
} from '../state/useSpriteStudioStore';
import type { GeneratedFrame, GridPresetKey, SliceMode } from '../types/studio.types';
import { studioWorkerClient } from '../workers/studio-worker-client';
import styles from '../styles/studio.module.scss';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ConfigPanel() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [showAdvancedGrid, setShowAdvancedGrid] = useState(false);

  const { importFile } = useImageImport();

  const sourceImage = useSpriteStudioStore((s) => s.sourceImage);
  const isImporting = useSpriteStudioStore((s) => s.isImporting);
  const importError = useSpriteStudioStore((s) => s.importError);
  const sliceMode = useSpriteStudioStore((s) => s.sliceMode);
  const gridConfig = useSpriteStudioStore((s) => s.gridConfig);
  const fixedSizeConfig = useSpriteStudioStore((s) => s.fixedSizeConfig);
  const fixedSizeWarnings = useSpriteStudioStore((s) => s.fixedSizeWarnings);
  const autoDetectConfig = useSpriteStudioStore((s) => s.autoDetectConfig);
  const detectedRegions = useSpriteStudioStore((s) => s.detectedRegions);
  const autoDetectWarning = useSpriteStudioStore((s) => s.autoDetectWarning);
  const manualRegions = useSpriteStudioStore((s) => s.manualRegions);
  const selectedRegionId = useSpriteStudioStore((s) => s.selectedRegionId);
  const boundaryAlphaThreshold = useSpriteStudioStore((s) => s.boundaryAlphaThreshold);
  const cutCollisions = useSpriteStudioStore((s) => s.cutCollisions);
  const smartSuggestions = useSpriteStudioStore((s) => s.smartSuggestions);
  const smartCutStatusMessage = useSpriteStudioStore((s) => s.smartCutStatusMessage);
  const processingJob = useSpriteStudioStore((s) => s.processingJob);
  const isStale = useSpriteStudioStore((s) => s.isStale);

  const setSliceMode = useSpriteStudioStore((s) => s.setSliceMode);
  const updateGridConfig = useSpriteStudioStore((s) => s.updateGridConfig);
  const updateFixedSizeConfig = useSpriteStudioStore((s) => s.updateFixedSizeConfig);
  const updateAutoDetectConfig = useSpriteStudioStore((s) => s.updateAutoDetectConfig);
  const setDetectedRegions = useSpriteStudioStore((s) => s.setDetectedRegions);
  const updateManualRegion = useSpriteStudioStore((s) => s.updateManualRegion);
  const deleteManualRegion = useSpriteStudioStore((s) => s.deleteManualRegion);
  const duplicateManualRegion = useSpriteStudioStore((s) => s.duplicateManualRegion);
  const setBoundaryAlphaThreshold = useSpriteStudioStore((s) => s.setBoundaryAlphaThreshold);
  const runSuggestCutLines = useSpriteStudioStore((s) => s.runSuggestCutLines);
  const applySuggestedCutLines = useSpriteStudioStore((s) => s.applySuggestedCutLines);
  const autoFixAllCutLines = useSpriteStudioStore((s) => s.autoFixAllCutLines);
  const resetCutLines = useSpriteStudioStore((s) => s.resetCutLines);
  const getActiveCutRegions = useSpriteStudioStore((s) => s.getActiveCutRegions);
  const setProcessingJob = useSpriteStudioStore((s) => s.setProcessingJob);
  const setGeneratedFrames = useSpriteStudioStore((s) => s.setGeneratedFrames);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void importFile(file);
  };

  const handleRunAutoDetect = async () => {
    if (!sourceImage) return;
    const jobId = `detect_${Date.now().toString(36)}`;
    setProcessingJob({
      id: jobId,
      label: 'Detecting sprites...',
      progress: 25,
      cancellable: true,
      cancelled: false,
    });
    try {
      const res = await studioWorkerClient.autoDetect(
        jobId,
        sourceImage.rgba,
        sourceImage.width,
        sourceImage.height,
        autoDetectConfig,
      );
      if (res) {
        setDetectedRegions(res.regions, res.warning);
        toast.success(`Detected ${res.regions.length} sprite region(s).`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Auto-detect failed.');
    } finally {
      setProcessingJob(null);
    }
  };

  const handleGenerateFrames = async () => {
    if (!sourceImage) return;
    const regions = getActiveCutRegions();
    if (regions.length === 0) {
      toast.error('No valid cut regions to generate.');
      return;
    }

    if (sliceMode === 'MANUAL') {
      const validation = validateManualRegions(regions, sourceImage.width, sourceImage.height);
      if (!validation.valid) {
        toast.error(validation.warnings[0] ?? 'Invalid manual regions.');
        return;
      }
    }

    const jobId = `gen_${Date.now().toString(36)}`;
    setProcessingJob({
      id: jobId,
      label: `Generating ${regions.length} frames...`,
      progress: 0,
      cancellable: true,
      cancelled: false,
    });

    try {
      const sliced = await studioWorkerClient.sliceRegions(
        jobId,
        sourceImage.rgba,
        sourceImage.width,
        sourceImage.height,
        regions,
        boundaryAlphaThreshold,
        (progress) => {
          const current = useSpriteStudioStore.getState().processingJob;
          if (current?.id === jobId) {
            setProcessingJob({ ...current, progress });
          }
        },
      );

      if (!sliced) return; // cancelled

      const generated: GeneratedFrame[] = sliced.map((item, idx) => {
        const extracted = extractRegionRgba(
          sourceImage.rgba,
          sourceImage.width,
          sourceImage.height,
          item.sourceRect,
        );
        const thumbUrl = renderRgbaToThumbnailUrl(
          extracted.rgba,
          extracted.width,
          extracted.height,
        );
        const id = `frame_${String(item.sourceIndex).padStart(3, '0')}`;
        const displayName = `frame_${String(idx + 1).padStart(2, '0')}`;
        return {
          id,
          sourceIndex: item.sourceIndex,
          row: item.row,
          column: item.column,
          displayName,
          exportFilename: `${displayName}.png`,
          groupId: 'ungrouped',
          sourceRect: item.sourceRect,
          visibleBounds: item.visibleBounds,
          transform: {
            offsetX: 0,
            offsetY: 0,
            scale: 1,
            anchorX: null,
            anchorY: null,
          },
          thumbnailUrl: thumbUrl,
          originalThumbnailUrl: thumbUrl,
          hasForeground: item.hasForeground,
          alphaNoisePixels: item.alphaNoisePixels,
        };
      });

      setGeneratedFrames(generated);
      toast.success(`Generated ${generated.length} frames.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Frame generation failed.');
    } finally {
      setProcessingJob(null);
    }
  };

  const handleCancelJob = () => {
    studioWorkerClient.cancelActiveJob();
    setProcessingJob(null);
    toast.info('Processing cancelled.');
  };

  const errorCollisions = cutCollisions.filter((c) => c.severity === 'ERROR').length;
  const warningCollisions = cutCollisions.filter((c) => c.severity === 'WARNING').length;
  const selectedManual = manualRegions.find((r) => r.id === selectedRegionId);

  return (
    <>
      {/* 1. Image Import */}
      <section className={styles.sectionCard}>
        <h3 className={styles.sectionTitle}>
          <span>1. Ảnh nguồn</span>
          {sourceImage ? <Badge tone="success">{sourceImage.formatLabel}</Badge> : null}
        </h3>

        <div
          className={`${styles.dropzone} ${dragActive ? styles.dragActive : ''}`}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          data-testid="image-dropzone"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importFile(file);
              e.target.value = '';
            }}
            data-testid="image-file-input"
          />
          {sourceImage ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 11.5, fontWeight: 600 }}>
              <Upload size={13} style={{ color: 'var(--brand-primary)', flexShrink: 0 }} />
              <span>{isImporting ? 'Đang giải mã...' : 'Đổi ảnh (Kéo thả / Chọn / Ctrl+V)'}</span>
            </div>
          ) : (
            <>
              <Upload size={16} style={{ margin: '0 auto 4px', color: 'var(--brand-primary)' }} />
              <div style={{ fontSize: 12, fontWeight: 600 }}>
                {isImporting ? 'Đang giải mã ảnh...' : 'Kéo thả PNG / WebP / JPG hoặc nhấn chọn'}
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                <Clipboard size={10} style={{ display: 'inline', verticalAlign: '-1px' }} /> Ctrl/Cmd + V
                để dán • Chỉ lưu RAM
              </div>
            </>
          )}
        </div>

        {importError ? <div className={styles.errorBanner}>{importError}</div> : null}

        {sourceImage ? (
          <div className={styles.metaGrid} data-testid="source-image-meta">
            <div>
              <span className={styles.metaLabel}>Tên file</span>
              <span className={styles.metaValue} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sourceImage.fileName}</span>
            </div>
            <div>
              <span className={styles.metaLabel}>Kích thước</span>
              <span className={styles.metaValue}>
                {sourceImage.width} × {sourceImage.height}
              </span>
            </div>
            <div>
              <span className={styles.metaLabel}>Dung lượng</span>
              <span className={styles.metaValue}>{formatBytes(sourceImage.fileSizeBytes)}</span>
            </div>
            <div>
              <span className={styles.metaLabel}>Kênh Alpha</span>
              <span className={styles.metaValue}>
                {sourceImage.hasAlphaChannel ? 'Có (RGBA)' : 'Không (Đục)'}
              </span>
            </div>
          </div>
        ) : null}
      </section>

      {/* 2. Slice Mode */}
      <section className={styles.sectionCard}>
        <h3 className={styles.sectionTitle}>2. Chế độ cắt</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4 }}>
          {(
            [
              ['GRID', 'Theo lưới'],
              ['FIXED_SIZE', 'Kích thước cố định'],
              ['AUTO_DETECT', 'Tự động nhận diện'],
              ['MANUAL', 'Cắt thủ công'],
            ] as Array<[SliceMode, string]>
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className={`${styles.chipBtn} ${sliceMode === mode ? styles.active : ''}`}
              onClick={() => setSliceMode(mode)}
              data-testid={`slice-mode-${mode}`}
            >
              {label}
            </button>
          ))}
        </div>

        {sliceMode === 'GRID' ? (
          <>
            <div className={styles.presetGrid}>
              {(Object.keys(GRID_PRESETS) as Array<Exclude<GridPresetKey, 'CUSTOM'>>).map(
                (key) => (
                  <button
                    key={key}
                    type="button"
                    className={`${styles.chipBtn} ${gridConfig.preset === key ? styles.active : ''}`}
                    onClick={() =>
                      updateGridConfig({
                        preset: key,
                        columns: GRID_PRESETS[key].columns,
                        rows: GRID_PRESETS[key].rows,
                      })
                    }
                    data-testid={`grid-preset-${key}`}
                  >
                    {GRID_PRESETS[key].label}
                  </button>
                ),
              )}
              <button
                type="button"
                className={`${styles.chipBtn} ${gridConfig.preset === 'CUSTOM' ? styles.active : ''}`}
                onClick={() => updateGridConfig({ preset: 'CUSTOM' })}
              >
                Tùy chỉnh
              </button>
            </div>

            <div className={styles.fieldRow}>
              <label className={styles.field}>
                Số cột (N)
                <input
                  type="number"
                  min={1}
                  max={64}
                  className={styles.inputSm}
                  value={gridConfig.columns}
                  onChange={(e) =>
                    updateGridConfig({
                      preset: 'CUSTOM',
                      columns: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  data-testid="grid-columns-input"
                />
              </label>
              <label className={styles.field}>
                Số hàng (M)
                <input
                  type="number"
                  min={1}
                  max={64}
                  className={styles.inputSm}
                  value={gridConfig.rows}
                  onChange={(e) =>
                    updateGridConfig({
                      preset: 'CUSTOM',
                      rows: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  data-testid="grid-rows-input"
                />
              </label>
            </div>

            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              Tổng số frame: <strong>{gridConfig.columns * gridConfig.rows}</strong>
            </div>

            <button
              type="button"
              className={styles.chipBtn}
              onClick={() => setShowAdvancedGrid((v) => !v)}
            >
              {showAdvancedGrid ? 'Ẩn Dịch chuyển / Lề / Khoảng cách' : 'Dịch chuyển / Lề / Khoảng cách'}
            </button>

            {showAdvancedGrid ? (
              <div className={styles.fieldRow}>
                <label className={styles.field}>
                  Offset X
                  <input
                    type="number"
                    className={styles.inputSm}
                    value={gridConfig.offsetX}
                    onChange={(e) => updateGridConfig({ offsetX: Number(e.target.value) || 0 })}
                  />
                </label>
                <label className={styles.field}>
                  Offset Y
                  <input
                    type="number"
                    className={styles.inputSm}
                    value={gridConfig.offsetY}
                    onChange={(e) => updateGridConfig({ offsetY: Number(e.target.value) || 0 })}
                  />
                </label>
                <label className={styles.field}>
                  Margin
                  <input
                    type="number"
                    min={0}
                    className={styles.inputSm}
                    value={gridConfig.margin}
                    onChange={(e) =>
                      updateGridConfig({ margin: Math.max(0, Number(e.target.value) || 0) })
                    }
                  />
                </label>
                <label className={styles.field}>
                  Safe Pad
                  <input
                    type="number"
                    min={0}
                    className={styles.inputSm}
                    value={gridConfig.transparentPadding}
                    onChange={(e) =>
                      updateGridConfig({
                        transparentPadding: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                  />
                </label>
                <label className={styles.field}>
                  Spacing X
                  <input
                    type="number"
                    min={0}
                    className={styles.inputSm}
                    value={gridConfig.spacingX}
                    onChange={(e) =>
                      updateGridConfig({ spacingX: Math.max(0, Number(e.target.value) || 0) })
                    }
                  />
                </label>
                <label className={styles.field}>
                  Spacing Y
                  <input
                    type="number"
                    min={0}
                    className={styles.inputSm}
                    value={gridConfig.spacingY}
                    onChange={(e) =>
                      updateGridConfig({ spacingY: Math.max(0, Number(e.target.value) || 0) })
                    }
                  />
                </label>
              </div>
            ) : null}
          </>
        ) : null}

        {sliceMode === 'FIXED_SIZE' ? (
          <>
            <div className={styles.fieldRow}>
              <label className={styles.field}>
                Cell Width
                <input
                  type="number"
                  min={1}
                  className={styles.inputSm}
                  value={fixedSizeConfig.cellWidth}
                  onChange={(e) =>
                    updateFixedSizeConfig({ cellWidth: Math.max(1, Number(e.target.value) || 1) })
                  }
                />
              </label>
              <label className={styles.field}>
                Cell Height
                <input
                  type="number"
                  min={1}
                  className={styles.inputSm}
                  value={fixedSizeConfig.cellHeight}
                  onChange={(e) =>
                    updateFixedSizeConfig({ cellHeight: Math.max(1, Number(e.target.value) || 1) })
                  }
                />
              </label>
              <label className={styles.field}>
                Spacing X
                <input
                  type="number"
                  min={0}
                  className={styles.inputSm}
                  value={fixedSizeConfig.spacingX}
                  onChange={(e) =>
                    updateFixedSizeConfig({ spacingX: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </label>
              <label className={styles.field}>
                Spacing Y
                <input
                  type="number"
                  min={0}
                  className={styles.inputSm}
                  value={fixedSizeConfig.spacingY}
                  onChange={(e) =>
                    updateFixedSizeConfig({ spacingY: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </label>
            </div>
            {fixedSizeWarnings.map((w, i) => (
              <div key={i} className={styles.warningBanner}>
                {w}
              </div>
            ))}
          </>
        ) : null}

        {sliceMode === 'AUTO_DETECT' ? (
          <>
            <div className={styles.fieldRow}>
              <label className={styles.field}>
                Alpha Threshold
                <input
                  type="number"
                  min={1}
                  max={254}
                  className={styles.inputSm}
                  value={autoDetectConfig.alphaThreshold}
                  onChange={(e) =>
                    updateAutoDetectConfig({
                      alphaThreshold: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                />
              </label>
              <label className={styles.field}>
                Min Area (px)
                <input
                  type="number"
                  min={1}
                  className={styles.inputSm}
                  value={autoDetectConfig.minComponentArea}
                  onChange={(e) =>
                    updateAutoDetectConfig({
                      minComponentArea: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                />
              </label>
              <label className={styles.field}>
                Merge Dist (px)
                <input
                  type="number"
                  min={0}
                  className={styles.inputSm}
                  value={autoDetectConfig.mergeDistancePx}
                  onChange={(e) =>
                    updateAutoDetectConfig({
                      mergeDistancePx: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                />
              </label>
              <label className={styles.field}>
                Padding (px)
                <input
                  type="number"
                  min={0}
                  className={styles.inputSm}
                  value={autoDetectConfig.padding}
                  onChange={(e) =>
                    updateAutoDetectConfig({ padding: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </label>
            </div>
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              disabled={!sourceImage}
              onClick={handleRunAutoDetect}
              leftIcon={<Sparkles size={14} />}
              data-testid="run-auto-detect-btn"
            >
              Detect Sprites ({detectedRegions.length})
            </Button>
            {autoDetectWarning ? (
              <div className={styles.warningBanner}>{autoDetectWarning}</div>
            ) : null}
          </>
        ) : null}

        {sliceMode === 'MANUAL' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              Drag on the preview canvas to draw a slice region. Click a region to move/resize.
            </div>
            <div style={{ fontSize: 11.5, fontFamily: 'var(--font-mono)' }}>
              Regions: {manualRegions.length}
            </div>
            {selectedManual ? (
              <div className={styles.fieldRow}>
                <label className={styles.field}>
                  X
                  <input
                    type="number"
                    className={styles.inputSm}
                    value={selectedManual.x}
                    onChange={(e) =>
                      updateManualRegion(selectedManual.id, { x: Number(e.target.value) || 0 })
                    }
                  />
                </label>
                <label className={styles.field}>
                  Y
                  <input
                    type="number"
                    className={styles.inputSm}
                    value={selectedManual.y}
                    onChange={(e) =>
                      updateManualRegion(selectedManual.id, { y: Number(e.target.value) || 0 })
                    }
                  />
                </label>
                <label className={styles.field}>
                  W
                  <input
                    type="number"
                    min={1}
                    className={styles.inputSm}
                    value={selectedManual.width}
                    onChange={(e) =>
                      updateManualRegion(selectedManual.id, {
                        width: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                  />
                </label>
                <label className={styles.field}>
                  H
                  <input
                    type="number"
                    min={1}
                    className={styles.inputSm}
                    value={selectedManual.height}
                    onChange={(e) =>
                      updateManualRegion(selectedManual.id, {
                        height: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                  />
                </label>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => duplicateManualRegion(selectedManual.id)}
                >
                  Duplicate
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => deleteManualRegion(selectedManual.id)}
                >
                  Delete
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* 3. Smart Cut Lines */}
      {sliceMode === 'GRID' && sourceImage ? (
        <section className={styles.sectionCard}>
          <h3 className={styles.sectionTitle}>
            <span>3. Đường cắt thông minh</span>
            {errorCollisions > 0 ? (
              <Badge tone="brand">
                <XCircle size={11} /> {errorCollisions} Lỗi
              </Badge>
            ) : warningCollisions > 0 ? (
              <Badge tone="neutral">
                <AlertTriangle size={11} /> {warningCollisions} Cảnh báo
              </Badge>
            ) : (
              <Badge tone="success">
                <CheckCircle2 size={11} /> An toàn
              </Badge>
            )}
          </h3>

          <label className={styles.field}>
            Ngưỡng Alpha va chạm ({boundaryAlphaThreshold})
            <input
              type="range"
              min={1}
              max={128}
              value={boundaryAlphaThreshold}
              onChange={(e) => setBoundaryAlphaThreshold(Number(e.target.value))}
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
            <Button
              variant="secondary"
              size="sm"
              onClick={runSuggestCutLines}
              leftIcon={<Wand2 size={13} />}
              data-testid="suggest-cuts-btn"
            >
              Suggest Cuts
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={smartSuggestions.length === 0}
              onClick={applySuggestedCutLines}
              data-testid="apply-cuts-btn"
            >
              Áp dụng gợi ý
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={autoFixAllCutLines}
              data-testid="autofix-cuts-btn"
            >
              Tự sửa tất cả
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={resetCutLines}
              leftIcon={<RotateCcw size={13} />}
              data-testid="reset-cuts-btn"
            >
              Đặt lại đường cắt
            </Button>
          </div>

          {smartCutStatusMessage ? (
            <div
              className={
                smartCutStatusMessage.includes('unavoidable') ||
                smartCutStatusMessage.includes('Manual Slice')
                  ? styles.errorBanner
                  : styles.warningBanner
              }
              data-testid="smart-cut-status"
            >
              {smartCutStatusMessage}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* 4. Generate Frames */}
      <section className={`${styles.sectionCard} ${styles.generateSection}`}>
        <h3 className={styles.sectionTitle}>
          <span>4. Tạo Frame</span>
          {isStale ? <Badge tone="brand">Cũ</Badge> : null}
        </h3>

        {processingJob ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 12, fontWeight: 600 }}>
              {processingJob.label} ({processingJob.progress}%)
            </div>
            <div
              style={{
                height: 6,
                borderRadius: 99,
                backgroundColor: 'var(--bg-surface-elevated)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${processingJob.progress}%`,
                  height: '100%',
                  backgroundColor: 'var(--brand-primary)',
                }}
              />
            </div>
            {processingJob.cancellable ? (
              <Button
                variant="danger"
                size="sm"
                onClick={handleCancelJob}
                data-testid="cancel-generate-btn"
              >
                Hủy
              </Button>
            ) : null}
          </div>
        ) : (
          <Button
            variant="primary"
            size="md"
            fullWidth
            disabled={!sourceImage}
            onClick={handleGenerateFrames}
            leftIcon={<Play size={15} />}
            data-testid="generate-frames-btn"
          >
            {isStale ? 'Tạo lại Frame' : 'Tạo Frame'}
          </Button>
        )}
      </section>
    </>
  );
}
