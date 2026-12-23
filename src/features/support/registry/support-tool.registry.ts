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
  ...(import.meta.env.DEV
    ? [
        {
          id: 'motion-lab',
          title: 'Motion Lab',
          description:
            'Phân tích chuyển động từ video cục bộ hoặc camera trực tiếp bằng nhận diện tư thế (chỉ chạy trong môi trường dev).',
          icon: 'motion' as const,
          category: 'MEDIA' as const,
          tags: ['Pose', 'Video / Camera', 'Dev Only'],
          route: ROUTES.SUPPORT_MOTION_LAB,
          status: 'AVAILABLE' as const,
          sortOrder: 2,
        },
      ]
    : []),
  {
    id: 'poomsae',
    title: 'Poomsae',
    description: 'Không gian công cụ cho Poomsae (đang chuẩn bị).',
    icon: 'motion',
    category: 'MEDIA',
    tags: ['Poomsae', 'Taekwondo'],
    route: ROUTES.SUPPORT_POOMSAE,
    status: 'AVAILABLE',
    sortOrder: 3,
  },
];

export function getRegisteredSupportTools(): SupportToolDefinition[] {
  return [...supportToolRegistry].sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getSupportToolByRoute(pathname: string): SupportToolDefinition | undefined {
  return supportToolRegistry.find((tool) => tool.route === pathname);
}
