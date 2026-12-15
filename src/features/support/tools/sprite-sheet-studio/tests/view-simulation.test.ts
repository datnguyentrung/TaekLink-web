import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_VIEW_CONFIG } from '../constants/studio.constants';
import {
  applyEase,
  createInitialViewCharacterState,
  isoToScreen,
  resolveActiveAction,
  resolveDirectionKey,
  screenToIso,
  stepViewSimulation,
} from '../core/view/view-simulation';
import { useSpriteStudioStore } from '../state/useSpriteStudioStore';
import type { AnimationSequence, ViewEnvironmentConfig } from '../types/studio.types';

function makeSequence(
  id: string,
  overrides: Partial<AnimationSequence> = {},
): AnimationSequence {
  return {
    id,
    name: id,
    fps: 10,
    playbackMode: 'FORWARD',
    loopMode: 'INFINITE',
    loopCount: 1,
    items: [
      { id: `${id}_tl_1`, frameId: `${id}_f1`, durationMs: 100 },
      { id: `${id}_tl_2`, frameId: `${id}_f2`, durationMs: 100 },
    ],
    actionRole: 'CUSTOM',
    moveSpeedPxPerSec: 200,
    flipX: false,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    easing: 'LINEAR',
    direction: 'DEFAULT',
    ...overrides,
  };
}

function makeStandardSequences(): AnimationSequence[] {
  return [
    makeSequence('seq_idle', { actionRole: 'IDLE', moveSpeedPxPerSec: 0 }),
    makeSequence('seq_walk', { actionRole: 'WALK', moveSpeedPxPerSec: 200, easing: 'LINEAR' }),
    makeSequence('seq_jump', { actionRole: 'JUMP', moveSpeedPxPerSec: 200 }),
    makeSequence('seq_fall', { actionRole: 'FALL', moveSpeedPxPerSec: 200 }),
    makeSequence('seq_attack', {
      actionRole: 'ATTACK',
      loopMode: 'ONCE',
      items: [
        { id: 'atk_1', frameId: 'atk_f1', durationMs: 100 },
        { id: 'atk_2', frameId: 'atk_f2', durationMs: 100 },
      ],
    }),
  ];
}

function makeConfig(overrides: Partial<ViewEnvironmentConfig> = {}): ViewEnvironmentConfig {
  return {
    ...DEFAULT_VIEW_CONFIG,
    platforms: DEFAULT_VIEW_CONFIG.platforms.map((p) => ({ ...p })),
    ...overrides,
  };
}

describe('Isometric 2:1 Projection & Direction Resolution', () => {
  it('round-trips isoToScreen and screenToIso accurately', () => {
    const samples = [
      { ix: 0, iy: 0 },
      { ix: 120, iy: 40 },
      { ix: -85, iy: 170 },
      { ix: -64, iy: -96 },
    ];
    for (const s of samples) {
      const screen = isoToScreen(s.ix, s.iy);
      const back = screenToIso(screen.sx, screen.sy);
      expect(back.ix).toBeCloseTo(s.ix, 6);
      expect(back.iy).toBeCloseTo(s.iy, 6);
    }

    // Verify 2:1 diamond slope: +100 along ix -> (+100, +50)
    const p = isoToScreen(100, 0);
    expect(p.sx).toBe(100);
    expect(p.sy).toBe(50);
  });

  it('resolves FLIP_X, 4_DIR, and 8_DIR directions from screen-space vectors', () => {
    expect(resolveDirectionKey(10, 5, 'FLIP_X')).toBe('DEFAULT');
    expect(resolveDirectionKey(0, 0, '8_DIR')).toBe('DEFAULT');

    expect(resolveDirectionKey(10, 0, '4_DIR')).toBe('E');
    expect(resolveDirectionKey(0, 10, '4_DIR')).toBe('S');
    expect(resolveDirectionKey(-10, 0, '4_DIR')).toBe('W');
    expect(resolveDirectionKey(0, -10, '4_DIR')).toBe('N');

    expect(resolveDirectionKey(10, 0, '8_DIR')).toBe('E');
    expect(resolveDirectionKey(10, 10, '8_DIR')).toBe('SE');
    expect(resolveDirectionKey(0, 10, '8_DIR')).toBe('S');
    expect(resolveDirectionKey(-10, 10, '8_DIR')).toBe('SW');
    expect(resolveDirectionKey(-10, 0, '8_DIR')).toBe('W');
    expect(resolveDirectionKey(-10, -10, '8_DIR')).toBe('NW');
    expect(resolveDirectionKey(0, -10, '8_DIR')).toBe('N');
    expect(resolveDirectionKey(10, -10, '8_DIR')).toBe('NE');
  });
});

