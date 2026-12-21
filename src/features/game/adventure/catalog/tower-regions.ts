/**
 * The tower is split into 5 named regions by climb progress (0..1) so every chapter
 * shares the same pacing language regardless of its absolute height.
 */
export interface TowerRegion {
  index: number;
  id: 'dojo_yard' | 'bamboo' | 'cliff' | 'mist' | 'summit';
  name: string;
  /** Inclusive lower bound of progress for this region. */
  from: number;
}

export const TOWER_REGIONS: readonly TowerRegion[] = [
  { index: 0, id: 'dojo_yard', name: 'Sân Tập', from: 0 },
  { index: 1, id: 'bamboo', name: 'Rừng Tre', from: 0.2 },
  { index: 2, id: 'cliff', name: 'Vách Đá', from: 0.4 },
  { index: 3, id: 'mist', name: 'Mây Mù', from: 0.6 },
  { index: 4, id: 'summit', name: 'Đỉnh Tháp', from: 0.8 },
];

export function regionAtProgress(progress: number): TowerRegion {
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  let found = TOWER_REGIONS[0];
  for (const r of TOWER_REGIONS) if (p >= r.from) found = r;
  return found;
}
