/**
 * Reads exact video frame timing and metadata from an MP4/MOV container
 * (`moov > trak > mdia > minf > stbl > {stts, stss, ctts}` and `trak > edts > elst`).
 *
 * Playback-based fps detection (requestVideoFrameCallback) is unreliable: when the decoder lags it skips frames and
 * reports half the real rate, which would silently make the analysis skip frames. The container does not lie.
 * Returns null for other containers (WebM, ...) or unreadable files; the caller then falls back to estimation.
 */
export interface Mp4VideoInfo {
  frameCount: number;
  fps: number;
  durationSec: number;
  /** Media timescale (ticks per second) from mdhd. */
  timescale: number;
  /** True when stts contains varying sample durations (Variable Frame Rate). */
  isVfr: boolean;
  /** Per-frame presentation timestamps in seconds (sorted ascending, incorporating ctts & elst when present). */
  ptsSec: number[];
  /** Minimum positive sample delta in seconds. */
  minDeltaSec: number;
  /** Maximum positive sample delta in seconds. */
  maxDeltaSec: number;
  /** 0-based keyframe sample indices from stss (empty if stss is absent). */
  keyframes: number[];
  /** True when a composition time-to-sample (ctts) box is present (typically B-frames). */
  hasCtts: boolean;
  /** Media time offset from edts > elst in media timescale ticks (0 if absent). */
  mediaTimeOffset: number;
  /** Media time offset in seconds (mediaTimeOffset / timescale). */
  mediaTimeOffsetSec: number;
}

const MAX_MOOV_BYTES = 96 * 1024 * 1024;
const MAX_SAMPLE_ARRAY = 1_000_000;

async function readBytes(file: Blob, start: number, length: number): Promise<DataView> {
  return new DataView(await file.slice(start, start + length).arrayBuffer());
}

const fourcc = (v: DataView, o: number) =>
  String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));

interface Box {
  type: string;
  start: number;
  end: number;
  /** offset of the box payload */
  body: number;
}

function* boxesIn(v: DataView, from: number, to: number): Generator<Box> {
  let o = from;
  while (o + 8 <= to) {
    let size = v.getUint32(o);
    const type = fourcc(v, o + 4);
    let header = 8;
    if (size === 1) {
      if (o + 16 > to) return;
      size = Number(v.getBigUint64(o + 8));
      header = 16;
    } else if (size === 0) {
      size = to - o;
    }
    if (size < header || o + size > to) return;
    yield { type, start: o, end: o + size, body: o + header };
    o += size;
  }
}

function child(v: DataView, parent: Box, type: string): Box | null {
  for (const b of boxesIn(v, parent.body, parent.end)) if (b.type === type) return b;
  return null;
}

function parseStss(v: DataView, stss: Box | null, frameCount: number): number[] {
  if (!stss || stss.body + 8 > stss.end) return [];
  const count = v.getUint32(stss.body + 4);
  const keyframes: number[] = [];
  for (let i = 0; i < count; i++) {
    const at = stss.body + 8 + i * 4;
    if (at + 4 > stss.end) break;
    // stss sample numbers are 1-based; convert to 0-based indices
    const sampleIndex = v.getUint32(at) - 1;
    if (sampleIndex >= 0 && sampleIndex < frameCount) {
      keyframes.push(sampleIndex);
    }
  }
  return keyframes;
}

function parseCtts(v: DataView, ctts: Box | null, frameCount: number): number[] | null {
  if (!ctts || ctts.body + 8 > ctts.end) return null;
  const version = v.getUint8(ctts.body);
  const entryCount = v.getUint32(ctts.body + 4);
  const offsets: number[] = [];
  for (let i = 0; i < entryCount; i++) {
    const at = ctts.body + 8 + i * 8;
    if (at + 8 > ctts.end) break;
    const sampleCount = v.getUint32(at);
    const sampleOffset = version === 1 ? v.getInt32(at + 4) : v.getUint32(at + 4);
    const limit = Math.min(sampleCount, frameCount - offsets.length);
    for (let k = 0; k < limit; k++) offsets.push(sampleOffset);
    if (offsets.length >= frameCount) break;
  }
  return offsets;
}

function parseElstMediaTimeOffset(v: DataView, trak: Box): number {
  const edts = child(v, trak, 'edts');
  const elst = edts && child(v, edts, 'elst');
  if (!elst || elst.body + 8 > elst.end) return 0;
  const version = v.getUint8(elst.body);
  const entryCount = v.getUint32(elst.body + 4);
  const entrySize = version === 1 ? 20 : 12;
  for (let i = 0; i < entryCount; i++) {
    const at = elst.body + 8 + i * entrySize;
    if (at + entrySize > elst.end) break;
    const mediaTime = version === 1 ? Number(v.getBigInt64(at + 8)) : v.getInt32(at + 4);
    // Skip empty edits (media_time === -1) and return the first non-negative media_time
    if (mediaTime >= 0) return mediaTime;
  }
  return 0;
}