describe('Action Easing', () => {
  it('computes LINEAR, EASE_IN, EASE_OUT, EASE_IN_OUT with clamping', () => {
    expect(applyEase(-0.5, 'LINEAR')).toBe(0);
    expect(applyEase(1.5, 'LINEAR')).toBe(1);

    expect(applyEase(0.5, 'LINEAR')).toBeCloseTo(0.5, 5);
    expect(applyEase(0.5, 'EASE_IN')).toBeCloseTo(0.25, 5);
    expect(applyEase(0.5, 'EASE_OUT')).toBeCloseTo(0.75, 5);
    expect(applyEase(0.25, 'EASE_IN_OUT')).toBeLessThan(0.25);
    expect(applyEase(0.5, 'EASE_IN_OUT')).toBeCloseTo(0.5, 5);
    expect(applyEase(0.75, 'EASE_IN_OUT')).toBeGreaterThan(0.75);
  });
});

describe('Platformer Simulation (A -> B, Jump, Landing on Platforms)', () => {
  it('moves from A to B, auto-flips facingLeft, and switches IDLE -> WALK -> IDLE', () => {
    const config = makeConfig({ viewType: 'PLATFORMER', platforms: [] });
    const sequences = makeStandardSequences();
    let state = createInitialViewCharacterState();

    // Start stationary -> IDLE
    let step = stepViewSimulation(state, { dtSec: 0.016, config, sequences });
    state = step.state;
    expect(step.resolved.sequence?.id).toBe('seq_idle');
    expect(state.facingLeft).toBe(false);

    // Click B to the left at x = -200 (speed = 200 px/s -> 1.0s duration)
    step = stepViewSimulation(state, {
      dtSec: 0.05,
      config,
      sequences,
      setTarget: { x: -200, y: 0 },
    });
    state = step.state;
    expect(state.isMovingToTarget).toBe(true);
    expect(state.facingLeft).toBe(true);
    expect(step.resolved.sequence?.id).toBe('seq_walk');
    expect(step.resolved.flipX).toBe(true);

    // Step until arrival (20 steps * 0.05s = 1.0s)
    for (let i = 0; i < 20; i++) {
      step = stepViewSimulation(state, { dtSec: 0.05, config, sequences });
      state = step.state;
    }

    expect(state.isMovingToTarget).toBe(false);
    expect(state.x).toBeCloseTo(-200, 3);
    expect(step.resolved.sequence?.id).toBe('seq_idle');
  });

  it('jumps with gravity, switches JUMP -> FALL, and lands on top of a ViewPlatformBlock', () => {
    const config = makeConfig({
      viewType: 'PLATFORMER',
      gravity: 1100,
      jumpVelocity: 460,
      platforms: [{ id: 'p1', x: -60, y: 70, width: 120, height: 18 }],
    });
    const sequences = makeStandardSequences();
    let state = createInitialViewCharacterState();

    // Trigger jump at x = 0 (directly beneath platform p1 at y = 70)
    let step = stepViewSimulation(state, {
      dtSec: 0.02,
      config,
      sequences,
      triggerJump: true,
    });
    state = step.state;
    expect(state.grounded).toBe(false);
    expect(state.vy).toBeGreaterThan(0);
    expect(step.resolved.sequence?.id).toBe('seq_jump');

    let sawFall = false;
    let peakY = state.y;

    for (let i = 0; i < 80; i++) {
      step = stepViewSimulation(state, { dtSec: 0.02, config, sequences });
      state = step.state;
      if (state.y > peakY) peakY = state.y;
      if (!state.grounded && step.resolved.sequence?.id === 'seq_fall') {
        sawFall = true;
      }
      if (state.grounded) break;
    }

    expect(peakY).toBeGreaterThan(70);
    expect(sawFall).toBe(true);
    expect(state.grounded).toBe(true);
    expect(state.y).toBeCloseTo(70, 3);

    // Walk right off the platform ledge -> should fall back to ground y = 0
    for (let i = 0; i < 60; i++) {
      step = stepViewSimulation(state, {
        dtSec: 0.02,
        config,
        sequences,
        keyboard: { right: true },
      });
      state = step.state;
    }
    expect(state.x).toBeGreaterThan(60);
    expect(state.grounded).toBe(true);
    expect(state.y).toBe(0);
  });
});

