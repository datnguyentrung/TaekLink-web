import { applyPalette, GIFEncoder, quantize } from 'gifenc';

export interface AnimatedFrameInput {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  durationMs: number;
}

export interface GifExportResult {
  bytes: Uint8Array;
  blob: Blob;
  warnings: string[];
}

/**
 * Encodes an animated GIF using gifenc with per-frame palette quantization,
 * binary transparency, per-frame delay, and loop count.
 * GIF supports max 256 colors per frame and binary alpha only (no semi-transparency).
 */
export function encodeGifBytes(
  frames: AnimatedFrameInput[],
  loopRepeat: number, // 0 = infinite, -1 = play once, N > 0 = N loops
): { bytes: Uint8Array; warnings: string[] } {
  if (frames.length === 0) {
    throw new Error('Cannot encode GIF with zero frames.');
  }

  const warnings: string[] = [];
  let hasSemiAlpha = false;

  const gif = GIFEncoder();

  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    if (!hasSemiAlpha) {
      for (let p = 3; p < frame.rgba.length; p += 4) {
        const a = frame.rgba[p];
        if (a > 0 && a < 255) {
          hasSemiAlpha = true;
          break;
        }
      }
    }

    const palette = quantize(frame.rgba, 256, {
      format: 'rgba4444',
      oneBitAlpha: true,
      clearAlpha: true,
      clearAlphaThreshold: 127,
    });
    const index = applyPalette(frame.rgba, palette, 'rgba4444');

    // Find transparent index if any
    let transparentIndex = -1;
    for (let c = 0; c < palette.length; c++) {
      if ((palette[c][3] ?? 255) === 0) {
        transparentIndex = c;
        break;
      }
    }

    gif.writeFrame(index, frame.width, frame.height, {
      palette,
      delay: Math.max(10, Math.round(frame.durationMs)),
      repeat: i === 0 ? loopRepeat : undefined,
      transparent: transparentIndex !== -1,
      transparentIndex: transparentIndex !== -1 ? transparentIndex : 0,
      dispose: 2,
    });
  }

  gif.finish();

  if (hasSemiAlpha) {
    warnings.push(
      'GIF only supports binary transparency and max 256 colors; semi-transparent edges were thresholded. Use APNG or Animated WebP for full alpha.',
    );
  }

  return { bytes: gif.bytes(), warnings };
}

export function exportAnimatedGif(
  frames: AnimatedFrameInput[],
  loopRepeat: number,
): GifExportResult {
  const { bytes, warnings } = encodeGifBytes(frames, loopRepeat);
  const copy = new Uint8Array(bytes);
  return {
    bytes: copy,
    blob: new Blob([copy], { type: 'image/gif' }),
    warnings,
  };
}
