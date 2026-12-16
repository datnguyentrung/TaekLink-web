import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  buildAtlasJson,
  computeAtlasLayout,
  packAtlasRgba,
} from '../core/packing/atlas-packer';
import { encodeApngBytes } from '../exporters/apng/apng-exporter';
import { encodeGifBytes } from '../exporters/gif/gif-exporter';
import { muxAnimatedWebp } from '../exporters/webp/webp-exporter';
import { buildZipBytes } from '../exporters/zip/zip-exporter';
import type { GeneratedFrame } from '../types/studio.types';

function makeSolidRgba(w: number, h: number, r: number, g: number, b: number, a: number) {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = a;
  }
  return buf;
}

describe('Atlas Packing & JSON Schema', () => {
  it('packs 81 frames of 256x256 into a 2304x2304 atlas with exact JSON rects', () => {
    const frames: GeneratedFrame[] = Array.from({ length: 81 }, (_, i) => ({
      id: `frame_${String(i).padStart(3, '0')}`,
      sourceIndex: i,
      row: Math.floor(i / 9),
      column: i % 9,
      displayName: `f_${i}`,
      exportFilename: `f_${i}.png`,
      groupId: 'idle',
      sourceRect: { x: 0, y: 0, width: 455, height: 455 },
      visibleBounds: null,
      transform: { offsetX: 0, offsetY: 0, scale: 1, anchorX: null, anchorY: null },
      thumbnailUrl: '',
      originalThumbnailUrl: '',
      hasForeground: true,
      alphaNoisePixels: 0,
    }));

    const layout = computeAtlasLayout(
      frames.map((f) => ({ id: f.id, width: 256, height: 256 })),
      {
        columns: 9,
        rows: 9,
        autoLayout: false,
        padding: 0,
        spacing: 0,
        includeLabeledPreview: false,
        imageFilename: 'character_atlas.png',
      },
    );

    expect(layout.width).toBe(2304);
    expect(layout.height).toBe(2304);
    expect(layout.placements[80].rect).toEqual({ x: 2048, y: 2048, width: 256, height: 256 });

    const smallPacked = frames.slice(0, 2).map((f) => ({
      frame: f,
      rgba: makeSolidRgba(16, 16, 255, 0, 0, 255),
      width: 16,
      height: 16,
      anchor: { x: 8, y: 16 },
    }));
    const smallLayout = computeAtlasLayout(
      smallPacked.map((p) => ({ id: p.frame.id, width: 16, height: 16 })),
      {
        columns: 2,
        rows: 1,
        autoLayout: false,
        padding: 0,
        spacing: 0,
        includeLabeledPreview: false,
        imageFilename: 'test.png',
      },
    );
    const atlasRgba = packAtlasRgba(smallPacked, smallLayout);
    expect(atlasRgba.length).toBe(32 * 16 * 4);

    const json = buildAtlasJson(smallPacked, smallLayout, [], 'test.png');
    expect(json.schemaVersion).toBe('1.0.0');
    expect(json.frames[1].rect).toEqual({ x: 16, y: 0, width: 16, height: 16 });
    expect(json.frames[1].sourceRect).toEqual({ x: 0, y: 0, width: 455, height: 455 });
  });
});

describe('Real Binary Format Exporters (GIF, APNG, Animated WebP, ZIP)', () => {
  it('encodes a valid multi-frame GIF89a with semi-alpha warning', () => {
    const { bytes, warnings } = encodeGifBytes(
      [
        { rgba: makeSolidRgba(8, 8, 255, 0, 0, 255), width: 8, height: 8, durationMs: 100 },
        { rgba: makeSolidRgba(8, 8, 0, 255, 0, 128), width: 8, height: 8, durationMs: 120 },
      ],
      0,
    );
    const header = String.fromCharCode(...bytes.slice(0, 6));
    expect(header).toBe('GIF89a');
    expect(warnings.length).toBeGreaterThan(0);
  });

  it('encodes a valid multi-frame APNG with acTL, fcTL, IDAT, and fdAT chunks', () => {
    const bytes = encodeApngBytes(
      [
        { rgba: makeSolidRgba(8, 8, 255, 0, 0, 255), width: 8, height: 8, durationMs: 100 },
        { rgba: makeSolidRgba(8, 8, 0, 0, 255, 200), width: 8, height: 8, durationMs: 120 },
      ],
      0,
    );
    expect(bytes[0]).toBe(137);
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('IHDR');
    expect(text).toContain('acTL');
    expect(text).toContain('fcTL');
    expect(text).toContain('IDAT');
    expect(text).toContain('fdAT');
    expect(text).toContain('IEND');
  });

  it('muxes a valid RIFF Animated WebP with VP8X, ANIM, and ANMF chunks', () => {
    // Minimal synthetic single-frame VP8L RIFF container
    const fakeSingleWebp = new Uint8Array([
      ...'RIFF'.split('').map((c) => c.charCodeAt(0)),
      20, 0, 0, 0,
      ...'WEBP'.split('').map((c) => c.charCodeAt(0)),
      ...'VP8L'.split('').map((c) => c.charCodeAt(0)),
      8, 0, 0, 0,
      0x2f, 0, 0, 0, 0, 0, 0, 0,
    ]);
    const muxed = muxAnimatedWebp(
      [
        { webpBytes: fakeSingleWebp, durationMs: 80, width: 16, height: 16 },
        { webpBytes: fakeSingleWebp, durationMs: 120, width: 16, height: 16 },
      ],
      0,
    );
    const text = new TextDecoder('latin1').decode(muxed);
    expect(text.slice(0, 4)).toBe('RIFF');
    expect(text.slice(8, 12)).toBe('WEBP');
    expect(text).toContain('VP8X');
    expect(text).toContain('ANIM');
    expect(text).toContain('ANMF');
  });

  it('builds a valid ZIP archive containing expected entries', () => {
    const zip = buildZipBytes([
      { path: 'frames/idle/idle_01.png', data: new Uint8Array([1, 2, 3]) },
      { path: 'manifest.json', data: new TextEncoder().encode('{"ok":true}') },
    ]);
    const unpacked = unzipSync(zip);
    expect(Object.keys(unpacked)).toContain('frames/idle/idle_01.png');
    expect(Object.keys(unpacked)).toContain('manifest.json');
  });
});
