import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useSpriteStudioStore } from '../state/useSpriteStudioStore';
import type {
  ActionDirectionKey,
  ActionEaseType,
  ActionRole,
  IsometricDirectionMode,
  LoopMode,
} from '../types/studio.types';
import styles from '../styles/studio.module.scss';

const ACTION_ROLES: Array<{ value: ActionRole; label: string }> = [
  { value: 'IDLE', label: 'IDLE (Đứng yên)' },
  { value: 'WALK', label: 'WALK (Đi bộ)' },
  { value: 'RUN', label: 'RUN (Chạy nhanh)' },
  { value: 'JUMP', label: 'JUMP (Nhảy lên)' },
  { value: 'FALL', label: 'FALL (Rơi xuống)' },
  { value: 'ATTACK', label: 'ATTACK (Tấn công)' },
  { value: 'CUSTOM', label: 'CUSTOM (Tùy chỉnh)' },
];

const ACTION_DIRECTIONS: Array<{ value: ActionDirectionKey; label: string }> = [
  { value: 'DEFAULT', label: 'Mặc định (Tự lật)' },
  { value: 'N', label: 'N (Bắc / Lên)' },
  { value: 'NE', label: 'NE (Đông Bắc)' },
  { value: 'E', label: 'E (Đông / Phải)' },
  { value: 'SE', label: 'SE (Đông Nam)' },
  { value: 'S', label: 'S (Nam / Xuống)' },
  { value: 'SW', label: 'SW (Tây Nam)' },
  { value: 'W', label: 'W (Tây / Trái)' },
  { value: 'NW', label: 'NW (Tây Bắc)' },
];

const EASE_OPTIONS: Array<{ value: ActionEaseType; label: string }> = [
  { value: 'LINEAR', label: 'Linear (Đều)' },
  { value: 'EASE_IN', label: 'Ease In (Tăng tốc)' },
  { value: 'EASE_OUT', label: 'Ease Out (Giảm tốc)' },
  { value: 'EASE_IN_OUT', label: 'Ease In-Out (Mượt)' },
];

const QUICK_FPS_PRESETS = [6, 8, 12, 16, 24] as const;

const MIME_FRAME_ID = 'application/x-sprite-frame-id';
const MIME_TIMELINE_INDEX = 'application/x-view-timeline-index';

