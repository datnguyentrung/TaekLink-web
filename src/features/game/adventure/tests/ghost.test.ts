import { describe, expect, it } from 'vitest';
import {
  GHOST_CONFIG,
  GhostRecorder,
  compareRuns,
  insertRecord,
  isBetterRun,
  isGhostTrack,
  sampleGhost,
  type RunRecord,
} from '../climbing/ghost';
import { LocalCacheRepository, type StorageLike } from '../persistence/progress-repository';

function memStorage(): StorageLike {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

const rec = (heightPx: number, timeMs: number, summit = false): RunRecord => ({ heightPx, timeMs, summit, at: 'x', modifiers: [] });

describe('run comparison', () => {
  it('summit beats no summit, faster summit wins, otherwise higher wins', () => {
    expect(compareRuns(rec(100, 9000, true), rec(900, 1000))).toBeLessThan(0);
    expect(compareRuns(rec(1000, 50000, true), rec(1000, 60000, true))).toBeLessThan(0);
    expect(compareRuns(rec(500, 9000), rec(400, 1000))).toBeLessThan(0);
    expect(isBetterRun(rec(1, 1), null)).toBe(true);
    expect(isBetterRun(rec(400, 1), rec(500, 1))).toBe(false);
  });

  it('top list is sorted, capped and reports rank', () => {
    let list: RunRecord[] = [];
    for (const h of [300, 500, 100, 400, 200]) list = insertRecord(list, rec(h, 1000)).list;
    expect(list.map((r) => r.heightPx)).toEqual([500, 400, 300, 200, 100]);
    const better = insertRecord(list, rec(450, 1000));
    expect(better.rank).toBe(2);
    expect(better.list).toHaveLength(GHOST_CONFIG.maxRecords);
    expect(insertRecord(list, rec(50, 1000)).rank).toBeNull();
  });
});

describe('ghost recording and playback', () => {
  it('records at a fixed step and interpolates positions', () => {
    const r = new GhostRecorder();
    for (let t = 0; t <= 300; t += 10) r.sample(t, t, -t);
    const track = r.finish({ chapterId: 'c', mode: 'ASCENSION', heightPx: 300, timeMs: 300, summit: false });
    expect(track.xs.length).toBe(4); // 0,100,200,300
    const mid = sampleGhost(track, 150)!;
    expect(mid.x).toBeCloseTo(150, 0);
    expect(mid.done).toBe(false);
    expect(sampleGhost(track, 99999)!.done).toBe(true);
    expect(sampleGhost(null, 0)).toBeNull();
  });

  it('caps the number of samples', () => {
    const r = new GhostRecorder();
    r.sample((GHOST_CONFIG.maxSamples + 500) * GHOST_CONFIG.stepMs, 1, 1);
    expect(r.length).toBe(GHOST_CONFIG.maxSamples);
  });

  it('rejects malformed tracks', () => {
    expect(isGhostTrack({ v: 1, stepMs: 100, xs: [1], ys: [1, 2] })).toBe(false);
    expect(isGhostTrack({ v: 2 })).toBe(false);
    expect(isGhostTrack(null)).toBe(false);
  });
});

describe('local persistence', () => {
  it('round-trips ghost and records, ignoring corrupt data', () => {
    const storage = memStorage();
    const cache = new LocalCacheRepository(storage);
    const r = new GhostRecorder();
    r.sample(0, 10, -5);
    const track = r.finish({ chapterId: 'ch1_dojo', mode: 'RUSH', heightPx: 5, timeMs: 10, summit: false });
    cache.saveGhost('t', 'p', track);
    expect(cache.loadGhost('t', 'p', 'ch1_dojo', 'RUSH')?.xs).toEqual([10]);
    expect(cache.loadGhost('t', 'p', 'ch1_dojo', 'ASCENSION')).toBeNull();
    cache.saveRunRecords('t', 'p', 'ch1_dojo', 'RUSH', [rec(5, 10)]);
    expect(cache.loadRunRecords('t', 'p', 'ch1_dojo', 'RUSH')).toHaveLength(1);
    storage.setItem('taeklink:adventure:records:v1:t:p:ch1_dojo:RUSH', '{not json');
    expect(cache.loadRunRecords('t', 'p', 'ch1_dojo', 'RUSH')).toEqual([]);
  });
});
