import { sanitizeModifiers, type ClimbModifierId } from '../catalog/climb-modifiers';
import type { ClimbLevelDef } from './physics';

/**
 * Returns a level whose platforms reflect the platform-related modifiers.
 * Special platforms (moving, bounce, gate) and the floor keep their own behaviour.
 */
export function applyLevelModifiers(level: ClimbLevelDef, ids: readonly ClimbModifierId[]): ClimbLevelDef {
  const active = sanitizeModifiers(ids);
  if (!active.includes('SLIPPERY') && !active.includes('FRAGILE')) return level;
  return {
    ...level,
    platforms: level.platforms.map((p) => {
      if (p.isGatePlatform || p.y >= level.floorY) return p;
      if (p.type === 'moving' || p.type === 'bounce') return p;
      if (p.type) return p;
      // FRAGILE wins when both are active (a crumbling platform cannot also be ice)
      if (active.includes('FRAGILE')) return { ...p, type: 'crumble' as const };
      return { ...p, type: 'ice' as const };
    }),
  };
}
