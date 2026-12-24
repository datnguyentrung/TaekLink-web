import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Maximize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { FPS_PRESETS } from '../constants/studio.constants';
import {
  expandPlaybackSequence,
  getEffectiveItemDurationMs,
  resolvePlaybackAtTime,
} from '../core/animation/playback-engine';
import { renderProcessedFrame } from '../core/normalization/frame-pipeline';
import { useSpriteStudioStore } from '../state/useSpriteStudioStore';
import type { LoopMode, PlaybackMode } from '../types/studio.types';
import styles from '../styles/studio.module.scss';

export function AnimationsTab() {
  const playerCanvasRef = useRef<HTMLCanvasElement>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const renderedCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const [newSeqName, setNewSeqName] = useState('');
  const [playerZoom, setPlayerZoom] = useState(1);
  const [playerBg, setPlayerBg] = useState<'CHECKERBOARD' | 'WHITE' | 'BLACK'>('CHECKERBOARD');
  const [showProcessed, setShowProcessed] = useState(true);
  const [onionSkin, setOnionSkin] = useState(false);
  const [motionDirection, setMotionDirection] = useState<'LTR' | 'RTL'>('LTR');
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const sourceImage = useSpriteStudioStore((s) => s.sourceImage);
  const frames = useSpriteStudioStore((s) => s.frames);
  const animationGroups = useSpriteStudioStore((s) => s.animationGroups);
  const sequences = useSpriteStudioStore((s) => s.sequences);
  const activeSequenceId = useSpriteStudioStore((s) => s.activeSequenceId);
  const isPlaying = useSpriteStudioStore((s) => s.isPlaying);
  const playbackSpeed = useSpriteStudioStore((s) => s.playbackSpeed);
  const currentTimeMs = useSpriteStudioStore((s) => s.currentTimeMs);
  const motionTestEnabled = useSpriteStudioStore((s) => s.motionTestEnabled);
  const motionTestState = useSpriteStudioStore((s) => s.motionTestState);
  const alphaConfig = useSpriteStudioStore((s) => s.alphaConfig);
  const bgRemovalConfig = useSpriteStudioStore((s) => s.bgRemovalConfig);
  const alignmentConfig = useSpriteStudioStore((s) => s.alignmentConfig);
  const outputConfig = useSpriteStudioStore((s) => s.outputConfig);

  const createSequence = useSpriteStudioStore((s) => s.createSequence);
  const renameSequence = useSpriteStudioStore((s) => s.renameSequence);
  const duplicateSequence = useSpriteStudioStore((s) => s.duplicateSequence);
  const deleteSequence = useSpriteStudioStore((s) => s.deleteSequence);
  const setActiveSequenceId = useSpriteStudioStore((s) => s.setActiveSequenceId);
  const updateSequence = useSpriteStudioStore((s) => s.updateSequence);
  const addGroupToSequence = useSpriteStudioStore((s) => s.addGroupToSequence);
  const updateTimelineItemDuration = useSpriteStudioStore((s) => s.updateTimelineItemDuration);
  const duplicateTimelineItem = useSpriteStudioStore((s) => s.duplicateTimelineItem);
  const removeTimelineItem = useSpriteStudioStore((s) => s.removeTimelineItem);
  const moveTimelineItem = useSpriteStudioStore((s) => s.moveTimelineItem);
  const reorderTimelineItems = useSpriteStudioStore((s) => s.reorderTimelineItems);
  const reverseSequenceItems = useSpriteStudioStore((s) => s.reverseSequenceItems);
  const clearSequenceItems = useSpriteStudioStore((s) => s.clearSequenceItems);
  const setIsPlaying = useSpriteStudioStore((s) => s.setIsPlaying);
  const setPlaybackSpeed = useSpriteStudioStore((s) => s.setPlaybackSpeed);
  const setCurrentTimeMs = useSpriteStudioStore((s) => s.setCurrentTimeMs);
  const setMotionTestEnabled = useSpriteStudioStore((s) => s.setMotionTestEnabled);
  const setMotionTestState = useSpriteStudioStore((s) => s.setMotionTestState);

  const activeSequence = sequences.find((s) => s.id === activeSequenceId) ?? sequences[0];
  const frameMap = useMemo(() => new Map(frames.map((f) => [f.id, f])), [frames]);

  const expandedItems = useMemo(
    () =>
      activeSequence
        ? expandPlaybackSequence(activeSequence.items, activeSequence.playbackMode)
        : [],
    [activeSequence],
  );

  const totalCycleMs = useMemo(() => {
    if (!activeSequence) return 0;
    return expandedItems.reduce(
      (sum, it) => sum + getEffectiveItemDurationMs(it, activeSequence.fps),
      0,
    );
  }, [activeSequence, expandedItems]);

  const uniqueFrameCount = useMemo(() => {
    if (!activeSequence) return 0;
    return new Set(activeSequence.items.map((it) => it.frameId)).size;
  }, [activeSequence]);

  const playbackState = useMemo(() => {
    if (!activeSequence) {
      return resolvePlaybackAtTime([], 12, 'FORWARD', 'INFINITE', 1, 0);
    }
    return resolvePlaybackAtTime(
      activeSequence.items,
      activeSequence.fps,
      activeSequence.playbackMode,
      activeSequence.loopMode,
      activeSequence.loopCount,
      currentTimeMs,
    );
  }, [activeSequence, currentTimeMs]);

  // Elapsed-time animation loop
  useEffect(() => {
    if (!isPlaying || !activeSequence || activeSequence.items.length === 0) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = (now - lastTs) * playbackSpeed;
      lastTs = now;
      const prevTime = useSpriteStudioStore.getState().currentTimeMs;
      const nextTime = prevTime + dt;

      const resolved = resolvePlaybackAtTime(
        activeSequence.items,
        activeSequence.fps,
        activeSequence.playbackMode,
        activeSequence.loopMode,
        activeSequence.loopCount,
        nextTime,
      );

      setCurrentTimeMs(nextTime);
      if (resolved.completed) {
        setIsPlaying(false);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, activeSequence, playbackSpeed, setCurrentTimeMs, setIsPlaying]);

  // Clear rendered frame cache when image or processing configs change
  useEffect(() => {
    renderedCacheRef.current.clear();
  }, [sourceImage, showProcessed, alphaConfig, bgRemovalConfig, alignmentConfig, outputConfig, frames]);

  const getCachedFrameCanvas = (frameId: string): HTMLCanvasElement | null => {
    if (!sourceImage) return null;
    const cached = renderedCacheRef.current.get(frameId);
    if (cached) return cached;

    const frame = frameMap.get(frameId);
    if (!frame) return null;

    const rendered = renderProcessedFrame(
      sourceImage.rgba,
      sourceImage.width,
      sourceImage.height,
      frame.sourceRect,
      {
        mode: showProcessed ? 'PROCESSED' : 'ORIGINAL',
        alphaConfig,
        bgRemovalConfig,
        alignmentConfig,
        outputConfig,
        transform: frame.transform,
      },
    );
    const tmp = document.createElement('canvas');
    tmp.width = rendered.width;
    tmp.height = rendered.height;
    tmp
      .getContext('2d')
      ?.putImageData(
        new ImageData(new Uint8ClampedArray(rendered.rgba), rendered.width, rendered.height),
        0,
        0,
      );
    renderedCacheRef.current.set(frameId, tmp);
    return tmp;
  };

  // Render active animation frame (and optional motion test / onion skin)
  useEffect(() => {
    const canvas = playerCanvasRef.current;
    if (!canvas || !sourceImage || !activeSequence) return;
    const activeItem = playbackState.activeItem;
    if (!activeItem) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const frameCanvas = getCachedFrameCanvas(activeItem.frameId);
    if (!frameCanvas) return;

    const canvasW = motionTestEnabled ? Math.max(360, frameCanvas.width * 2) : frameCanvas.width;
    const canvasH = motionTestEnabled ? Math.max(220, Math.round(frameCanvas.height * 1.4)) : frameCanvas.height;
    if (canvas.width !== canvasW) canvas.width = canvasW;
    if (canvas.height !== canvasH) canvas.height = canvasH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvasW, canvasH);

    // Onion skin previous step
    if (onionSkin && expandedItems.length > 1) {
      const prevIdx =
        (playbackState.stepIndex - 1 + expandedItems.length) % expandedItems.length;
      const prevCanvas = getCachedFrameCanvas(expandedItems[prevIdx].frameId);
      if (prevCanvas) {
        ctx.save();
        ctx.globalAlpha = 0.3;
        ctx.drawImage(prevCanvas, 0, 0);
        ctx.restore();
      }
    }

    if (motionTestEnabled) {
      // Clean interactive motion test: world-space offset separated from sprite frame
      const tSec = currentTimeMs / 1000;
      const groundY = canvasH - 18 - frameCanvas.height;
      let worldX = (canvasW - frameCanvas.width) / 2;
      let worldY = groundY;

      if (motionTestState === 'WALK' || motionTestState === 'RUN') {
        const speed = motionTestState === 'RUN' ? 45 : 20;
        const span = canvasW + frameCanvas.width;
        const offset = (tSec * speed) % span;
        worldX = motionDirection === 'RTL' ? canvasW - offset : offset - frameCanvas.width;
      } else if (motionTestState === 'JUMP') {
        const phase = (tSec * 1.4) % 1;
        const arc = 4 * phase * (1 - phase);
        worldY = groundY - arc * Math.min(72, canvasH * 0.32);
      }

      ctx.strokeStyle = 'rgba(16, 163, 127, 0.45)';
      ctx.beginPath();
      ctx.moveTo(0, canvasH - 18);
      ctx.lineTo(canvasW, canvasH - 18);
      ctx.stroke();

      ctx.drawImage(frameCanvas, worldX, worldY);
    } else {
      ctx.drawImage(frameCanvas, 0, 0);
    }
  });

  const stepFrame = (delta: -1 | 1) => {
    if (!activeSequence || expandedItems.length === 0) return;
    setIsPlaying(false);
    const nextStep =
      (playbackState.stepIndex + delta + expandedItems.length) % expandedItems.length;
    let t = 0;
    for (let i = 0; i < nextStep; i++) {
      t += getEffectiveItemDurationMs(expandedItems[i], activeSequence.fps);
    }
    setCurrentTimeMs(t + 1);
  };

  if (!activeSequence) return null;

  return (
    <>
      {/* Sequence Switcher */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>Chuỗi hoạt ảnh ({sequences.length})</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <select
            className={styles.selectSm}
            value={activeSequence.id}
            onChange={(e) => setActiveSequenceId(e.target.value)}
            data-testid="sequence-selector"
          >
            {sequences.map((seq) => (
              <option key={seq.id} value={seq.id}>
                {seq.name} ({seq.items.length} items)
              </option>
            ))}
          </select>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => duplicateSequence(activeSequence.id)}
            title="Duplicate Sequence"
            data-testid="duplicate-sequence-btn"
          >
            <Copy size={13} />
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={sequences.length <= 1}
            onClick={() => deleteSequence(activeSequence.id)}
            title="Delete Sequence"
          >
            <Trash2 size={13} />
          </Button>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <input
            type="text"
            className={styles.inputSm}
            placeholder="Tên chuỗi mới (vd: Đi bộ, Nhảy)..."
            value={newSeqName}
            onChange={(e) => setNewSeqName(e.target.value)}
            data-testid="new-sequence-name-input"
          />
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              createSequence(newSeqName || `Anim ${sequences.length + 1}`);
              setNewSeqName('');
            }}
            leftIcon={<Plus size={13} />}
            data-testid="create-sequence-btn"
          >
            Tạo mới
          </Button>
        </div>

        <label className={styles.field}>
          Tên chuỗi đang chọn
          <input
            type="text"
            className={styles.inputSm}
            value={activeSequence.name}
            onChange={(e) => renameSequence(activeSequence.id, e.target.value)}
          />
        </label>
      </section>

      {/* Canvas Animation Player */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>
          <span>Xem trước hoạt ảnh</span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>
            {activeSequence.items.length} items • {uniqueFrameCount} unique • {totalCycleMs}ms
          </span>
        </div>

        <div
          ref={playerContainerRef}
          className={playerBg === 'CHECKERBOARD' ? styles.checkerboard : ''}
          style={{
            backgroundColor:
              playerBg === 'WHITE' ? '#ffffff' : playerBg === 'BLACK' ? '#0b0c0e' : undefined,
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-xs)',
            minHeight: 170,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 10,
            overflow: 'hidden',
          }}
        >
          {activeSequence.items.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
              Timeline đang trống. Chọn frame ở tab Frame rồi nhấn "Thêm vào Seq".
            </div>
          ) : (
            <canvas
              ref={playerCanvasRef}
              style={{
                transform: `scale(${playerZoom})`,
                imageRendering: 'pixelated',
                maxWidth: '100%',
                maxHeight: 200,
              }}
              data-testid="animation-player-canvas"
            />
          )}
        </div>

        {/* Transport Controls */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
          <Button
            variant="primary"
            size="sm"
            disabled={activeSequence.items.length === 0}
            onClick={() => setIsPlaying(!isPlaying)}
            data-testid="anim-play-pause-btn"
          >
            {isPlaying ? <Pause size={13} /> : <Play size={13} />}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setIsPlaying(false);
              setCurrentTimeMs(0);
            }}
          >
            <Square size={12} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setCurrentTimeMs(0);
              setIsPlaying(true);
            }}
            title="Restart"
          >
            <RotateCcw size={12} />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => stepFrame(-1)} title="Previous frame">
            <SkipBack size={12} />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => stepFrame(1)} title="Next frame">
            <SkipForward size={12} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (document.fullscreenElement === playerContainerRef.current) {
                void document.exitFullscreen();
              } else {
                void playerContainerRef.current?.requestFullscreen();
              }
            }}
            title="Fullscreen"
          >
            <Maximize2 size={12} />
          </Button>
          <span style={{ fontSize: 11, fontFamily: 'var(--font-mono)', marginLeft: 'auto' }}>
            Step {expandedItems.length > 0 ? playbackState.stepIndex + 1 : 0}/{expandedItems.length}
          </span>
        </div>

        {/* Scrub bar */}
        {totalCycleMs > 0 ? (
          <input
            type="range"
            min={0}
            max={totalCycleMs}
            value={Math.min(totalCycleMs, Math.round(playbackState.cycleElapsedMs))}
            onChange={(e) => {
              setIsPlaying(false);
              setCurrentTimeMs(Number(e.target.value));
            }}
          />
        ) : null}

        {/* Timing & Mode Controls */}
        <div className={styles.fieldRow}>
          <label className={styles.field}>
            FPS mặc định
            <select
              className={styles.selectSm}
              value={activeSequence.fps}
              onChange={(e) => updateSequence(activeSequence.id, { fps: Number(e.target.value) })}
            >
              {FPS_PRESETS.map((fps) => (
                <option key={fps} value={fps}>
                  {fps} FPS ({Math.round(1000 / fps)}ms)
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            Chế độ phát
            <select
              className={styles.selectSm}
              value={activeSequence.playbackMode}
              onChange={(e) =>
                updateSequence(activeSequence.id, {
                  playbackMode: e.target.value as PlaybackMode,
                })
              }
            >
              <option value="FORWARD">Chạy xuôi (Từ đầu đến cuối)</option>
              <option value="REVERSE">Chạy ngược (Từ cuối về đầu)</option>
              <option value="PING_PONG">Qua lại (Ping-pong)</option>
            </select>
          </label>
          <label className={styles.field}>
            Chế độ lặp
            <select
              className={styles.selectSm}
              value={activeSequence.loopMode}
              onChange={(e) =>
                updateSequence(activeSequence.id, { loopMode: e.target.value as LoopMode })
              }
            >
              <option value="INFINITE">Lặp vô hạn</option>
              <option value="ONCE">Chạy 1 lần</option>
              <option value="CUSTOM">Số lần tùy chỉnh</option>
            </select>
          </label>
          {activeSequence.loopMode === 'CUSTOM' ? (
            <label className={styles.field}>
              Số lần lặp
              <input
                type="number"
                min={1}
                className={styles.inputSm}
                value={activeSequence.loopCount}
                onChange={(e) =>
                  updateSequence(activeSequence.id, {
                    loopCount: Math.max(1, Number(e.target.value) || 1),
                  })
                }
              />
            </label>
          ) : (
            <label className={styles.field}>
              Tốc độ ({playbackSpeed}x)
              <input
                type="range"
                min={0.25}
                max={2}
                step={0.25}
                value={playbackSpeed}
                onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
              />
            </label>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 11.5, alignItems: 'center' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <input
              type="checkbox"
              checked={showProcessed}
              onChange={(e) => setShowProcessed(e.target.checked)}
            />
            Đã xử lý
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <input
              type="checkbox"
              checked={onionSkin}
              onChange={(e) => setOnionSkin(e.target.checked)}
            />
            Onion Skin
          </label>
          <select
            className={styles.selectSm}
            style={{ width: 98 }}
            value={playerBg}
            onChange={(e) => setPlayerBg(e.target.value as typeof playerBg)}
          >
            <option value="CHECKERBOARD">Caro</option>
            <option value="WHITE">Trắng</option>
            <option value="BLACK">Đen</option>
          </select>
          <input
            type="range"
            min={0.5}
            max={3}
            step={0.25}
            value={playerZoom}
            onChange={(e) => setPlayerZoom(Number(e.target.value))}
            style={{ width: 65 }}
            title="Player Zoom"
          />
        </div>

        {/* Interactive Motion Test */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={motionTestEnabled}
              onChange={(e) => setMotionTestEnabled(e.target.checked)}
            />
            Kiểm thử chuyển động
          </label>
          {motionTestEnabled ? (
            <div style={{ display: 'flex', gap: 4 }}>
              <select
                className={styles.selectSm}
                style={{ width: 118 }}
                value={motionTestState}
                onChange={(e) =>
                  setMotionTestState(e.target.value as 'IDLE' | 'WALK' | 'RUN' | 'JUMP')
                }
              >
                <option value="IDLE">Đứng yên (Tại chỗ)</option>
                <option value="WALK">Đi bộ</option>
                <option value="RUN">Chạy nhanh</option>
                <option value="JUMP">Nhảy (Vòng cung)</option>
              </select>
              {motionTestState === 'WALK' || motionTestState === 'RUN' ? (
                <select
                  className={styles.selectSm}
                  style={{ width: 108 }}
                  value={motionDirection}
                  onChange={(e) => setMotionDirection(e.target.value as 'LTR' | 'RTL')}
                  aria-label="Hướng di chuyển"
                >
                  <option value="LTR">Trái → Phải</option>
                  <option value="RTL">Phải → Trái</option>
                </select>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      {/* Timeline Strip */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionTitle}>
          <span>Timeline ({activeSequence.items.length})</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <select
              className={styles.selectSm}
              style={{ width: 115, height: 24, fontSize: 11 }}
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  addGroupToSequence(activeSequence.id, e.target.value);
                  toast.success('Added group frames to timeline.');
                }
              }}
            >
              <option value="">+ Thêm nhóm...</option>
              {animationGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => reverseSequenceItems(activeSequence.id)}
            >
              Đảo ngược
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => clearSequenceItems(activeSequence.id)}
            >
              Xóa hết
            </Button>
          </div>
        </div>

        <div className={styles.timelineStrip} data-testid="animation-timeline-strip">
          {activeSequence.items.map((item, idx) => {
            const frame = frameMap.get(item.frameId);
            const isActive = playbackState.activeItem?.id === item.id;
            return (
              <div
                key={item.id}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIndex !== null && dragIndex !== idx) {
                    reorderTimelineItems(activeSequence.id, dragIndex, idx);
                  }
                  setDragIndex(null);
                }}
                className={`${styles.timelineCard} ${isActive ? styles.activeStep : ''}`}
                data-testid={`timeline-item-${idx}`}
              >
                <div
                  className={`${styles.thumbWrap} ${styles.checkerboard}`}
                  style={{ height: 48 }}
                >
                  {frame?.thumbnailUrl ? (
                    <img src={frame.thumbnailUrl} alt={frame.displayName} />
                  ) : null}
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
                  {frame?.displayName ?? item.frameId}
                </div>
                <input
                  type="number"
                  min={10}
                  step={10}
                  className={styles.inputSm}
                  style={{ height: 22, fontSize: 10.5, padding: '0 4px' }}
                  value={item.durationMs}
                  onChange={(e) =>
                    updateTimelineItemDuration(
                      activeSequence.id,
                      item.id,
                      Number(e.target.value) || 80,
                    )
                  }
                  title="Duration (ms)"
                />
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <button
                    type="button"
                    onClick={() => moveTimelineItem(activeSequence.id, item.id, -1)}
                    aria-label="Dịch trái"
                    disabled={idx === 0}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 1 }}
                  >
                    <ChevronLeft size={11} />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateTimelineItem(activeSequence.id, item.id)}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 1 }}
                    title="Duplicate item"
                  >
                    <Copy size={11} />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeTimelineItem(activeSequence.id, item.id)}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 1, color: 'var(--brand-danger)' }}
                    title="Remove item"
                  >
                    <Trash2 size={11} />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveTimelineItem(activeSequence.id, item.id, 1)}
                    aria-label="Dịch phải"
                    disabled={idx === activeSequence.items.length - 1}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 1 }}
                  >
                    <ChevronRight size={11} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