describe('Isometric Simulation & Directional Action Switching', () => {
  it('moves on the 2D iso plane and selects directional 8_DIR actions', () => {
    const config = makeConfig({
      viewType: 'ISOMETRIC',
      isometricDirectionMode: '8_DIR',
    });
    const sequences: AnimationSequence[] = [
      makeSequence('seq_idle', { actionRole: 'IDLE', moveSpeedPxPerSec: 0 }),
      makeSequence('seq_walk_default', { actionRole: 'WALK', direction: 'DEFAULT', moveSpeedPxPerSec: 200 }),
      makeSequence('seq_walk_sw', { actionRole: 'WALK', direction: 'SW', moveSpeedPxPerSec: 200 }),
    ];

    let state = createInitialViewCharacterState();
    // Screen SW = (-100, +100) -> convert to iso target
    const isoTarget = screenToIso(-100, 100);

    let step = stepViewSimulation(state, {
      dtSec: 0.05,
      config,
      sequences,
      setTarget: { x: isoTarget.ix, y: isoTarget.iy },
    });
    state = step.state;
    expect(state.directionKey).toBe('SW');
    expect(state.facingLeft).toBe(true);
    expect(step.resolved.sequence?.id).toBe('seq_walk_sw');
    // Dedicated directional sprite should NOT be auto-flipped by facingLeft
    expect(step.resolved.flipX).toBe(false);

    // Move to a direction without a dedicated sequence (NE) -> falls back to DEFAULT
    const neTarget = screenToIso(100, -100);
    step = stepViewSimulation(state, {
      dtSec: 0.05,
      config,
      sequences,
      setTarget: { x: state.x + neTarget.ix, y: state.y + neTarget.iy },
    });
    expect(step.state.directionKey).toBe('NE');
    expect(step.resolved.sequence?.id).toBe('seq_walk_default');
  });

  it('plays a ONCE one-shot action to completion and returns to IDLE', () => {
    const config = makeConfig({ viewType: 'PLATFORMER', platforms: [] });
    const sequences = makeStandardSequences();
    let state = createInitialViewCharacterState();

    // Trigger Attack (2 frames * 100ms = 200ms total)
    let step = stepViewSimulation(state, {
      dtSec: 0.05,
      config,
      sequences,
      triggerActionId: 'seq_attack',
    });
    state = step.state;
    expect(step.resolved.sequence?.id).toBe('seq_attack');
    expect(step.resolved.frameId).toBe('atk_f1');

    step = stepViewSimulation(state, { dtSec: 0.08, config, sequences });
    state = step.state;
    expect(step.resolved.sequence?.id).toBe('seq_attack');
    expect(step.resolved.frameId).toBe('atk_f2');

    // Pass 200ms -> Attack completes and falls back to IDLE
    step = stepViewSimulation(state, { dtSec: 0.1, config, sequences });
    state = step.state;
    expect(state.oneShotActionId).toBeNull();
    expect(step.resolved.sequence?.id).toBe('seq_idle');
  });

  it('resolveActiveAction honors priority order', () => {
    const sequences = makeStandardSequences();
    const res = resolveActiveAction(sequences, {
      oneShotActionId: 'seq_attack',
      isAirborne: true,
      vy: 100,
      isMoving: true,
      directionKey: 'DEFAULT',
      viewType: 'PLATFORMER',
      isometricDirectionMode: 'FLIP_X',
    });
    expect(res?.id).toBe('seq_attack');
  });
});

