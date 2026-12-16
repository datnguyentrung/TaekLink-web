import { useEffect, useState } from 'react';
import { Archive, FileJson, Film, Grid, Image as ImageIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  expandPlaybackSequence,
  getEffectiveItemDurationMs,
} from '../core/animation/playback-engine';
import { renderProcessedFrame } from '../core/normalization/frame-pipeline';
import {
  buildAtlasJson,
  computeAtlasLayout,
  packAtlasRgba,
  type RenderedFrameForPack,
} from '../core/packing/atlas-packer';
import { encodeApngBytes, exportAnimatedApng } from '../exporters/apng/apng-exporter';
import { encodeGifBytes, exportAnimatedGif, type AnimatedFrameInput } from '../exporters/gif/gif-exporter';
import { serializeJsonToBlob } from '../exporters/json/json-exporter';
import {
  renderLabeledAtlasPngBlob,
  rgbaToPngBlob,
  triggerBlobDownload,
} from '../exporters/png/png-exporter';
import { rgbaToSvgBlob, rgbaToSvgString } from '../exporters/svg/svg-exporter';
import {
  checkAnimatedWebpSupport,
  exportAnimatedWebp,
} from '../exporters/webp/webp-exporter';
import { buildZipBlob, type ZipFileEntry } from '../exporters/zip/zip-exporter';
import { useSpriteStudioStore } from '../state/useSpriteStudioStore';
import type { AnimationSequence } from '../types/studio.types';
import styles from '../styles/studio.module.scss';

