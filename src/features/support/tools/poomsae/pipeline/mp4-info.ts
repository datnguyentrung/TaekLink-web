/**
 * Reads the exact video frame count and rate from an MP4/MOV container (moov > trak > mdia > minf > stbl > stts).
 * Playback-based fps detection (requestVideoFrameCallback) is unreliable: when the decoder lags it skips frames and
 * reports half the real rate, which would silently make the analysis skip frames. The container does not lie.
 * Returns null for other containers (WebM, ...) or unreadable files; the caller then falls back to estimation.
 */
export interface Mp4VideoInfo {
  frameCount: number;
  fps: number;
  durationSec: number;
}

const MAX_MOOV_BYTES = 96 * 1024 * 1024;

async function readBytes(file: Blob, start: number, length: number): Promise<DataView> {
  return new DataView(await file.slice(start, start + length).arrayBuffer());
}

const fourcc = (v: DataView, o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));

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

function parseTrak(v: DataView, trak: Box): Mp4VideoInfo | null {
  const mdia = child(v, trak, 'mdia');
  if (!mdia) return null;
  const hdlr = child(v, mdia, 'hdlr');
  if (!hdlr || fourcc(v, hdlr.body + 8) !== 'vide') return null;
  const mdhd = child(v, mdia, 'mdhd');
  const minf = child(v, mdia, 'minf');
  const stbl = minf && child(v, minf, 'stbl');
  const stts = stbl && child(v, stbl, 'stts');
  if (!mdhd || !stts) return null;
  const version = v.getUint8(mdhd.body);
  const timescale = version === 1 ? v.getUint32(mdhd.body + 20) : v.getUint32(mdhd.body + 12);
  const entries = v.getUint32(stts.body + 4);
  let frames = 0;
  let ticks = 0;
  for (let i = 0; i < entries; i++) {
    const at = stts.body + 8 + i * 8;
    if (at + 8 > stts.end) return null;
    const count = v.getUint32(at);
    const delta = v.getUint32(at + 4);
    frames += count;
    ticks += count * delta;
  }
  if (!frames || !ticks || !timescale) return null;
  const durationSec = ticks / timescale;
  return { frameCount: frames, fps: frames / durationSec, durationSec };
}

export async function readMp4VideoInfo(file: Blob): Promise<Mp4VideoInfo | null> {
  try {
    let offset = 0;
    while (offset + 8 <= file.size) {
      const head = await readBytes(file, offset, 16);
      let size = head.getUint32(0);
      const type = fourcc(head, 4);
      if (size === 1) size = Number(head.getBigUint64(8));
      else if (size === 0) size = file.size - offset;
      if (size < 8) return null;
      if (type === 'moov') {
        if (size > MAX_MOOV_BYTES) return null;
        const v = await readBytes(file, offset, size);
        const moov: Box = { type, start: 0, end: v.byteLength, body: 8 };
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
