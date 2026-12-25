import { useEffect, useRef } from 'react';
import type { Point } from '@/features/motion-core';
import type { CameraSettings, CaptureTarget } from '../../types';
import { HAND_CONNECTIONS, POSE_CONNECTIONS } from '../../core/analysis/landmark-catalog';
import { pointConfidence } from '../../core/analysis/measurement-engine';
import { SHUTTER_TARGET } from '../../core/detection/punch-shutter';

function isInVideo(point: Point | undefined): point is Point {
  return !!point && point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
}

interface Props {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  landmarks: Point[] | null;
  handLandmarks: Point[][] | null;
  shutterProgress?: number | null;
  targets: CaptureTarget[];
  settings: CameraSettings;
  armed: boolean;
  triggeredTargetId: 'left' | 'right' | null;
}

export function CameraOverlayCanvas({
  videoRef,
  landmarks,
  handLandmarks,
  shutterProgress,
  targets,
  settings,
  armed,
  triggeredTargetId,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const vw = rect.width;
    const vh = rect.height;
    ctx.clearRect(0, 0, vw, vh);

    // The video box includes CSS zoom and can be smaller than the canvas.
    const videoRect = video?.getBoundingClientRect() ?? rect;
    const vidW = video?.videoWidth || vw;
    const vidH = video?.videoHeight || vh;
    const scale = Math.min(videoRect.width / vidW, videoRect.height / vidH);
    const drawW = vidW * scale;
    const drawH = vidH * scale;
    const ox = videoRect.left - rect.left + (videoRect.width - drawW) / 2;
    const oy = videoRect.top - rect.top + (videoRect.height - drawH) / 2;
    const mapX = (nx: number) => ox + (settings.mirror ? 1 - nx : nx) * drawW;
    const mapY = (ny: number) => oy + ny * drawH;

    // 1. Safe zone
    if (settings.showSafeZone) {
      ctx.save();
      ctx.strokeStyle = 'rgba(242, 244, 248, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(ox + drawW * 0.05, oy + drawH * 0.04, drawW * 0.9, drawH * 0.92);
      ctx.restore();
    }

    // 2. Alignment grid (rule of thirds)
    if (settings.showGrid) {
      ctx.save();
      ctx.strokeStyle = 'rgba(242, 244, 248, 0.16)';
      ctx.lineWidth = 1;
      for (const f of [1 / 3, 2 / 3]) {
        ctx.beginPath();
        ctx.moveTo(ox + drawW * f, oy);
        ctx.lineTo(ox + drawW * f, oy + drawH);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ox, oy + drawH * f);
        ctx.lineTo(ox + drawW, oy + drawH * f);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Body centerline
    if (settings.showCenterline) {
      ctx.save();
      let cx = ox + drawW * 0.5;
      if (landmarks && landmarks[23] && landmarks[24]) {
        cx = mapX((landmarks[23].x + landmarks[24].x) / 2);
      }
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(cx, oy);
      ctx.lineTo(cx, oy + drawH);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Kick / Hand targets
    if (settings.showTargets && targets.length > 0) {
      ctx.save();
      const baseDim = Math.min(drawW, drawH);
      for (const t of targets) {
        const tx = mapX(t.x);
        const ty = mapY(t.y);
        const r = t.radius * baseDim;
        const isHit = triggeredTargetId === t.id;
        ctx.strokeStyle = isHit ? '#22C55E' : armed ? '#D97706' : '#38BDF8';
        ctx.fillStyle = isHit
          ? 'rgba(34, 197, 94, 0.28)'
          : armed
            ? 'rgba(217, 119, 6, 0.16)'
            : 'rgba(56, 189, 248, 0.12)';
        ctx.lineWidth = isHit ? 4 : armed ? 3 : 2;
        ctx.beginPath();
        ctx.arc(tx, ty, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(tx, ty, Math.max(4, r * 0.14), 0, Math.PI * 2);
        ctx.fillStyle = isHit ? '#22C55E' : armed ? '#F59E0B' : '#38BDF8';
        ctx.fill();

        ctx.font = '700 12px system-ui, sans-serif';
        ctx.fillStyle = '#F2F4F8';
        ctx.textAlign = 'center';
        ctx.fillText(t.label, tx, ty - r - 6);
      }
      ctx.restore();
    }

    // 5. Pose skeleton
    if (settings.showSkeleton && landmarks && landmarks.length >= 33) {
      ctx.save();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.5;
      for (const [a, b] of POSE_CONNECTIONS) {
        const pa = landmarks[a];
        const pb = landmarks[b];
        if (!isInVideo(pa) || !isInVideo(pb) || pointConfidence(pa) < 0.35 || pointConfidence(pb) < 0.35) continue;
        ctx.beginPath();
        ctx.moveTo(mapX(pa.x), mapY(pa.y));
        ctx.lineTo(mapX(pb.x), mapY(pb.y));
        ctx.stroke();
      }
      ctx.font = '700 10px system-ui, sans-serif';
      landmarks.forEach((p, idx) => {
        if (!isInVideo(p)) return;
        const conf = pointConfidence(p);
        if (conf < 0.3) return;
        const px = mapX(p.x);
        const py = mapY(p.y);
        ctx.fillStyle = conf < 0.5 ? '#E11D48' : '#FFFFFF';
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fill();
        if (settings.showLandmarkIds) {
          ctx.fillStyle = 'rgba(14,17,22,0.85)';
          ctx.fillText(String(idx), px + 6, py + 3);
          ctx.fillStyle = '#F2F4F8';
          ctx.fillText(String(idx), px + 5, py + 2);
        }
      });
      ctx.restore();
    }

    // 6. Hand skeleton (when active)
    if (settings.showSkeleton && handLandmarks && handLandmarks.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      for (const hand of handLandmarks) {
        for (const [a, b] of HAND_CONNECTIONS) {
          const pa = hand[a];
          const pb = hand[b];
          if (!isInVideo(pa) || !isInVideo(pb)) continue;
          ctx.beginPath();
          ctx.moveTo(mapX(pa.x), mapY(pa.y));
          ctx.lineTo(mapX(pb.x), mapY(pb.y));
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    if (shutterProgress != null) {
      const x = mapX(SHUTTER_TARGET.x);
      const y = mapY(SHUTTER_TARGET.y);
      const radius = SHUTTER_TARGET.radius * Math.min(drawW, drawH);
      if (radius > 0) {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(7, 9, 13, 0.8)';
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
        if (shutterProgress > 0) {
          ctx.beginPath();
          ctx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * shutterProgress);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 5;
          ctx.stroke();
        }
        ctx.fillStyle = '#fff';
        ctx.font = `800 ${Math.max(9, radius * 0.52)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(shutterProgress > 0 ? String(Math.ceil((1 - shutterProgress) * 3)) : 'CHỤP', x, y, radius * 1.6);
      }
    }
  }, [videoRef, landmarks, handLandmarks, shutterProgress, targets, settings, armed, triggeredTargetId]);

  return <canvas ref={canvasRef} className="pl-overlay-canvas" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />;
}
