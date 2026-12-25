import { z } from 'zod';
import type { AnalysisPreset } from '../../types';

export const TargetConfigSchema = z.object({
  sideMode: z.enum(['left', 'right', 'both']),
  heightPreset: z.enum(['head', 'eye', 'chest', 'belly', 'custom']),
  followBodyHeight: z.boolean(),
  customY: z.number().min(0.05).max(0.95),
  horizontalOffset: z.number().min(0.1).max(0.46),
  radius: z.number().min(0.04).max(0.2),
  sensitivity: z.enum(['low', 'medium', 'high']),
});

export const AnalysisPresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  techniqueGroup: z.enum(['normal', 'kick', 'hand', 'block', 'stance', 'balance', 'poomsae', 'free', 'custom']),
  description: z.string().max(400),
  isBuiltIn: z.boolean().optional(),
  visibleLandmarks: z.array(z.number().int().min(0).max(32)),
  angles: z.array(
    z.object({
      a: z.number().int().min(0).max(32),
      b: z.number().int().min(0).max(32),
      c: z.number().int().min(0).max(32),
      label: z.string().min(1).max(60),
      color: z.string().min(4).max(20),
      use3D: z.boolean().optional(),
    }),
  ),
  distances: z.array(
    z.object({
      a: z.number().int().min(0).max(32),
      b: z.number().int().min(0).max(32),
      label: z.string().min(1).max(60),
      color: z.string().min(4).max(20),
    }),
  ),
  targetConfig: TargetConfigSchema,
  minConfidence: z.number().min(0.1).max(0.95),
  skeletonColor: z.string().min(4).max(20),
  referencePoseId: z.string().nullable().optional(),
  notes: z.string().max(600).optional(),
});

const ALL_33 = Array.from({ length: 33 }, (_, i) => i);

const DEFAULT_TARGET = {
  sideMode: 'both' as const,
  heightPreset: 'eye' as const,
  followBodyHeight: true,
  customY: 0.34,
  horizontalOffset: 0.32,
  radius: 0.085,
  sensitivity: 'medium' as const,
};