function parseTrak(v: DataView, trak: Box): Mp4VideoInfo | null {
  const mdia = child(v, trak, 'mdia');
  if (!mdia) return null;
  const hdlr = child(v, mdia, 'hdlr');
  if (!hdlr || hdlr.body + 12 > hdlr.end || fourcc(v, hdlr.body + 8) !== 'vide') return null;
  const mdhd = child(v, mdia, 'mdhd');
  const minf = child(v, mdia, 'minf');
  const stbl = minf && child(v, minf, 'stbl');
  const stts = stbl && child(v, stbl, 'stts');
  if (!mdhd || !stts || stts.body + 8 > stts.end) return null;

  const version = v.getUint8(mdhd.body);
  const timescaleOffset = version === 1 ? mdhd.body + 20 : mdhd.body + 12;
  if (timescaleOffset + 4 > mdhd.end) return null;
  const timescale = v.getUint32(timescaleOffset);

  const entries = v.getUint32(stts.body + 4);
  let frames = 0;
  let ticks = 0;
  let minDeltaTicks = Infinity;
  let maxDeltaTicks = 0;
  const distinctDeltas = new Set<number>();
  const sttsRuns: Array<{ count: number; delta: number }> = [];

  for (let i = 0; i < entries; i++) {
    const at = stts.body + 8 + i * 8;
    if (at + 8 > stts.end) return null;
    const count = v.getUint32(at);
    const delta = v.getUint32(at + 4);
    if (count === 0) continue;
    frames += count;
    ticks += count * delta;
    if (delta > 0) {
      if (delta < minDeltaTicks) minDeltaTicks = delta;
      if (delta > maxDeltaTicks) maxDeltaTicks = delta;
      distinctDeltas.add(delta);
    }
    sttsRuns.push({ count, delta });
  }

  if (!frames || !ticks || !timescale) return null;
  const durationSec = ticks / timescale;
  const isVfr = distinctDeltas.size > 1;
  const minDeltaSec = Number.isFinite(minDeltaTicks) ? minDeltaTicks / timescale : 0;
  const maxDeltaSec = maxDeltaTicks / timescale;

  const stss = stbl && child(v, stbl, 'stss');
  const ctts = stbl && child(v, stbl, 'ctts');
  const hasCtts = Boolean(ctts);
  const keyframes = parseStss(v, stss, frames);
  const mediaTimeOffset = parseElstMediaTimeOffset(v, trak);
  const mediaTimeOffsetSec = mediaTimeOffset / timescale;

  const ptsSec: number[] = [];
  if (frames <= MAX_SAMPLE_ARRAY) {
    const cttsOffsets = parseCtts(v, ctts, frames);
    const ptsTicks = new Array<number>(frames);
    let dts = 0;
    let idx = 0;
    for (const run of sttsRuns) {
      for (let k = 0; k < run.count; k++) {
        const cttsOffset = cttsOffsets && idx < cttsOffsets.length ? cttsOffsets[idx] : 0;
        ptsTicks[idx] = dts + cttsOffset;
        dts += run.delta;
        idx += 1;
      }
    }
    if (hasCtts) {
      ptsTicks.sort((a, b) => a - b);
    }
    for (let i = 0; i < frames; i++) {
      ptsSec.push(Math.max(0, (ptsTicks[i] - mediaTimeOffset) / timescale));
    }
  }

  return {
    frameCount: frames,
    fps: frames / durationSec,
    durationSec,
    timescale,
    isVfr,
    ptsSec,
    minDeltaSec,
    maxDeltaSec,
    keyframes,
    hasCtts,
    mediaTimeOffset,
    mediaTimeOffsetSec,
  };
}

export async function readMp4VideoInfo(file: Blob): Promise<Mp4VideoInfo | null> {
  try {
    let offset = 0;
    while (offset + 8 <= file.size) {
      const headLen = Math.min(16, file.size - offset);
      const head = await readBytes(file, offset, headLen);
      let size = head.getUint32(0);
      const type = fourcc(head, 4);
      let header = 8;
      if (size === 1) {
        if (headLen < 16) return null;
        size = Number(head.getBigUint64(8));
        header = 16;
      } else if (size === 0) {
        size = file.size - offset;
      }
      if (size < header || offset + size > file.size) return null;
      if (type === 'moov') {
        if (size > MAX_MOOV_BYTES) return null;
        const v = await readBytes(file, offset, size);
        const moov: Box = { type, start: 0, end: v.byteLength, body: header };
        for (const b of boxesIn(v, moov.body, moov.end)) {
          if (b.type !== 'trak') continue;
          const info = parseTrak(v, b);
          if (info) return info;
        }
        return null;
      }
      offset += size;
    }
  } catch {
    return null;
  }
  return null;
}
