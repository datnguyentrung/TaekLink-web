export type BodyGroup =
  | 'head'
  | 'torso'
  | 'leftArm'
  | 'rightArm'
  | 'leftLeg'
  | 'rightLeg';

export interface LandmarkMeta {
  id: number;
  en: string;
  vi: string;
  group: BodyGroup;
  role: string;
  links: readonly number[];
  mirrorId: number;
}

export const LANDMARK_CATALOG: readonly LandmarkMeta[] = [
  { id: 0, en: 'NOSE', vi: 'Mũi', group: 'head', role: 'Tham chiếu hướng đầu và tầm mắt', links: [1, 4], mirrorId: 0 },
  { id: 1, en: 'LEFT_EYE_INNER', vi: 'Khóe mắt trái trong', group: 'head', role: 'Căn chỉnh trục mặt', links: [0, 2], mirrorId: 4 },
  { id: 2, en: 'LEFT_EYE', vi: 'Mắt trái', group: 'head', role: 'Mốc chiều cao ngang mắt cho mục tiêu đá', links: [1, 3], mirrorId: 5 },
  { id: 3, en: 'LEFT_EYE_OUTER', vi: 'Đuôi mắt trái ngoài', group: 'head', role: 'Căn chỉnh trục mặt', links: [2, 7], mirrorId: 6 },
  { id: 4, en: 'RIGHT_EYE_INNER', vi: 'Khóe mắt phải trong', group: 'head', role: 'Căn chỉnh trục mặt', links: [0, 5], mirrorId: 1 },
  { id: 5, en: 'RIGHT_EYE', vi: 'Mắt phải', group: 'head', role: 'Mốc chiều cao ngang mắt cho mục tiêu đá', links: [4, 6], mirrorId: 2 },
  { id: 6, en: 'RIGHT_EYE_OUTER', vi: 'Đuôi mắt phải ngoài', group: 'head', role: 'Căn chỉnh trục mặt', links: [5, 8], mirrorId: 3 },
  { id: 7, en: 'LEFT_EAR', vi: 'Tai trái', group: 'head', role: 'Đánh giá xoay đầu và nghiêng cổ', links: [3], mirrorId: 8 },
  { id: 8, en: 'RIGHT_EAR', vi: 'Tai phải', group: 'head', role: 'Đánh giá xoay đầu và nghiêng cổ', links: [6], mirrorId: 7 },
  { id: 9, en: 'MOUTH_LEFT', vi: 'Khóe miệng trái', group: 'head', role: 'Tham chiếu mặt', links: [10], mirrorId: 10 },
  { id: 10, en: 'MOUTH_RIGHT', vi: 'Khóe miệng phải', group: 'head', role: 'Tham chiếu mặt', links: [9], mirrorId: 9 },
  { id: 11, en: 'LEFT_SHOULDER', vi: 'Vai trái', group: 'torso', role: 'Trục vai, xoay thân trên và góc nâng tay', links: [12, 13, 23], mirrorId: 12 },
  { id: 12, en: 'RIGHT_SHOULDER', vi: 'Vai phải', group: 'torso', role: 'Trục vai, xoay thân trên và góc nâng tay', links: [11, 14, 24], mirrorId: 11 },
  { id: 13, en: 'LEFT_ELBOW', vi: 'Khuỷu tay trái', group: 'leftArm', role: 'Đo độ duỗi đòn đấm, đỡ và chém', links: [11, 15], mirrorId: 14 },
  { id: 14, en: 'RIGHT_ELBOW', vi: 'Khuỷu tay phải', group: 'rightArm', role: 'Đo độ duỗi đòn đấm, đỡ và chém', links: [12, 16], mirrorId: 13 },
  { id: 15, en: 'LEFT_WRIST', vi: 'Cổ tay trái', group: 'leftArm', role: 'Theo dõi vận tốc và điểm cuối đòn tay', links: [13, 17, 19, 21], mirrorId: 16 },
  { id: 16, en: 'RIGHT_WRIST', vi: 'Cổ tay phải', group: 'rightArm', role: 'Theo dõi vận tốc và điểm cuối đòn tay', links: [14, 18, 20, 22], mirrorId: 15 },
  { id: 17, en: 'LEFT_PINKY', vi: 'Út tay trái', group: 'leftArm', role: 'Hướng bàn tay trái', links: [15, 19], mirrorId: 18 },
  { id: 18, en: 'RIGHT_PINKY', vi: 'Út tay phải', group: 'rightArm', role: 'Hướng bàn tay phải', links: [16, 20], mirrorId: 17 },
  { id: 19, en: 'LEFT_INDEX', vi: 'Trỏ tay trái', group: 'leftArm', role: 'Hướng bàn tay trái', links: [15, 17], mirrorId: 20 },
  { id: 20, en: 'RIGHT_INDEX', vi: 'Trỏ tay phải', group: 'rightArm', role: 'Hướng bàn tay phải', links: [16, 18], mirrorId: 19 },
  { id: 21, en: 'LEFT_THUMB', vi: 'Cái tay trái', group: 'leftArm', role: 'Hướng xoay cẳng tay trái', links: [15], mirrorId: 22 },
  { id: 22, en: 'RIGHT_THUMB', vi: 'Cái tay phải', group: 'rightArm', role: 'Hướng xoay cẳng tay phải', links: [16], mirrorId: 21 },
  { id: 23, en: 'LEFT_HIP', vi: 'Hông trái', group: 'torso', role: 'Tâm hông, góc nâng chân và trục tấn', links: [11, 24, 25], mirrorId: 24 },
  { id: 24, en: 'RIGHT_HIP', vi: 'Hông phải', group: 'torso', role: 'Tâm hông, góc nâng chân và trục tấn', links: [12, 23, 26], mirrorId: 23 },
  { id: 25, en: 'LEFT_KNEE', vi: 'Đầu gối trái', group: 'leftLeg', role: 'Đo độ duỗi đòn đá và độ gập tấn', links: [23, 27], mirrorId: 26 },
  { id: 26, en: 'RIGHT_KNEE', vi: 'Đầu gối phải', group: 'rightLeg', role: 'Đo độ duỗi đòn đá và độ gập tấn', links: [24, 28], mirrorId: 25 },
  { id: 27, en: 'LEFT_ANKLE', vi: 'Mắt cá chân trái', group: 'leftLeg', role: 'Theo dõi chân trụ và quỹ đạo đá', links: [25, 29, 31], mirrorId: 28 },
  { id: 28, en: 'RIGHT_ANKLE', vi: 'Mắt cá chân phải', group: 'rightLeg', role: 'Theo dõi chân trụ và quỹ đạo đá', links: [26, 30, 32], mirrorId: 27 },
  { id: 29, en: 'LEFT_HEEL', vi: 'Gót chân trái', group: 'leftLeg', role: 'Xác định chân đế hỗ trợ và va chạm mục tiêu', links: [27, 31], mirrorId: 30 },
  { id: 30, en: 'RIGHT_HEEL', vi: 'Gót chân phải', group: 'rightLeg', role: 'Xác định chân đế hỗ trợ và va chạm mục tiêu', links: [28, 32], mirrorId: 29 },
  { id: 31, en: 'LEFT_FOOT_INDEX', vi: 'Mũi bàn chân trái', group: 'leftLeg', role: 'Điểm đầu đòn đá và hướng bàn chân', links: [27, 29], mirrorId: 32 },
  { id: 32, en: 'RIGHT_FOOT_INDEX', vi: 'Mũi bàn chân phải', group: 'rightLeg', role: 'Điểm đầu đòn đá và hướng bàn chân', links: [28, 30], mirrorId: 31 },
];