export const BUILT_IN_PRESETS: AnalysisPreset[] = [
  {
    id: 'preset-normal',
    name: 'Chụp thông thường',
    techniqueGroup: 'normal',
    description: 'Hiển thị toàn bộ 33 điểm mốc cơ bản, không đặt mục tiêu tự động.',
    isBuiltIn: true,
    visibleLandmarks: ALL_33,
    angles: [],
    distances: [],
    targetConfig: DEFAULT_TARGET,
    minConfidence: 0.5,
    skeletonColor: '#38BDF8',
  },
  {
    id: 'preset-ap-chagi',
    name: 'Ap Chagi (Đá trước)',
    techniqueGroup: 'kick',
    description: 'Theo dõi độ duỗi gối chân đá, độ gập chân trụ và góc nâng hông.',
    isBuiltIn: true,
    visibleLandmarks: [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32],
    angles: [
      { a: 23, b: 25, c: 27, label: 'Gối trái', color: '#38BDF8' },
      { a: 24, b: 26, c: 28, label: 'Gối phải', color: '#F59E0B' },
      { a: 12, b: 24, c: 26, label: 'Nâng hông phải', color: '#22C55E' },
    ],
    distances: [{ a: 27, b: 28, label: 'Khoảng cách mắt cá', color: '#A78BFA' }],
    targetConfig: { ...DEFAULT_TARGET, heightPreset: 'eye' },
    minConfidence: 0.48,
    skeletonColor: '#2563EB',
    notes: 'Không tự gán ngưỡng đúng/sai; dùng để quan sát hình học và so sánh với tư thế mẫu.',
  },
  {
    id: 'preset-dollyeo-chagi',
    name: 'Dollyeo Chagi (Đá vòng cầu)',
    techniqueGroup: 'kick',
    description: 'Tập trung trục hông, độ nghiêng thân và độ duỗi gối.',
    isBuiltIn: true,
    visibleLandmarks: [0, 11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32],
    angles: [
      { a: 23, b: 25, c: 27, label: 'Gối trái', color: '#38BDF8' },
      { a: 24, b: 26, c: 28, label: 'Gối phải', color: '#F59E0B' },
      { a: 11, b: 23, c: 25, label: 'Hông trái', color: '#22C55E' },
    ],
    distances: [{ a: 23, b: 31, label: 'Hông–mũi chân trái', color: '#F472B6' }],
    targetConfig: { ...DEFAULT_TARGET, heightPreset: 'eye' },
    minConfidence: 0.45,
    skeletonColor: '#2563EB',
  },
  {
    id: 'preset-yeop-chagi',
    name: 'Yeop Chagi (Đá ngang)',
    techniqueGroup: 'kick',
    description: 'Theo dõi độ duỗi chân ngang, độ nghiêng vai–thân và chân trụ.',
    isBuiltIn: true,
    visibleLandmarks: [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32],
    angles: [
      { a: 23, b: 25, c: 27, label: 'Gối trái', color: '#38BDF8' },
      { a: 24, b: 26, c: 28, label: 'Gối phải', color: '#F59E0B' },
    ],
    distances: [{ a: 24, b: 30, label: 'Hông–gót phải', color: '#22C55E' }],
    targetConfig: { ...DEFAULT_TARGET, heightPreset: 'chest' },
    minConfidence: 0.45,
    skeletonColor: '#2563EB',
  },
  {
    id: 'preset-hand-strike',
    name: 'Đòn tay (Jireugi / Chigi)',
    techniqueGroup: 'hand',
    description: 'Đo độ duỗi khuỷu tay, góc vai và đối xứng hai tay.',
    isBuiltIn: true,
    visibleLandmarks: [0, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24],
    angles: [
      { a: 11, b: 13, c: 15, label: 'Khuỷu trái', color: '#38BDF8' },
      { a: 12, b: 14, c: 16, label: 'Khuỷu phải', color: '#F59E0B' },
      { a: 23, b: 11, c: 13, label: 'Vai trái', color: '#22C55E' },
    ],
    distances: [{ a: 11, b: 15, label: 'Sải tay trái', color: '#A78BFA' }],
    targetConfig: { ...DEFAULT_TARGET, heightPreset: 'chest', horizontalOffset: 0.28 },
    minConfidence: 0.5,
    skeletonColor: '#16A34A',
  },
  {
    id: 'preset-stance',
    name: 'Tấn pháp (Seogi)',
    techniqueGroup: 'stance',
    description: 'Đo khoảng cách hai bàn chân, góc hai đầu gối và độ nghiêng thân.',
    isBuiltIn: true,
    visibleLandmarks: [0, 11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32],
    angles: [
      { a: 23, b: 25, c: 27, label: 'Gối trái', color: '#38BDF8' },
      { a: 24, b: 26, c: 28, label: 'Gối phải', color: '#F59E0B' },
    ],
    distances: [{ a: 27, b: 28, label: 'Độ rộng tấn', color: '#22C55E' }],
    targetConfig: { ...DEFAULT_TARGET, followBodyHeight: false, customY: 0.55 },
    minConfidence: 0.5,
    skeletonColor: '#D97706',
  },
  {
    id: 'preset-balance',
    name: 'Thăng bằng',
    techniqueGroup: 'balance',
    description: 'Quan sát tâm thân chiếu 2D ước lượng, độ nghiêng vai–hông và chân đế.',
    isBuiltIn: true,
    visibleLandmarks: ALL_33,
    angles: [
      { a: 23, b: 25, c: 27, label: 'Gối trái', color: '#38BDF8' },
      { a: 24, b: 26, c: 28, label: 'Gối phải', color: '#F59E0B' },
    ],
    distances: [{ a: 27, b: 28, label: 'Chân đế', color: '#22C55E' }],
    targetConfig: DEFAULT_TARGET,
    minConfidence: 0.5,
    skeletonColor: '#16A34A',
  },
];

export function serializePreset(preset: AnalysisPreset): string {
  return JSON.stringify(preset, null, 2);
}

export function parsePresetJson(raw: string): { ok: true; preset: AnalysisPreset } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw);
    const result = AnalysisPresetSchema.safeParse(parsed);
    if (!result.success) {
      return { ok: false, error: `Preset không hợp lệ: ${result.error.issues[0]?.message ?? 'sai định dạng'}` };
    }
    return {
      ok: true,
      preset: {
        ...result.data,
        isBuiltIn: false,
        id: result.data.id || `preset-custom-${Date.now()}`,
      },
    };
  } catch {
    return { ok: false, error: 'Không đọc được JSON preset.' };
  }
}
