import type { AnimatedFrameInput } from '../gif/gif-exporter';

export interface MuxWebpFrame {
  webpBytes: Uint8Array;
  durationMs: number;
  width: number;
  height: number;
}

function writeUint32LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
  buf[offset + 2] = (val >>> 16) & 0xff;
  buf[offset + 3] = (val >>> 24) & 0xff;
}

function writeUint24LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
  buf[offset + 2] = (val >>> 16) & 0xff;
}

function writeUint16LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
}

function readUint32LE(buf: Uint8Array, offset: number): number {
  return (
    (buf[offset] |
      (buf[offset + 1] << 8) |
      (buf[offset + 2] << 16) |
      (buf[offset + 3] << 24)) >>>
    0
  );
}

function makeFourCC(buf: Uint8Array, offset: number, code: string): void {
  for (let i = 0; i < 4; i++) {
    buf[offset + i] = code.charCodeAt(i);
  }
}

function readFourCC(buf: Uint8Array, offset: number): string {
  return String.fromCharCode(buf[offset], buf[offset + 1], buf[offset + 2], buf[offset + 3]);
}

function extractFramePayloadChunks(webpBytes: Uint8Array): {
  payloadChunks: Uint8Array[];
  hasAlpha: boolean;
} {
  if (
    webpBytes.length < 12 ||
    readFourCC(webpBytes, 0) !== 'RIFF' ||
    readFourCC(webpBytes, 8) !== 'WEBP'
  ) {
    throw new Error('Invalid single-frame WebP RIFF header.');
  }

  const payloadChunks: Uint8Array[] = [];
  let hasAlpha = false;
  let offset = 12;

  while (offset + 8 <= webpBytes.length) {
    const fourCC = readFourCC(webpBytes, offset);
    const size = readUint32LE(webpBytes, offset + 4);
    const paddedSize = size + (size & 1);
    const chunkEnd = offset + 8 + paddedSize;
    if (chunkEnd > webpBytes.length) break;

    if (fourCC === 'ALPH') {
      hasAlpha = true;
      payloadChunks.push(webpBytes.subarray(offset, chunkEnd));
    } else if (fourCC === 'VP8 ' || fourCC === 'VP8L') {
      if (fourCC === 'VP8L') {
        // VP8L bit 4 of byte 4 (signature 0x2f + 4 bytes) indicates alpha
        hasAlpha = true;
      }
      payloadChunks.push(webpBytes.subarray(offset, chunkEnd));
    }

    offset = chunkEnd;
  }

  if (payloadChunks.length === 0) {
    throw new Error('No VP8/VP8L bitstream chunk found in WebP frame.');
  }

  return { payloadChunks, hasAlpha };
}

/**
 * Pure-TS RIFF Animated WebP muxer.
 * Builds RIFF/WEBP with VP8X (Animation + Alpha flags), ANIM, and ANMF chunks.
 */
export function muxAnimatedWebp(frames: MuxWebpFrame[], loopCount: number): Uint8Array {
  if (frames.length === 0) {
    throw new Error('Cannot mux Animated WebP with zero frames.');
  }

  const width = frames[0].width;
  const height = frames[0].height;
  const anmfChunks: Uint8Array[] = [];
  let anyAlpha = false;

  for (const frame of frames) {
    const { payloadChunks, hasAlpha } = extractFramePayloadChunks(frame.webpBytes);
    if (hasAlpha) anyAlpha = true;

    const payloadLen = payloadChunks.reduce((sum, c) => sum + c.length, 0);
    const anmfBodyLen = 16 + payloadLen;
    const paddedBodyLen = anmfBodyLen + (anmfBodyLen & 1);
    const anmf = new Uint8Array(8 + paddedBodyLen);

    makeFourCC(anmf, 0, 'ANMF');
    writeUint32LE(anmf, 4, anmfBodyLen);
    // Frame X/Y = 0, Width - 1, Height - 1, Duration (24-bit ms), Flags = 0x03 (dispose=1, blend=1 no-blend)
    writeUint24LE(anmf, 8, 0);
    writeUint24LE(anmf, 11, 0);
    writeUint24LE(anmf, 14, Math.max(0, frame.width - 1));
    writeUint24LE(anmf, 17, Math.max(0, frame.height - 1));
    writeUint24LE(anmf, 20, Math.max(10, Math.round(frame.durationMs)));
    anmf[23] = 0x03; // dispose to background + do not blend

    let pos = 24;
    for (const chunk of payloadChunks) {
      anmf.set(chunk, pos);
      pos += chunk.length;
    }

    anmfChunks.push(anmf);
  }

  // VP8X chunk (10 bytes payload)
  const vp8x = new Uint8Array(18);
  makeFourCC(vp8x, 0, 'VP8X');
  writeUint32LE(vp8x, 4, 10);
  vp8x[8] = (anyAlpha ? 0x10 : 0x00) | 0x02; // Alpha (bit 4) + Animation (bit 1)
  writeUint24LE(vp8x, 12, Math.max(0, width - 1));
  writeUint24LE(vp8x, 15, Math.max(0, height - 1));

  // ANIM chunk (6 bytes payload)
  const anim = new Uint8Array(14);
  makeFourCC(anim, 0, 'ANIM');
  writeUint32LE(anim, 4, 6);
  writeUint32LE(anim, 8, 0); // Background color BGRA = transparent
  writeUint16LE(anim, 12, Math.max(0, loopCount)); // 0 = infinite

  const anmfTotal = anmfChunks.reduce((sum, c) => sum + c.length, 0);
  const riffSize = 4 + vp8x.length + anim.length + anmfTotal;
  const out = new Uint8Array(8 + riffSize);

  makeFourCC(out, 0, 'RIFF');
  writeUint32LE(out, 4, riffSize);
  makeFourCC(out, 8, 'WEBP');

  let cursor = 12;
  out.set(vp8x, cursor);
  cursor += vp8x.length;
  out.set(anim, cursor);
  cursor += anim.length;
  for (const chunk of anmfChunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }

  return out;
}

export async function checkAnimatedWebpSupport(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 2;
  return new Promise<boolean>((resolve) => {
    canvas.toBlob((blob) => {
      resolve(Boolean(blob && blob.type === 'image/webp'));
    }, 'image/webp');
  });
}

async function encodeSingleWebpFrame(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  quality: number,
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D context for WebP encoding.');
  }
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/webp', quality);
  });

  if (!blob || blob.type !== 'image/webp') {
    throw new Error(
      'This browser does not support WebP canvas encoding. Try APNG or GIF export instead.',
    );
  }

  const buffer = await blob.arrayBuffer();
  return new Uint8Array(buffer);
}

export async function exportAnimatedWebp(
  frames: AnimatedFrameInput[],
  loopCount: number,
  quality = 0.92,
): Promise<Blob> {
  const muxFrames: MuxWebpFrame[] = [];
  for (const frame of frames) {
    const webpBytes = await encodeSingleWebpFrame(
      frame.rgba,
      frame.width,
      frame.height,
      quality,
    );
    muxFrames.push({
      webpBytes,
      durationMs: frame.durationMs,
      width: frame.width,
      height: frame.height,
    });
  }

  const muxed = muxAnimatedWebp(muxFrames, loopCount);
  const copy = new Uint8Array(muxed);
  return new Blob([copy], { type: 'image/webp' });
}
