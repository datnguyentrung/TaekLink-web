import { describe, expect, it } from 'vitest';
import { readMp4VideoInfo } from './mp4-info';

interface NodeFs {
  existsSync(path: string): boolean;
  readFileSync(path: string): Uint8Array;
}
const fsMod = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const { existsSync, readFileSync } = fsMod;
const SAMPLE = 'public/video_test_task/FDown.vn_Tai_video_Facebook_720p (HD)_da41.mp4';
const POOMSAE_SAMPLES = [
  {
    path: 'public/video_test_task/poomsae/quyen_1(1).mp4',
    frameCount: 747,
    fps: 30,
    durationSec: 24.9,
    keyframes: [0, 149, 298, 447, 596, 743],
    mediaTimeOffset: 40,
  },
  {
    path: 'public/video_test_task/poomsae/quyen_1(2).mp4',
    frameCount: 740,
    fps: 30,
    durationSec: 24.667,
    keyframes: [0, 149, 298, 445, 592],
    mediaTimeOffset: 40,
  },
  {
    path: 'public/video_test_task/poomsae/quyen_2.mp4',
    frameCount: 1003,
    fps: 30,
    durationSec: 33.433,
    keyframes: [0, 149, 298, 447, 596, 745, 892],
    mediaTimeOffset: 40,
  },
] as const;

function u32(v: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, v);
  return b;
}

function i32(v: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setInt32(0, v);
  return b;
}

function u64(v: number): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(v));
  return b;
}

function ascii(s: string): Uint8Array {
  return Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.byteLength, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.byteLength;
  }
  return out;
}

function box(type: string, payload: Uint8Array, extended64 = false): Uint8Array {
  if (extended64) {
    return concat(u32(1), ascii(type), u64(16 + payload.byteLength), payload);
  }
  return concat(u32(8 + payload.byteLength), ascii(type), payload);
}

function buildSyntheticMp4(opts: {
  timescale: number;
  stts: Array<[number, number]>;
  stss?: number[];
  ctts?: Array<[number, number]>;
  elstMediaTime?: number;
  extended64Moov?: boolean;
}): Blob {
  const hdlr = box('hdlr', concat(new Uint8Array(8), ascii('vide'), new Uint8Array(12)));
  // mdhd v0: version/flags (4) + creation (4) + mod (4) + timescale (4) + duration (4) + lang/pre (4)
  const mdhd = box('mdhd', concat(new Uint8Array(12), u32(opts.timescale), u32(0), new Uint8Array(4)));

  const sttsBody = concat(
    new Uint8Array(4),
    u32(opts.stts.length),
    ...opts.stts.map(([count, delta]) => concat(u32(count), u32(delta))),
  );
  const stblChildren: Uint8Array[] = [box('stts', sttsBody)];

  if (opts.stss) {
    const stssBody = concat(new Uint8Array(4), u32(opts.stss.length), ...opts.stss.map((n) => u32(n)));
    stblChildren.push(box('stss', stssBody));
  }

  if (opts.ctts) {
    const cttsBody = concat(
      new Uint8Array(4),
      u32(opts.ctts.length),
      ...opts.ctts.map(([count, offset]) => concat(u32(count), u32(offset))),
    );
    stblChildren.push(box('ctts', cttsBody));
  }

  const stbl = box('stbl', concat(...stblChildren));
  const minf = box('minf', stbl);
  const mdia = box('mdia', concat(mdhd, hdlr, minf));

  const trakChildren: Uint8Array[] = [mdia];
  if (opts.elstMediaTime !== undefined) {
    const elstBody = concat(new Uint8Array(4), u32(1), u32(1000), i32(opts.elstMediaTime), u32(0x00010000));
    trakChildren.unshift(box('edts', box('elst', elstBody)));
  }

  const trak = box('trak', concat(...trakChildren));
  const moov = box('moov', trak, Boolean(opts.extended64Moov));
  const ftyp = box('ftyp', concat(ascii('mp42'), u32(0), ascii('mp42')));
  const bytes = concat(ftyp, moov);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer]);
}

