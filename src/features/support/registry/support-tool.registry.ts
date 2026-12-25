import { ROUTES } from '@/constants/route.constants';
import type { SupportToolDefinition } from '../types/support-tool.types';

export const supportToolRegistry: readonly SupportToolDefinition[] = [
  {
    id: 'sprite-sheet-studio',
    title: 'Sprite Sheet Studio',
    description:
      'Cắt spritesheet, chuẩn hóa frame, căn chỉnh anchor, xây dựng animation sequence và xuất game asset trực tiếp trên trình duyệt.',
    icon: 'spritesheet',
    category: 'GAME_ASSET',
    tags: ['Spritesheet', 'Animation', 'PNG / GIF / WebP / APNG', 'Atlas JSON'],
    route: ROUTES.SUPPORT_SPRITE_SHEET_STUDIO,
    status: 'AVAILABLE',
    sortOrder: 1,
  },
  {
    id: 'motion-lab',
    title: 'Motion Lab',
    description: 'Phân tích chuyển động từ camera trực tiếp bằng nhận diện tư thế, xử lý ngay trên máy bạn.',
    icon: 'motion',
    category: 'MEDIA',
    tags: ['Pose', 'Camera'],
    route: ROUTES.SUPPORT_MOTION_LAB,
    status: 'AVAILABLE',
    sortOrder: 2,
  },
  {
    id: 'poomsae',
    title: 'Poomsae',
    description:
      'Chấm điểm bài quyền Poomsae bằng AI từ video tải lên hoặc camera trực tiếp: nhận diện khung xương, đối chiếu tấn và đòn, tổng hợp điểm kỹ thuật và trình diễn.',
    icon: 'motion',
    category: 'MEDIA',
    tags: ['Poomsae', 'Taekwondo', 'Video / Camera', 'AI Pose'],
    route: ROUTES.SUPPORT_POOMSAE,
    status: 'AVAILABLE',
    sortOrder: 3,
  },
  {
    id: 'photo-lab',
    title: 'Photo Lab',
    description:
      'Chụp ảnh thông minh bằng cử chỉ hoặc bắt đòn đá tự động, lưu trữ cục bộ và phân tích 33 điểm mốc kỹ thuật Taekwondo ngay trên trình duyệt.',
    icon: 'camera',
    category: 'MEDIA',
    tags: ['Camera', 'Gesture', 'Kick Capture', 'Pose Analysis'],
    route: ROUTES.TAKE_A_PHOTO,
    status: 'AVAILABLE',
    sortOrder: 4,
  },
];

export function getRegisteredSupportTools(): SupportToolDefinition[] {
  return [...supportToolRegistry].sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getSupportToolByRoute(pathname: string): SupportToolDefinition | undefined {
  return supportToolRegistry.find((tool) => pathname === tool.route || pathname.startsWith(`${tool.route}/`));
}
