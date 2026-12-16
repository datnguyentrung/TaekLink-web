import type { AutoDetectConfig, CutRegion } from '../../types/studio.types';

interface ComponentBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  area: number;
}

export interface AutoDetectResult {
  regions: CutRegion[];
  rawComponentCount: number;
  mergedComponentCount: number;
  reliable: boolean;
  warning?: string;
}

/**
 * Detects sprites via 8-connected components above alphaThreshold, filters out small
 * noise components (< minComponentArea), and merges nearby boxes within mergeDistancePx
 * so detached hair, accessories, or effects remain grouped with their sprite.
 */
export function detectSpriteRegions(
  rgba: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  config: AutoDetectConfig,
): AutoDetectResult {
  const total = imgW * imgH;
  const threshold = Math.max(1, config.alphaThreshold);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const components: ComponentBox[] = [];

  for (let start = 0; start < total; start++) {
    if (visited[start] || rgba[start * 4 + 3] < threshold) continue;

    let head = 0;
    let tail = 0;
    let area = 0;
    let minX = imgW;
    let minY = imgH;
    let maxX = -1;
    let maxY = -1;

    queue[tail++] = start;
    visited[start] = 1;

    while (head < tail) {
      const curr = queue[head++];
      area++;
      const cx = curr % imgW;
      const cy = (curr - cx) / imgW;

      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;

      for (let dy = -1; dy <= 1; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= imgH) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          if (nx < 0 || nx >= imgW) continue;
          const nIdx = ny * imgW + nx;
          if (!visited[nIdx] && rgba[nIdx * 4 + 3] >= threshold) {
            visited[nIdx] = 1;
            queue[tail++] = nIdx;
          }
        }
      }
    }

    if (area >= config.minComponentArea) {
      components.push({ minX, minY, maxX, maxY, area });
    }
  }

  const rawComponentCount = components.length;
  if (rawComponentCount === 0) {
    return {
      regions: [],
      rawComponentCount: 0,
      mergedComponentCount: 0,
      reliable: false,
      warning: 'No foreground components found above alpha threshold. Try lowering threshold or switching to Manual Slice.',
    };
  }

  // Iteratively merge boxes that overlap or are within mergeDistancePx
  const mergeDist = Math.max(0, config.mergeDistancePx);
  const boxes = components.map((c) => ({ ...c }));
  let changed = true;

  while (changed) {
    changed = false;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const closeX = a.minX - mergeDist <= b.maxX && a.maxX + mergeDist >= b.minX;
        const closeY = a.minY - mergeDist <= b.maxY && a.maxY + mergeDist >= b.minY;
        if (closeX && closeY) {
          a.minX = Math.min(a.minX, b.minX);
          a.minY = Math.min(a.minY, b.minY);
          a.maxX = Math.max(a.maxX, b.maxX);
          a.maxY = Math.max(a.maxY, b.maxY);
          a.area += b.area;
          boxes.splice(j, 1);
          changed = true;
          break;
        }
      }
      if (changed) break;
    }
  }

  // Sort reading order: top-to-bottom bands, then left-to-right
  boxes.sort((a, b) => {
    const rowTolerance = Math.min(a.maxY - a.minY, b.maxY - b.minY) * 0.5;
    if (Math.abs(a.minY - b.minY) > Math.max(12, rowTolerance)) {
      return a.minY - b.minY;
    }
    return a.minX - b.minX;
  });

  const pad = Math.max(0, config.padding);
  const regions: CutRegion[] = boxes.map((b, idx) => {
    const x = Math.max(0, b.minX - pad);
    const y = Math.max(0, b.minY - pad);
    const x2 = Math.min(imgW, b.maxX + 1 + pad);
    const y2 = Math.min(imgH, b.maxY + 1 + pad);
    return {
      id: `auto_${idx}`,
      sourceIndex: idx,
      row: 0,
      column: idx,
      x,
      y,
      width: Math.max(1, x2 - x),
      height: Math.max(1, y2 - y),
    };
  });

  const reliable = regions.length > 0 && regions.length <= 256;
  const warning =
    regions.length === 1 && rawComponentCount > 1
      ? 'All components merged into a single region. Reduce Merge Distance or split manually if sprites are close together.'
      : undefined;

  return {
    regions,
    rawComponentCount,
    mergedComponentCount: regions.length,
    reliable,
    warning,
  };
}

export function mergeCutRegions(regions: CutRegion[], idsToMerge: string[]): CutRegion[] {
  const idSet = new Set(idsToMerge);
  const targets = regions.filter((r) => idSet.has(r.id));
  if (targets.length < 2) return regions;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const t of targets) {
    minX = Math.min(minX, t.x);
    minY = Math.min(minY, t.y);
    maxX = Math.max(maxX, t.x + t.width);
    maxY = Math.max(maxY, t.y + t.height);
  }

  const merged: CutRegion = {
    ...targets[0],
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };

  const remaining = regions.filter((r) => !idSet.has(r.id));
  const insertAt = regions.findIndex((r) => idSet.has(r.id));
  remaining.splice(Math.max(0, insertAt), 0, merged);

  return remaining.map((r, idx) => ({ ...r, sourceIndex: idx, column: idx }));
}

export function splitCutRegion(
  regions: CutRegion[],
  regionId: string,
  axis: 'VERTICAL' | 'HORIZONTAL',
  ratio = 0.5,
): CutRegion[] {
  const idx = regions.findIndex((r) => r.id === regionId);
  if (idx === -1) return regions;
  const target = regions[idx];
  const clampedRatio = Math.min(0.85, Math.max(0.15, ratio));

  if (axis === 'VERTICAL' && target.width >= 4) {
    const splitW = Math.floor(target.width * clampedRatio);
    const left: CutRegion = { ...target, width: splitW };
    const right: CutRegion = {
      ...target,
      id: `${target.id}_split_${Date.now()}`,
      x: target.x + splitW,
      width: target.width - splitW,
    };
    const next = [...regions];
    next.splice(idx, 1, left, right);
    return next.map((r, i) => ({ ...r, sourceIndex: i, column: i }));
  }

  if (axis === 'HORIZONTAL' && target.height >= 4) {
    const splitH = Math.floor(target.height * clampedRatio);
    const top: CutRegion = { ...target, height: splitH };
    const bottom: CutRegion = {
      ...target,
      id: `${target.id}_split_${Date.now()}`,
      y: target.y + splitH,
      height: target.height - splitH,
    };
    const next = [...regions];
    next.splice(idx, 1, top, bottom);
    return next.map((r, i) => ({ ...r, sourceIndex: i, column: i }));
  }

  return regions;
}
