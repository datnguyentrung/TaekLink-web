import {
  useCallback,
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  getCachedImageSync,
  loadCachedImage,
  prefersReducedMotion,
} from '../runtime/lifecycle';
import {
  computeDepthScale,
  computeLobbyStageLayout,
  createInitialLobbyStageState,
  handleLobbyPointerCancel,
  handleLobbyPointerDown,
  handleLobbyPointerMove,
  handleLobbyPointerUp,
  sampleLobbyPose,
  screenToFloorClamped,
  stepLobbyStage,
  triggerLobbyJump,
  type LobbyStageLayout,
} from '../runtime/lobby-stage-sim';
import { GridSpriteSheet } from '../runtime/sprite-frames';

export interface LobbyMascotStageProps {
  skinFilter: string;
  onMascotTap: () => void;
}

const SHEET_URL = '/game/adventure/tbot-climb-sheet.png';
const FALLBACK_SPRITE_URL = '/game/adventure/tbot.webp';

export function LobbyMascotStage({
  skinFilter,
  onMascotTap,
}: LobbyMascotStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef(createInitialLobbyStageState());
  const layoutRef = useRef<LobbyStageLayout>(computeLobbyStageLayout(300, 140));
  const sheetRef = useRef<GridSpriteSheet | null>(null);
  const skinFilterRef = useRef(skinFilter);
  const onTapRef = useRef(onMascotTap);
  const activePointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    skinFilterRef.current = skinFilter;
  }, [skinFilter]);

  useEffect(() => {
    onTapRef.current = onMascotTap;
  }, [onMascotTap]);

  useEffect(() => {
    sheetRef.current = new GridSpriteSheet(SHEET_URL, 4, 3, 0);
    void loadCachedImage(FALLBACK_SPRITE_URL);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cssW = Math.floor(rect.width);
      const cssH = Math.floor(rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      layoutRef.current = computeLobbyStageLayout(cssW, cssH);
    };

    syncSize();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => syncSize())
        : null;
    ro?.observe(container);

    let rafId: number | null = null;
    let lastMs = performance.now();

    const tick = (nowMs: number) => {
      const dtSec = Math.max(0, (nowMs - lastMs) / 1000);
      lastMs = nowMs;

      const layout = layoutRef.current;
      const sim = simRef.current;
      stepLobbyStage(sim, dtSec, nowMs, layout);

      const reduced = prefersReducedMotion();
      const pose = sampleLobbyPose(sim, layout, reduced);

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, layout.width, layout.height);

      // Subtle walk destination marker/ripple on the open dojo floor
      if (pose.targetScreen) {
        const targetFloor = screenToFloorClamped(
          pose.targetScreen.x,
          pose.targetScreen.y,
          layout
        );
        const targetDepth = computeDepthScale(targetFloor.fy);
        const pulse = reduced ? 1 : 0.88 + 0.12 * Math.sin(nowMs * 0.012);
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
        ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(
          pose.targetScreen.x,
          pose.targetScreen.y,
          11 * targetDepth * pulse,
          4.8 * targetDepth * pulse,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Ground shadow under character's feet
      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 23, 0.58)';
      ctx.beginPath();
      ctx.ellipse(
        pose.shadowX,
        pose.shadowY,
        15 * pose.depthScale * pose.shadowScale,
        5.8 * pose.depthScale * pose.shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();

      // Character sprite (reusing GridSpriteSheet from runtime/sprite-frames.ts)
      ctx.save();
      ctx.translate(pose.screenX, pose.screenY);
      ctx.rotate(pose.rotation);
      ctx.scale(pose.facing * pose.scaleX, pose.scaleY);
      const activeFilter = skinFilterRef.current;
      if (activeFilter && activeFilter !== 'none') {
        ctx.filter = activeFilter;
      }

      const drewSheet =
        sheetRef.current?.drawFrame(
          ctx,
          pose.frameIndex,
          0,
          0,
          pose.charHeight,
          1
        ) ?? false;

      if (!drewSheet) {
        const fallbackImg = getCachedImageSync(FALLBACK_SPRITE_URL);
        if (
          fallbackImg &&
          fallbackImg.naturalWidth > 0 &&
          fallbackImg.naturalHeight > 0
        ) {
          const drawW =
            (pose.charHeight * fallbackImg.naturalWidth) /
            fallbackImg.naturalHeight;
          ctx.drawImage(
            fallbackImg,
            -drawW / 2,
            -pose.charHeight,
            drawW,
            pose.charHeight
          );
        }
      }
      ctx.restore();
      ctx.restore();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, []);

  const toLocalPoint = useCallback((e: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }, []);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== null) return;
      activePointerIdRef.current = e.pointerId;
      const pt = toLocalPoint(e);
      handleLobbyPointerDown(
        simRef.current,
        pt.x,
        pt.y,
        performance.now(),
        layoutRef.current
      );
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer events without active capture
      }
    },
    [toLocalPoint]
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      const pt = toLocalPoint(e);
      handleLobbyPointerMove(simRef.current, pt.x, pt.y, layoutRef.current);
    },
    [toLocalPoint]
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      activePointerIdRef.current = null;
      const pt = toLocalPoint(e);
      const { tappedCharacter } = handleLobbyPointerUp(
        simRef.current,
        pt.x,
        pt.y,
        performance.now(),
        layoutRef.current
      );
      if (tappedCharacter) {
        onTapRef.current();
      }
    },
    [toLocalPoint]
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      activePointerIdRef.current = null;
      handleLobbyPointerCancel(simRef.current);
    },
    []
  );

  const onKeyDown = useCallback((e: ReactKeyboardEvent<HTMLCanvasElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      triggerLobbyJump(simRef.current);
      onTapRef.current();
    }
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative flex min-h-0 w-full min-w-0 max-w-full flex-1 items-center justify-center overflow-hidden"
    >
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="button"
        data-testid="lobby-mascot-stage"
        aria-label="Sân võ đường TBot: chạm sàn để di chuyển, chạm TBot để nhảy"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={onKeyDown}
        className="block max-w-full touch-none select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
      />
    </div>
  );
}