describe('readMp4VideoInfo', () => {
  it('returns null for non-MP4 data', async () => {
    expect(await readMp4VideoInfo(new Blob([new Uint8Array(64)]))).toBeNull();
    expect(await readMp4VideoInfo(new Blob([]))).toBeNull();
  });

  it('handles 64-bit extended size moov box (size === 1, 16-byte header)', async () => {
    const blob = buildSyntheticMp4({
      timescale: 600,
      stts: [[10, 20]],
      stss: [1, 6],
      extended64Moov: true,
    });
    const info = await readMp4VideoInfo(blob);
    expect(info).not.toBeNull();
    expect(info?.frameCount).toBe(10);
    expect(info?.fps).toBeCloseTo(30, 5);
    expect(info?.isVfr).toBe(false);
    expect(info?.keyframes).toEqual([0, 5]);
    expect(info?.ptsSec).toHaveLength(10);
  });

  it('extracts VFR per-frame ptsSec, min/max delta, stss, ctts, and elst mediaTimeOffset', async () => {
    const blob = buildSyntheticMp4({
      timescale: 1000,
      stts: [
        [2, 33],
        [2, 50],
      ],
      stss: [1, 3],
      ctts: [
        [1, 33],
        [1, 0],
        [1, 50],
        [1, 0],
      ],
      elstMediaTime: 33,
    });
    const info = await readMp4VideoInfo(blob);
    expect(info).not.toBeNull();
    expect(info?.frameCount).toBe(4);
    expect(info?.isVfr).toBe(true);
    expect(info?.minDeltaSec).toBeCloseTo(0.033, 4);
    expect(info?.maxDeltaSec).toBeCloseTo(0.05, 4);
    expect(info?.keyframes).toEqual([0, 2]);
    expect(info?.hasCtts).toBe(true);
    expect(info?.mediaTimeOffset).toBe(33);
    expect(info?.mediaTimeOffsetSec).toBeCloseTo(0.033, 4);
    expect(info?.ptsSec).toHaveLength(4);
    // PTS sorted ascending after ctts & elst adjustment
    for (let i = 1; i < info!.ptsSec.length; i++) {
      expect(info!.ptsSec[i]).toBeGreaterThanOrEqual(info!.ptsSec[i - 1]);
    }
  });

  it.skipIf(!existsSync(SAMPLE))('reads the exact frame count and rate (ffprobe: 1801 frames @ 29.987 fps)', async () => {
    const info = await readMp4VideoInfo(new Blob([readFileSync(SAMPLE) as BlobPart]));
    expect(info?.frameCount).toBe(1801);
    expect(info?.fps).toBeCloseTo(29.987, 3);
    expect(info?.durationSec).toBeCloseTo(60.059, 2);
  });

  for (const sample of POOMSAE_SAMPLES) {
    it.skipIf(!existsSync(sample.path))(
      `reads exact timing, keyframes, ctts & elst from ${sample.path}`,
      async () => {
        const info = await readMp4VideoInfo(new Blob([readFileSync(sample.path) as BlobPart]));
        expect(info).not.toBeNull();
        expect(info?.frameCount).toBe(sample.frameCount);
        expect(info?.fps).toBeCloseTo(sample.fps, 2);
        expect(info?.durationSec).toBeCloseTo(sample.durationSec, 2);
        expect(info?.isVfr).toBe(false);
        expect(info?.hasCtts).toBe(true);
        expect(info?.mediaTimeOffset).toBe(sample.mediaTimeOffset);
        expect(info?.keyframes).toEqual([...sample.keyframes]);
        expect(info?.ptsSec).toHaveLength(sample.frameCount);
        expect(info?.ptsSec[0]).toBeCloseTo(0, 3);
        for (let i = 1; i < info!.ptsSec.length; i++) {
          expect(info!.ptsSec[i]).toBeGreaterThan(info!.ptsSec[i - 1]);
        }
      },
    );
  }
});
