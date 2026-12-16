import { describe, expect, it } from 'vitest';
import { COMBAT_ANIMATION_PROFILES } from '../boss/animation-pipeline.ts';
import {
  LOBBY_STAGE_CONFIG,
  computeDepthScale,
  computeLobbyStageLayout,
  createInitialLobbyStageState,
  floorToScreen,
  handleLobbyPointerCancel,
  handleLobbyPointerDown,
  handleLobbyPointerMove,
  handleLobbyPointerUp,
  isPointOnLobbyCharacter,
  sampleLobbyPose,
  screenToFloorClamped,
  stepLobbyStage,
} from '../runtime/lobby-stage-sim.ts';

describe('V7 Free 2.5D Lobby Stage Simulation', () => {
  it('spans full width & bottom third of stage and clamps/scales by depth', () => {
    const layout = computeLobbyStageLayout(360, 240);
    expect(layout.floorMinX).toBeLessThan(40);
    expect(layout.floorMaxX).toBeGreaterThan(320);
    expect(layout.floorTopY).toBeCloseTo(
      layout.height * LOBBY_STAGE_CONFIG.floorTopRatio,
      2
    );
    expect(layout.floorBottomY).toBeGreaterThan(layout.floorTopY);

    for (const [fx, fy] of [
      [0, 0],
      [0.25, 0.75],
      [0.8, 0.2],
      [1, 1],
    ] as const) {
      const scr = floorToScreen(fx, fy, layout);
      const back = screenToFloorClamped(scr.x, scr.y, layout);
      expect(back.fx).toBeCloseTo(fx, 5);
      expect(back.fy).toBeCloseTo(fy, 5);
    }

    const clamped = screenToFloorClamped(layout.width + 200, -100, layout);
    expect(clamped.fx).toBe(1);
    expect(clamped.fy).toBe(0);

    expect(computeDepthScale(0)).toBeLessThan(computeDepthScale(0.5));
    expect(computeDepthScale(0.5)).toBeLessThan(computeDepthScale(1));
  });

  it('walks across free 2.5D floor on tap outside character and stops in IDLE on arrival', () => {
    const layout = computeLobbyStageLayout(360, 240);
    const state = createInitialLobbyStageState();
    const startPose = sampleLobbyPose(state, layout, false);

    // Tap bottom-left floor well outside character hitbox
    const dest = floorToScreen(0.1, 0.9, layout);
    expect(isPointOnLobbyCharacter(state, dest.x, dest.y, layout)).toBe(false);

    handleLobbyPointerDown(state, dest.x, dest.y, 1000, layout);
    const up = handleLobbyPointerUp(state, dest.x, dest.y, 1060, layout);
    expect(up.tappedCharacter).toBe(false);
    expect(state.target).not.toBeNull();

    const runFrames = new Set<number>();
    let now = 1060;
    for (let i = 0; i < 60; i += 1) {
      now += 30;
      stepLobbyStage(state, 0.03, now, layout);
      const pose = sampleLobbyPose(state, layout, false);
      if (pose.mode === 'RUN') {
        runFrames.add(pose.frameIndex);
      }
    }

    expect(runFrames.has(1)).toBe(true);
    expect(runFrames.has(2)).toBe(true);
    expect(runFrames.has(3)).toBe(true);
    expect(state.facing).toBe(-1);
    expect(state.mode).toBe('IDLE');
    expect(state.target).toBeNull();

    const endPose = sampleLobbyPose(state, layout, false);
    expect(endPose.screenX).toBeLessThan(startPose.screenX);
    expect(endPose.depthScale).toBeGreaterThan(startPose.depthScale);
  });

  it('continuously follows pointer on press-and-hold / drag across the floor', () => {
    const layout = computeLobbyStageLayout(360, 240);
    const state = createInitialLobbyStageState();

    const charPos = sampleLobbyPose(state, layout, false);
    // Start dragging right from near character -> converts to floor walk without jumping
    handleLobbyPointerDown(state, charPos.screenX, charPos.screenY - 10, 2000, layout);
    const rightSide = floorToScreen(0.9, 0.2, layout);
    handleLobbyPointerMove(state, rightSide.x, rightSide.y, layout);

    expect(state.holdActivated).toBe(true);
    stepLobbyStage(state, 0.04, 2040, layout);
    expect(state.mode).toBe('RUN');
    expect(state.facing).toBe(1);

    const up = handleLobbyPointerUp(state, rightSide.x, rightSide.y, 2200, layout);
    expect(up.tappedCharacter).toBe(false);
    expect(state.z).toBe(0);

    handleLobbyPointerCancel(state);
    expect(state.pointerActive).toBe(false);
  });

  it('triggers normal jump on 1-tap of character (no FALL_PANIC)', () => {
    const layout = computeLobbyStageLayout(360, 240);
    const state = createInitialLobbyStageState();
    const charPose = sampleLobbyPose(state, layout, false);

    handleLobbyPointerDown(
      state,
      charPose.screenX,
      charPose.screenY - charPose.charHeight * 0.5,
      1000,
      layout
    );
    const up = handleLobbyPointerUp(
      state,
      charPose.screenX,
      charPose.screenY - charPose.charHeight * 0.5,
      1070,
      layout
    );

    expect(up.tappedCharacter).toBe(true);
    expect(state.jumpCount).toBe(1);
    expect(state.mode).toBe('JUMP');

    let sawFallPanic = false;
    let sawSettle5 = false;
    let now = 1070;
    for (let i = 0; i < 60; i += 1) {
      now += 20;
      stepLobbyStage(state, 0.02, now, layout);
      const pose = sampleLobbyPose(state, layout, false);
      if (pose.mode === 'FALL_PANIC') sawFallPanic = true;
      if (pose.mode === 'IDLE' && pose.frameIndex === 5) sawSettle5 = true;
    }

    expect(sawFallPanic).toBe(false);
    expect(sawSettle5).toBe(true);
    expect(state.jumpCount).toBe(0);
    expect(state.mode).toBe('IDLE');
    expect(sampleLobbyPose(state, layout, false).frameIndex).toBe(
      COMBAT_ANIMATION_PROFILES.IDLE.frameSequence[0]
    );
  });

  it('triggers higher jump and FALL_PANIC while falling on multi-tap, then resets on landing', () => {
    const layout = computeLobbyStageLayout(360, 240);
    const state = createInitialLobbyStageState();

    // 1st tap on character
    const p1 = sampleLobbyPose(state, layout, false);
    handleLobbyPointerDown(state, p1.screenX, p1.screenY - 20, 1000, layout);
    expect(
      handleLobbyPointerUp(state, p1.screenX, p1.screenY - 20, 1050, layout).tappedCharacter
    ).toBe(true);

    let now = 1050;
    for (let i = 0; i < 6; i += 1) {
      now += 20;
      stepLobbyStage(state, 0.02, now, layout);
    }
    const peakSingle = state.z;

    // 2nd tap while airborne (multi-tap)
    const p2 = sampleLobbyPose(state, layout, false);
    expect(isPointOnLobbyCharacter(state, p2.screenX, p2.screenY - 20, layout)).toBe(true);
    handleLobbyPointerDown(state, p2.screenX, p2.screenY - 20, now + 10, layout);
    expect(
      handleLobbyPointerUp(state, p2.screenX, p2.screenY - 20, now + 50, layout).tappedCharacter
    ).toBe(true);
    expect(state.jumpCount).toBe(2);

    let maxMultiZ = 0;
    let sawFallPanic = false;
    const panicFrames = new Set<number>();
    const panicRotations = new Set<number>();

    for (let i = 0; i < 80; i += 1) {
      now += 20;
      stepLobbyStage(state, 0.02, now, layout);
      if (state.z > maxMultiZ) maxMultiZ = state.z;
      const pose = sampleLobbyPose(state, layout, false);
      if (pose.mode === 'FALL_PANIC') {
        expect(state.vz).toBeLessThan(0);
        sawFallPanic = true;
        panicFrames.add(pose.frameIndex);
        panicRotations.add(Number(pose.rotation.toFixed(2)));
      }
    }

    expect(maxMultiZ).toBeGreaterThan(peakSingle);
    expect(sawFallPanic).toBe(true);
    expect(panicFrames.has(7) || panicFrames.has(8) || panicFrames.has(9)).toBe(true);
    expect(panicRotations.size).toBeGreaterThanOrEqual(2);

    // Resets cleanly upon landing
    expect(state.z).toBe(0);
    expect(state.jumpCount).toBe(0);
    expect(state.mode).toBe('IDLE');
  });

  it('keeps head inside compact 320x500 stage bounds and honors reducedMotion', () => {
    for (const compactH of [76, 96]) {
      const tight = computeLobbyStageLayout(300, compactH);
      const backState = createInitialLobbyStageState();
      backState.fx = 0.5;
      backState.fy = 0;
      const backPose = sampleLobbyPose(backState, tight, false);
      expect(backPose.screenY - backPose.charHeight).toBeGreaterThanOrEqual(0);
    }

    const tight = computeLobbyStageLayout(300, 96);
    const state = createInitialLobbyStageState();
    stepLobbyStage(state, 0.25, 250, tight);
    const reduced = sampleLobbyPose(state, tight, true);
    expect(reduced.scaleX).toBe(1);
    expect(reduced.scaleY).toBe(1);
    expect(reduced.rotation).toBe(0);
  });
});
