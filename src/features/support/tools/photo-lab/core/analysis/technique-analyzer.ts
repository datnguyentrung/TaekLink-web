import type { Point } from '@/features/motion-core';
import type { TechniqueGroupId } from '../../types';
import {
  estimateBodyHeightNorm,
  measureAngle2D,
  pointConfidence,
  segmentTiltFromHorizontal,
  segmentTiltFromVertical,
} from './measurement-engine';

export interface MetricItem {
  id: string;
  label: string;
  value: string;
  note?: string;
  lowConfidence?: boolean;
}

export interface TechniqueAnalysisReport {
  group: TechniqueGroupId;
  kickingLeg?: 'left' | 'right';
  supportingLeg?: 'left' | 'right';
  metrics: MetricItem[];
  disclaimer: string;
}

function fmtDeg(v: number | null | undefined): string {
  return v !== null && v !== undefined && Number.isFinite(v) ? `${v.toFixed(1)}°` : '—';
}

function fmtPct(v: number | null | undefined): string {
  return v !== null && v !== undefined && Number.isFinite(v) ? `${(v * 100).toFixed(0)}%` : '—';
}

export function detectKickingLeg(landmarks: readonly Point[]): 'left' | 'right' {
  const la = landmarks[27];
  const ra = landmarks[28];
  if (!la && ra) return 'right';
  if (la && !ra) return 'left';
  if (!la || !ra) return 'right';
  // In image coordinates, smaller y means higher foot.
  return la.y < ra.y ? 'left' : 'right';
}

function relativeFootHeightLabel(footY: number, landmarks: readonly Point[]): string {
  const nose = landmarks[0]?.y ?? 0.2;
  const shoulderY = ((landmarks[11]?.y ?? 0.35) + (landmarks[12]?.y ?? 0.35)) / 2;
  const hipY = ((landmarks[23]?.y ?? 0.55) + (landmarks[24]?.y ?? 0.55)) / 2;
  if (footY <= nose + 0.03) return 'Cao hơn / ngang đầu';
  if (footY <= shoulderY + 0.03) return 'Ngang vai / mặt';
  if (footY <= hipY) return 'Ngang thân / bụng';
  return 'Dưới hông';
}

