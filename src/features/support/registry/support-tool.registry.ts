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
];

export function getRegisteredSupportTools(): SupportToolDefinition[] {
  return [...supportToolRegistry].sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getSupportToolByRoute(pathname: string): SupportToolDefinition | undefined {
  return supportToolRegistry.find((tool) => tool.route === pathname);
}
