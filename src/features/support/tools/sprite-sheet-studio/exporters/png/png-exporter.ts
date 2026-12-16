import type { AtlasLayoutResult } from '../../core/packing/atlas-packer';
import type { GeneratedFrame } from '../../types/studio.types';

export async function rgbaToPngBlob(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for PNG export.');
  }
  const copy = new Uint8ClampedArray(rgba);
  const imageData = new ImageData(copy, width, height);
  ctx.putImageData(imageData, 0, 0);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to encode PNG blob.'));
      }
    }, 'image/png');
  });
}

/**
 * Generates a separate labeled debug preview PNG of the atlas.
 * Never alters the clean game asset atlas.
 */
export async function renderLabeledAtlasPngBlob(
  atlasRgba: Uint8ClampedArray,
  layout: AtlasLayoutResult,
  frames: GeneratedFrame[],
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for labeled atlas preview.');
  }

  const copy = new Uint8ClampedArray(atlasRgba);
  ctx.putImageData(new ImageData(copy, layout.width, layout.height), 0, 0);

  const frameMap = new Map(frames.map((f) => [f.id, f]));
  ctx.strokeStyle = 'rgba(16, 163, 127, 0.85)';
  ctx.lineWidth = 1;
  ctx.font = 'bold 11px monospace';

  for (const placement of layout.placements) {
    const { x, y, width, height } = placement.rect;
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    const frame = frameMap.get(placement.frameId);
    const label = frame ? `${frame.sourceIndex}: ${frame.displayName}` : placement.frameId;
    ctx.fillStyle = 'rgba(17, 19, 24, 0.78)';
    ctx.fillRect(x + 2, y + 2, Math.min(width - 4, ctx.measureText(label).width + 8), 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(label, x + 6, y + 14, Math.max(20, width - 10));
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode labeled atlas PNG.'));
    }, 'image/png');
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
