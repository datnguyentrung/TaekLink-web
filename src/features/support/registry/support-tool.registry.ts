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
    title: 'Video Pose Dataset',
    description:
      'Tải lên video, đặt dấu cắt thành nhiều đoạn và xuất file ZIP chứa dataset_frames.csv cùng pose_landmarks.csv (33 điểm Pose).',
    icon: 'camera',
    category: 'MEDIA',
    tags: ['Video Cut', 'Pose Landmark', 'CSV / ZIP', 'Dataset'],
    route: ROUTES.TAKE_A_PHOTO,
    status: 'AVAILABLE',
    sortOrder: 4,
  },
  {
    id: 'poomsae-templates',
    title: 'Poomsae Templates',
    description:
      'Quản lý thứ tự động tác bài quyền chuẩn và lưu trực tiếp vào file data/poomsae_templates.csv tại local.',
    icon: 'wrench',
    category: 'UTILITY',
    tags: ['CSV', 'Poomsae', 'Auto Labeling'],
    route: ROUTES.SUPPORT_POOMSAE_TEMPLATES,
    status: 'AVAILABLE',
    sortOrder: 5,
  },
  {
    id: 'dataset-vault',
    title: 'Lưu trữ Dataset',
    description:
      'Quản lý nhiều bộ dataset (thêm, sửa, xóa) từ file ZIP hoặc cặp CSV, lưu trực tiếp tại data/datasets/ và gộp xuất 1 file ZIP tổng hợp.',
    icon: 'wrench',
    category: 'UTILITY',
    tags: ['ZIP / CSV', 'Local Storage', 'Merge Export'],
    route: ROUTES.SUPPORT_DATASET_VAULT,
    status: 'AVAILABLE',
    sortOrder: 6,
  },
  {
    id: 'motion-replay',
    title: 'Motion Replay',
    description:
      'Tái hiện chuyển động khung xương 33 điểm Pose và 21 điểm Hand từ dataset CSV/ZIP theo thời gian gốc, không cần video.',
    icon: 'motion',
    category: 'MEDIA',
    tags: ['CSV / ZIP', 'Pose 33', 'Hands 21', '2D / 3D'],
    route: ROUTES.SUPPORT_MOTION_REPLAY,
    status: 'AVAILABLE',
    sortOrder: 7,
  },
];

export function getRegisteredSupportTools(): SupportToolDefinition[] {
  return [...supportToolRegistry].sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getSupportToolByRoute(pathname: string): SupportToolDefinition | undefined {
  return supportToolRegistry.find((tool) => pathname === tool.route || pathname.startsWith(`${tool.route}/`));
}