export function ExportTab() {
  const [webpSupported, setWebpSupported] = useState<boolean | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportMotion, setExportMotion] = useState<'NONE' | 'LTR' | 'RTL'>('NONE');

  const sourceImage = useSpriteStudioStore((s) => s.sourceImage);
  const frames = useSpriteStudioStore((s) => s.frames);
  const selectedFrameIds = useSpriteStudioStore((s) => s.selectedFrameIds);
  const sequences = useSpriteStudioStore((s) => s.sequences);
  const activeSequenceId = useSpriteStudioStore((s) => s.activeSequenceId);
  const alphaConfig = useSpriteStudioStore((s) => s.alphaConfig);
  const bgRemovalConfig = useSpriteStudioStore((s) => s.bgRemovalConfig);
  const alignmentConfig = useSpriteStudioStore((s) => s.alignmentConfig);
  const outputConfig = useSpriteStudioStore((s) => s.outputConfig);
  const atlasConfig = useSpriteStudioStore((s) => s.atlasConfig);
  const exportConfig = useSpriteStudioStore((s) => s.exportConfig);
  const qualityFindings = useSpriteStudioStore((s) => s.qualityFindings);

  const updateAtlasConfig = useSpriteStudioStore((s) => s.updateAtlasConfig);
  const updateExportConfig = useSpriteStudioStore((s) => s.updateExportConfig);
  const markExported = useSpriteStudioStore((s) => s.markExported);

  useEffect(() => {
    void checkAnimatedWebpSupport().then(setWebpSupported);
  }, []);

  const activeSequence = sequences.find((s) => s.id === activeSequenceId) ?? sequences[0];

  const renderFrameForExport = (frameId: string) => {
    if (!sourceImage) return null;
    const frame = frames.find((f) => f.id === frameId);
    if (!frame) return null;
    return {
      frame,
      rendered: renderProcessedFrame(
        sourceImage.rgba,
        sourceImage.width,
        sourceImage.height,
        frame.sourceRect,
        {
          mode: exportConfig.useProcessedFrames ? 'PROCESSED' : 'ORIGINAL',
          alphaConfig,
          bgRemovalConfig,
          alignmentConfig,
          outputConfig,
          transform: frame.transform,
        },
      ),
    };
  };

  const buildAnimatedInputs = (seq: AnimationSequence): AnimatedFrameInput[] => {
    const expanded = expandPlaybackSequence(seq.items, seq.playbackMode);
    const out: AnimatedFrameInput[] = [];
    const totalSteps = expanded.length;

    for (let i = 0; i < totalSteps; i++) {
      const item = expanded[i];
      const res = renderFrameForExport(item.frameId);
      if (!res) continue;
      const durationMs = getEffectiveItemDurationMs(item, seq.fps);

      if (exportMotion === 'NONE') {
        out.push({
          rgba: res.rendered.rgba,
          width: res.rendered.width,
          height: res.rendered.height,
          durationMs,
        });
      } else {
        const fw = res.rendered.width;
        const fh = res.rendered.height;
        const canvasW = fw * 2;
        const outRgba = new Uint8ClampedArray(canvasW * fh * 4);
        const progress = totalSteps > 1 ? i / totalSteps : 0;
        const span = canvasW + fw;
        const offsetX =
          exportMotion === 'RTL'
            ? Math.round(canvasW - progress * span)
            : Math.round(progress * span - fw);

        for (let y = 0; y < fh; y++) {
          for (let x = 0; x < fw; x++) {
            const dx = offsetX + x;
            if (dx < 0 || dx >= canvasW) continue;
            const sIdx = (y * fw + x) * 4;
            const dIdx = (y * canvasW + dx) * 4;
            outRgba[dIdx] = res.rendered.rgba[sIdx];
            outRgba[dIdx + 1] = res.rendered.rgba[sIdx + 1];
            outRgba[dIdx + 2] = res.rendered.rgba[sIdx + 2];
            outRgba[dIdx + 3] = res.rendered.rgba[sIdx + 3];
          }
        }

        out.push({
          rgba: outRgba,
          width: canvasW,
          height: fh,
          durationMs,
        });
      }
    }
    return out;
  };

  const handleExportSequence = async (format: 'GIF' | 'WEBP' | 'APNG', seq: AnimationSequence) => {
    if (!sourceImage || seq.items.length === 0) {
      toast.error('Active sequence has no frames.');
      return;
    }
    setIsExporting(true);
    try {
      const inputs = buildAnimatedInputs(seq);
      const safeName = seq.name.toLowerCase().replace(/[^a-z0-9_-]+/g, '_') || 'animation';
      const loopNum = seq.loopMode === 'INFINITE' ? 0 : seq.loopMode === 'ONCE' ? 1 : seq.loopCount;

      if (format === 'GIF') {
        const repeat = seq.loopMode === 'INFINITE' ? 0 : seq.loopMode === 'ONCE' ? -1 : seq.loopCount;
        const res = exportAnimatedGif(inputs, repeat);
        triggerBlobDownload(res.blob, `${safeName}.gif`);
        res.warnings.forEach((w) => toast.warning(w));
        toast.success(`Exported ${safeName}.gif`);
      } else if (format === 'APNG') {
        const blob = exportAnimatedApng(inputs, loopNum);
        triggerBlobDownload(blob, `${safeName}.apng`);
        toast.success(`Exported ${safeName}.apng`);
      } else {
        const blob = await exportAnimatedWebp(inputs, loopNum, exportConfig.webpQuality);
        triggerBlobDownload(blob, `${safeName}.webp`);
        toast.success(`Exported ${safeName}.webp`);
      }
      markExported();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Failed to export ${format}.`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportAtlas = async () => {
    if (!sourceImage || frames.length === 0) return;
    setIsExporting(true);
    try {
      const packedInputs: RenderedFrameForPack[] = [];
      for (const f of frames) {
        const res = renderFrameForExport(f.id);
        if (!res) continue;
        packedInputs.push({
          frame: f,
          rgba: res.rendered.rgba,
          width: res.rendered.width,
          height: res.rendered.height,
          anchor: res.rendered.outputAnchor,
        });
      }

      const layout = computeAtlasLayout(
        packedInputs.map((p) => ({ id: p.frame.id, width: p.width, height: p.height })),
        atlasConfig,
      );
      layout.warnings.forEach((w) => toast.warning(w));

      const atlasRgba = packAtlasRgba(packedInputs, layout);
      const atlasPngBlob = await rgbaToPngBlob(atlasRgba, layout.width, layout.height);
      const atlasJson = buildAtlasJson(packedInputs, layout, sequences, atlasConfig.imageFilename);
      const atlasJsonBlob = serializeJsonToBlob(atlasJson);

      triggerBlobDownload(atlasPngBlob, atlasConfig.imageFilename);
      triggerBlobDownload(
        atlasJsonBlob,
        atlasConfig.imageFilename.replace(/\.png$/i, '.json'),
      );

      if (atlasConfig.includeLabeledPreview) {
        const labeledBlob = await renderLabeledAtlasPngBlob(atlasRgba, layout, frames);
        triggerBlobDownload(
          labeledBlob,
          atlasConfig.imageFilename.replace(/\.png$/i, '_labeled.png'),
        );
      }

      markExported();
      toast.success(`Exported Atlas (${layout.width}×${layout.height}) & JSON.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Atlas export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleBulkZipExport = async () => {
    if (!sourceImage || frames.length === 0) return;
    setIsExporting(true);
    try {
      const entries: ZipFileEntry[] = [];
      const packedInputs: RenderedFrameForPack[] = [];

      for (const f of frames) {
        const res = renderFrameForExport(f.id);
        if (!res) continue;
        packedInputs.push({
          frame: f,
          rgba: res.rendered.rgba,
          width: res.rendered.width,
          height: res.rendered.height,
          anchor: res.rendered.outputAnchor,
        });
        if (exportConfig.includeFramesInZip) {
          const blob = await rgbaToPngBlob(res.rendered.rgba, res.rendered.width, res.rendered.height);
          const bytes = new Uint8Array(await blob.arrayBuffer());
          entries.push({
            path: `frames/${f.groupId}/${f.exportFilename}`,
            data: bytes,
          });
        }
      }

      if (exportConfig.includeAnimationsInZip) {
        for (const seq of sequences) {
          if (seq.items.length === 0) continue;
          const inputs = buildAnimatedInputs(seq);
          const safeName = seq.name.toLowerCase().replace(/[^a-z0-9_-]+/g, '_') || 'anim';
          const loopNum =
            seq.loopMode === 'INFINITE' ? 0 : seq.loopMode === 'ONCE' ? 1 : seq.loopCount;

          if (exportConfig.includeGifInZip) {
            const repeat =
              seq.loopMode === 'INFINITE' ? 0 : seq.loopMode === 'ONCE' ? -1 : seq.loopCount;
            entries.push({
              path: `animations/${safeName}.gif`,
              data: encodeGifBytes(inputs, repeat).bytes,
            });
          }
          if (exportConfig.includeApngInZip) {
            entries.push({
              path: `animations/${safeName}.apng`,
              data: encodeApngBytes(inputs, loopNum),
            });
          }
          if (exportConfig.includeWebpInZip && webpSupported) {
            const webpBlob = await exportAnimatedWebp(inputs, loopNum, exportConfig.webpQuality);
            entries.push({
              path: `animations/${safeName}.webp`,
              data: new Uint8Array(await webpBlob.arrayBuffer()),
            });
          }
        }
      }

      if (exportConfig.includeAtlasInZip) {
        const layout = computeAtlasLayout(
          packedInputs.map((p) => ({ id: p.frame.id, width: p.width, height: p.height })),
          atlasConfig,
        );
        const atlasRgba = packAtlasRgba(packedInputs, layout);
        const atlasPngBlob = await rgbaToPngBlob(atlasRgba, layout.width, layout.height);
        entries.push({
          path: `atlas/${atlasConfig.imageFilename}`,
          data: new Uint8Array(await atlasPngBlob.arrayBuffer()),
        });
        const atlasJson = buildAtlasJson(packedInputs, layout, sequences, atlasConfig.imageFilename);
        const jsonBytes = new TextEncoder().encode(JSON.stringify(atlasJson, null, 2));
        entries.push({
          path: `atlas/${atlasConfig.imageFilename.replace(/\.png$/i, '.json')}`,
          data: jsonBytes,
        });
        if (atlasConfig.includeLabeledPreview) {
          const labeledBlob = await renderLabeledAtlasPngBlob(atlasRgba, layout, frames);
          entries.push({
            path: `atlas/${atlasConfig.imageFilename.replace(/\.png$/i, '_labeled.png')}`,
            data: new Uint8Array(await labeledBlob.arrayBuffer()),
          });
        }
      }

      if (exportConfig.includeManifestInZip) {
        const manifest = {
          generatedAt: new Date().toISOString(),
          sourceFile: sourceImage.fileName,
          frameCount: frames.length,
          sequenceCount: sequences.length,
          mode: exportConfig.useProcessedFrames ? 'PROCESSED' : 'ORIGINAL',
        };
        entries.push({
          path: 'manifest.json',
          data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)),
        });
      }

      if (exportConfig.includeQualityReportInZip) {
        entries.push({
          path: 'quality_report.json',
          data: new TextEncoder().encode(JSON.stringify(qualityFindings, null, 2)),
        });
      }

      const zipBlob = buildZipBlob(entries);
      triggerBlobDownload(zipBlob, 'sprite-assets.zip');
      markExported();
      toast.success(`Exported sprite-assets.zip (${entries.length} files).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ZIP export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  if (frames.length === 0) {
    return (
      <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>
        Generate frames before exporting assets.
      </div>
    );
  }

  return (
    <>
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>
          <span>Chế độ xuất dữ liệu</span>
          <Badge tone={exportConfig.useProcessedFrames ? 'success' : 'neutral'}>
            {exportConfig.useProcessedFrames ? 'Đã xử lý' : 'Ảnh gốc'}
          </Badge>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          <input
            type="checkbox"
            checked={exportConfig.useProcessedFrames}
            onChange={(e) => updateExportConfig({ useProcessedFrames: e.target.checked })}
          />
          Xuất Frame đã xử lý (bỏ chọn để xuất ảnh gốc)
        </label>
      </section>

      {/* Animated Formats */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>
          <span>Định dạng ảnh động ({activeSequence?.name ?? 'Trống'})</span>
          <Film size={13} />
        </div>
        <label className={styles.field}>
          Hướng di chuyển khi xuất
          <select
            className={styles.selectSm}
            value={exportMotion}
            onChange={(e) => setExportMotion(e.target.value as 'NONE' | 'LTR' | 'RTL')}
            data-testid="export-motion-select"
          >
            <option value="NONE">Tại chỗ (Mặc định)</option>
            <option value="RTL">Di chuyển Phải → Trái</option>
            <option value="LTR">Di chuyển Trái → Phải</option>
          </select>
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
          <Button
            variant="secondary"
            size="sm"
            disabled={isExporting || !activeSequence || activeSequence.items.length === 0}
            onClick={() => activeSequence && void handleExportSequence('GIF', activeSequence)}
            data-testid="export-gif-btn"
          >
            GIF
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={
              isExporting ||
              webpSupported === false ||
              !activeSequence ||
              activeSequence.items.length === 0
            }
            onClick={() => activeSequence && void handleExportSequence('WEBP', activeSequence)}
            data-testid="export-webp-btn"
          >
            WebP
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={isExporting || !activeSequence || activeSequence.items.length === 0}
            onClick={() => activeSequence && void handleExportSequence('APNG', activeSequence)}
            data-testid="export-apng-btn"
          >
            APNG
          </Button>
        </div>
        {webpSupported === false ? (
          <div className={styles.warningBanner}>
            Animated WebP encoding is not supported by this browser canvas encoder.
          </div>
        ) : null}
      </section>

      {/* PNG Sprite Atlas + JSON */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>
          <span>PNG Sprite Atlas & JSON</span>
          <Grid size={13} />
        </div>
        <div className={styles.fieldRow}>
          <label className={styles.field}>
            Số cột
            <input
              type="number"
              min={1}
              className={styles.inputSm}
              disabled={atlasConfig.autoLayout}
              value={atlasConfig.columns}
              onChange={(e) =>
                updateAtlasConfig({ columns: Math.max(1, Number(e.target.value) || 1) })
              }
            />
          </label>
          <label className={styles.field}>
            Số hàng
            <input
              type="number"
              min={1}
              className={styles.inputSm}
              disabled={atlasConfig.autoLayout}
              value={atlasConfig.rows}
              onChange={(e) =>
                updateAtlasConfig({ rows: Math.max(1, Number(e.target.value) || 1) })
              }
            />
          </label>
          <label className={styles.field}>
            Khoảng cách
            <input
              type="number"
              min={0}
              className={styles.inputSm}
              value={atlasConfig.spacing}
              onChange={(e) =>
                updateAtlasConfig({ spacing: Math.max(0, Number(e.target.value) || 0) })
              }
            />
          </label>
          <label className={styles.field}>
            Đệm (Padding)
            <input
              type="number"
              min={0}
              className={styles.inputSm}
              value={atlasConfig.padding}
              onChange={(e) =>
                updateAtlasConfig({ padding: Math.max(0, Number(e.target.value) || 0) })
              }
            />
          </label>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 11.5 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <input
              type="checkbox"
              checked={atlasConfig.autoLayout}
              onChange={(e) => updateAtlasConfig({ autoLayout: e.target.checked })}
            />
            Auto Grid
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <input
              type="checkbox"
              checked={atlasConfig.includeLabeledPreview}
              onChange={(e) => updateAtlasConfig({ includeLabeledPreview: e.target.checked })}
            />
            Labeled Debug PNG
          </label>
        </div>

        <Button
          variant="secondary"
          size="sm"
          disabled={isExporting}
          onClick={handleExportAtlas}
          leftIcon={<FileJson size={13} />}
          data-testid="export-atlas-btn"
        >
          Xuất Atlas PNG + JSON
        </Button>
      </section>

      {/* Bulk ZIP & Individual Selected */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>
          <span>Gói ZIP tổng hợp</span>
          <Archive size={13} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4, fontSize: 11.5 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <input
              type="checkbox"
              checked={exportConfig.includeFramesInZip}
              onChange={(e) => updateExportConfig({ includeFramesInZip: e.target.checked })}
            />
            Frames (PNG)
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <input
              type="checkbox"
              checked={exportConfig.includeAtlasInZip}
              onChange={(e) => updateExportConfig({ includeAtlasInZip: e.target.checked })}
            />
            Atlas + JSON
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <input
              type="checkbox"
              checked={exportConfig.includeGifInZip}
              onChange={(e) => updateExportConfig({ includeGifInZip: e.target.checked })}
            />
            GIF Animations
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <input
              type="checkbox"
              checked={exportConfig.includeApngInZip}
              onChange={(e) => updateExportConfig({ includeApngInZip: e.target.checked })}
            />
            APNG Animations
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <input
              type="checkbox"
              checked={exportConfig.includeManifestInZip}
              onChange={(e) => updateExportConfig({ includeManifestInZip: e.target.checked })}
            />
            Manifest JSON
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <input
              type="checkbox"
              checked={exportConfig.includeQualityReportInZip}
              onChange={(e) => updateExportConfig({ includeQualityReportInZip: e.target.checked })}
            />
            Quality Report
          </label>
        </div>

        <Button
          variant="primary"
          size="md"
          disabled={isExporting}
          onClick={handleBulkZipExport}
          leftIcon={<Archive size={14} />}
          data-testid="export-zip-btn"
        >
          {isExporting ? 'Đang đóng gói ZIP...' : 'Xuất tất cả dạng ZIP'}
        </Button>

        {selectedFrameIds.length > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={isExporting}
            onClick={async () => {
              const entries: ZipFileEntry[] = [];
              for (const id of selectedFrameIds) {
                const res = renderFrameForExport(id);
                if (!res) continue;
                const blob = await rgbaToPngBlob(
                  res.rendered.rgba,
                  res.rendered.width,
                  res.rendered.height,
                );
                entries.push({
                  path: res.frame.exportFilename,
                  data: new Uint8Array(await blob.arrayBuffer()),
                });
              }
              triggerBlobDownload(buildZipBlob(entries), 'selected-frames.zip');
              toast.success(`Downloaded ${entries.length} selected frame(s).`);
            }}
            leftIcon={<ImageIcon size={13} />}
          >
            Download Selected ({selectedFrameIds.length}) as ZIP
          </Button>
        ) : null}
      </section>

      {/* Xuất ảnh SVG */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>
          <span>Xuất ảnh SVG</span>
          <ImageIcon size={13} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Button
            variant="secondary"
            size="sm"
            disabled={isExporting || frames.length === 0}
            onClick={() => {
              const targetId = selectedFrameIds[0] ?? frames[0]?.id;
              if (!targetId) return;
              const res = renderFrameForExport(targetId);
              if (!res) return;
              const svgBlob = rgbaToSvgBlob(
                res.rendered.rgba,
                res.rendered.width,
                res.rendered.height,
              );
              const svgName = res.frame.exportFilename.replace(/\.png$/i, '.svg');
              triggerBlobDownload(svgBlob, svgName);
              markExported();
              toast.success(`Đã xuất ${svgName}`);
            }}
            data-testid="export-svg-single-btn"
          >
            Xuất Frame đang chọn (.svg)
          </Button>
          {selectedFrameIds.length > 1 ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={isExporting}
              onClick={() => {
                const entries: ZipFileEntry[] = [];
                for (const id of selectedFrameIds) {
                  const res = renderFrameForExport(id);
                  if (!res) continue;
                  const svgText = rgbaToSvgString(
                    res.rendered.rgba,
                    res.rendered.width,
                    res.rendered.height,
                  );
                  entries.push({
                    path: res.frame.exportFilename.replace(/\.png$/i, '.svg'),
                    data: new TextEncoder().encode(svgText),
                  });
                }
                triggerBlobDownload(buildZipBlob(entries), 'selected-frames-svg.zip');
                markExported();
                toast.success(`Đã xuất ${entries.length} file SVG vào ZIP.`);
              }}
              data-testid="export-svg-zip-btn"
            >
              Xuất {selectedFrameIds.length} Frame đã chọn (.svg ZIP)
            </Button>
          ) : null}
        </div>
      </section>
    </>
  );
}