export function ViewActionsTab() {
  const [newActionName, setNewActionName] = useState('');
  const [isDropzoneOver, setIsDropzoneOver] = useState(false);
  const [dropSlotIndex, setDropSlotIndex] = useState<number | null>(null);
  const [platX, setPlatX] = useState(-80);
  const [platY, setPlatY] = useState(110);
  const [platW, setPlatW] = useState(140);
  const [platH, setPlatH] = useState(18);

  const frames = useSpriteStudioStore((s) => s.frames);
  const sequences = useSpriteStudioStore((s) => s.sequences);
  const activeSequenceId = useSpriteStudioStore((s) => s.activeSequenceId);
  const viewConfig = useSpriteStudioStore((s) => s.viewConfig);

  const setActiveSequenceId = useSpriteStudioStore((s) => s.setActiveSequenceId);
  const createSequence = useSpriteStudioStore((s) => s.createSequence);
  const renameSequence = useSpriteStudioStore((s) => s.renameSequence);
  const duplicateSequence = useSpriteStudioStore((s) => s.duplicateSequence);
  const deleteSequence = useSpriteStudioStore((s) => s.deleteSequence);
  const updateSequence = useSpriteStudioStore((s) => s.updateSequence);
  const insertFrameToSequenceAt = useSpriteStudioStore((s) => s.insertFrameToSequenceAt);
  const duplicateTimelineItem = useSpriteStudioStore((s) => s.duplicateTimelineItem);
  const removeTimelineItem = useSpriteStudioStore((s) => s.removeTimelineItem);
  const moveTimelineItem = useSpriteStudioStore((s) => s.moveTimelineItem);
  const reorderTimelineItems = useSpriteStudioStore((s) => s.reorderTimelineItems);
  const reverseSequenceItems = useSpriteStudioStore((s) => s.reverseSequenceItems);
  const clearSequenceItems = useSpriteStudioStore((s) => s.clearSequenceItems);

  const updateViewConfig = useSpriteStudioStore((s) => s.updateViewConfig);
  const addViewPlatform = useSpriteStudioStore((s) => s.addViewPlatform);
  const removeViewPlatform = useSpriteStudioStore((s) => s.removeViewPlatform);
  const resetViewPlatforms = useSpriteStudioStore((s) => s.resetViewPlatforms);

  const activeSequence = sequences.find((s) => s.id === activeSequenceId) ?? sequences[0];
  const frameMap = useMemo(() => new Map(frames.map((f) => [f.id, f])), [frames]);

  // Track order numbers for each frame inside the active Action (supports duplicates: e.g. "1,3")
  const frameOrderMap = useMemo(() => {
    const map = new Map<string, number[]>();
    if (!activeSequence) return map;
    activeSequence.items.forEach((it, idx) => {
      const list = map.get(it.frameId) ?? [];
      list.push(idx + 1);
      map.set(it.frameId, list);
    });
    return map;
  }, [activeSequence]);

  if (!activeSequence) return null;

  const handleQuickCreatePreset = (role: ActionRole, label: string) => {
    const defaults: Record<
      ActionRole,
      { moveSpeedPxPerSec: number; loopMode: LoopMode; fps: number }
    > = {
      IDLE: { moveSpeedPxPerSec: 0, loopMode: 'INFINITE', fps: 8 },
      WALK: { moveSpeedPxPerSec: 500, loopMode: 'INFINITE', fps: 12 },
      RUN: { moveSpeedPxPerSec: 800, loopMode: 'INFINITE', fps: 16 },
      JUMP: { moveSpeedPxPerSec: 500, loopMode: 'ONCE', fps: 12 },
      FALL: { moveSpeedPxPerSec: 500, loopMode: 'INFINITE', fps: 10 },
      ATTACK: { moveSpeedPxPerSec: 0, loopMode: 'ONCE', fps: 14 },
      CUSTOM: { moveSpeedPxPerSec: 0, loopMode: 'ONCE', fps: 12 },
    };
    createSequence(label, {
      actionRole: role,
      ...defaults[role],
    });
  };

  const extractDroppedFrameId = (dt: DataTransfer): string | null => {
    const customId = dt.getData(MIME_FRAME_ID);
    if (customId && frameMap.has(customId)) return customId;
    const plainId = dt.getData('text/plain');
    if (plainId && frameMap.has(plainId)) return plainId;
    return null;
  };

  const handleDropOnContainer = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDropzoneOver(false);
    setDropSlotIndex(null);

    const rawIdx = e.dataTransfer.getData(MIME_TIMELINE_INDEX);
    if (rawIdx !== '') {
      const fromIndex = Number(rawIdx);
      if (!Number.isNaN(fromIndex) && activeSequence.items.length > 0) {
        reorderTimelineItems(activeSequence.id, fromIndex, activeSequence.items.length - 1);
      }
      return;
    }

    const frameId = extractDroppedFrameId(e.dataTransfer);
    if (frameId) {
      insertFrameToSequenceAt(activeSequence.id, frameId);
    }
  };

  const handleDropOnSlot = (e: React.DragEvent<HTMLDivElement>, targetIdx: number) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDropzoneOver(false);
    setDropSlotIndex(null);

    const rawIdx = e.dataTransfer.getData(MIME_TIMELINE_INDEX);
    if (rawIdx !== '') {
      const fromIndex = Number(rawIdx);
      if (!Number.isNaN(fromIndex) && fromIndex !== targetIdx) {
        reorderTimelineItems(activeSequence.id, fromIndex, targetIdx);
      }
      return;
    }

    const frameId = extractDroppedFrameId(e.dataTransfer);
    if (frameId) {
      insertFrameToSequenceAt(activeSequence.id, frameId, targetIdx);
    }
  };

  return (
    <>
      {/* 1. Action List & Role/Direction */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>
          <span>Danh sách Action ({sequences.length})</span>
          <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', fontWeight: 500 }}>
            Đồng bộ Hoạt ảnh
          </span>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <select
            className={styles.selectSm}
            value={activeSequence.id}
            onChange={(e) => setActiveSequenceId(e.target.value)}
            data-testid="view-action-selector"
          >
            {sequences.map((seq) => (
              <option key={seq.id} value={seq.id}>
                {seq.name} [{seq.actionRole ?? 'CUSTOM'}] ({seq.items.length})
              </option>
            ))}
          </select>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => duplicateSequence(activeSequence.id)}
            title="Nhân bản Action"
          >
            <Copy size={13} />
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={sequences.length <= 1}
            onClick={() => deleteSequence(activeSequence.id)}
            title="Xóa Action"
          >
            <Trash2 size={13} />
          </Button>
        </div>

        <div className={styles.actionChipGrid}>
          {(
            [
              ['IDLE', 'Idle'],
              ['WALK', 'Walk'],
              ['RUN', 'Run'],
              ['JUMP', 'Jump'],
              ['ATTACK', 'Attack'],
            ] as Array<[ActionRole, string]>
          ).map(([role, label]) => (
            <button
              key={role}
              type="button"
              className={styles.chipBtn}
              onClick={() => handleQuickCreatePreset(role, label)}
              title={`Tạo nhanh Action ${label}`}
            >
              + {label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <input
            type="text"
            className={styles.inputSm}
            placeholder="Tên Action mới (vd: Hurt, Skill)..."
            value={newActionName}
            onChange={(e) => setNewActionName(e.target.value)}
          />
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              createSequence(newActionName.trim() || `Action ${sequences.length + 1}`, {
                actionRole: 'CUSTOM',
                loopMode: 'ONCE',
              });
              setNewActionName('');
            }}
            leftIcon={<Plus size={12} />}
            data-testid="view-create-action-btn"
          >
            Tạo
          </Button>
        </div>

        <label className={styles.field}>
          Tên Action đang chọn
          <input
            type="text"
            className={styles.inputSm}
            value={activeSequence.name}
            onChange={(e) => renameSequence(activeSequence.id, e.target.value)}
          />
        </label>

        <div className={styles.fieldRow}>
          <label className={styles.field}>
            Vai trò (Role)
            <select
              className={styles.selectSm}
              value={activeSequence.actionRole ?? 'CUSTOM'}
              onChange={(e) =>
                updateSequence(activeSequence.id, {
                  actionRole: e.target.value as ActionRole,
                })
              }
              data-testid="view-action-role-select"
            >
              {ACTION_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.field}>
            Hướng (Isometric)
            <select
              className={styles.selectSm}
              value={activeSequence.direction ?? 'DEFAULT'}
              onChange={(e) =>
                updateSequence(activeSequence.id, {
                  direction: e.target.value as ActionDirectionKey,
                })
              }
              data-testid="view-action-direction-select"
            >
              {ACTION_DIRECTIONS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {/* 2. Sliced Frames Palette (Click to append or Drag into Timeline) */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>
          <span>Kho Frame ({frames.length})</span>
          <span style={{ fontSize: 10, fontWeight: 500, textTransform: 'none' }}>
            Click thêm • Kéo thả (trùng lặp được)
          </span>
        </div>

        {frames.length === 0 ? (
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', padding: '6px 0' }}>
            Chưa có frame nào. Nhập ảnh và nhấn "Tạo Frame" ở panel bên trái.
          </div>
        ) : (
          <div className={styles.paletteGrid} data-testid="view-frames-palette">
            {frames.map((frame) => {
              const orders = frameOrderMap.get(frame.id);
              return (
                <div
                  key={frame.id}
                  draggable
                  onClick={() => insertFrameToSequenceAt(activeSequence.id, frame.id)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(MIME_FRAME_ID, frame.id);
                    e.dataTransfer.setData('text/plain', frame.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  className={styles.paletteCard}
                  title={`Click hoặc kéo "${frame.displayName}" vào Timeline (có thể thả nhiều lần)`}
                  data-testid={`view-palette-frame-${frame.sourceIndex}`}
                >
                  <div className={`${styles.thumbWrap} ${styles.checkerboard}`}>
                    {frame.thumbnailUrl ? (
                      <img src={frame.thumbnailUrl} alt={frame.displayName} draggable={false} />
                    ) : null}
                  </div>
                  <span
                    style={{
                      fontSize: 9.5,
                      fontFamily: 'var(--font-mono)',
                      textAlign: 'center',
                      color: 'var(--text-secondary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    #{frame.sourceIndex}
                  </span>
                  {orders ? (
                    <span className={styles.paletteOrderBadge} title={`Vị trí: ${orders.join(', ')}`}>
                      {orders.join(',')}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Action Timeline Dropzone */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>
          <span>Timeline Action ({activeSequence.items.length})</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <Button
              variant="ghost"
              size="sm"
              disabled={activeSequence.items.length < 2}
              onClick={() => reverseSequenceItems(activeSequence.id)}
            >
              Đảo ngược
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={activeSequence.items.length === 0}
              onClick={() => clearSequenceItems(activeSequence.id)}
            >
              Xóa hết
            </Button>
          </div>
        </div>

        <div
          className={`${styles.viewDropzone} ${isDropzoneOver ? styles.dragOver : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDropzoneOver(true);
          }}
          onDragLeave={() => {
            setIsDropzoneOver(false);
            setDropSlotIndex(null);
          }}
          onDrop={handleDropOnContainer}
          data-testid="view-action-timeline"
        >
          {activeSequence.items.length === 0 ? (
            <div
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                fontSize: 11.5,
                color: 'var(--text-muted)',
                padding: 10,
              }}
            >
              Click frame ở trên hoặc kéo-thả vào đây để tạo chuỗi Action (cho phép thả 1 frame nhiều lần).
            </div>
          ) : (
            activeSequence.items.map((item, idx) => {
              const frame = frameMap.get(item.frameId);
              return (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(MIME_TIMELINE_INDEX, String(idx));
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDropSlotIndex(idx);
                  }}
                  onDrop={(e) => handleDropOnSlot(e, idx)}
                  className={`${styles.viewTimelineSlot} ${
                    dropSlotIndex === idx ? styles.dropTarget : ''
                  }`}
                  data-testid={`view-timeline-slot-${idx}`}
                >
                  <div
                    className={`${styles.thumbWrap} ${styles.checkerboard}`}
                    style={{ height: 44 }}
                  >
                    {frame?.thumbnailUrl ? (
                      <img src={frame.thumbnailUrl} alt={frame.displayName} draggable={false} />
                    ) : null}
                    <span
                      style={{
                        position: 'absolute',
                        top: 2,
                        left: 2,
                        fontSize: 9,
                        fontFamily: 'var(--font-mono)',
                        background: 'rgba(17,19,24,0.8)',
                        color: '#fff',
                        padding: '0 3px',
                        borderRadius: 3,
                      }}
                    >
                      {idx + 1}
                    </span>
                  </div>

                  <div
                    style={{
                      fontWeight: 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={frame?.displayName}
                  >
                    {frame ? `#${frame.sourceIndex}` : item.frameId}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveTimelineItem(activeSequence.id, item.id, -1)}
                      aria-label="Dịch trái"
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 1 }}
                      title="Dịch trái"
                    >
                      <ChevronLeft size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateTimelineItem(activeSequence.id, item.id)}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 1 }}
                      title="Nhân bản frame này (+)"
                    >
                      <Plus size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTimelineItem(activeSequence.id, item.id)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        padding: 1,
                        color: 'var(--brand-danger)',
                      }}
                      title="Xóa khỏi timeline (×)"
                    >
                      <X size={11} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === activeSequence.items.length - 1}
                      onClick={() => moveTimelineItem(activeSequence.id, item.id, 1)}
                      aria-label="Dịch phải"
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 1 }}
                      title="Dịch phải"
                    >
                      <ChevronRight size={11} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 4. Action Parameters */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>Tham số Action</div>

        <div className={styles.fieldRow}>
          <label className={styles.field}>
            FPS
            <input
              type="number"
              min={1}
              max={60}
              className={styles.inputSm}
              value={activeSequence.fps}
              onChange={(e) =>
                updateSequence(activeSequence.id, {
                  fps: Math.max(1, Math.min(60, Number(e.target.value) || 12)),
                })
              }
            />
          </label>

          <label className={styles.field}>
            Tốc độ di chuyển (px/s)
            <input
              type="number"
              min={0}
              max={1200}
              step={10}
              className={styles.inputSm}
              value={activeSequence.moveSpeedPxPerSec ?? 0}
              onChange={(e) =>
                updateSequence(activeSequence.id, {
                  moveSpeedPxPerSec: Math.max(0, Number(e.target.value) || 0),
                })
              }
            />
          </label>
        </div>

        <div className={styles.presetGrid}>
          {QUICK_FPS_PRESETS.map((fps) => (
            <button
              key={fps}
              type="button"
              className={`${styles.chipBtn} ${activeSequence.fps === fps ? styles.active : ''}`}
              onClick={() => updateSequence(activeSequence.id, { fps })}
            >
              {fps} FPS
            </button>
          ))}
        </div>

        <div className={styles.fieldRow}>
          <label className={styles.field}>
            Chế độ lặp
            <select
              className={styles.selectSm}
              value={activeSequence.loopMode}
              onChange={(e) =>
                updateSequence(activeSequence.id, {
                  loopMode: e.target.value as LoopMode,
                })
              }
            >
              <option value="INFINITE">Loop (Lặp vô hạn)</option>
              <option value="ONCE">Once (1 lần → về Idle)</option>
              <option value="CUSTOM">Số lần tùy chỉnh</option>
            </select>
          </label>

          <label className={styles.field}>
            Gia tốc (Ease)
            <select
              className={styles.selectSm}
              value={activeSequence.easing ?? 'LINEAR'}
              onChange={(e) =>
                updateSequence(activeSequence.id, {
                  easing: e.target.value as ActionEaseType,
                })
              }
            >
              {EASE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className={styles.fieldRow}>
          <label className={styles.field}>
            Scale ({(activeSequence.scale ?? 1).toFixed(2)}x)
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="range"
                style={{ flex: 1, minWidth: 0 }}
                min={0.1}
                max={5}
                step={0.05}
                value={Math.min(5, Math.max(0.1, activeSequence.scale ?? 1))}
                onChange={(e) =>
                  updateSequence(activeSequence.id, {
                    scale: Number(e.target.value),
                  })
                }
              />
              <input
                type="number"
                className={styles.inputSm}
                style={{ width: 64, flexShrink: 0 }}
                min={0.05}
                max={10}
                step={0.05}
                value={activeSequence.scale ?? 1}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  if (!Number.isFinite(raw)) return;
                  updateSequence(activeSequence.id, {
                    scale: Math.max(0.05, Math.min(10, raw)),
                  });
                }}
              />
            </div>
          </label>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11.5,
              marginTop: 14,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={Boolean(activeSequence.flipX)}
              onChange={(e) =>
                updateSequence(activeSequence.id, {
                  flipX: e.target.checked,
                })
              }
            />
            Flip X (Lật ngang gốc)
          </label>
        </div>

        <div className={styles.fieldRow}>
          <label className={styles.field}>
            Offset X (px)
            <input
              type="number"
              className={styles.inputSm}
              value={activeSequence.offsetX ?? 0}
              onChange={(e) =>
                updateSequence(activeSequence.id, {
                  offsetX: Number(e.target.value) || 0,
                })
              }
            />
          </label>
          <label className={styles.field}>
            Offset Y (px)
            <input
              type="number"
              className={styles.inputSm}
              value={activeSequence.offsetY ?? 0}
              onChange={(e) =>
                updateSequence(activeSequence.id, {
                  offsetY: Number(e.target.value) || 0,
                })
              }
            />
          </label>
        </div>
      </section>

      {/* 5. View Environment Controls */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>
          <span>Môi trường View</span>
          <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)' }}>
            {viewConfig.viewType}
          </span>
        </div>

        <div className={styles.fieldRow}>
          <button
            type="button"
            className={`${styles.chipBtn} ${
              viewConfig.viewType === 'PLATFORMER' ? styles.active : ''
            }`}
            onClick={() => updateViewConfig({ viewType: 'PLATFORMER' })}
          >
            Platformer
          </button>
          <button
            type="button"
            className={`${styles.chipBtn} ${
              viewConfig.viewType === 'ISOMETRIC' ? styles.active : ''
            }`}
            onClick={() => updateViewConfig({ viewType: 'ISOMETRIC' })}
          >
            Isometric (2:1)
          </button>
        </div>

        {viewConfig.viewType === 'PLATFORMER' ? (
          <>
            <div className={styles.fieldRow}>
              <label className={styles.field}>
                Trọng lực ({viewConfig.gravity})
                <input
                  type="range"
                  min={200}
                  max={2500}
                  step={50}
                  value={viewConfig.gravity}
                  onChange={(e) => updateViewConfig({ gravity: Number(e.target.value) })}
                />
              </label>
              <label className={styles.field}>
                Lực nhảy ({viewConfig.jumpVelocity})
                <input
                  type="range"
                  min={150}
                  max={900}
                  step={10}
                  value={viewConfig.jumpVelocity}
                  onChange={(e) => updateViewConfig({ jumpVelocity: Number(e.target.value) })}
                />
              </label>
            </div>

            <div className={styles.sectionTitle} style={{ marginTop: 4 }}>
              <span>Bậc nhảy ({viewConfig.platforms.length})</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={resetViewPlatforms}
                leftIcon={<RotateCcw size={11} />}
              >
                Mặc định
              </Button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {viewConfig.platforms.map((plat) => (
                <div key={plat.id} className={styles.platformRow}>
                  <span>
                    x:{plat.x} y:{plat.y} ({plat.width}×{plat.height})
                  </span>
                  <button
                    type="button"
                    onClick={() => removeViewPlatform(plat.id)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--brand-danger)',
                      cursor: 'pointer',
                      padding: 2,
                    }}
                    title="Xóa bậc nhảy"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>

            <div className={styles.fieldRow}>
              <label className={styles.field}>
                X (px)
                <input
                  type="number"
                  className={styles.inputSm}
                  value={platX}
                  onChange={(e) => setPlatX(Number(e.target.value) || 0)}
                />
              </label>
              <label className={styles.field}>
                Độ cao Y (px)
                <input
                  type="number"
                  min={10}
                  className={styles.inputSm}
                  value={platY}
                  onChange={(e) => setPlatY(Math.max(10, Number(e.target.value) || 10))}
                />
              </label>
              <label className={styles.field}>
                Rộng (px)
                <input
                  type="number"
                  min={30}
                  className={styles.inputSm}
                  value={platW}
                  onChange={(e) => setPlatW(Math.max(30, Number(e.target.value) || 30))}
                />
              </label>
              <label className={styles.field}>
                Dày (px)
                <input
                  type="number"
                  min={8}
                  className={styles.inputSm}
                  value={platH}
                  onChange={(e) => setPlatH(Math.max(8, Number(e.target.value) || 8))}
                />
              </label>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                addViewPlatform({ x: platX, y: platY, width: platW, height: platH })
              }
              leftIcon={<Plus size={12} />}
            >
              Thêm bậc nhảy
            </Button>
          </>
        ) : (
          <label className={styles.field}>
            Chế độ hướng Isometric
            <select
              className={styles.selectSm}
              value={viewConfig.isometricDirectionMode}
              onChange={(e) =>
                updateViewConfig({
                  isometricDirectionMode: e.target.value as IsometricDirectionMode,
                })
              }
              data-testid="iso-direction-mode-select"
            >
              <option value="FLIP_X">Tự lật ngang (Flip X)</option>
              <option value="4_DIR">4 hướng (N / E / S / W)</option>
              <option value="8_DIR">8 hướng (N / NE / E / SE / S / SW / W / NW)</option>
            </select>
          </label>
        )}
      </section>
    </>
  );
}
