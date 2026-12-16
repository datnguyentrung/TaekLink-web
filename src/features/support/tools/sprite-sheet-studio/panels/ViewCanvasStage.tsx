import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  Compass,
  Footprints,
  Maximize2,
  Minimize2,
  Mountain,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { renderProcessedFrame } from '../core/normalization/frame-pipeline';
import {
  createInitialViewCharacterState,
  isoToScreen,
  screenToIso,
  stepViewSimulation,
  type ViewCharacterState,
  type ViewKeyboardInput,
} from '../core/view/view-simulation';
import { useSpriteStudioStore } from '../state/useSpriteStudioStore';
import type { ActionDirectionKey, AnimationSequence } from '../types/studio.types';
import styles from '../styles/studio.module.scss';

interface HudReadout {
  activeActionId: string | null;
  activeActionName: string;
  x: number;
  y: number;
  directionKey: ActionDirectionKey;
  grounded: boolean;
}

interface ViewCanvasStageProps {
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

export function ViewCanvasStage({
  isFullscreen = false,
  onToggleFullscreen,
}: ViewCanvasStageProps) {
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderedCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());

  const charStateRef = useRef<ViewCharacterState>(createInitialViewCharacterState());
  const cameraRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const keysRef = useRef<ViewKeyboardInput>({});
  const pendingTargetRef = useRef<{ x: number; y: number } | null>(null);
  const pendingJumpRef = useRef<boolean>(false);
  const pendingActionIdRef = useRef<string | null>(null);
  const preferredMoveRoleRef = useRef<'WALK' | 'RUN'>('WALK');

  const [preferredMoveRole, setPreferredMoveRole] = useState<'WALK' | 'RUN'>('WALK');
  const [hud, setHud] = useState<HudReadout>({
    activeActionId: null,
    activeActionName: 'Idle',
    x: 0,
    y: 0,
    directionKey: 'DEFAULT',
    grounded: true,
  });

  const sourceImage = useSpriteStudioStore((s) => s.sourceImage);
  const frames = useSpriteStudioStore((s) => s.frames);
  const sequences = useSpriteStudioStore((s) => s.sequences);
  const viewConfig = useSpriteStudioStore((s) => s.viewConfig);
  const alphaConfig = useSpriteStudioStore((s) => s.alphaConfig);
  const bgRemovalConfig = useSpriteStudioStore((s) => s.bgRemovalConfig);
  const alignmentConfig = useSpriteStudioStore((s) => s.alignmentConfig);
  const outputConfig = useSpriteStudioStore((s) => s.outputConfig);
  const updateViewConfig = useSpriteStudioStore((s) => s.updateViewConfig);

  useEffect(() => {
    preferredMoveRoleRef.current = preferredMoveRole;
  }, [preferredMoveRole]);

  // Clear cached rendered frames whenever source image, frames, or processing configs change
  useEffect(() => {
    renderedCacheRef.current.clear();
  }, [sourceImage, frames, alphaConfig, bgRemovalConfig, alignmentConfig, outputConfig]);

  const resetPosition = useCallback(() => {
    charStateRef.current = createInitialViewCharacterState();
    cameraRef.current = { x: 0, y: 0 };
    pendingTargetRef.current = null;
    pendingJumpRef.current = false;
    pendingActionIdRef.current = null;
  }, []);

  // Reset character when switching between Platformer and Isometric so coordinates stay centered
  useEffect(() => {
    resetPosition();
  }, [viewConfig.viewType, resetPosition]);

  const triggerQuickAction = useCallback((seq: AnimationSequence) => {
    if (seq.actionRole === 'JUMP') {
      pendingJumpRef.current = true;
      return;
    }
    if (seq.actionRole === 'RUN') {
      setPreferredMoveRole('RUN');
    } else if (seq.actionRole === 'WALK') {
      setPreferredMoveRole('WALK');
    }
    pendingActionIdRef.current = seq.id;
  }, []);

