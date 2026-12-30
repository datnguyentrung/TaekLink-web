/**
 * Official MediaPipe Pose (33) and Hand (21) landmark names.
 * Left/right follow the subject's own body (odd pose indices are left, even > 0 are right).
 */
export const POSE_LANDMARK_NAMES: readonly string[] = [
  'Mũi',
  'Khóe mắt trái (trong)',
  'Mắt trái',
  'Đuôi mắt trái (ngoài)',
  'Khóe mắt phải (trong)',
  'Mắt phải',
  'Đuôi mắt phải (ngoài)',
  'Tai trái',
  'Tai phải',
  'Khóe miệng trái',
  'Khóe miệng phải',
  'Vai trái',
  'Vai phải',
  'Khuỷu tay trái',
  'Khuỷu tay phải',
  'Cổ tay trái',
  'Cổ tay phải',
  'Ngón út tay trái',
  'Ngón út tay phải',
  'Ngón trỏ tay trái',
  'Ngón trỏ tay phải',
  'Ngón cái tay trái',
  'Ngón cái tay phải',
  'Hông trái',
  'Hông phải',
  'Đầu gối trái',
  'Đầu gối phải',
  'Cổ chân trái',
  'Cổ chân phải',
  'Gót chân trái',
  'Gót chân phải',
  'Mũi chân trái',
  'Mũi chân phải',
];

export const HAND_LANDMARK_NAMES: readonly string[] = [
  'Cổ tay',
  'Gốc ngón cái (CMC)',
  'Khớp giữa ngón cái (MCP)',
  'Khớp trên ngón cái (IP)',
  'Đầu ngón cái',
  'Gốc ngón trỏ (MCP)',
  'Khớp giữa ngón trỏ (PIP)',
  'Khớp trên ngón trỏ (DIP)',
  'Đầu ngón trỏ',
  'Gốc ngón giữa (MCP)',
  'Khớp giữa ngón giữa (PIP)',
  'Khớp trên ngón giữa (DIP)',
  'Đầu ngón giữa',
  'Gốc ngón áp út (MCP)',
  'Khớp giữa ngón áp út (PIP)',
  'Khớp trên ngón áp út (DIP)',
  'Đầu ngón áp út',
  'Gốc ngón út (MCP)',
  'Khớp giữa ngón út (PIP)',
  'Khớp trên ngón út (DIP)',
  'Đầu ngón út',
];

export const LEFT_POSE_INDICES = new Set<number>([
  1, 2, 3, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31,
]);

export const RIGHT_POSE_INDICES = new Set<number>([
  4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32,
]);

export const POSE_LEFT_WRIST_INDEX = 15;
export const POSE_RIGHT_WRIST_INDEX = 16;

export type PoseSide = 'left' | 'right' | 'center';

export function getPoseLandmarkSide(index: number): PoseSide {
  if (LEFT_POSE_INDICES.has(index)) return 'left';
  if (RIGHT_POSE_INDICES.has(index)) return 'right';
  return 'center';
}

export function getLandmarkName(group: 'pose' | 'leftHand' | 'rightHand', index: number): string {
  if (group === 'pose') {
    return POSE_LANDMARK_NAMES[index] ?? `Khớp cơ thể ${index}`;
  }
  const base = HAND_LANDMARK_NAMES[index] ?? `Điểm tay ${index}`;
  return `${group === 'leftHand' ? 'Trái' : 'Phải'} · ${base}`;
}