export const POSE_CONNECTIONS: readonly [number, number][] = [
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [11, 13],
  [13, 15],
  [15, 17],
  [15, 19],
  [15, 21],
  [17, 19],
  [12, 14],
  [14, 16],
  [16, 18],
  [16, 20],
  [16, 22],
  [18, 20],
  [23, 25],
  [25, 27],
  [27, 29],
  [27, 31],
  [29, 31],
  [24, 26],
  [26, 28],
  [28, 30],
  [28, 32],
  [30, 32],
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 7],
  [0, 4],
  [4, 5],
  [5, 6],
  [6, 8],
  [9, 10],
];

export const LANDMARK_GROUP_IDS: Record<
  'all' | 'upper' | 'lower' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg' | 'headTorso',
  readonly number[]
> = {
  all: Array.from({ length: 33 }, (_, i) => i),
  upper: [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24],
  lower: [23, 24, 25, 26, 27, 28, 29, 30, 31, 32],
  leftArm: [11, 13, 15, 17, 19, 21],
  rightArm: [12, 14, 16, 18, 20, 22],
  leftLeg: [23, 25, 27, 29, 31],
  rightLeg: [24, 26, 28, 30, 32],
  headTorso: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 23, 24],
};

export const HAND_CONNECTIONS: readonly [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export const LOW_CONFIDENCE_THRESHOLD = 0.5;

export function getLandmarkMeta(id: number): LandmarkMeta | undefined {
  return LANDMARK_CATALOG[id];
}
