import { zlibSync } from 'fflate';
import type { AnimatedFrameInput } from '../gif/gif-exporter';

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

// Precomputed IEEE 802.3 CRC32 table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeUint32BE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = (val >>> 24) & 0xff;
  buf[offset + 1] = (val >>> 16) & 0xff;
  buf[offset + 2] = (val >>> 8) & 0xff;
  buf[offset + 3] = val & 0xff;
}

function writeUint16BE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = (val >>> 8) & 0xff;
  buf[offset + 1] = val & 0xff;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  writeUint32BE(out, 0, data.length);
  for (let i = 0; i < 4; i++) {
    out[4 + i] = type.charCodeAt(i);
  }
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  writeUint32BE(out, 8 + data.length, crc);
  return out;
}

function encodeScanlines(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const rowOut = y * (stride + 1);
    raw[rowOut] = 0; // Filter type 0 (None)
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowOut + 1);
  }
  return zlibSync(raw, { level: 6 });
}

/**
 * Pure-TS spec-compliant APNG encoder (IHDR + acTL + fcTL + IDAT/fdAT + IEND).
 * Preserves full 8-bit RGBA alpha transparency.
 */
export function encodeApngBytes(
  frames: AnimatedFrameInput[],
  numPlays: number, // 0 = infinite
): Uint8Array {
  if (frames.length === 0) {
    throw new Error('Cannot encode APNG with zero frames.');
  }

  const width = frames[0].width;
  const height = frames[0].height;
  const chunks: Uint8Array[] = [PNG_SIGNATURE];

  // IHDR
  const ihdr = new Uint8Array(13);
  writeUint32BE(ihdr, 0, width);
  writeUint32BE(ihdr, 4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  chunks.push(makeChunk('IHDR', ihdr));

  // acTL
  const actl = new Uint8Array(8);
  writeUint32BE(actl, 0, frames.length);
  writeUint32BE(actl, 4, Math.max(0, numPlays));
  chunks.push(makeChunk('acTL', actl));

  let seqNum = 0;

  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const delayMs = Math.max(10, Math.round(frame.durationMs));
    const fctl = new Uint8Array(26);
    writeUint32BE(fctl, 0, seqNum++);
    writeUint32BE(fctl, 4, frame.width);
    writeUint32BE(fctl, 8, frame.height);
    writeUint32BE(fctl, 12, 0); // x_offset
    writeUint32BE(fctl, 16, 0); // y_offset
    writeUint16BE(fctl, 20, delayMs); // delay_num
    writeUint16BE(fctl, 22, 1000); // delay_den
    fctl[24] = 1; // dispose_op = APNG_DISPOSE_OP_BACKGROUND
    fctl[25] = 0; // blend_op = APNG_BLEND_OP_SOURCE
    chunks.push(makeChunk('fcTL', fctl));

    const compressed = encodeScanlines(frame.rgba, frame.width, frame.height);
    if (i === 0) {
      chunks.push(makeChunk('IDAT', compressed));
    } else {
      const fdat = new Uint8Array(4 + compressed.length);
      writeUint32BE(fdat, 0, seqNum++);
      fdat.set(compressed, 4);
      chunks.push(makeChunk('fdAT', fdat));
    }
  }

  chunks.push(makeChunk('IEND', new Uint8Array(0)));

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const result = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

export function exportAnimatedApng(frames: AnimatedFrameInput[], numPlays: number): Blob {
  const bytes = encodeApngBytes(frames, numPlays);
  const copy = new Uint8Array(bytes);
  return new Blob([copy], { type: 'image/png' });
}
