import {
  GridSpriteSheet,
  type CachedSpriteFrame,
} from '../runtime/sprite-frames';

export type { CachedSpriteFrame };

/**
 * ClimbSpriteSheet — 4x3 (12-frame) spritesheet slicer & bottom-center foot-anchored
 * offscreen canvas cache for TBot climbing animations.
 */
export class ClimbSpriteSheet extends GridSpriteSheet {
  constructor(src = '/game/adventure/tbot-climb-sheet.png') {
    super(src, 4, 3, 0);
  }
}
