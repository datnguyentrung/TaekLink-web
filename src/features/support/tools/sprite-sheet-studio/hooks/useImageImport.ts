import { useCallback, useEffect } from 'react';
import { toast } from 'sonner';
import {
  MAX_IMAGE_PIXELS_HARD_LIMIT,
  MAX_IMAGE_PIXELS_SOFT_WARNING,
  SUPPORTED_IMAGE_EXTENSIONS,
  SUPPORTED_IMAGE_MIME_TYPES,
} from '../constants/studio.constants';
import { analyzeAlphaChannel } from '../core/alpha/alpha-processing';
import { useSpriteStudioStore } from '../state/useSpriteStudioStore';
import type { SourceImageMeta } from '../types/studio.types';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function getFormatLabel(file: File): string {
  if (file.type === 'image/png' || file.name.toLowerCase().endsWith('.png')) return 'PNG';
  if (file.type === 'image/webp' || file.name.toLowerCase().endsWith('.webp')) return 'WebP';
  if (
    file.type === 'image/jpeg' ||
    file.name.toLowerCase().endsWith('.jpg') ||
    file.name.toLowerCase().endsWith('.jpeg')
  ) {
    return 'JPEG';
  }
  return 'Image';
}

function validateImageFile(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const hasSupportedMime = (SUPPORTED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type);
  const hasSupportedExt = SUPPORTED_IMAGE_EXTENSIONS.some((ext) => lowerName.endsWith(ext));

  if (!hasSupportedMime && !hasSupportedExt) {
    return `Unsupported format "${file.name}". Please use PNG, WebP, or JPEG/JPG.`;
  }
  if (file.size === 0) {
    return `File "${file.name}" is empty (0 bytes).`;
  }
  return null;
}

export function useImageImport() {
  const setIsImporting = useSpriteStudioStore((s) => s.setIsImporting);
  const setImportError = useSpriteStudioStore((s) => s.setImportError);
  const setSourceImage = useSpriteStudioStore((s) => s.setSourceImage);

  const importFile = useCallback(
    async (file: File) => {
      const validationError = validateImageFile(file);
      if (validationError) {
        setImportError(validationError);
        toast.error(validationError);
        return;
      }

      setIsImporting(true);
      setImportError(null);
      let objectUrl = '';
      let bitmap: ImageBitmap | null = null;

      try {
        objectUrl = URL.createObjectURL(file);
        bitmap = await createImageBitmap(file);
        const { width, height } = bitmap;

        if (width < 1 || height < 1) {
          throw new Error('Decoded image has invalid dimensions.');
        }

        const totalPixels = width * height;
        if (totalPixels > MAX_IMAGE_PIXELS_HARD_LIMIT) {
          throw new Error(
            `Image ${width}×${height} exceeds browser memory safety limit (8192×8192 = 256 MiB RGBA).`,
          );
        }

        if (totalPixels > MAX_IMAGE_PIXELS_SOFT_WARNING) {
          toast.warning(
            `Large spritesheet (${width}×${height}, ~${Math.round((totalPixels * 4) / (1024 * 1024))} MiB RGBA). Processing may take a moment.`,
          );
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          throw new Error('Could not initialize 2D canvas context to inspect pixels.');
        }
        ctx.drawImage(bitmap, 0, 0);
        const imageData = ctx.getImageData(0, 0, width, height);
        const analysis = analyzeAlphaChannel(imageData.data, width, height, 8);

        const meta: SourceImageMeta = {
          id: `src_${Date.now().toString(36)}`,
          fileName: file.name || 'clipboard-image.png',
          mimeType: file.type || 'image/png',
          formatLabel: getFormatLabel(file),
          fileSizeBytes: file.size,
          width,
          height,
          hasAlphaChannel: analysis.hasAlphaChannel,
          hasSemiTransparency: analysis.hasSemiTransparency,
          visibleBounds: analysis.visibleBounds,
          foregroundPixelCount: analysis.foregroundPixelCount,
          objectUrl,
          bitmap,
          rgba: imageData.data,
          memoryFootprintBytes: imageData.data.byteLength,
        };

        setSourceImage(meta);
        toast.success(`Imported ${meta.fileName} (${width}×${height})`);
      } catch (err) {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        if (bitmap) bitmap.close();
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to decode image file. The file may be corrupted.';
        setImportError(message);
        toast.error(message);
      } finally {
        setIsImporting(false);
      }
    },
    [setImportError, setIsImporting, setSourceImage],
  );

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (isEditableTarget(e.target)) return;
      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void importFile(file);
            return;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [importFile]);

  return { importFile };
}