  // Keyboard listener (WASD / Arrow keys / Space / 1-9 hotkeys)
  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;

      switch (e.code) {
        case 'ArrowLeft':
        case 'KeyA':
          keysRef.current.left = true;
          e.preventDefault();
          return;
        case 'ArrowRight':
        case 'KeyD':
          keysRef.current.right = true;
          e.preventDefault();
          return;
        case 'ArrowUp':
        case 'KeyW':
          keysRef.current.up = true;
          e.preventDefault();
          return;
        case 'ArrowDown':
        case 'KeyS':
          keysRef.current.down = true;
          e.preventDefault();
          return;
        case 'Space':
          keysRef.current.jump = true;
          pendingJumpRef.current = true;
          e.preventDefault();
          return;
        default:
          break;
      }

      if (e.code.startsWith('Digit') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const digit = Number(e.code.replace('Digit', ''));
        if (digit >= 1 && digit <= 9) {
          const seqs = useSpriteStudioStore.getState().sequences;
          const seq = seqs[digit - 1];
          if (seq) {
            triggerQuickAction(seq);
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'ArrowLeft':
        case 'KeyA':
          keysRef.current.left = false;
          return;
        case 'ArrowRight':
        case 'KeyD':
          keysRef.current.right = false;
          return;
        case 'ArrowUp':
        case 'KeyW':
          keysRef.current.up = false;
          return;
        case 'ArrowDown':
        case 'KeyS':
          keysRef.current.down = false;
          return;
        case 'Space':
          keysRef.current.jump = false;
          return;
        default:
          break;
      }
    };

    const onBlur = () => {
      keysRef.current = {};
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [triggerQuickAction]);

  // 60fps simulation & render loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let lastHudSync = 0;

    const getCachedFrameCanvas = (frameId: string): HTMLCanvasElement | null => {
      const store = useSpriteStudioStore.getState();
      if (!store.sourceImage) return null;

      const cached = renderedCacheRef.current.get(frameId);
      if (cached) return cached;

      const frame = store.frames.find((f) => f.id === frameId);
      if (!frame) return null;

      const rendered = renderProcessedFrame(
        store.sourceImage.rgba,
        store.sourceImage.width,
        store.sourceImage.height,
        frame.sourceRect,
        {
          mode: 'PROCESSED',
          alphaConfig: store.alphaConfig,
          bgRemovalConfig: store.bgRemovalConfig,
          alignmentConfig: store.alignmentConfig,
          outputConfig: store.outputConfig,
          transform: frame.transform,
        },
      );

      const offscreen = document.createElement('canvas');
      offscreen.width = rendered.width;
      offscreen.height = rendered.height;
      const octx = offscreen.getContext('2d');
      octx?.putImageData(
        new ImageData(new Uint8ClampedArray(rendered.rgba), rendered.width, rendered.height),
        0,
        0,
      );
      renderedCacheRef.current.set(frameId, offscreen);
      return offscreen;
    };

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const store = useSpriteStudioStore.getState();
      const cfg = store.viewConfig;
      const seqs = store.sequences;

      const setTarget = pendingTargetRef.current;
      const triggerJump = pendingJumpRef.current;
      const triggerActionId = pendingActionIdRef.current;
      pendingTargetRef.current = null;
      pendingJumpRef.current = false;
      pendingActionIdRef.current = null;

      const stepResult = stepViewSimulation(charStateRef.current, {
        dtSec,
        config: cfg,
        sequences: seqs,
        keyboard: keysRef.current,
        setTarget,
        triggerJump,
        triggerActionId,
        preferredMoveRole: preferredMoveRoleRef.current,
      });

      charStateRef.current = stepResult.state;
      const state = stepResult.state;
      const resolved = stepResult.resolved;

      // Update camera follow
      const targetCamX = cfg.cameraFollow
        ? cfg.viewType === 'PLATFORMER'
          ? state.x
          : isoToScreen(state.x, state.y).sx
        : 0;
      const targetCamY = cfg.cameraFollow
        ? cfg.viewType === 'PLATFORMER'
          ? state.y * 0.35
          : isoToScreen(state.x, state.y).sy
        : 0;
      const lerp = 1 - Math.exp(-8 * dtSec);
      cameraRef.current.x += (targetCamX - cameraRef.current.x) * lerp;
      cameraRef.current.y += (targetCamY - cameraRef.current.y) * lerp;

      // Render canvas
      const canvas = canvasRef.current;
      const wrap = canvasWrapRef.current;
      if (canvas && wrap) {
        const dpr = window.devicePixelRatio || 1;
        const cw = wrap.clientWidth;
        const ch = wrap.clientHeight;
        if (cw > 0 && ch > 0) {
          const targetW = Math.round(cw * dpr);
          const targetH = Math.round(ch * dpr);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, cw, ch);

            const zoom = Math.max(0.25, cfg.zoom || 1);
            const camX = cameraRef.current.x;
            const camY = cameraRef.current.y;

            let charSx = cw / 2;
            let charSy = ch / 2;

            if (cfg.viewType === 'PLATFORMER') {
              const groundScreenY = ch * 0.76;
              const worldToScreenX = (wx: number) => cw / 2 + (wx - camX) * zoom;
              const worldToScreenY = (wy: number) => groundScreenY - (wy - camY) * zoom;

              // Subtle sky-to-ground backdrop
              const skyGrad = ctx.createLinearGradient(0, 0, 0, ch);
              skyGrad.addColorStop(0, '#131722');
              skyGrad.addColorStop(1, '#1b2232');
              ctx.fillStyle = skyGrad;
              ctx.fillRect(0, 0, cw, ch);

              const groundYLine = worldToScreenY(0);

              // Ground fill
              ctx.fillStyle = '#141b24';
              ctx.fillRect(0, groundYLine, cw, Math.max(0, ch - groundYLine));

              // Platformer Grid
              if (cfg.showGrid) {
                const step = 50;
                const minWorldX = Math.floor((camX - cw / (2 * zoom)) / step) * step;
                const maxWorldX = Math.ceil((camX + cw / (2 * zoom)) / step) * step;
                const maxWorldY = Math.ceil((groundScreenY / zoom + camY) / step) * step;

                ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                for (let wx = minWorldX; wx <= maxWorldX; wx += step) {
                  const sx = worldToScreenX(wx);
                  ctx.moveTo(sx, 0);
                  ctx.lineTo(sx, ch);
                }
                for (let wy = step; wy <= maxWorldY; wy += step) {
                  const sy = worldToScreenY(wy);
                  ctx.moveTo(0, sy);
                  ctx.lineTo(cw, sy);
                }
                ctx.stroke();

                // Center X=0 reference axis
                const originX = worldToScreenX(0);
                ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
                ctx.beginPath();
                ctx.moveTo(originX, 0);
                ctx.lineTo(originX, groundYLine);
                ctx.stroke();
              }

              // Ground horizon line
              ctx.strokeStyle = '#10a37f';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(0, groundYLine);
              ctx.lineTo(cw, groundYLine);
              ctx.stroke();

              // Jumpable platform blocks
              for (const block of cfg.platforms) {
                const bx = worldToScreenX(block.x);
                const by = worldToScreenY(block.y);
                const bw = block.width * zoom;
                const bh = Math.max(6, block.height * zoom);

                ctx.fillStyle = 'rgba(30, 41, 59, 0.92)';
                ctx.fillRect(bx, by, bw, bh);

                ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
                ctx.lineWidth = 1;
                ctx.strokeRect(bx, by, bw, bh);

                // Top landing surface highlight
                ctx.fillStyle = '#38bdf8';
                ctx.fillRect(bx, by, bw, Math.max(2, 3 * zoom));
              }

              // Path A -> B and target marker
              if (cfg.showPath && state.isMovingToTarget && state.targetX !== null) {
                const ax = worldToScreenX(state.x);
                const ay = worldToScreenY(state.y);
                const tx = worldToScreenX(state.targetX);
                const ty = worldToScreenY(0);

                ctx.save();
                ctx.strokeStyle = '#f59e0b';
                ctx.lineWidth = 2;
                ctx.setLineDash([6, 5]);
                ctx.beginPath();
                ctx.moveTo(ax, ay);
                ctx.lineTo(tx, ty);
                ctx.stroke();
                ctx.setLineDash([]);

                const pulse = 6 + Math.sin(now / 140) * 2.5;
                ctx.strokeStyle = '#fbbf24';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(tx, ty, pulse, 0, Math.PI * 2);
                ctx.stroke();

                ctx.fillStyle = '#f59e0b';
                ctx.beginPath();
                ctx.arc(tx, ty, 3, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
              }

              charSx = worldToScreenX(state.x);
              charSy = worldToScreenY(state.y);

              // Drop shadow on supporting surface below character
              if (cfg.showShadow) {
                let surfaceY = 0;
                for (const block of cfg.platforms) {
                  if (
                    state.x >= block.x &&
                    state.x <= block.x + block.width &&
                    block.y <= state.y + 1 &&
                    block.y > surfaceY
                  ) {
                    surfaceY = block.y;
                  }
                }
                const heightAbove = Math.max(0, state.y - surfaceY);
                const shadowFactor = Math.max(0.35, 1 - heightAbove / 260);
                const shadowSy = worldToScreenY(surfaceY);

                ctx.save();
                ctx.fillStyle = `rgba(0, 0, 0, ${(0.42 * shadowFactor).toFixed(3)})`;
                ctx.beginPath();
                ctx.ellipse(
                  charSx,
                  shadowSy + 1,
                  24 * zoom * shadowFactor,
                  6 * zoom * shadowFactor,
                  0,
                  0,
                  Math.PI * 2,
                );
                ctx.fill();
                ctx.restore();
              }
            } else {
              // ISOMETRIC (2:1 diamond floor grid)
              ctx.fillStyle = '#121621';
              ctx.fillRect(0, 0, cw, ch);

              const isoPointToScreen = (ix: number, iy: number) => {
                const p = isoToScreen(ix, iy);
                return {
                  sx: cw / 2 + (p.sx - camX) * zoom,
                  sy: ch / 2 + (p.sy - camY) * zoom,
                };
              };

              if (cfg.showGrid) {
                const tileSize = 64;
                const centerIso = screenToIso(camX, camY);
                const baseIx = Math.round(centerIso.ix / tileSize) * tileSize;
                const baseIy = Math.round(centerIso.iy / tileSize) * tileSize;
                const range = 14;

                const minIx = baseIx - range * tileSize;
                const maxIx = baseIx + range * tileSize;
                const minIy = baseIy - range * tileSize;
                const maxIy = baseIy + range * tileSize;

                ctx.lineWidth = 1;
                for (let ix = minIx; ix <= maxIx; ix += tileSize) {
                  const p1 = isoPointToScreen(ix, minIy);
                  const p2 = isoPointToScreen(ix, maxIy);
                  ctx.strokeStyle =
                    ix === 0 ? 'rgba(16, 163, 127, 0.45)' : 'rgba(148, 163, 184, 0.16)';
                  ctx.beginPath();
                  ctx.moveTo(p1.sx, p1.sy);
                  ctx.lineTo(p2.sx, p2.sy);
                  ctx.stroke();
                }

                for (let iy = minIy; iy <= maxIy; iy += tileSize) {
                  const p1 = isoPointToScreen(minIx, iy);
                  const p2 = isoPointToScreen(maxIx, iy);
                  ctx.strokeStyle =
                    iy === 0 ? 'rgba(56, 189, 248, 0.45)' : 'rgba(148, 163, 184, 0.16)';
                  ctx.beginPath();
                  ctx.moveTo(p1.sx, p1.sy);
                  ctx.lineTo(p2.sx, p2.sy);
                  ctx.stroke();
                }
              }

              const charScreen = isoPointToScreen(state.x, state.y);
              charSx = charScreen.sx;
              charSy = charScreen.sy - state.z * zoom;

              // Path A -> B and target diamond marker
              if (
                cfg.showPath &&
                state.isMovingToTarget &&
                state.targetX !== null &&
                state.targetY !== null
              ) {
                const targetScreen = isoPointToScreen(state.targetX, state.targetY);
                ctx.save();
                ctx.strokeStyle = '#f59e0b';
                ctx.lineWidth = 2;
                ctx.setLineDash([6, 5]);
                ctx.beginPath();
                ctx.moveTo(charScreen.sx, charScreen.sy);
                ctx.lineTo(targetScreen.sx, targetScreen.sy);
                ctx.stroke();
                ctx.setLineDash([]);

                const pulse = 9 + Math.sin(now / 140) * 3;
                ctx.strokeStyle = '#fbbf24';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(targetScreen.sx, targetScreen.sy - pulse * 0.5);
                ctx.lineTo(targetScreen.sx + pulse, targetScreen.sy);
                ctx.lineTo(targetScreen.sx, targetScreen.sy + pulse * 0.5);
                ctx.lineTo(targetScreen.sx - pulse, targetScreen.sy);
                ctx.closePath();
                ctx.stroke();

                ctx.fillStyle = '#f59e0b';
                ctx.beginPath();
                ctx.arc(targetScreen.sx, targetScreen.sy, 3, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
              }

              // Drop shadow on floor below character (shrinks with jump height z)
              if (cfg.showShadow) {
                const shadowFactor = Math.max(0.35, 1 - state.z / 260);
                ctx.save();
                ctx.fillStyle = `rgba(0, 0, 0, ${(0.42 * shadowFactor).toFixed(3)})`;
                ctx.beginPath();
                ctx.ellipse(
                  charScreen.sx,
                  charScreen.sy + 2,
                  22 * zoom * shadowFactor,
                  10 * zoom * shadowFactor,
                  0,
                  0,
                  Math.PI * 2,
                );
                ctx.fill();
                ctx.restore();
              }
            }

            // Draw character sprite frame (or placeholder when no frames exist)
            const frameCanvas = resolved.frameId
              ? getCachedFrameCanvas(resolved.frameId)
              : null;

            const drawX = charSx + resolved.offsetX * zoom;
            const drawY = charSy + resolved.offsetY * zoom;

            if (frameCanvas) {
              const finalScale = Math.max(0.1, resolved.scale) * zoom;
              const drawW = frameCanvas.width * finalScale;
              const drawH = frameCanvas.height * finalScale;

              ctx.save();
              ctx.translate(drawX, drawY);
              if (resolved.flipX) {
                ctx.scale(-1, 1);
              }
              ctx.imageSmoothingEnabled = finalScale < 1;
              // In Isometric, auto-offset down by half the cut cell height so the sprite is centered on (charSx, charSy);
              // in Platformer, keep bottom-aligned (-drawH) so feet rest on the ground/platforms.
              const anchorOffsetY = cfg.viewType === 'ISOMETRIC' ? -drawH / 2 : -drawH;
              ctx.drawImage(frameCanvas, -drawW / 2, anchorOffsetY, drawW, drawH);
              ctx.restore();
            } else {
              // Fallback placeholder avatar so users can still test Platformer/Isometric movement
              const h = 54 * zoom;
              const w = 28 * zoom;
              ctx.save();
              ctx.translate(drawX, drawY);
              ctx.fillStyle = 'rgba(215, 17, 19, 0.25)';
              ctx.strokeStyle = '#ef4444';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.roundRect(-w / 2, -h, w, h, 8 * zoom);
              ctx.fill();
              ctx.stroke();

              // Facing arrow indicator
              const dir = resolved.flipX ? -1 : 1;
              ctx.fillStyle = '#f8fafc';
              ctx.beginPath();
              ctx.arc(dir * 5 * zoom, -h * 0.72, 3 * zoom, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
          }
        }
      }

      // Throttle React HUD state updates (~12Hz) to keep 60fps canvas silky smooth
      if (now - lastHudSync > 80) {
        lastHudSync = now;
        setHud({
          activeActionId: state.activeActionId,
          activeActionName: resolved.sequence?.name ?? state.activeActionRole,
          x: Math.round(state.x),
          y: Math.round(state.y),
          directionKey: state.directionKey,
          grounded: state.grounded,
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const cw = rect.width;
    const ch = rect.height;
    const zoom = Math.max(0.25, viewConfig.zoom || 1);
    const camX = cameraRef.current.x;
    const camY = cameraRef.current.y;

    if (viewConfig.viewType === 'PLATFORMER') {
      const worldX = (cx - cw / 2) / zoom + camX;
      pendingTargetRef.current = { x: worldX, y: 0 };
    } else {
      const relSx = (cx - cw / 2) / zoom + camX;
      const relSy = (cy - ch / 2) / zoom + camY;
      const iso = screenToIso(relSx, relSy);
      pendingTargetRef.current = { x: iso.ix, y: iso.iy };
    }
  };

  return (
    <div className={styles.viewStageRoot} data-testid="view-canvas-stage">
      {/* Top HUD */}
      <div className={styles.viewHudTop}>
        <div className={styles.viewHudGroup}>
          <div className={styles.modeToggleGroup}>
            <button
              type="button"
              className={`${styles.modeToggleBtn} ${
                viewConfig.viewType === 'PLATFORMER' ? styles.active : ''
              }`}
              onClick={() => updateViewConfig({ viewType: 'PLATFORMER' })}
              data-testid="view-mode-platformer-btn"
            >
              <Mountain size={12} />
              Platformer
            </button>
            <button
              type="button"
              className={`${styles.modeToggleBtn} ${
                viewConfig.viewType === 'ISOMETRIC' ? styles.active : ''
              }`}
              onClick={() => updateViewConfig({ viewType: 'ISOMETRIC' })}
              data-testid="view-mode-isometric-btn"
            >
              <Box size={12} />
              Isometric
            </button>
          </div>

          <div className={styles.modeToggleGroup}>
            <button
              type="button"
              className={`${styles.modeToggleBtn} ${
                preferredMoveRole === 'WALK' ? styles.active : ''
              }`}
              onClick={() => setPreferredMoveRole('WALK')}
              title="Dùng Action Walk khi di chuyển"
            >
              <Footprints size={11} />
              Walk
            </button>
            <button
              type="button"
              className={`${styles.modeToggleBtn} ${
                preferredMoveRole === 'RUN' ? styles.active : ''
              }`}
              onClick={() => setPreferredMoveRole('RUN')}
              title="Dùng Action Run khi di chuyển"
            >
              Run
            </button>
          </div>
        </div>

        <div className={styles.viewHudGroup}>
          <label className={styles.viewHudToggle}>
            <input
              type="checkbox"
              checked={viewConfig.showGrid}
              onChange={(e) => updateViewConfig({ showGrid: e.target.checked })}
            />
            Lưới
          </label>
          <label className={styles.viewHudToggle}>
            <input
              type="checkbox"
              checked={viewConfig.showShadow}
              onChange={(e) => updateViewConfig({ showShadow: e.target.checked })}
            />
            Bóng đổ
          </label>
          <label className={styles.viewHudToggle}>
            <input
              type="checkbox"
              checked={viewConfig.showPath}
              onChange={(e) => updateViewConfig({ showPath: e.target.checked })}
            />
            Đường đi
          </label>
          <label className={styles.viewHudToggle}>
            <input
              type="checkbox"
              checked={viewConfig.cameraFollow}
              onChange={(e) => updateViewConfig({ cameraFollow: e.target.checked })}
            />
            Camera bám
          </label>

          <button
            type="button"
            className={styles.viewActionBtn}
            onClick={() =>
              updateViewConfig({ zoom: Math.max(0.4, Number((viewConfig.zoom - 0.2).toFixed(2))) })
            }
            aria-label="Thu nhỏ View"
            title="Thu nhỏ"
          >
            <ZoomOut size={12} />
          </button>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, minWidth: 36, textAlign: 'center' }}>
            {Math.round(viewConfig.zoom * 100)}%
          </span>
          <button
            type="button"
            className={styles.viewActionBtn}
            onClick={() =>
              updateViewConfig({ zoom: Math.min(3, Number((viewConfig.zoom + 0.2).toFixed(2))) })
            }
            aria-label="Phóng to View"
            title="Phóng to"
          >
            <ZoomIn size={12} />
          </button>

          <button
            type="button"
            className={styles.viewActionBtn}
            onClick={resetPosition}
            data-testid="view-reset-pos-btn"
          >
            <RotateCcw size={12} />
            Đặt lại vị trí
          </button>

          {onToggleFullscreen ? (
            <button
              type="button"
              className={`${styles.viewActionBtn} ${isFullscreen ? styles.active : ''}`}
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Thoát toàn màn hình (Esc)' : 'Mở toàn màn hình'}
              data-testid="view-fullscreen-btn"
            >
              {isFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
              {isFullscreen ? 'Thu nhỏ' : 'Toàn màn hình'}
            </button>
          ) : null}
        </div>
      </div>

      {/* Interactive 60fps Canvas */}
      <div
        ref={canvasWrapRef}
        className={styles.viewCanvasWrap}
        onWheel={(e) => {
          const factor = e.deltaY < 0 ? 1.1 : 0.9;
          const nextZoom = Math.max(0.4, Math.min(3, Number((viewConfig.zoom * factor).toFixed(2))));
          updateViewConfig({ zoom: nextZoom });
        }}
      >
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          style={{ width: '100%', height: '100%', display: 'block', cursor: 'pointer' }}
          data-testid="view-stage-canvas"
        />

        {frames.length === 0 ? (
          <div
            style={{
              position: 'absolute',
              top: 12,
              left: 12,
              padding: '6px 10px',
              borderRadius: 6,
              backgroundColor: 'rgba(15, 23, 42, 0.82)',
              border: '1px solid rgba(148, 163, 184, 0.25)',
              fontSize: 11.5,
              color: '#cbd5e1',
              pointerEvents: 'none',
            }}
          >
            Chưa có frame nào. Hãy cắt ảnh trước hoặc kéo-thả frame vào Action ở tab Chế độ View.
          </div>
        ) : null}
      </div>

      {/* Bottom HUD: Quick-test Action buttons & Status */}
      <div className={styles.viewHudBottom}>
        <div className={styles.viewHudGroup}>
          {sequences.map((seq, idx) => {
            const isActive = hud.activeActionId === seq.id;
            return (
              <button
                key={seq.id}
                type="button"
                className={`${styles.viewActionBtn} ${isActive ? styles.active : ''}`}
                onClick={() => triggerQuickAction(seq)}
                title={`Test Action: ${seq.name}${idx < 9 ? ` (Phím ${idx + 1})` : ''}`}
                data-testid={`view-quick-action-${idx}`}
              >
                {idx < 9 ? <span className={styles.viewHotkeyBadge}>{idx + 1}</span> : null}
                <span>{seq.name}</span>
              </button>
            );
          })}
        </div>

        <div className={styles.viewStatusPill}>
          <span>Action: {hud.activeActionName}</span>
          <span>
            ({hud.x}, {hud.y})
          </span>
          {viewConfig.viewType === 'ISOMETRIC' ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <Compass size={11} />
              {hud.directionKey}
            </span>
          ) : null}
          <span style={{ opacity: 0.78 }}>
            Click: A→B • {viewConfig.viewType === 'PLATFORMER' ? 'A/D + Space: Nhảy' : 'WASD/Mũi tên + Space: Nhảy'} • 1-9: Action
          </span>
        </div>
      </div>
    </div>
  );
}
