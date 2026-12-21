import type { EnvZoneDef } from '../contracts/adventure.types.ts';

export const ENV_CONFIG = {
  /** Distance over which a zone fades in/out at its edges. */
  featherPx: 80,
  /** Ice: fraction of ground accel/decel kept (lower = more slippery). */
  iceAccelMult: 0.3,
  iceDecelMult: 0.1,
  /** Ice: fraction of horizontal landing speed preserved. */
  iceLandingKeep: 0.6,
  /** Visual caps that keep platforms readable (accessibility). */
  maxFogAlpha: 0.45,
  maxDarkAlpha: 0.6,
  spotlightRadius: 150,
} as const;

export interface EnvIntensity {
  fog: number;
  dark: number;
}

/** 0..1 strength of a zone at world Y (1 inside, linear feather outside). */
export function zoneStrength(zone: EnvZoneDef, y: number): number {
  const top = zone.y;
  const bottom = zone.y + zone.height;
  if (y >= top && y <= bottom) return 1;
  const d = y < top ? top - y : y - bottom;
  return Math.max(0, 1 - d / ENV_CONFIG.featherPx);
}

export function environmentAt(zones: readonly EnvZoneDef[] | undefined, y: number): EnvIntensity {
  const out: EnvIntensity = { fog: 0, dark: 0 };
  if (!zones) return out;
  for (const z of zones) {
    const s = zoneStrength(z, y);
    if (z.type === 'fog') out.fog = Math.max(out.fog, s);
    else out.dark = Math.max(out.dark, s);
  }
  return out;
}
