import { useMemo, useState } from 'react';
import { Download, Film, FolderPlus, Layers, Plus, Search, Tag } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { renderProcessedFrame } from '../core/normalization/frame-pipeline';
import { previewBatchRename, validateFilenames } from '../core/naming/frame-naming';
import { rgbaToPngBlob, triggerBlobDownload } from '../exporters/png/png-exporter';
import { useSpriteStudioStore } from '../state/useSpriteStudioStore';
import styles from '../styles/studio.module.scss';

export function FramesGalleryTab() {
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [qualityFilter, setQualityFilter] = useState<'ALL' | 'ISSUES' | 'EMPTY'>('ALL');
  const [thumbSize, setThumbSize] = useState(88);
  const [showBatchRename, setShowBatchRename] = useState(false);
  const [renamePrefix, setRenamePrefix] = useState('sprite');
  const [renameSuffix, setRenameSuffix] = useState('');
  const [renameStart, setRenameStart] = useState(1);
  const [renameByGroup, setRenameByGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');

  const sourceImage = useSpriteStudioStore((s) => s.sourceImage);
  const frames = useSpriteStudioStore((s) => s.frames);
  const selectedFrameIds = useSpriteStudioStore((s) => s.selectedFrameIds);
  const animationGroups = useSpriteStudioStore((s) => s.animationGroups);
  const sequences = useSpriteStudioStore((s) => s.sequences);
  const activeSequenceId = useSpriteStudioStore((s) => s.activeSequenceId);
  const qualityFindings = useSpriteStudioStore((s) => s.qualityFindings);
  const alphaConfig = useSpriteStudioStore((s) => s.alphaConfig);
  const bgRemovalConfig = useSpriteStudioStore((s) => s.bgRemovalConfig);
  const alignmentConfig = useSpriteStudioStore((s) => s.alignmentConfig);
  const outputConfig = useSpriteStudioStore((s) => s.outputConfig);

  const selectFrame = useSpriteStudioStore((s) => s.selectFrame);
  const selectAllFrames = useSpriteStudioStore((s) => s.selectAllFrames);
  const clearFrameSelection = useSpriteStudioStore((s) => s.clearFrameSelection);
  const setActiveRightTab = useSpriteStudioStore((s) => s.setActiveRightTab);
  const assignFramesToGroup = useSpriteStudioStore((s) => s.assignFramesToGroup);
  const createAnimationGroup = useSpriteStudioStore((s) => s.createAnimationGroup);
  const applyBatchRename = useSpriteStudioStore((s) => s.applyBatchRename);
  const applyMasterAtlas9x9Preset = useSpriteStudioStore((s) => s.applyMasterAtlas9x9Preset);
  const addFramesToSequence = useSpriteStudioStore((s) => s.addFramesToSequence);
  const insertFrameToSequenceAt = useSpriteStudioStore((s) => s.insertFrameToSequenceAt);

  const frameIssuesMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of qualityFindings) {
      if (q.frameId) map.set(q.frameId, (map.get(q.frameId) ?? 0) + 1);
    }
    return map;
  }, [qualityFindings]);

  const activeSequence = sequences.find((s) => s.id === activeSequenceId);
  const sequenceFrameOrderMap = useMemo(() => {
    const map = new Map<string, number[]>();
    if (!activeSequence) return map;
    activeSequence.items.forEach((it, idx) => {
      const list = map.get(it.frameId) ?? [];
      list.push(idx + 1);
      map.set(it.frameId, list);
    });
    return map;
  }, [activeSequence]);

  const filteredFrames = useMemo(() => {
    const q = search.trim().toLowerCase();
    return frames.filter((f) => {
      if (groupFilter !== 'ALL' && f.groupId !== groupFilter) return false;
      if (qualityFilter === 'EMPTY' && f.hasForeground) return false;
      if (qualityFilter === 'ISSUES' && !frameIssuesMap.has(f.id)) return false;
      if (q) {
        return (
          f.displayName.toLowerCase().includes(q) ||
          f.id.toLowerCase().includes(q) ||
          String(f.sourceIndex).includes(q)
        );
      }
      return true;
    });
  }, [frames, groupFilter, qualityFilter, search, frameIssuesMap]);

  const renamePreview = useMemo(() => {
    if (!showBatchRename) return [];
    return previewBatchRename(frames, new Set(selectedFrameIds), {
      prefix: renamePrefix,
      suffix: renameSuffix,
      startIndex: renameStart,
      padDigits: 2,
      groupByAnimation: renameByGroup,
      groups: animationGroups,
    });
  }, [
    showBatchRename,
    frames,
    selectedFrameIds,
    renamePrefix,
    renameSuffix,
    renameStart,
    renameByGroup,
    animationGroups,
  ]);

  const filenameValidation = useMemo(() => validateFilenames(frames), [frames]);

  const handleDownloadSingle = async (frameId: string) => {
    if (!sourceImage) return;
    const frame = frames.find((f) => f.id === frameId);
    if (!frame) return;
    const rendered = renderProcessedFrame(
      sourceImage.rgba,
      sourceImage.width,
      sourceImage.height,
      frame.sourceRect,
      {
        mode: 'PROCESSED',
        alphaConfig,
        bgRemovalConfig,
        alignmentConfig,
        outputConfig,
        transform: frame.transform,
      },
    );
    const blob = await rgbaToPngBlob(rendered.rgba, rendered.width, rendered.height);
    triggerBlobDownload(blob, frame.exportFilename);
  };

  if (frames.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-secondary)' }}>
        No generated frames yet. Configure slice settings on the left and click Generate Frames.
      </div>
    );
  }

  return (
    <>
      {/* Filters & Selection Bar */}
      <div className={styles.sectionCard}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={13}
              style={{
                position: 'absolute',
                left: 8,
                top: 9,
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="text"
              className={styles.inputSm}
              style={{ paddingLeft: 26 }}
              placeholder="Tìm tên hoặc #số thứ tự..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className={styles.selectSm}
            style={{ width: 110 }}
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
          >
            <option value="ALL">Tất cả nhóm</option>
            {animationGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <select
            className={styles.selectSm}
            style={{ width: 95 }}
            value={qualityFilter}
            onChange={(e) => setQualityFilter(e.target.value as 'ALL' | 'ISSUES' | 'EMPTY')}
          >
            <option value="ALL">Mọi chất lượng</option>
            <option value="ISSUES">Có lỗi</option>
            <option value="EMPTY">Ô trống</option>
          </select>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <Button variant="secondary" size="sm" onClick={selectAllFrames}>
            Chọn tất cả ({frames.length})
          </Button>
          <Button variant="ghost" size="sm" onClick={clearFrameSelection}>
            Bỏ chọn ({selectedFrameIds.length})
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={selectedFrameIds.length === 0}
            onClick={() => {
              addFramesToSequence(activeSequenceId, selectedFrameIds);
              toast.success(`Đã thêm ${selectedFrameIds.length} frame vào ${activeSequence?.name ?? 'sequence'}.`);
            }}
            leftIcon={<Film size={13} />}
            data-testid="add-selected-to-seq-btn"
          >
            Thêm vào Seq
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowBatchRename((v) => !v)}
            leftIcon={<Tag size={13} />}
          >
            Đổi tên
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              const res = applyMasterAtlas9x9Preset();
              if (res.warning) toast.warning(res.warning);
              else toast.success('Đã áp dụng mẫu Master Atlas 9×9 (81 frame).');
            }}
            leftIcon={<Layers size={13} />}
          >
            Mẫu 9×9
          </Button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5 }}>
          <span style={{ color: 'var(--text-secondary)' }}>Cỡ ảnh:</span>
          <input
            type="range"
            min={64}
            max={140}
            value={thumbSize}
            onChange={(e) => setThumbSize(Number(e.target.value))}
          />
          <select
            className={styles.selectSm}
            style={{ width: 130 }}
            value=""
            disabled={selectedFrameIds.length === 0}
            onChange={(e) => {
              if (e.target.value) {
                assignFramesToGroup(selectedFrameIds, e.target.value);
                toast.success('Assigned selected frames to group.');
              }
            }}
          >
            <option value="">Gán nhóm...</option>
            {animationGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <input
            type="text"
            className={styles.inputSm}
            placeholder="Tên nhóm mới..."
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
          />
          <Button
            variant="ghost"
            size="sm"
            disabled={!newGroupName.trim()}
            onClick={() => {
              createAnimationGroup(newGroupName.trim());
              setNewGroupName('');
            }}
            leftIcon={<FolderPlus size={13} />}
          >
            Thêm nhóm
          </Button>
        </div>
      </div>

      {!filenameValidation.valid ? (
        <div className={styles.errorBanner}>
          Duplicate or invalid export filenames detected: {filenameValidation.duplicates.join(', ')}
        </div>
      ) : null}

      {showBatchRename ? (
        <div className={styles.sectionCard}>
          <div className={styles.sectionTitle}>Batch Rename Preview</div>
          <div className={styles.fieldRow}>
            <label className={styles.field}>
              Prefix
              <input
                type="text"
                className={styles.inputSm}
                value={renamePrefix}
                onChange={(e) => setRenamePrefix(e.target.value)}
              />
            </label>
            <label className={styles.field}>
              Suffix
              <input
                type="text"
                className={styles.inputSm}
                value={renameSuffix}
                onChange={(e) => setRenameSuffix(e.target.value)}
              />
            </label>
            <label className={styles.field}>
              Start #
              <input
                type="number"
                className={styles.inputSm}
                value={renameStart}
                onChange={(e) => setRenameStart(Number(e.target.value) || 0)}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, marginTop: 14 }}>
              <input
                type="checkbox"
                checked={renameByGroup}
                onChange={(e) => setRenameByGroup(e.target.checked)}
              />
              Use Group Name
            </label>
          </div>
          <div style={{ maxHeight: 90, overflowY: 'auto', fontSize: 11, fontFamily: 'var(--font-mono)' }}>
            {renamePreview.slice(0, 8).map((p) => (
              <div key={p.frameId}>
                {p.oldName} → {p.newExportFilename}
              </div>
            ))}
            {renamePreview.length > 8 ? <div>...and {renamePreview.length - 8} more</div> : null}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                applyBatchRename(renamePreview);
                setShowBatchRename(false);
                toast.success(`Renamed ${renamePreview.length} frame(s).`);
              }}
            >
              Apply Rename
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setShowBatchRename(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {/* Frame Grid */}
      <div
        className={styles.frameGrid}
        style={{
          gridTemplateColumns: `repeat(auto-fill, minmax(${thumbSize}px, 1fr))`,
        }}
        data-testid="generated-frames-grid"
      >
        {filteredFrames.map((frame) => {
          const isSelected = selectedFrameIds.includes(frame.id);
          const issueCount = frameIssuesMap.get(frame.id) ?? 0;
          const seqOrders = sequenceFrameOrderMap.get(frame.id);

          return (
            <div
              key={frame.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-sprite-frame-id', frame.id);
                e.dataTransfer.setData('text/plain', frame.id);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              className={`${styles.frameCard} ${isSelected ? styles.selected : ''}`}
              onClick={(e) =>
                selectFrame(
                  frame.id,
                  e.shiftKey ? 'RANGE' : e.ctrlKey || e.metaKey ? 'TOGGLE' : 'SINGLE',
                )
              }
              onDoubleClick={() => {
                selectFrame(frame.id, 'SINGLE');
                setActiveRightTab('EDITOR');
              }}
              data-testid={`frame-card-${frame.sourceIndex}`}
            >
              <div className={`${styles.thumbWrap} ${styles.checkerboard}`}>
                {frame.thumbnailUrl ? (
                  <img src={frame.thumbnailUrl} alt={frame.displayName} />
                ) : null}
                <span
                  style={{
                    position: 'absolute',
                    top: 3,
                    left: 3,
                    fontSize: 9.5,
                    fontFamily: 'var(--font-mono)',
                    background: 'rgba(17,19,24,0.78)',
                    color: '#fff',
                    padding: '1px 4px',
                    borderRadius: 4,
                  }}
                >
                  #{frame.sourceIndex}
                </span>
                {seqOrders ? (
                  <span
                    style={{
                      position: 'absolute',
                      top: 3,
                      right: 3,
                      fontSize: 9.5,
                      fontFamily: 'var(--font-mono)',
                      background: 'var(--brand-teal)',
                      color: '#fff',
                      padding: '1px 4px',
                      borderRadius: 4,
                    }}
                  >
                    S:{seqOrders.join(',')}
                  </span>
                ) : null}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {frame.displayName}
                </span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                  <button
                    type="button"
                    title={`Thêm vào Action (${activeSequence?.name ?? 'Action'})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      insertFrameToSequenceAt(activeSequenceId, frame.id);
                      toast.success(`Đã thêm ${frame.displayName} vào ${activeSequence?.name ?? 'Action'}.`);
                    }}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--brand-teal)',
                      cursor: 'pointer',
                      padding: 2,
                    }}
                  >
                    <Plus size={12} />
                  </button>
                  <button
                    type="button"
                    title="Download PNG"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDownloadSingle(frame.id);
                    }}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      padding: 2,
                    }}
                  >
                    <Download size={12} />
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)' }}>
                <span>
                  {frame.sourceRect.width}×{frame.sourceRect.height}
                </span>
                {issueCount > 0 ? <Badge tone="brand">{issueCount}</Badge> : null}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