export function analyzeTechnique(
  landmarks: readonly Point[] | null,
  aspect: number,
  group: TechniqueGroupId,
  manualKickLeg?: 'left' | 'right',
): TechniqueAnalysisReport {
  const baseDisclaimer =
    'Các chỉ số trên là phép đo hình học 2D ước lượng từ khung hình, không phải điểm chấm thi đấu chính thức hay phép đo lực.';
  if (!landmarks || landmarks.length < 33) {
    return {
      group,
      metrics: [],
      disclaimer: baseDisclaimer,
    };
  }

  const ls = landmarks[11];
  const rs = landmarks[12];
  const lh = landmarks[23];
  const rh = landmarks[24];
  const bodyH = estimateBodyHeightNorm(landmarks, aspect);
  const shoulderMid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  const hipMid = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
  const trunkTilt = segmentTiltFromVertical(hipMid, shoulderMid, aspect);
  const shoulderTilt = segmentTiltFromHorizontal(ls, rs, aspect);
  const hipTilt = segmentTiltFromHorizontal(lh, rh, aspect);

  if (group === 'kick') {
    const kickLeg = manualKickLeg ?? detectKickingLeg(landmarks);
    const supportLeg: 'left' | 'right' = kickLeg === 'left' ? 'right' : 'left';
    const kHip = kickLeg === 'left' ? 23 : 24;
    const kKnee = kickLeg === 'left' ? 25 : 26;
    const kAnkle = kickLeg === 'left' ? 27 : 28;
    const kFoot = kickLeg === 'left' ? 31 : 32;
    const kShoulder = kickLeg === 'left' ? 11 : 12;

    const sHip = supportLeg === 'left' ? 23 : 24;
    const sKnee = supportLeg === 'left' ? 25 : 26;
    const sAnkle = supportLeg === 'left' ? 27 : 28;

    const kickKnee = measureAngle2D(landmarks, kHip, kKnee, kAnkle, aspect);
    const supportKnee = measureAngle2D(landmarks, sHip, sKnee, sAnkle, aspect);
    const hipLift = measureAngle2D(landmarks, kShoulder, kHip, kKnee, aspect);
    const footY = landmarks[kFoot]?.y ?? landmarks[kAnkle]?.y ?? 1;

    return {
      group,
      kickingLeg: kickLeg,
      supportingLeg: supportLeg,
      metrics: [
        { id: 'kick-leg', label: 'Chân đá / chân trụ', value: `${kickLeg === 'left' ? 'Trái' : 'Phải'} / ${supportLeg === 'left' ? 'Trái' : 'Phải'}` },
        { id: 'kick-knee', label: 'Góc gối chân đá', value: fmtDeg(kickKnee?.deg), lowConfidence: kickKnee?.lowConfidence },
        { id: 'support-knee', label: 'Góc gối chân trụ', value: fmtDeg(supportKnee?.deg), lowConfidence: supportKnee?.lowConfidence },
        { id: 'hip-lift', label: 'Góc nâng hông (vai–hông–gối)', value: fmtDeg(hipLift?.deg), lowConfidence: hipLift?.lowConfidence },
        { id: 'foot-height', label: 'Vị trí bàn chân', value: relativeFootHeightLabel(footY, landmarks) },
        { id: 'trunk-tilt', label: 'Độ nghiêng thân', value: fmtDeg(trunkTilt) },
        { id: 'shoulder-tilt', label: 'Độ nghiêng vai', value: fmtDeg(shoulderTilt) },
        { id: 'hip-tilt', label: 'Độ nghiêng hông', value: fmtDeg(hipTilt) },
      ],
      disclaimer: baseDisclaimer,
    };
  }

  if (group === 'hand' || group === 'block') {
    const lElbow = measureAngle2D(landmarks, 11, 13, 15, aspect);
    const rElbow = measureAngle2D(landmarks, 12, 14, 16, aspect);
    const lShoulder = measureAngle2D(landmarks, 23, 11, 13, aspect);
    const rShoulder = measureAngle2D(landmarks, 24, 12, 14, aspect);
    const wristDiff = Math.abs((landmarks[15]?.y ?? 0) - (landmarks[16]?.y ?? 0));
    return {
      group,
      metrics: [
        { id: 'l-elbow', label: 'Góc khuỷu tay trái', value: fmtDeg(lElbow?.deg), lowConfidence: lElbow?.lowConfidence },
        { id: 'r-elbow', label: 'Góc khuỷu tay phải', value: fmtDeg(rElbow?.deg), lowConfidence: rElbow?.lowConfidence },
        { id: 'l-shoulder', label: 'Góc vai trái (hông–vai–khuỷu)', value: fmtDeg(lShoulder?.deg), lowConfidence: lShoulder?.lowConfidence },
        { id: 'r-shoulder', label: 'Góc vai phải (hông–vai–khuỷu)', value: fmtDeg(rShoulder?.deg), lowConfidence: rShoulder?.lowConfidence },
        { id: 'wrist-asym', label: 'Chênh cao độ cổ tay', value: bodyH ? fmtPct(wristDiff / bodyH) : fmtPct(wristDiff) },
        { id: 'shoulder-tilt', label: 'Độ nghiêng vai', value: fmtDeg(shoulderTilt) },
        { id: 'trunk-tilt', label: 'Độ nghiêng thân', value: fmtDeg(trunkTilt) },
      ],
      disclaimer: baseDisclaimer,
    };
  }

  if (group === 'stance' || group === 'poomsae') {
    const lKnee = measureAngle2D(landmarks, 23, 25, 27, aspect);
    const rKnee = measureAngle2D(landmarks, 24, 26, 28, aspect);
    const la = landmarks[27];
    const ra = landmarks[28];
    const stanceDistNorm = la && ra ? Math.hypot((la.x - ra.x) * aspect, la.y - ra.y) : null;
    const stanceRatio = stanceDistNorm && bodyH ? stanceDistNorm / bodyH : null;
    const hipBetweenFeet =
      la && ra && Math.abs(ra.x - la.x) > 0.01
        ? ((hipMid.x - Math.min(la.x, ra.x)) / Math.abs(ra.x - la.x)) * 100
        : 50;
    return {
      group,
      metrics: [
        { id: 'stance-width', label: 'Độ rộng tấn / chiều cao', value: fmtPct(stanceRatio), lowConfidence: pointConfidence(la) < 0.5 || pointConfidence(ra) < 0.5 },
        { id: 'l-knee', label: 'Góc gối trái', value: fmtDeg(lKnee?.deg), lowConfidence: lKnee?.lowConfidence },
        { id: 'r-knee', label: 'Góc gối phải', value: fmtDeg(rKnee?.deg), lowConfidence: rKnee?.lowConfidence },
        { id: 'hip-pos', label: 'Vị trí hông giữa hai chân', value: `${Math.max(0, Math.min(100, hipBetweenFeet)).toFixed(0)}%` },
        { id: 'trunk-tilt', label: 'Độ nghiêng thân', value: fmtDeg(trunkTilt) },
        { id: 'hip-tilt', label: 'Độ nghiêng hông', value: fmtDeg(hipTilt) },
      ],
      disclaimer: baseDisclaimer,
    };
  }

  // Balance / symmetry / general
  const lKnee = measureAngle2D(landmarks, 23, 25, 27, aspect);
  const rKnee = measureAngle2D(landmarks, 24, 26, 28, aspect);
  const lElbow = measureAngle2D(landmarks, 11, 13, 15, aspect);
  const rElbow = measureAngle2D(landmarks, 12, 14, 16, aspect);
  const la = landmarks[27];
  const ra = landmarks[28];
  const supportCenterX = la && ra ? (la.x + ra.x) / 2 : hipMid.x;
  const comOffset = Math.abs(hipMid.x - supportCenterX) * aspect;
  return {
    group,
    metrics: [
      { id: 'com-offset', label: 'Độ lệch tâm thân chiếu 2D', value: bodyH ? fmtPct(comOffset / bodyH) : fmtPct(comOffset) },
      { id: 'trunk-tilt', label: 'Độ nghiêng thân', value: fmtDeg(trunkTilt) },
      { id: 'shoulder-tilt', label: 'Độ nghiêng vai', value: fmtDeg(shoulderTilt) },
      { id: 'hip-tilt', label: 'Độ nghiêng hông', value: fmtDeg(hipTilt) },
      { id: 'knee-diff', label: 'Chênh góc gối L/R', value: lKnee && rKnee ? fmtDeg(Math.abs(lKnee.deg - rKnee.deg)) : '—' },
      { id: 'elbow-diff', label: 'Chênh góc khuỷu L/R', value: lElbow && rElbow ? fmtDeg(Math.abs(lElbow.deg - rElbow.deg)) : '—' },
    ],
    disclaimer: 'Chỉ số thăng bằng là ước lượng hình học 2D từ ảnh, không phải kết quả đo lực hay phân bố trọng lượng thực tế.',
  };
}
