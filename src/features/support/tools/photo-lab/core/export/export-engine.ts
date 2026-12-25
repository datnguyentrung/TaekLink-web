import { buildZipBlob, type ZipFileEntry } from '@/features/support/tools/sprite-sheet-studio/exporters/zip/zip-exporter';
import type {
  AnnotationItem,
  CustomAngleMeasurement,
  OverlayLayers,
  PhotoAnalysisRecord,
  PhotoMetadata,
} from '../../types';
import { LANDMARK_CATALOG, POSE_CONNECTIONS } from '../analysis/landmark-catalog';
import { measureAngle2D, pointConfidence } from '../analysis/measurement-engine';

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function drawAnnotations(
  ctx: CanvasRenderingContext2D,
  annotations: readonly AnnotationItem[],
  w: number,
  h: number,
): void {
  ctx.save();
  for (const item of annotations) {
    ctx.strokeStyle = item.color;
    ctx.fillStyle = item.color;
    ctx.lineWidth = Math.max(2, w / 400);
    const x1 = item.p1.x * w;
    const y1 = item.p1.y * h;
    const x2 = (item.p2?.x ?? item.p1.x) * w;
    const y2 = (item.p2?.y ?? item.p1.y) * h;

    if (item.type === 'line' || item.type === 'arrow') {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      if (item.type === 'arrow') {
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const head = Math.max(10, w / 70);
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45));
        ctx.lineTo(x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45));
        ctx.closePath();
        ctx.fill();
      }
    } else if (item.type === 'hline') {
      ctx.beginPath();
      ctx.moveTo(0, y1);
      ctx.lineTo(w, y1);
      ctx.stroke();
    } else if (item.type === 'vline') {
      ctx.beginPath();
      ctx.moveTo(x1, 0);
      ctx.lineTo(x1, h);
      ctx.stroke();
    } else if (item.type === 'circle') {
      const r = Math.hypot(x2 - x1, y2 - y1);
      ctx.beginPath();
      ctx.arc(x1, y1, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (item.type === 'rect') {
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
    } else if (item.type === 'target') {
      ctx.beginPath();
      ctx.arc(x1, y1, Math.max(12, w / 55), 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x1, y1, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.type === 'text' && item.text) {
      const fontSize = Math.max(14, Math.round(w / 48));
      ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(14,17,22,0.72)';
      const m = ctx.measureText(item.text);
      ctx.fillRect(x1 - 4, y1 - fontSize, m.width + 8, fontSize + 6);
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, x1, y1);
    }
  }
  ctx.restore();
}

export async function renderAnnotatedPhotoBlob(
  originalBlob: Blob,
  analysis: PhotoAnalysisRecord | null,
  layers: Partial<OverlayLayers>,
  skeletonColor = '#38BDF8',
): Promise<Blob> {
  const bitmap = await createImageBitmap(originalBlob);
  try {
    const w = bitmap.width;
    const h = bitmap.height;
    const aspect = h > 0 ? w / h : 1;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return originalBlob;

    if (layers.originalImage !== false) {
      ctx.drawImage(bitmap, 0, 0, w, h);
    } else {
      ctx.fillStyle = '#0E1116';
      ctx.fillRect(0, 0, w, h);
    }

    const lms = analysis?.landmarks;
    if (lms && lms.length >= 33) {
      if (layers.skeleton) {
        ctx.strokeStyle = skeletonColor;
        ctx.lineWidth = Math.max(2, w / 360);
        for (const [a, b] of POSE_CONNECTIONS) {
          const pa = lms[a];
          const pb = lms[b];
          if (!pa || !pb || pointConfidence(pa) < 0.3 || pointConfidence(pb) < 0.3) continue;
          ctx.beginPath();
          ctx.moveTo(pa.x * w, pa.y * h);
          ctx.lineTo(pb.x * w, pb.y * h);
          ctx.stroke();
        }
      }

      if (layers.landmarkPoints || layers.landmarkIds) {
        const r = Math.max(3, w / 220);
        const fontSize = Math.max(10, Math.round(w / 90));
        ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
        lms.forEach((p, idx) => {
          if (pointConfidence(p) < 0.25) return;
          const x = p.x * w;
          const y = p.y * h;
          if (layers.landmarkPoints) {
            ctx.fillStyle = pointConfidence(p) < 0.5 ? '#E11D48' : '#FFFFFF';
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
          }
          if (layers.landmarkIds) {
            ctx.fillStyle = 'rgba(14,17,22,0.8)';
            ctx.fillText(String(idx), x + r + 2, y + fontSize * 0.3);
            ctx.fillStyle = '#F2F4F8';
            ctx.fillText(String(idx), x + r + 1, y + fontSize * 0.3 - 1);
          }
        });
      }

      if (layers.jointAngles && analysis.customAngles.length > 0) {
        const fontSize = Math.max(13, Math.round(w / 62));
        ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
        for (const ang of analysis.customAngles as CustomAngleMeasurement[]) {
          const res = measureAngle2D(lms, ang.a, ang.b, ang.c, aspect);
          if (!res) continue;
          const vb = lms[ang.b];
          const label = `${ang.label}: ${res.deg.toFixed(1)}°`;
          ctx.fillStyle = 'rgba(14,17,22,0.78)';
          const tw = ctx.measureText(label).width;
          ctx.fillRect(vb.x * w + 8, vb.y * h - fontSize, tw + 10, fontSize + 6);
          ctx.fillStyle = ang.color;
          ctx.fillText(label, vb.x * w + 13, vb.y * h);
        }
      }
    }

    if (layers.annotations && analysis && analysis.annotations.length > 0) {
      drawAnnotations(ctx, analysis.annotations, w, h);
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );
    return blob ?? originalBlob;
  } finally {
    bitmap.close();
  }
}

export function buildAnalysisJsonBlob(meta: PhotoMetadata, analysis: PhotoAnalysisRecord | null): Blob {
  const payload = {
    exportedAt: new Date().toISOString(),
    metadata: meta,
    analysis,
    disclaimer:
      'Tọa độ và góc 2D/3D được ước lượng từ mô hình MediaPipe monocular; không phải phép đo lực hoặc điểm thi đấu chính thức.',
  };
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
}

export function buildAnalysisCsvBlob(meta: PhotoMetadata, analysis: PhotoAnalysisRecord | null): Blob {
  const rows: string[] = ['id,en,vi,x,y,z,visibility,presence'];
  if (analysis?.landmarks) {
    analysis.landmarks.forEach((p, idx) => {
      const m = LANDMARK_CATALOG[idx];
      rows.push(
        [
          idx,
          m?.en ?? '',
          `"${m?.vi ?? ''}"`,
          p.x.toFixed(5),
          p.y.toFixed(5),
          (p.z ?? 0).toFixed(5),
          (p.visibility ?? 1).toFixed(4),
          (p.presence ?? 1).toFixed(4),
        ].join(','),
      );
    });
  } else {
    rows.push(`# No landmarks recorded for photo ${meta.id}`);
  }
  return new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
}

export async function exportPhotosAsZip(
  items: { meta: PhotoMetadata; blob: Blob }[],
): Promise<Blob> {
  const entries: ZipFileEntry[] = [];
  for (let i = 0; i < items.length; i++) {
    const { meta, blob } = items[i];
    const safeName = (meta.title || meta.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
    const data = new Uint8Array(await blob.arrayBuffer());
    entries.push({ path: `${String(i + 1).padStart(2, '0')}_${safeName}.${ext}`, data });
  }
  return buildZipBlob(entries);
}