describe('SpriteStudioStore View Mode & Duplicate Frame Insertion', () => {
  beforeEach(() => {
    useSpriteStudioStore.getState().resetWorkspace();
  });

  it('insertFrameToSequenceAt allows adding the same frameId multiple times with unique timeline IDs', () => {
    const store = useSpriteStudioStore.getState();
    const seqId = store.activeSequenceId;

    store.insertFrameToSequenceAt(seqId, 'frame_001');
    store.insertFrameToSequenceAt(seqId, 'frame_002');
    store.insertFrameToSequenceAt(seqId, 'frame_001', 1); // insert duplicate in the middle
    store.insertFrameToSequenceAt(seqId, 'frame_001'); // append another duplicate

    const seq = useSpriteStudioStore.getState().sequences.find((s) => s.id === seqId)!;
    expect(seq.items.map((it) => it.frameId)).toEqual([
      'frame_001',
      'frame_001',
      'frame_002',
      'frame_001',
    ]);

    const uniqueIds = new Set(seq.items.map((it) => it.id));
    expect(uniqueIds.size).toBe(4);
  });

  it('manages canvasMode, viewConfig, platforms, and new sequence Action defaults', () => {
    const store = useSpriteStudioStore.getState();
    expect(store.canvasMode).toBe('SLICING');

    store.setActiveRightTab('VIEW');
    expect(useSpriteStudioStore.getState().canvasMode).toBe('VIEW');

    store.setCanvasMode('SLICING');
    expect(useSpriteStudioStore.getState().canvasMode).toBe('SLICING');

    store.updateViewConfig({ viewType: 'ISOMETRIC', zoom: 10, gravity: 50 });
    const cfg = useSpriteStudioStore.getState().viewConfig;
    expect(cfg.viewType).toBe('ISOMETRIC');
    expect(cfg.zoom).toBe(4); // clamped
    expect(cfg.gravity).toBe(100); // clamped

    const initialCount = cfg.platforms.length;
    store.addViewPlatform({ x: 0, y: 120, width: 100, height: 16 });
    const afterAdd = useSpriteStudioStore.getState().viewConfig.platforms;
    expect(afterAdd.length).toBe(initialCount + 1);

    const addedId = afterAdd[afterAdd.length - 1].id;
    store.removeViewPlatform(addedId);
    expect(useSpriteStudioStore.getState().viewConfig.platforms.length).toBe(initialCount);

    store.resetViewPlatforms();
    expect(useSpriteStudioStore.getState().viewConfig.platforms.length).toBe(
      DEFAULT_VIEW_CONFIG.platforms.length,
    );

    store.createSequence('Run Fast');
    const created = useSpriteStudioStore
      .getState()
      .sequences.find((s) => s.name === 'Run Fast')!;
    expect(created.actionRole).toBe('CUSTOM');
    expect(created.moveSpeedPxPerSec).toBe(180);
    expect(created.flipX).toBe(false);
    expect(created.scale).toBe(1);
    expect(created.offsetX).toBe(0);
    expect(created.offsetY).toBe(0);
    expect(created.easing).toBe('LINEAR');
    expect(created.direction).toBe('DEFAULT');
  });

  it('supports vertical jumping (z/vz) in Isometric mode and lands back on floor', () => {
    const config: ViewEnvironmentConfig = {
      ...DEFAULT_VIEW_CONFIG,
      viewType: 'ISOMETRIC',
      gravity: 1000,
      jumpVelocity: 400,
    };
    const idleSeq = makeSequence('idle', { name: 'Idle', actionRole: 'IDLE' });
    const jumpSeq = makeSequence('jump', { name: 'Jump', actionRole: 'JUMP' });

    let state = createInitialViewCharacterState();
    let res = stepViewSimulation(state, {
      dtSec: 0.05,
      config,
      sequences: [idleSeq, jumpSeq],
      triggerJump: true,
    });
    state = res.state;
    expect(state.grounded).toBe(false);
    expect(state.z).toBeGreaterThan(0);
    expect(res.resolved.sequence?.id).toBe('jump');

    for (let i = 0; i < 30; i++) {
      res = stepViewSimulation(state, {
        dtSec: 0.05,
        config,
        sequences: [idleSeq, jumpSeq],
      });
      state = res.state;
    }

    expect(state.grounded).toBe(true);
    expect(state.z).toBe(0);
    expect(res.resolved.sequence?.id).toBe('idle');
  });
});
